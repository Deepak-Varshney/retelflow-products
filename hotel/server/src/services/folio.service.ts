import { Types, type FilterQuery } from "mongoose";
import { PAYMENT_KINDS, PAYMENT_METHODS, type ChargeKind, type FolioType, type PaymentKind, type PaymentMethod, type TaxCode } from "../config/enums";
import Charge, { type ChargeDoc, type ICharge } from "../models/charge.model";
import { nextNumber } from "../models/counter.model";
import Folio, { type BillTo, type FolioDoc, type IFolio } from "../models/folio.model";
import Guest from "../models/guest.model";
import Invoice, { type IInvoice, type InvoiceDoc, type Totals } from "../models/invoice.model";
import Org from "../models/org.model";
import Payment, { type IPayment, type PaymentDoc } from "../models/payment.model";
import Reservation from "../models/reservation.model";
import Stay from "../models/stay.model";
import { calendarDay, fail, oneOf, paise, text } from "../utils/http";
import { withLock } from "../utils/lock";
import { amountInWords, mulDiv, rupees, share } from "../utils/money";
import { financialYear } from "../utils/time";
import { businessDate } from "./day.service";
import { isDuplicate, stayInfo, uniqueIds, userRefs, type Ref } from "./lookup.service";
import { hotelSettings } from "./settings.service";
import { taxAt, taxFor, taxTable } from "./tax.service";

type Oid = Types.ObjectId;
type WithId<T> = T & { _id: Oid };
export type { Totals };
export type ChargeInput = {
  stay?: Oid;
  roomNumber: string;
  businessDate: string;
  kind: ChargeKind;
  taxCode: TaxCode;
  description: string;
  parts?: { label: string; amountPaise: number }[];
  qty?: number;
  unitPaise: number;
  mealPaise?: number;
  discountPaise?: number;
  rateBps?: number;
  uniqueKey?: string;
};
export type PaymentInput = { clientKey: string; kind: PaymentKind; method: PaymentMethod; amountPaise: number; reference?: string; dueFrom?: string };

export const CLOSED = "This bill is closed. Issue a credit note to change it.";
const LIVE = ["holding", "booked", "in_house"];
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

// ── Reading ─────────────────────────────────────────────

const zero = (): Totals => ({ grossPaise: 0, discountPaise: 0, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, roundOffPaise: 0, totalPaise: 0, paidPaise: 0, balancePaise: 0 });
const roundOff = (sum: number, round: boolean) => (round ? Math.round(sum / 100) * 100 - sum : 0);

/** Always summed from charges and payments. Every requested bill is in the result, empty ones with zeros. */
export async function folioTotals(org: Oid, folios: Oid[]): Promise<Map<string, Totals>> {
  const ids = uniqueIds(folios);
  if (!ids.length) return new Map();
  const [settings, rows, charges, payments] = await Promise.all([
    hotelSettings(org),
    Folio.find({ org, _id: { $in: ids } }).select("roundToRupee").lean(),
    Charge.aggregate<{ _id: Oid; gross: number; discount: number; taxable: number; cgst: number; sgst: number; total: number }>([
      { $match: { org, folio: { $in: ids }, status: "posted" } },
      {
        $group: {
          _id: "$folio",
          gross: { $sum: "$grossPaise" },
          discount: { $sum: "$discountPaise" },
          taxable: { $sum: "$taxablePaise" },
          cgst: { $sum: "$cgstPaise" },
          sgst: { $sum: "$sgstPaise" },
          total: { $sum: "$totalPaise" },
        },
      },
    ]),
    Payment.aggregate<{ _id: Oid; paid: number }>([
      { $match: { org, folio: { $in: ids }, status: "recorded" } },
      { $group: { _id: "$folio", paid: { $sum: { $cond: [{ $eq: ["$kind", "refund"] }, { $multiply: ["$amountPaise", -1] }, "$amountPaise"] } } } },
    ]),
  ]);
  const chargesOf = new Map(charges.map((c) => [String(c._id), c]));
  const paidOf = new Map(payments.map((p) => [String(p._id), p.paid]));
  return new Map(
    rows.map((folio) => {
      const key = String(folio._id);
      const c = chargesOf.get(key);
      const off = roundOff(c?.total ?? 0, folio.roundToRupee ?? settings.roundToRupee);
      const total = (c?.total ?? 0) + off;
      const paid = paidOf.get(key) ?? 0;
      return [
        key,
        {
          ...zero(),
          grossPaise: c?.gross ?? 0,
          discountPaise: c?.discount ?? 0,
          taxablePaise: c?.taxable ?? 0,
          cgstPaise: c?.cgst ?? 0,
          sgstPaise: c?.sgst ?? 0,
          roundOffPaise: off,
          totalPaise: total,
          paidPaise: paid,
          balancePaise: total - paid,
        },
      ];
    }),
  );
}

/** Dates already charged, by stay id. */
export async function postedNights(org: Oid, stays: Oid[]): Promise<Map<string, string[]>> {
  const result = new Map(stays.map((id) => [String(id), [] as string[]]));
  if (!stays.length) return result;
  const rows = await Charge.aggregate<{ _id: Oid; dates: string[] }>([
    { $match: { org, stay: { $in: stays }, kind: "room", status: "posted" } },
    { $group: { _id: "$stay", dates: { $addToSet: "$businessDate" } } },
  ]);
  for (const row of rows) result.set(String(row._id), row.dates.sort());
  return result;
}

type FolioKey = Pick<WithId<IFolio>, "_id" | "reservation" | "stay" | "type">;

/** Nights still to be charged to each bill: a room's own bill, or the group bill when one person pays for all. */
export async function upcomingNights(org: Oid, folios: FolioKey[]): Promise<Map<string, { nights: number; totalPaise: number }>> {
  const result = new Map(folios.map((f) => [String(f._id), { nights: 0, totalPaise: 0 }]));
  const open = folios.filter((f) => f.type !== "split");
  if (!open.length) return result;
  const reservations = uniqueIds(open.map((f) => f.reservation));
  const [bookings, stays] = await Promise.all([
    Reservation.find({ org, _id: { $in: reservations } }).select("billing").lean(),
    Stay.find({ org, reservation: { $in: reservations }, status: { $in: LIVE } }).select("reservation nightPrices").lean(),
  ]);
  const posted = await postedNights(org, stays.map((s) => s._id));
  const billing = new Map(bookings.map((b) => [String(b._id), b.billing]));
  const master = new Map(open.filter((f) => f.type === "master").map((f) => [String(f.reservation), String(f._id)]));
  const own = new Map(open.filter((f) => f.type === "stay" && f.stay).map((f) => [String(f.stay), String(f._id)]));
  for (const stay of stays) {
    const reservation = String(stay.reservation);
    const row = result.get((billing.get(reservation) === "master" ? master.get(reservation) : own.get(String(stay._id))) ?? "");
    if (!row) continue;
    const done = new Set(posted.get(String(stay._id)));
    for (const night of stay.nightPrices) {
      if (done.has(night.date)) continue;
      row.nights += 1;
      row.totalPaise += night.totalPaise;
    }
  }
  return result;
}

/** What each bill will still need once its remaining nights are charged. */
async function expectedDue(org: Oid, folios: FolioKey[]): Promise<Map<string, number>> {
  const [settings, totals, upcoming] = await Promise.all([hotelSettings(org), folioTotals(org, folios.map((f) => f._id)), upcomingNights(org, folios)]);
  return new Map(
    folios.map((f) => {
      const t = totals.get(String(f._id)) ?? zero();
      const sum = t.totalPaise - t.roundOffPaise + (upcoming.get(String(f._id))?.totalPaise ?? 0);
      return [String(f._id), sum + roundOff(sum, settings.roundToRupee) - t.paidPaise];
    }),
  );
}

const chargeView = (c: WithId<ICharge>, users: Map<string, Ref>) => ({
  _id: c._id,
  folio: c.folio,
  stay: c.stay ?? null,
  roomNumber: c.roomNumber,
  businessDate: c.businessDate,
  kind: c.kind,
  description: c.description,
  parts: c.parts,
  qty: c.qty,
  unitPaise: c.unitPaise,
  grossPaise: c.grossPaise,
  discountPaise: c.discountPaise,
  taxablePaise: c.taxablePaise,
  sac: c.sac,
  rateBps: c.rateBps,
  cgstPaise: c.cgstPaise,
  sgstPaise: c.sgstPaise,
  totalPaise: c.totalPaise,
  status: c.status,
  voidReason: c.voidReason,
  invoice: c.invoice ?? null,
  createdBy: users.get(String(c.createdBy)) ?? null,
  createdAt: c.createdAt,
});

/** Booking number and guest name by reservation id, for bills that belong to a whole group. */
async function bookingInfo(org: Oid, ids: Oid[]) {
  const bookings = await Reservation.find({ org, _id: { $in: uniqueIds(ids) } }).select("number groupName guest").lean();
  const guests = await Guest.find({ org, _id: { $in: uniqueIds(bookings.map((b) => b.guest)) } }).select("name phone").lean();
  const byId = new Map(guests.map((g) => [String(g._id), g]));
  return new Map(bookings.map((b) => [String(b._id), { number: b.number, groupName: b.groupName, guestName: byId.get(String(b.guest))?.name ?? "", phone: byId.get(String(b.guest))?.phone ?? "" }]));
}

export async function paymentViews(org: Oid, payments: WithId<IPayment>[]) {
  const [stays, bookings, users] = await Promise.all([
    stayInfo(org, payments.map((p) => p.stay)),
    bookingInfo(org, payments.map((p) => p.reservation)),
    userRefs(org, payments.map((p) => p.createdBy)),
  ]);
  return payments.map((p) => {
    const stay = stays.get(String(p.stay));
    const booking = bookings.get(String(p.reservation));
    return {
      _id: p._id,
      number: p.number,
      folio: p.folio,
      reservationNumber: booking?.number ?? "",
      guestName: stay?.guestName ?? booking?.guestName ?? "",
      roomNumber: stay?.roomNumber ?? "",
      kind: p.kind,
      method: p.method,
      amountPaise: p.amountPaise,
      reference: p.reference,
      dueFrom: p.dueFrom,
      clearedAt: p.clearedAt ?? null,
      clearedMethod: p.clearedMethod ?? null,
      businessDate: p.businessDate,
      status: p.status,
      voidReason: p.voidReason,
      createdBy: users.get(String(p.createdBy)) ?? null,
      createdAt: p.createdAt,
    };
  });
}

/** Full bills with their charges and payments, oldest first. */
export async function folioViews(org: Oid, filter: FilterQuery<IFolio>) {
  const folios = await Folio.find({ ...filter, org }).sort({ createdAt: 1, _id: 1 }).lean();
  if (!folios.length) return [];
  const ids = folios.map((f) => f._id);
  const [totals, upcoming, charges, payments, invoices, bookings, stays] = await Promise.all([
    folioTotals(org, ids),
    upcomingNights(org, folios),
    Charge.find({ org, folio: { $in: ids } }).sort({ businessDate: 1, createdAt: 1 }).lean(),
    Payment.find({ org, folio: { $in: ids } }).sort({ createdAt: 1 }).lean(),
    Invoice.find({ org, folio: { $in: ids }, live: true }).select("folio").lean(),
    bookingInfo(org, folios.map((f) => f.reservation)),
    stayInfo(org, folios.map((f) => f.stay)),
  ]);
  const [users, paymentRows] = await Promise.all([userRefs(org, charges.map((c) => c.createdBy)), paymentViews(org, payments)]);
  return folios.map((f) => {
    const key = String(f._id);
    const t = totals.get(key) ?? zero();
    const stay = stays.get(String(f.stay));
    const booking = bookings.get(String(f.reservation));
    return {
      _id: f._id,
      label: f.label,
      type: f.type,
      status: f.status,
      totalPaise: t.totalPaise,
      paidPaise: t.paidPaise,
      balancePaise: t.balancePaise,
      invoice: invoices.find((i) => i.folio.equals(f._id))?._id ?? null,
      reservation: { _id: f.reservation, number: booking?.number ?? "", groupName: booking?.groupName ?? "" },
      stay: stay ? { _id: stay._id, roomNumber: stay.roomNumber, checkIn: stay.checkIn, checkOut: stay.checkOut, status: stay.status, guestName: stay.guestName } : null,
      billTo: f.billTo,
      totals: t,
      charges: charges.filter((c) => c.folio.equals(f._id)).map((c) => chargeView(c, users)),
      payments: paymentRows.filter((p) => p.folio.equals(f._id)),
      upcoming: upcoming.get(key) ?? { nights: 0, totalPaise: 0 },
    };
  });
}

export async function folioView(org: Oid, id: Oid) {
  const [view] = await folioViews(org, { _id: id });
  return view ?? fail(404, "This bill was not found.");
}

export type OpenBalance = { folio: Oid; reservation: Oid; stay: Oid | null; type: FolioType; balancePaise: number };

/** Open bills that are not at zero. Positive: still to collect. Negative: paid ahead or to be returned. */
export async function openBalances(org: Oid): Promise<OpenBalance[]> {
  const folios = await Folio.find({ org, status: "open" }).select("reservation stay type").lean();
  const totals = await folioTotals(org, folios.map((f) => f._id));
  return folios
    .map((f) => ({ folio: f._id, reservation: f.reservation, stay: f.stay ?? null, type: f.type, balancePaise: totals.get(String(f._id))?.balancePaise ?? 0 }))
    .filter((f) => f.balancePaise !== 0);
}

/** Money above the charges on bills whose guests have left or never came. */
export async function toRefund(org: Oid, balances?: OpenBalance[]) {
  const credit = (balances ?? (await openBalances(org))).filter((b) => b.balancePaise < 0);
  if (!credit.length) return [];
  const [stays, bookings, live] = await Promise.all([
    stayInfo(org, credit.map((b) => b.stay)),
    bookingInfo(org, credit.map((b) => b.reservation)),
    Stay.distinct("reservation", { org, reservation: { $in: uniqueIds(credit.map((b) => b.reservation)) }, status: { $in: LIVE } }),
  ]);
  const active = new Set(live.map(String));
  return credit
    .filter((b) => (b.stay ? !LIVE.includes(stays.get(String(b.stay))?.status ?? "booked") : !active.has(String(b.reservation))))
    .map((b) => ({
      folio: b.folio,
      reservationNumber: bookings.get(String(b.reservation))?.number ?? "",
      guestName: stays.get(String(b.stay))?.guestName ?? bookings.get(String(b.reservation))?.guestName ?? "",
      amountPaise: -b.balancePaise,
    }));
}

// ── Bills ───────────────────────────────────────────────

/** Cleans a "bill to" block. The state code always comes from the GSTIN. */
export function parseBillTo(input: unknown): BillTo {
  const raw = (typeof input === "object" && input ? input : {}) as Record<string, unknown>;
  const gstin = text(raw.gstin, 20).toUpperCase();
  if (gstin && !GSTIN.test(gstin)) fail(422, "Enter a valid 15 character GSTIN.");
  return {
    name: text(raw.name, 120),
    company: text(raw.company, 160),
    gstin,
    address: text(raw.address, 300),
    stateName: text(raw.stateName, 60),
    stateCode: gstin ? gstin.slice(0, 2) : text(raw.stateCode, 2),
  };
}

export async function createFolio(org: Oid, input: { reservation: Oid; stay?: Oid; type: FolioType; label: string; billTo: Partial<BillTo> }): Promise<FolioDoc> {
  const clean = Object.fromEntries(Object.entries(input.billTo).filter(([, v]) => typeof v === "string"));
  return Folio.create({ org, reservation: input.reservation, stay: input.stay ?? null, type: input.type, label: input.label, billTo: clean });
}

/** Locks several bills in id order, so two people moving charges both ways never wait on each other. */
async function lockFolios<R>(org: Oid, ids: Oid[], fn: (docs: Map<string, FolioDoc>) => Promise<R>): Promise<R> {
  const sorted = uniqueIds(ids).sort((a, b) => (String(a) < String(b) ? -1 : 1));
  const docs = new Map<string, FolioDoc>();
  const next = (i: number): Promise<R> =>
    i === sorted.length
      ? fn(docs)
      : withLock(Folio, org, sorted[i], (doc) => {
          docs.set(String(doc._id), doc);
          return next(i + 1);
        });
  return next(0);
}

const mustBeOpen = (folio: Pick<IFolio, "status"> | undefined) => {
  if (!folio || folio.status !== "open") fail(409, CLOSED);
};

export async function updateFolio(org: Oid, id: Oid, changes: { label?: string; billTo?: BillTo }): Promise<void> {
  await withLock(Folio, org, id, async (folio) => {
    mustBeOpen(folio);
    await Folio.updateOne({ _id: id, org }, { $set: changes });
  });
}

// ── Charges ─────────────────────────────────────────────

export async function postCharge(org: Oid, folio: Oid, input: ChargeInput, by: Oid | null): Promise<ChargeDoc> {
  const existing = async () => {
    if (!input.uniqueKey) return null;
    const same = await Charge.findOne({ org, uniqueKey: input.uniqueKey });
    if (same || !input.uniqueKey.startsWith("night:") || !input.stay) return same;
    // Part of this night may be all that is left after a split, and it no longer carries the key.
    return Charge.findOne({ org, stay: input.stay, businessDate: input.businessDate, kind: "room", status: "posted" });
  };
  const first = await existing();
  if (first) return first;
  return withLock(Folio, org, folio, async (doc) => {
    const again = await existing();
    if (again) return again;
    mustBeOpen(doc);
    const qty = input.qty ?? 1;
    const grossPaise = qty * input.unitPaise;
    const discountPaise = Math.min(input.discountPaise ?? 0, grossPaise);
    const taxablePaise = grossPaise - discountPaise;
    const picked = await taxFor(org, input.taxCode, input.businessDate, taxablePaise);
    const rateBps = input.rateBps ?? picked.rateBps;
    const { cgstPaise, sgstPaise } = taxAt(rateBps, taxablePaise);
    const mealPaise = input.mealPaise ?? 0;
    try {
      return await Charge.create({
        org,
        folio,
        stay: input.stay ?? null,
        roomNumber: input.roomNumber,
        businessDate: input.businessDate,
        kind: input.kind,
        taxCode: input.taxCode,
        description: text(input.description, 200),
        parts: input.parts ?? [],
        qty,
        unitPaise: input.unitPaise,
        grossPaise,
        discountPaise,
        taxablePaise,
        sac: picked.sac,
        rateBps,
        cgstPaise,
        sgstPaise,
        totalPaise: taxablePaise + cgstPaise + sgstPaise,
        mealPaise,
        mealGrossPaise: taxablePaise ? mulDiv(mealPaise, grossPaise, taxablePaise) : mealPaise,
        ...(input.uniqueKey ? { uniqueKey: input.uniqueKey } : {}),
        createdBy: by,
      });
    } catch (err) {
      const winner = isDuplicate(err) ? await existing() : null;
      if (winner) return winner;
      throw err;
    }
  });
}

/** Runs `fn` with the bill a charge or payment is on right now, even if it was moved a moment ago. */
async function onCurrentFolio<T extends { folio: Oid }, R>(org: Oid, read: () => Promise<T | null>, missing: string, fn: (row: T, folio: FolioDoc) => Promise<R>): Promise<R> {
  let row = (await read()) ?? fail(404, missing);
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await withLock(Folio, org, row.folio, async (folio) => {
      row = (await read()) ?? fail(404, missing);
      return row.folio.equals(folio._id) ? { value: await fn(row, folio) } : null;
    });
    if (result) return result.value;
  }
  return fail(409, "Someone else is changing this. Try again in a moment.");
}

/** Safe to repeat: a charge that is already void stays as it is. */
export async function voidCharge(org: Oid, id: Oid, reason: string, by: Oid | null): Promise<void> {
  await onCurrentFolio(org, () => Charge.findOne({ org, _id: id }).exec(), "This charge was not found.", async (charge, folio) => {
    if (charge.status === "void") return;
    if (folio.status !== "open" || charge.invoice) fail(409, CLOSED);
    await Charge.updateOne(
      { _id: id, org, folio: folio._id, status: "posted", invoice: null },
      { $set: { status: "void", voidReason: text(reason, 200), voidedBy: by, voidedAt: new Date() }, $unset: { uniqueKey: 1 } },
    );
  });
}

export async function moveItems(org: Oid, from: Oid, to: Oid, chargeIds: Oid[], paymentIds: Oid[]): Promise<void> {
  if (from.equals(to)) fail(422, "Choose a different bill.");
  await lockFolios(org, [from, to], async (docs) => {
    const source = docs.get(String(from));
    const target = docs.get(String(to));
    if (!source || !target || !source.reservation.equals(target.reservation)) return fail(422, "Choose a bill in the same booking.");
    mustBeOpen(source);
    mustBeOpen(target);
    const [charges, payments] = await Promise.all([
      Charge.countDocuments({ org, _id: { $in: chargeIds }, folio: { $in: [from, to] }, status: "posted", invoice: null }),
      Payment.countDocuments({ org, _id: { $in: paymentIds }, folio: { $in: [from, to] }, status: "recorded" }),
    ]);
    if (charges !== chargeIds.length || payments !== paymentIds.length) fail(409, "Some of these items changed. Refresh and try again.");
    if (paymentIds.length) {
      const [left, moving, there] = await Promise.all([
        moneyReceived(org, { folio: from, _id: { $nin: paymentIds } }),
        moneyReceived(org, { folio: from, _id: { $in: paymentIds } }),
        moneyReceived(org, { folio: to }),
      ]);
      if (left < 0 || there + moving < 0) fail(409, "Part of this money was returned to the guest. Move the refund together with its payment.");
    }
    await Promise.all([
      Charge.updateMany({ org, _id: { $in: chargeIds }, folio: from, invoice: null, status: "posted" }, { $set: { folio: to } }),
      Payment.updateMany({ org, _id: { $in: paymentIds }, folio: from, status: "recorded" }, { $set: { folio: to } }),
    ]);
  });
}

/** Moves part of a charge, by taxable amount, to another bill. Returns the bill it was split from. */
export async function splitCharge(org: Oid, id: Oid, amountPaise: number, to: Oid, by: Oid): Promise<Oid> {
  const before = await Charge.findOne({ org, _id: id }).select("folio").lean();
  if (!before) return fail(404, "This charge was not found.");
  const from = before.folio;
  if (from.equals(to)) fail(422, "Choose a different bill.");
  await lockFolios(org, [from, to], async (docs) => {
    const source = docs.get(String(from));
    const target = docs.get(String(to));
    if (!source || !target || !source.reservation.equals(target.reservation)) return fail(422, "Choose a bill in the same booking.");
    mustBeOpen(source);
    mustBeOpen(target);
    const charge = await Charge.findOne({ org, _id: id, folio: from, status: "posted", invoice: null });
    if (!charge) return fail(409, "This charge changed. Refresh and try again.");
    // The form has no key of its own, so the same split sent twice within seconds counts as one.
    if (await Charge.exists({ org, folio: to, splitOf: id, taxablePaise: amountPaise, status: "posted", createdBy: by, createdAt: { $gt: new Date(Date.now() - 10_000) } })) return;
    if (amountPaise >= charge.taxablePaise) fail(422, `Enter less than ${rupees(charge.taxablePaise)}.`);

    const discountPaise = mulDiv(charge.discountPaise, amountPaise, charge.taxablePaise);
    const grossPaise = amountPaise + discountPaise;
    const mealPaise = mulDiv(charge.mealPaise, amountPaise, charge.taxablePaise);
    const mealGrossPaise = mulDiv(charge.mealGrossPaise, grossPaise, charge.grossPaise);
    const tax = taxAt(charge.rateBps, amountPaise);
    const parts = share(charge.parts.length ? grossPaise : 0, charge.parts.map((p) => p.amountPaise));
    const second = {
      qty: 1,
      unitPaise: grossPaise,
      grossPaise,
      discountPaise,
      taxablePaise: amountPaise,
      ...tax,
      totalPaise: amountPaise + tax.cgstPaise + tax.sgstPaise,
      mealPaise,
      mealGrossPaise,
      parts: charge.parts.map((p, i) => ({ label: p.label, amountPaise: parts[i] })),
    };
    const copy = charge.toObject();
    const created = await Charge.create({
      org,
      folio: to,
      stay: copy.stay,
      roomNumber: copy.roomNumber,
      businessDate: copy.businessDate,
      kind: copy.kind,
      taxCode: copy.taxCode,
      description: copy.description,
      sac: copy.sac,
      rateBps: copy.rateBps,
      ...second,
      rateLocked: true,
      splitOf: id,
      createdBy: by,
    });
    const grossLeft = charge.grossPaise - grossPaise;
    const left = await Charge.updateOne(
      { _id: id, org, folio: from, status: "posted", invoice: null, taxablePaise: charge.taxablePaise },
      {
        $set: {
          qty: 1,
          unitPaise: grossLeft,
          grossPaise: grossLeft,
          discountPaise: charge.discountPaise - discountPaise,
          taxablePaise: charge.taxablePaise - amountPaise,
          cgstPaise: charge.cgstPaise - tax.cgstPaise,
          sgstPaise: charge.sgstPaise - tax.sgstPaise,
          totalPaise: charge.totalPaise - second.totalPaise,
          mealPaise: charge.mealPaise - mealPaise,
          mealGrossPaise: charge.mealGrossPaise - mealGrossPaise,
          parts: charge.parts.map((p, i) => ({ label: p.label, amountPaise: p.amountPaise - parts[i] })),
          rateLocked: true,
        },
      },
    ).catch(async (err) => {
      await Charge.deleteOne({ _id: created._id, org });
      throw err;
    });
    if (!left.matchedCount) {
      await Charge.deleteOne({ _id: created._id, org });
      fail(409, "This charge changed. Refresh and try again.");
    }
  });
  return from;
}

/** `maxBps` is the caller's limit, or null for no limit. Replaces any earlier discount on this bill. */
export async function discountFolio(org: Oid, id: Oid, input: { kind: "percent" | "amount"; value: number; scope: "room" | "all" }, maxBps: number | null): Promise<void> {
  await withLock(Folio, org, id, async (folio) => {
    mustBeOpen(folio);
    const [charges, tax] = await Promise.all([Charge.find({ org, folio: id, status: "posted", invoice: null }).sort({ _id: 1 }).lean(), taxTable(org)]);
    const scoped = charges.filter((c) => input.scope === "all" || c.kind === "room");
    const gross = scoped.reduce((sum, c) => sum + c.grossPaise, 0);
    if (input.value && !gross) fail(422, input.scope === "room" ? "There are no room charges on this bill yet. Post the nights first." : "There is nothing to discount on this bill.");
    if (input.kind === "percent" ? input.value > 10_000 : input.value > gross) fail(422, "The discount is more than the bill.");
    if (maxBps !== null && (input.kind === "percent" ? input.value > maxBps : input.value * 10_000 > maxBps * gross))
      fail(403, `Your role can give up to ${maxBps / 100}% off. Ask a manager.`);

    const amounts = input.kind === "percent" ? scoped.map((c) => Math.round((c.grossPaise * input.value) / 10_000)) : share(input.value, scoped.map((c) => c.grossPaise));
    const discountOf = new Map(scoped.map((c, i) => [String(c._id), amounts[i]]));
    const updates = charges.flatMap((c) => {
      const discountPaise = discountOf.get(String(c._id)) ?? 0;
      if (discountPaise === c.discountPaise) return [];
      const taxablePaise = c.grossPaise - discountPaise;
      const rateBps = c.kind === "room" && !c.rateLocked ? tax.at("room", c.businessDate, taxablePaise).rateBps : c.rateBps;
      const { cgstPaise, sgstPaise } = taxAt(rateBps, taxablePaise);
      return [
        {
          updateOne: {
            filter: { _id: c._id, org, folio: id, status: "posted" as const, invoice: null },
            update: {
              $set: {
                discountPaise,
                taxablePaise,
                rateBps,
                cgstPaise,
                sgstPaise,
                totalPaise: taxablePaise + cgstPaise + sgstPaise,
                mealPaise: mulDiv(c.mealGrossPaise, taxablePaise, c.grossPaise),
              },
            },
          },
        },
      ];
    });
    if (updates.length) await Charge.bulkWrite(updates);
  });
}

// ── Payments ────────────────────────────────────────────

const NEEDS_REFERENCE: Record<string, string> = { upi: "UPI reference number", card: "card slip number", bank: "bank reference number", cheque: "cheque number" };

function checkReference(method: PaymentMethod, value: unknown): string {
  const reference = text(value, 80);
  if (NEEDS_REFERENCE[method] && !reference) fail(422, `Enter the ${NEEDS_REFERENCE[method]}.`);
  return reference;
}

/** Real money received on a bill, so a refund never pays out a pay-later amount nobody has paid yet. */
async function moneyReceived(org: Oid, filter: FilterQuery<IPayment>): Promise<number> {
  const rows = await Payment.find({ ...filter, org, status: "recorded" }).select("kind method amountPaise clearedAt").lean();
  return rows.reduce((sum, p) => (p.kind === "refund" ? sum - p.amountPaise : p.method !== "credit" || p.clearedAt ? sum + p.amountPaise : sum), 0);
}

export async function recordPayment(org: Oid, folioId: Oid, input: PaymentInput, by: Oid | null): Promise<PaymentDoc> {
  const clientKey = text(input.clientKey, 80) || fail(400, "Refresh the page and try again.");
  const kind = oneOf(input.kind, PAYMENT_KINDS, "Payment type");
  const method = oneOf(input.method, PAYMENT_METHODS, "Payment method");
  const amountPaise = paise(input.amountPaise, "Amount", { min: 1 });
  const existing = () => Payment.findOne({ org, clientKey });
  const first = await existing();
  if (first) return first;
  if (kind === "refund" && method === "credit") fail(422, "Choose how the money was returned.");
  const reference = checkReference(method, input.reference);
  const dueFrom = method === "credit" ? text(input.dueFrom, 120) || fail(422, "Enter who will pay.") : "";

  return withLock(Folio, org, folioId, async (folio) => {
    const again = await existing();
    if (again) return again;
    mustBeOpen(folio);
    if (kind === "refund") {
      const [totals, received] = await Promise.all([folioTotals(org, [folioId]), moneyReceived(org, { folio: folioId })]);
      const most = Math.max(0, Math.min(-(totals.get(String(folioId))?.balancePaise ?? 0), received));
      if (amountPaise > most) fail(422, most ? `Only ${rupees(most)} can be returned.` : "There is nothing to return on this bill.");
    } else {
      // A deposit for several rooms sits on the first room's bill until they arrive, so it is held against the whole booking.
      const group = kind === "deposit" && folio.stay && (await Stay.exists({ org, _id: folio.stay, status: { $in: ["holding", "booked"] } }));
      const folios = group ? await Folio.find({ org, reservation: folio.reservation, status: "open" }).select("reservation stay type").lean() : [folio];
      const due = await expectedDue(org, folios);
      const most = Math.max(due.get(String(folioId)) ?? 0, [...due.values()].reduce((sum, v) => sum + v, 0), 0);
      if (amountPaise > most) fail(422, most ? `Only ${rupees(most)} is due on this bill.` : "Nothing is due on this bill.");
    }
    const [date, n] = await Promise.all([businessDate(org), nextNumber(org, "receipt")]);
    try {
      return await Payment.create({
        org, number: `RC-${1000 + n}`, clientKey, folio: folioId, reservation: folio.reservation, stay: folio.stay ?? null,
        kind, method, amountPaise, reference, dueFrom, businessDate: date, createdBy: by,
      });
    } catch (err) {
      const winner = isDuplicate(err) ? await existing() : null;
      if (winner) return winner;
      throw err;
    }
  });
}

export async function voidPayment(org: Oid, id: Oid, reason: string, by: Oid): Promise<PaymentDoc> {
  return onCurrentFolio(org, () => Payment.findOne({ org, _id: id }).exec(), "This payment was not found.", async (payment, folio) => {
    if (payment.status === "void") return payment;
    mustBeOpen(folio);
    if (payment.kind !== "refund" && (await moneyReceived(org, { folio: folio._id, _id: { $ne: id } })) < 0) fail(409, "This money was already returned to the guest. Void the refund first.");
    const done = await Payment.findOneAndUpdate(
      { _id: id, org, status: "recorded" },
      { $set: { status: "void", voidReason: text(reason, 200), voidedBy: by, voidedAt: new Date() } },
      { new: true },
    );
    return done ?? payment;
  });
}

/** Marks a pay-later amount as received. The bill may be closed: only the money's status changes. */
export async function clearPayment(org: Oid, id: Oid, input: { method: unknown; reference: unknown }, by: Oid): Promise<PaymentDoc> {
  const method = oneOf(input.method, PAYMENT_METHODS.filter((m): m is Exclude<PaymentMethod, "credit"> => m !== "credit"), "Payment method");
  const clearedReference = checkReference(method, input.reference);
  const done = await Payment.findOneAndUpdate(
    { _id: id, org, method: "credit", status: "recorded", clearedAt: null },
    { $set: { clearedAt: new Date(), clearedDate: await businessDate(org), clearedMethod: method, clearedReference, clearedBy: by } },
    { new: true },
  );
  if (done) return done;
  const payment = await Payment.findOne({ org, _id: id });
  if (!payment) return fail(404, "This payment was not found.");
  return fail(409, payment.clearedAt ? "This amount is already marked as received." : "Only a pay later amount can be cleared.");
}

// ── Invoices ────────────────────────────────────────────

const shortYear = (date: string) => {
  const [start, end] = financialYear(date).split("-");
  return `${start.slice(-2)}${end}`;
};

/** Null, and just closed, when the bill is empty. Can be run again after a crash and carries on. */
export async function issueInvoice(org: Oid, folioId: Oid, by: Oid | null): Promise<InvoiceDoc | null> {
  return withLock(Folio, org, folioId, async (folio) => {
    const stamp = (invoice: Oid) => Charge.updateMany({ org, folio: folioId, status: "posted", invoice: null }, { $set: { invoice } });
    const settings = await hotelSettings(org);
    const close = () => Folio.updateOne({ _id: folioId, org }, { $set: { status: "closed", roundToRupee: folio.roundToRupee ?? settings.roundToRupee } });
    const existing = await Invoice.findOne({ org, folio: folioId, live: true });
    if (existing) {
      await Promise.all([close(), stamp(existing._id)]);
      return existing;
    }
    const totals = (await folioTotals(org, [folioId])).get(String(folioId)) ?? zero();
    const bill = folio.type === "master" ? "group bill" : folio.type === "split" ? "split bill" : "room bill";
    if (totals.balancePaise > 0) fail(409, `${rupees(totals.balancePaise)} is still due on the ${bill}.`);
    if (totals.balancePaise < 0) fail(409, `Return ${rupees(-totals.balancePaise)} to the guest before closing the ${bill}.`);
    const charges = await Charge.find({ org, folio: folioId, status: "posted" }).sort({ businessDate: 1, createdAt: 1 }).lean();
    await close();
    if (!charges.length) return null;

    const [hotel, payments, stays, bookings, date] = await Promise.all([
      Org.findById(org).lean(),
      Payment.find({ org, folio: folioId, status: "recorded" }).sort({ createdAt: 1 }).lean(),
      stayInfo(org, [folio.stay]),
      bookingInfo(org, [folio.reservation]),
      businessDate(org),
    ]);
    const stay = stays.get(String(folio.stay));
    const booking = bookings.get(String(folio.reservation));
    const guestName = stay?.guestName || booking?.guestName || "";
    const gstin = hotel?.gstin ?? "";
    const summary = new Map<string, IInvoice["taxSummary"][number]>();
    for (const c of charges) {
      const key = `${c.sac}:${c.rateBps}`;
      const row = summary.get(key) ?? { sac: c.sac, rateBps: c.rateBps, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0 };
      row.taxablePaise += c.taxablePaise;
      row.cgstPaise += c.cgstPaise;
      row.sgstPaise += c.sgstPaise;
      summary.set(key, row);
    }
    const booked = stay ?? (await Reservation.findOne({ org, _id: folio.reservation }).select("checkIn checkOut").lean());
    const year = shortYear(date);
    const n = await nextNumber(org, `invoice:${year}`);
    try {
      const invoice = await Invoice.create({
        org,
        number: `${settings.invoicePrefix}/${year}/${String(n).padStart(5, "0")}`,
        kind: gstin ? "tax_invoice" : "bill",
        live: true,
        date,
        folio: folioId,
        guestName,
        roomNumber: stay?.roomNumber ?? "",
        gstin: folio.billTo.gstin,
        taxablePaise: totals.taxablePaise,
        taxPaise: totals.cgstPaise + totals.sgstPaise,
        totalPaise: totals.totalPaise,
        issuedAt: new Date(),
        issuedBy: by,
        seller: {
          legalName: settings.legalName || hotel?.name || "",
          address: [hotel?.address, hotel?.city, hotel?.state, hotel?.pincode].filter(Boolean).join(", "),
          stateName: hotel?.state ?? "",
          stateCode: gstin.slice(0, 2),
          gstin,
          phone: hotel?.phone ?? "",
          email: hotel?.email ?? "",
        },
        billTo: {
          name: folio.billTo.name || guestName,
          company: folio.billTo.company,
          gstin: folio.billTo.gstin,
          address: folio.billTo.address,
          stateName: folio.billTo.stateName,
          stateCode: folio.billTo.stateCode,
        },
        placeOfSupply: [hotel?.state, gstin ? `(${gstin.slice(0, 2)})` : ""].filter(Boolean).join(" "),
        stay: booked ? { checkIn: booked.checkIn, checkOut: booked.checkOut, reservationNumber: booking?.number ?? "" } : null,
        lines: charges.map((c) => ({
          date: c.businessDate,
          description: c.description,
          sac: c.sac,
          code: c.taxCode,
          qty: c.qty,
          unitPaise: c.unitPaise,
          discountPaise: c.discountPaise,
          taxablePaise: c.taxablePaise,
          rateBps: c.rateBps,
          cgstPaise: c.cgstPaise,
          sgstPaise: c.sgstPaise,
          totalPaise: c.totalPaise,
        })),
        taxSummary: [...summary.values()],
        totals,
        payments: payments.map((p) => ({ date: p.businessDate, method: p.method, kind: p.kind, amountPaise: p.amountPaise, reference: p.reference })),
        amountInWords: amountInWords(totals.totalPaise),
      });
      await stamp(invoice._id);
      return invoice;
    } catch (err) {
      const winner = isDuplicate(err) ? await Invoice.findOne({ org, folio: folioId, live: true }) : null;
      if (!winner) throw err;
      await stamp(winner._id);
      return winner;
    }
  });
}

/** Cancels an invoice in full and reopens its bill. Sending it twice returns the same note. */
export async function creditNote(org: Oid, id: Oid, reason: string, by: Oid): Promise<InvoiceDoc> {
  const found = await Invoice.findOne({ org, _id: id }).select("folio kind").lean();
  if (!found) return fail(404, "This invoice was not found.");
  if (found.kind === "credit_note") fail(422, "A credit note cannot be cancelled.");
  return withLock(Folio, org, found.folio, async () => {
    const invoice = await Invoice.findOne({ org, _id: id });
    if (!invoice) return fail(404, "This invoice was not found.");
    let note = await Invoice.findOne({ org, against: id });
    // Clearing the stamps comes last, so a charge still carrying this invoice means the work below was cut short.
    const reopen = async () => {
      await Folio.updateOne({ _id: invoice.folio, org }, { $set: { status: "open", roundToRupee: null } });
      await Charge.updateMany({ org, folio: invoice.folio, invoice: id }, { $set: { invoice: null } });
    };
    if (invoice.status === "cancelled") {
      if (await Charge.exists({ org, folio: invoice.folio, invoice: id })) await reopen();
      return note ?? fail(409, "This invoice is already cancelled.");
    }
    if (!note) {
      const [settings, date] = await Promise.all([hotelSettings(org), businessDate(org)]);
      const year = shortYear(date);
      const n = await nextNumber(org, `credit:${year}`);
      const { _id, live: _live, createdAt: _created, updatedAt: _updated, ...copy } = invoice.toObject();
      note = await Invoice.create({
        ...copy,
        number: `${settings.invoicePrefix}/CN${year}/${String(n).padStart(4, "0")}`,
        kind: "credit_note",
        status: "issued",
        date,
        against: _id,
        againstNumber: invoice.number,
        issuedAt: new Date(),
        issuedBy: by,
        reason,
      });
    }
    await Invoice.updateOne({ _id: id, org }, { $set: { status: "cancelled" }, $unset: { live: 1 } });
    await reopen();
    return note;
  });
}

const INVOICE_ROW = ["number", "kind", "status", "date", "folio", "guestName", "roomNumber", "gstin", "taxablePaise", "taxPaise", "totalPaise", "againstNumber"] as const;
export const INVOICE_ROW_FIELDS = INVOICE_ROW.join(" ");

/** A phone number to send this invoice to: the room's guest, else whoever made the booking. */
export async function invoicePhone(org: Oid, folioId: Oid): Promise<string> {
  const folio = await Folio.findOne({ org, _id: folioId }).select("stay reservation").lean();
  if (!folio) return "";
  const stay = folio.stay ? (await stayInfo(org, [folio.stay])).get(String(folio.stay)) : undefined;
  const guest = stay ? await Guest.findOne({ org, _id: stay.guest }).select("phone").lean() : null;
  return guest?.phone || (await bookingInfo(org, [folio.reservation])).get(String(folio.reservation))?.phone || "";
}

export const dayFilter = (from: unknown, to: unknown): { $gte?: string; $lte?: string } | null => {
  const range = { ...(from ? { $gte: calendarDay(from) } : {}), ...(to ? { $lte: calendarDay(to) } : {}) };
  return Object.keys(range).length ? range : null;
};
