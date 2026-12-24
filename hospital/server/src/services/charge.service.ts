import type { Types } from "mongoose";
import type { ChargeKind, TaxRate } from "../config/lists";
import Admission, { type IAdmission } from "../models/admission.model";
import Bill from "../models/bill.model";
import Charge, { type ICharge } from "../models/charge.model";
import Org from "../models/org.model";
import type { By } from "../models/parts";
import Payment from "../models/payment.model";
import { fail } from "../utils/http";
import { isDuplicate } from "../utils/input";
import { addDays, dayRange, today } from "../utils/time";
import { paymentViews } from "./payment.view";

const KINDS = { opd: "consultation", lab: "lab", sale: "pharmacy", return: "pharmacy", bed: "bed", service: "service" } as const satisfies Record<string, ChargeKind>;
export type ChargeSource = keyof typeof KINDS;

export const FINAL_BILL_MADE = "The final bill is already made. Cancel it to add charges.";

export type NewCharge = {
  org: Types.ObjectId;
  patient: Types.ObjectId;
  /** The appointment. */
  visit?: Types.ObjectId | null;
  admission?: Types.ObjectId | null;
  service?: Types.ObjectId | null;
  doctor?: Types.ObjectId | null;
  labOrder?: Types.ObjectId | null;
  sale?: Types.ObjectId | null;
  name: string;
  quantity: number;
  unitPaise: number;
  taxRate?: TaxRate;
  /** Exact amounts for pharmacy lines, where the price already includes tax. */
  amounts?: { taxPaise: number; totalPaise: number };
  hsn?: string;
  batchNo?: string;
  expiry?: string;
  date?: string;
  source: ChargeSource;
  /** One charge exists for each source and sourceId. */
  sourceId: string | Types.ObjectId;
  requestKey?: string;
  by: By;
};

/** Tax is added only when the hospital has a GSTIN. */
export const taxOn = async (org: Types.ObjectId) => Boolean(await Org.exists({ _id: org, gstin: { $nin: [null, ""] } }));

export const refKey = (source: ChargeSource, sourceId: string | Types.ObjectId) => `${source}:${sourceId}`;

/** Loads an admission that may still get charges. */
export async function openAdmission(org: Types.ObjectId, admissionId: Types.ObjectId) {
  const admission = await Admission.findOne({ _id: admissionId, org }).lean();
  if (!admission) return fail(404, "This record was not found.");
  if (admission.finalBill) fail(409, FINAL_BILL_MADE);
  if (admission.status === "discharged") fail(409, "This patient has been discharged.");
  return admission;
}

function chargeValues(input: NewCharge, taxed: boolean) {
  const { source, quantity, unitPaise } = input;
  const rate: TaxRate = taxed ? (input.taxRate ?? 0) : 0;
  const net = quantity * unitPaise;
  const tax = Math.round((net * rate) / 100);
  const { taxPaise, totalPaise } = input.amounts ?? { taxPaise: tax, totalPaise: net + tax };
  return {
    org: input.org,
    refKey: refKey(source, input.sourceId),
    patient: input.patient,
    admission: input.admission ?? undefined,
    appointment: input.visit ?? undefined,
    service: input.service ?? undefined,
    doctor: input.doctor ?? undefined,
    labOrder: input.labOrder ?? undefined,
    sale: input.sale ?? undefined,
    kind: KINDS[source],
    name: input.name,
    hsn: input.hsn,
    batchNo: input.batchNo,
    expiry: input.expiry,
    qty: quantity,
    unitPaise,
    taxRate: taxPaise ? rate : (0 as const),
    taxPaise,
    totalPaise,
    date: input.date ?? today(),
    by: input.by,
    requestKey: input.requestKey,
  };
}

/** Adds charges for one patient and visit, once per source. Sources that already have a charge are left as they are. */
export async function addCharges(inputs: NewCharge[]): Promise<ICharge[]> {
  const [first] = inputs;
  if (!first) return [];
  const { org, admission } = first;
  const keys = inputs.map((i) => refKey(i.source, i.sourceId));
  const find = () => Charge.find({ org, refKey: { $in: keys } }).lean();
  const existing = await find();
  const known = new Set(existing.map((c) => c.refKey));
  const fresh = inputs.filter((_, i) => !known.has(keys[i]));
  if (!fresh.length) return existing;
  if (admission) await openAdmission(org, admission);
  const taxed = fresh.some((i) => i.taxRate) && (await taxOn(org));
  await Charge.insertMany(fresh.map((i) => chargeValues(i, taxed)), { ordered: false }).catch((err) => {
    // Another copy of the same request added them first.
    if (!isDuplicate(err)) throw err;
  });
  // The final bill may have been started between the check and the insert.
  if (admission && (await Admission.exists({ _id: admission, org, finalBill: { $exists: true } }))) {
    const undone = await Charge.updateMany({ org, refKey: { $in: keys }, status: "open" }, { status: "cancelled", cancelReason: "Added after the final bill" });
    if (undone.modifiedCount) fail(409, FINAL_BILL_MADE);
  }
  return find();
}

/** Adds one charge. Calling it again for the same source returns the first charge. */
export async function addCharge(input: NewCharge): Promise<ICharge> {
  const { org } = input;
  if (input.source === "opd") {
    // A visit that was cancelled and checked in again gets its charge back.
    const { org: _org, refKey: key, ...values } = chargeValues(input, false);
    const reopened = await Charge.findOneAndUpdate({ org, refKey: key, status: "cancelled" }, { $set: { ...values, status: "open" }, $unset: { bill: 1, cancelReason: 1 } }, { new: true }).lean();
    if (reopened) return reopened;
  }
  const [charge] = await addCharges([input]);
  return charge ?? fail(409, "This charge could not be added. Refresh the page and try again.");
}

/** Cancels an open charge. A billed one stays, because the bill has to be credited instead. */
export async function cancelCharge(org: Types.ObjectId, source: ChargeSource, sourceId: string | Types.ObjectId, reason = "Cancelled") {
  const done = await Charge.updateOne({ org, refKey: refKey(source, sourceId), status: "open" }, { status: "cancelled", cancelReason: reason });
  return done.modifiedCount > 0;
}

/** Which of these source ids are billed with nothing left to pay. */
export async function paidSources(org: Types.ObjectId, source: ChargeSource, ids: (string | Types.ObjectId)[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const charges = await Charge.find({ org, refKey: { $in: ids.map((id) => refKey(source, id)) }, status: "billed" })
    .select("refKey bill")
    .lean();
  const paid = await Bill.find({ org, _id: { $in: charges.map((c) => c.bill) }, status: "issued", balancePaise: { $lte: 0 } })
    .select("_id")
    .lean();
  const bills = new Set(paid.map((b) => String(b._id)));
  return new Set(charges.filter((c) => bills.has(String(c.bill))).map((c) => c.refKey!.slice(source.length + 1)));
}

export const chargeView = (row: ICharge) => ({
  _id: row._id,
  patient: row.patient,
  admission: row.admission ?? null,
  kind: row.kind,
  name: row.name,
  qty: row.qty,
  unitPaise: row.unitPaise,
  taxRate: row.taxRate,
  taxPaise: row.taxPaise,
  totalPaise: row.totalPaise,
  date: row.date,
  status: row.status,
  by: row.by ?? null,
});

const NO_ROOM_TAX = ["icu", "ccu", "iccu", "nicu"];
const ROOM_TAX_ABOVE = 500_000;

/**
 * One bed day per IST date, for the bed held at the end of that date.
 * The day of discharge is free, except that a same-day stay is one day.
 */
export function bedDays(admission: Pick<IAdmission, "stays" | "admittedAt" | "dischargedAt" | "status">, taxed: boolean) {
  const first = today(admission.admittedAt);
  const last = today(admission.dischargedAt ?? new Date());
  const leaving = admission.status !== "admitted";
  const days = [];
  for (let date = first; date < last || (date === last && (!leaving || first === last)); date = addDays(date, 1)) {
    const { end } = dayRange(date);
    const stay = admission.stays.filter((s) => s.from < end).at(-1) ?? admission.stays[0];
    if (!stay) break;
    const taxRate: TaxRate = taxed && stay.ratePaise > ROOM_TAX_ABOVE && !NO_ROOM_TAX.includes(stay.wardType) ? 5 : 0;
    const taxPaise = Math.round((stay.ratePaise * taxRate) / 100);
    days.push({ date, wardId: stay.ward, ward: stay.wardName, bedLabel: stay.bedLabel, ratePaise: stay.ratePaise, taxRate, taxPaise, totalPaise: stay.ratePaise + taxPaise });
  }
  return days;
}

/** Everything on the inpatient's bill so far. The controller adds the admission row. */
export async function runningBill(org: Types.ObjectId, admissionId: Types.ObjectId) {
  const admission = await Admission.findOne({ _id: admissionId, org }).lean();
  if (!admission) return fail(404, "This record was not found.");
  const [rows, taxed, deposits, bill] = await Promise.all([
    Charge.find({ org, admission: admissionId, status: { $ne: "cancelled" } }).sort({ date: 1, createdAt: 1 }).lean(),
    taxOn(org),
    Payment.find({ org, admission: admissionId, status: "posted" }).sort({ at: 1 }).lean(),
    admission.finalBill ? Bill.findOne({ _id: admission.finalBill, org }).lean() : null,
  ]);
  const billedDays = new Map(rows.filter((c) => c.kind === "bed").map((c) => [c.date, c]));
  const calculated = bedDays(admission, taxed);
  const days = bill
    ? calculated.flatMap((day) => {
        const c = billedDays.get(day.date);
        return c ? [{ ...day, ratePaise: c.unitPaise, taxPaise: c.taxPaise, totalPaise: c.totalPaise }] : [];
      })
    : calculated;
  const charges = rows.filter((c) => c.kind !== "bed");
  const kinds = new Map<ChargeKind, number>();
  if (days.length) kinds.set("bed", days.reduce((sum, d) => sum + d.totalPaise, 0));
  for (const c of charges) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + c.totalPaise);
  const totalPaise = bill?.totalPaise ?? [...kinds.values()].reduce((a, b) => a + b, 0);
  const depositPaise = admission.depositPaise + (bill?.depositAppliedPaise ?? 0);
  return {
    bedDays: days.map(({ taxRate: _rate, wardId: _ward, ...day }) => day),
    charges: charges.map(chargeView),
    byKind: [...kinds].map(([kind, total]) => ({ kind, totalPaise: total })),
    totalPaise,
    depositPaise,
    balancePaise: totalPaise - depositPaise,
    deposits: await paymentViews(org, deposits),
    finalBill: admission.finalBill ?? null,
  };
}
