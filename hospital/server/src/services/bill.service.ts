import type { Request } from "express";
import { Types } from "mongoose";
import type { BillKind, ChargeKind, PayState, TaxRate } from "../config/lists";
import { can } from "../middleware/auth";
import Admission from "../models/admission.model";
import Bill, { type IBill, type IBillLine } from "../models/bill.model";
import Charge, { type ICharge } from "../models/charge.model";
import type { By } from "../models/parts";
import Payment from "../models/payment.model";
import type { ISale } from "../models/sale.model";
import { fail } from "../utils/http";
import { isDuplicate } from "../utils/input";
import { documentNo, portion, splitTax, spread, sum } from "../utils/money";
import { today } from "../utils/time";
import { bedDays, refKey, taxOn } from "./charge.service";
import { patientBands } from "./patient.service";
import { paymentViews } from "./payment.view";

/* ---------- Building a bill ---------- */

export type BillItem = {
  _id?: Types.ObjectId;
  charge?: Types.ObjectId;
  kind: ChargeKind;
  name: string;
  hsn?: string;
  batchNo?: string;
  expiry?: string;
  qty: number;
  unitPaise: number;
  /** Already taken off `taxablePaise`. */
  discountPaise?: number;
  taxablePaise: number;
  taxRate: TaxRate;
  taxPaise: number;
};

export const chargeItem = (c: ICharge): BillItem => ({
  charge: c._id,
  kind: c.kind,
  name: c.name,
  hsn: c.hsn,
  batchNo: c.batchNo,
  expiry: c.expiry,
  qty: c.qty,
  unitPaise: c.unitPaise,
  taxablePaise: c.totalPaise - c.taxPaise,
  taxRate: c.taxRate,
  taxPaise: c.taxPaise,
});

/** Works out every line and total. Lines plus round-off always equal the total. */
export function priceBill(items: BillItem[], discountPaise = 0) {
  const shares = spread(discountPaise, items.map((item) => Math.max(item.taxablePaise, 0)));
  const lines = items.map((item, i) => {
    const taxablePaise = item.taxablePaise - shares[i];
    const taxPaise = shares[i] ? Math.round((taxablePaise * item.taxRate) / 100) : item.taxPaise;
    return { ...item, _id: item._id ?? new Types.ObjectId(), discountPaise: (item.discountPaise ?? 0) + shares[i], taxablePaise, taxPaise, totalPaise: taxablePaise + taxPaise };
  });
  const exact = sum(lines, (l) => l.totalPaise);
  const totalPaise = Math.round(exact / 100) * 100;
  const discount = sum(lines, (l) => l.discountPaise);
  const taxablePaise = sum(lines, (l) => l.taxablePaise);
  return {
    lines,
    subtotalPaise: taxablePaise + discount,
    discountPaise: discount,
    taxablePaise,
    cgstPaise: sum(lines, (l) => splitTax(l.taxPaise).cgst),
    sgstPaise: sum(lines, (l) => splitTax(l.taxPaise).sgst),
    roundOffPaise: totalPaise - exact,
    totalPaise,
    balancePaise: totalPaise,
  };
}

/** A discount needs a reason, and approval above the hospital's limit. */
export function checkDiscount(req: Request, discountPaise: number, subtotalPaise: number, maxPct: number, reason: string) {
  if (!discountPaise) return;
  if (discountPaise > subtotalPaise) fail(400, "The discount is more than the bill.");
  if (!reason) fail(400, "Enter a reason for the discount.");
  if (discountPaise * 100 > subtotalPaise * maxPct && !can(req.user, "discounts", "update")) fail(403, "This discount needs approval from an admin.");
}

type NewBill = Pick<IBill, "_id" | "org" | "kind" | "customerName" | "by"> & Partial<Pick<IBill, "patient" | "admission" | "appointment" | "doctor" | "sale" | "finalKey" | "requestKey" | "discountReason">>;

/** Saves the bill once. A second copy of the same request gets the bill the first one made. */
export async function insertBill(head: NewBill, items: BillItem[], discountPaise = 0): Promise<IBill> {
  const { org, _id } = head;
  const made = await Bill.findOne({ _id, org }).lean();
  if (made) return made;
  try {
    const billNo = await documentNo(org, "bill", "B");
    return (await Bill.create({ ...head, billNo, date: today(), ...priceBill(items, discountPaise) })).toObject();
  } catch (err) {
    const first = isDuplicate(err) ? await Bill.findOne({ _id, org }).lean() : null;
    if (first) return first;
    throw err;
  }
}

/** The bill of a counter sale. Its line ids are the sale's line ids, so returns can credit them. */
export function pharmacyBill(sale: ISale, billId: Types.ObjectId) {
  return insertBill(
    {
      _id: billId,
      org: sale.org,
      kind: "pharmacy",
      patient: sale.patient,
      customerName: sale.customerName,
      sale: sale._id,
      discountReason: sale.lines.some((l) => l.discountPaise) ? "Pharmacy discount" : "",
      by: sale.by,
    },
    sale.lines.map((l) => ({
      _id: l._id,
      kind: "pharmacy" as const,
      name: l.name,
      hsn: l.hsn,
      batchNo: l.batchNo,
      expiry: l.expiry,
      qty: l.units,
      unitPaise: Math.round(l.packMrpPaise / l.unitsPerPack),
      discountPaise: l.discountPaise,
      taxablePaise: l.totalPaise - l.taxPaise,
      taxRate: l.taxPaise ? l.taxRate : (0 as const),
      taxPaise: l.taxPaise,
    })),
  );
}

/* ---------- Inpatient final bill ---------- */

/** Moves the deposit onto the final bill once. Can be called again after a crash at any point. */
async function applyDeposit(org: Types.ObjectId, admissionId: Types.ObjectId, bill: IBill) {
  if (bill.postedPayments.some((id) => id.equals(bill._id))) return;
  let amount = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const admission = await Admission.findOne({ _id: admissionId, org }).select("depositPaise postedPayments").lean();
    if (!admission) return;
    if (admission.postedPayments.some((id) => id.equals(bill._id))) {
      // The deposit already left the admission. What is missing there is what the bill still has to get.
      const posted = await Payment.find({ org, _id: { $in: admission.postedPayments } }).select("kind amountPaise").lean();
      amount = sum(posted, (p) => (p.kind === "refund" ? -p.amountPaise : p.amountPaise)) - admission.depositPaise;
      break;
    }
    const wanted = Math.min(admission.depositPaise, bill.totalPaise);
    if (wanted <= 0) return;
    const moved = await Admission.updateOne(
      { _id: admissionId, org, finalBill: bill._id, depositPaise: { $gte: wanted }, postedPayments: { $ne: bill._id } },
      { $inc: { depositPaise: -wanted }, $push: { postedPayments: bill._id } },
    );
    if (moved.modifiedCount) {
      amount = wanted;
      break;
    }
  }
  if (amount > 0)
    await Bill.updateOne(
      { _id: bill._id, org, status: "issued", postedPayments: { $ne: bill._id } },
      { $inc: { depositAppliedPaise: amount, paidPaise: amount, balancePaise: -amount }, $push: { postedPayments: bill._id } },
    );
}

/** Adds the bed days as charges. The refKey makes each day count once. */
async function chargeBedDays(org: Types.ObjectId, admissionId: Types.ObjectId, by: By) {
  const [admission, taxed] = await Promise.all([Admission.findOne({ _id: admissionId, org }).lean(), taxOn(org)]);
  if (!admission) return fail(404, "This record was not found.");
  const days = bedDays(admission, taxed).map((day) => ({
    updateOne: {
      filter: { org, refKey: refKey("bed", `${admissionId}:${day.date}`) },
      update: {
        $setOnInsert: {
          patient: admission.patient,
          admission: admissionId,
          doctor: admission.doctor,
          kind: "bed" as const,
          name: `${day.ward}, bed ${day.bedLabel}`,
          qty: 1,
          unitPaise: day.ratePaise,
          taxRate: day.taxRate,
          taxPaise: day.taxPaise,
          totalPaise: day.totalPaise,
          date: day.date,
          status: "open" as const,
          by,
        },
      },
      upsert: true,
    },
  }));
  if (days.length)
    await Charge.bulkWrite(days, { ordered: false }).catch((err) => {
      if (!isDuplicate(err)) throw err;
    });
}

export async function makeFinalBill(req: Request, admissionId: Types.ObjectId, input: { requestKey: string; discountPaise: number; discountReason: string; maxDiscountPct: number; by: By }) {
  const org = req.orgId;
  const admission = await Admission.findOne({ _id: admissionId, org }).lean();
  if (!admission) return fail(404, "This record was not found.");
  let billId = admission.finalBill;
  if (!billId) {
    if (admission.status !== "discharge_ready") fail(409, "Sign the discharge summary before making the final bill.");
    if (input.discountPaise) {
      // Checked before anything is locked, so a refused discount leaves the running bill open.
      const [open, taxed] = await Promise.all([Charge.find({ org, admission: admissionId, status: "open" }).select("totalPaise taxPaise").lean(), taxOn(org)]);
      const subtotal = sum(open, (c) => c.totalPaise - c.taxPaise) + sum(bedDays(admission, taxed), (d) => d.ratePaise);
      checkDiscount(req, input.discountPaise, subtotal, input.maxDiscountPct, input.discountReason);
    }
    const claimed = await Admission.findOneAndUpdate({ _id: admissionId, org, status: "discharge_ready", finalBill: { $exists: false } }, { finalBill: new Types.ObjectId() }, { new: true }).lean();
    billId = claimed?.finalBill ?? (await Admission.findOne({ _id: admissionId, org }).select("finalBill").lean())?.finalBill;
    if (!billId) return fail(409, "This admission was changed on another device. Reload to see the latest.");
  }
  const made = await Bill.findOne({ _id: billId, org }).lean();
  if (made) {
    await applyDeposit(org, admissionId, made);
    if (made.requestKey !== input.requestKey) fail(409, "The final bill is already made.");
    return billId;
  }

  await chargeBedDays(org, admissionId, input.by);
  await Charge.updateMany({ org, admission: admissionId, status: "open" }, { status: "billed", bill: billId });
  const [charges, bands] = await Promise.all([Charge.find({ org, admission: admissionId, bill: billId }).sort({ kind: 1, date: 1, createdAt: 1 }).lean(), patientBands(req, [admission.patient])]);
  const items = charges.map(chargeItem);
  // A retry after a crash may carry another discount, so it is checked against the real lines too.
  checkDiscount(req, input.discountPaise, sum(items, (i) => i.taxablePaise), input.maxDiscountPct, input.discountReason);
  const bill = await insertBill(
    {
      _id: billId,
      org,
      kind: "ipd",
      patient: admission.patient,
      customerName: bands.get(String(admission.patient))?.name ?? "",
      admission: admissionId,
      doctor: admission.doctor,
      finalKey: String(admissionId),
      requestKey: input.requestKey,
      discountReason: input.discountPaise ? input.discountReason : "",
      by: input.by,
    },
    items,
    input.discountPaise,
  );
  await applyDeposit(org, admissionId, bill);
  return billId;
}

/* ---------- Credits and cancelling ---------- */

/** Marks quantities as credited and returns the new lines with the amount to give up. */
function creditLines(bill: IBill, wanted: Map<string, number>) {
  const lines: IBillLine[] = bill.lines.map((line) => {
    const qty = wanted.get(String(line._id)) ?? 0;
    if (!qty) return line;
    const creditedQty = line.creditedQty + qty;
    return {
      ...line,
      creditedQty,
      creditedTaxablePaise: portion(line.taxablePaise, creditedQty, line.qty),
      creditedTaxPaise: portion(line.taxPaise, creditedQty, line.qty),
    };
  });
  const everything = lines.every((l) => l.creditedQty === l.qty);
  const credited = (l: IBillLine) => l.creditedTaxablePaise + l.creditedTaxPaise;
  const amount = everything ? bill.totalPaise - bill.creditedPaise : sum(lines, credited) - sum(bill.lines, credited);
  return { lines, amount };
}

/** Credits part of an issued bill. Money is given back only through refunds. */
export async function creditBill(org: Types.ObjectId, billId: Types.ObjectId, input: { lines: { line: Types.ObjectId; qty: number }[]; reason: string; requestKey: string; by: By }) {
  const creditNo = await documentNo(org, "credit", "CN");
  for (let attempt = 0; attempt < 5; attempt++) {
    const bill = await Bill.findOne({ _id: billId, org }).lean();
    if (!bill) return fail(404, "This record was not found.");
    if (bill.credits.some((c) => c.requestKey === input.requestKey)) return bill;
    if (bill.status !== "issued") fail(409, "This bill is cancelled.");
    const wanted = new Map<string, number>();
    for (const { line, qty } of input.lines) {
      const row = bill.lines.find((l) => l._id.equals(line)) ?? fail(400, "Choose lines of this bill.");
      const total = (wanted.get(String(line)) ?? 0) + qty;
      if (total > row.qty - row.creditedQty) fail(409, `Only ${Math.max(row.qty - row.creditedQty, 0)} of ${row.name} can be credited.`);
      wanted.set(String(line), total);
    }
    const { lines, amount } = creditLines(bill, wanted);
    const credit = { creditNo, requestKey: input.requestKey, amountPaise: amount, reason: input.reason, by: input.by, at: new Date() };
    const saved = await Bill.findOneAndUpdate(
      { _id: billId, org, status: "issued", credits: { $size: bill.credits.length } },
      { $set: { lines }, $inc: { creditedPaise: amount, balancePaise: -amount }, $push: { credits: credit } },
      { new: true },
    ).lean();
    if (saved) return saved;
  }
  return fail(409, "This was changed on another device. Reload to see the latest.");
}

/** The steps after a bill is marked cancelled. Each one can run twice. */
export async function finishCancel(bill: IBill) {
  const { org, _id, admission } = bill;
  const billed = { org, bill: _id, status: "billed" };
  if (bill.kind !== "ipd") {
    await Charge.updateMany(billed, { status: "cancelled", cancelReason: "Bill cancelled" });
    return;
  }
  if (!bill.finalKey) return;
  // Bed days are worked out again for the next final bill.
  await Charge.updateMany({ ...billed, kind: "bed" }, { $set: { status: "cancelled", cancelReason: "Bill cancelled" }, $unset: { refKey: 1 } });
  await Charge.updateMany(billed, { $set: { status: "open" }, $unset: { bill: 1 } });
  if (bill.depositReturn?.amountPaise)
    await Admission.updateOne({ _id: admission, org, postedPayments: { $ne: bill.depositReturn._id } }, { $inc: { depositPaise: bill.depositReturn.amountPaise }, $push: { postedPayments: bill.depositReturn._id } });
  await Admission.updateOne({ _id: admission, org, finalBill: _id }, { $unset: { finalBill: 1 } });
  await Bill.updateOne({ _id, org }, { $unset: { finalKey: 1 } });
}

export async function cancelBill(org: Types.ObjectId, billId: Types.ObjectId, reason: string, by: By) {
  const creditNo = await documentNo(org, "credit", "CN");
  for (let attempt = 0; attempt < 5; attempt++) {
    const bill = await Bill.findOne({ _id: billId, org }).lean();
    if (!bill) return fail(404, "This record was not found.");
    if (bill.kind === "pharmacy") fail(409, "Use a sale return for pharmacy bills.");
    if (bill.status === "cancelled") {
      await finishCancel(bill);
      return bill;
    }
    if (bill.kind === "ipd" && (await Admission.exists({ _id: bill.admission, org, status: "discharged" }))) fail(409, "The patient has left. This bill can no longer be cancelled.");
    const { lines, amount } = creditLines(bill, new Map(bill.lines.map((l) => [String(l._id), l.qty - l.creditedQty])));
    const deposit = bill.depositAppliedPaise;
    const saved = await Bill.findOneAndUpdate(
      { _id: billId, org, status: "issued", credits: { $size: bill.credits.length }, depositAppliedPaise: deposit },
      {
        $set: { status: "cancelled", cancelReason: reason, lines, depositAppliedPaise: 0, ...(deposit ? { depositReturn: { _id: new Types.ObjectId(), amountPaise: deposit } } : {}) },
        $inc: { creditedPaise: amount, paidPaise: -deposit, balancePaise: deposit - amount },
        ...(amount ? { $push: { credits: { creditNo, requestKey: `cancel:${billId}`, amountPaise: amount, reason, by, at: new Date() } } } : {}),
      },
      { new: true },
    ).lean();
    if (!saved) continue;
    await finishCancel(saved);
    return saved;
  }
  return fail(409, "This was changed on another device. Reload to see the latest.");
}

/* ---------- Views ---------- */

export function payState({ balancePaise, paidPaise }: Pick<IBill, "balancePaise" | "paidPaise">): PayState {
  if (balancePaise < 0) return "refund_due";
  if (!balancePaise) return "paid";
  return paidPaise > 0 ? "part_paid" : "unpaid";
}

export const PAY_STATE_FILTERS = {
  refund_due: { balancePaise: { $lt: 0 } },
  paid: { balancePaise: 0, status: "issued" },
  part_paid: { balancePaise: { $gt: 0 }, paidPaise: { $gt: 0 } },
  unpaid: { balancePaise: { $gt: 0 }, paidPaise: { $lte: 0 } },
} as const satisfies Record<PayState, object>;

export async function billRows(req: Request, bills: IBill[]) {
  const bands = await patientBands(req, bills.flatMap((b) => b.patient ?? []));
  return bills.map((b) => ({
    _id: b._id,
    billNo: b.billNo,
    kind: b.kind as BillKind,
    patient: b.patient ? (bands.get(String(b.patient)) ?? null) : null,
    customerName: b.customerName,
    date: b.date,
    totalPaise: b.totalPaise,
    balancePaise: b.balancePaise,
    payState: payState(b),
    status: b.status,
  }));
}

/** One full bill with its payments. */
export async function billView(req: Request, billId: Types.ObjectId) {
  const org = req.orgId;
  const bill = await Bill.findOne({ _id: billId, org }).lean();
  if (!bill) return fail(404, "This record was not found.");
  const [[row], payments, admission] = await Promise.all([
    billRows(req, [bill]),
    Payment.find({ org, bill: billId }).sort({ at: 1 }).lean(),
    bill.admission ? Admission.findOne({ _id: bill.admission, org }).select("ipdNo").lean() : null,
  ]);
  return {
    ...row,
    admission: admission ? { _id: admission._id, ipdNo: admission.ipdNo } : null,
    lines: bill.lines.map((l) => ({
      _id: l._id,
      kind: l.kind,
      name: l.name,
      hsn: l.hsn,
      batchNo: l.batchNo,
      expiry: l.expiry,
      qty: l.qty,
      creditedQty: l.creditedQty,
      unitPaise: l.unitPaise,
      discountPaise: l.discountPaise,
      taxablePaise: l.taxablePaise,
      taxRate: l.taxRate,
      taxPaise: l.taxPaise,
      totalPaise: l.totalPaise,
    })),
    subtotalPaise: bill.subtotalPaise,
    discountPaise: bill.discountPaise,
    discountReason: bill.discountReason,
    taxablePaise: bill.taxablePaise,
    cgstPaise: bill.cgstPaise,
    sgstPaise: bill.sgstPaise,
    roundOffPaise: bill.roundOffPaise,
    creditedPaise: bill.creditedPaise,
    depositAppliedPaise: bill.depositAppliedPaise,
    paidPaise: bill.paidPaise,
    refundedPaise: bill.refundedPaise,
    credits: bill.credits.map(({ requestKey: _key, ...credit }) => credit),
    payments: await paymentViews(org, payments),
    cancelReason: bill.cancelReason,
    by: bill.by,
    createdAt: bill.createdAt,
  };
}

