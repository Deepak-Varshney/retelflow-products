import type { Request } from "express";
import { Types } from "mongoose";
import type { TaxRate } from "../config/lists";
import Batch, { type IBatch } from "../models/batch.model";
import Bill from "../models/bill.model";
import Medicine, { type IMedicine } from "../models/medicine.model";
import type { By } from "../models/parts";
import Sale, { type ISale, type ISaleLine, type ISaleReturn } from "../models/sale.model";
import { fail, HttpError } from "../utils/http";
import { portion, sum } from "../utils/money";
import { keyId } from "../utils/requests";
import { today } from "../utils/time";
import { creditBill, payState, pharmacyBill } from "./bill.service";
import { addCharges, openAdmission, taxOn } from "./charge.service";
import { patientBands } from "./patient.service";
import { hospitalSettings } from "./settings.service";
import { putBack, recordMoves, remember, takeUnits } from "./stock.service";

export type Wanted = { medicine: IMedicine; units: number; batch?: Types.ObjectId; discountPaise: number };

/** Medicines for inpatients carry no tax while the hospital's exemption setting is on. */
export async function saleTaxed(org: Types.ObjectId, inpatient: boolean) {
  const [on, settings] = await Promise.all([taxOn(org), hospitalSettings(org)]);
  return on && !(inpatient && settings.ipdMedicineTaxExempt);
}

const grossOf = (l: Pick<ISaleLine, "packMrpPaise" | "units" | "unitsPerPack">) => Math.round((l.packMrpPaise * l.units) / l.unitsPerPack);

/** MRP includes tax, so the tax is taken out of the line total. */
function priced(medicine: Pick<IMedicine, "_id" | "name" | "strength" | "hsn" | "schedule" | "taxRate">, batch: IBatch, units: number, discountPaise: number, chosen: boolean, taxed: boolean): ISaleLine {
  const { packMrpPaise, unitsPerPack } = batch;
  const totalPaise = grossOf({ packMrpPaise, units, unitsPerPack }) - discountPaise;
  const rate: TaxRate = taxed ? medicine.taxRate : 0;
  return {
    _id: new Types.ObjectId(),
    medicine: medicine._id,
    name: [medicine.name, medicine.strength].filter(Boolean).join(" "),
    hsn: medicine.hsn,
    schedule: medicine.schedule,
    batch: batch._id,
    chosen,
    batchNo: batch.batchNo,
    expiry: batch.expiry,
    units,
    returnedUnits: 0,
    packMrpPaise,
    unitsPerPack,
    taxRate: medicine.taxRate,
    discountPaise,
    totalPaise,
    taxPaise: rate ? totalPaise - Math.round((totalPaise * 100) / (100 + rate)) : 0,
  };
}

/** Picks batches, first expiry first out. One wanted line may become several. */
export async function allocate(org: Types.ObjectId, wanted: Wanted[], taxed: boolean): Promise<ISaleLine[]> {
  const batches = await Batch.find({ org, medicine: { $in: wanted.map((w) => w.medicine._id) }, qtyUnits: { $gt: 0 }, expiry: { $gte: today() } })
    .sort({ expiry: 1, receivedAt: 1, _id: 1 })
    .lean();
  const left = new Map(batches.map((b) => [String(b._id), b.qtyUnits]));
  // Lines with a chosen batch go first, so the automatic ones cannot use up that batch.
  const order = wanted.map((w, index) => ({ w, index })).sort((a, b) => Number(Boolean(b.w.batch)) - Number(Boolean(a.w.batch)));
  const result: ISaleLine[][] = wanted.map(() => []);
  for (const { w, index } of order) {
    const usable = batches.filter((b) => b.medicine.equals(w.medicine._id) && (!w.batch || b._id.equals(w.batch)));
    const available = sum(usable, (b) => left.get(String(b._id)) ?? 0);
    if (available < w.units) fail(409, `Only ${available} units of ${w.medicine.name} are left${w.batch ? " in this batch" : ""}.`);
    let units = w.units;
    let discount = w.discountPaise;
    for (const batch of usable) {
      const take = Math.min(units, left.get(String(batch._id)) ?? 0);
      if (!take) continue;
      const gross = grossOf({ packMrpPaise: batch.packMrpPaise, unitsPerPack: batch.unitsPerPack, units: take });
      const off = Math.min(discount, gross);
      result[index].push(priced(w.medicine, batch, take, off, Boolean(w.batch), taxed));
      left.set(String(batch._id), (left.get(String(batch._id)) ?? 0) - take);
      units -= take;
      discount -= off;
      if (!units) break;
    }
    if (discount > 0) fail(400, `The discount on ${w.medicine.name} is more than its price.`);
  }
  return result.flat();
}

/** An outpatient pays whole rupees; an inpatient's lines go on the running bill as they are. */
export function saleTotal(lines: ISaleLine[], inpatient: boolean) {
  const total = sum(lines, (l) => l.totalPaise);
  return inpatient ? total : Math.round(total / 100) * 100;
}

const lineRef = (line: Pick<ISaleLine, "_id">) => `sale:${line._id}`;

/** Returns what was taken and closes the sale. The key is released so the form can be sent again. */
export async function abandonSale(sale: ISale) {
  for (const line of sale.lines) await putBack(sale.org, line.batch, line.units, lineRef(line));
  await Sale.updateOne({ _id: sale._id, org: sale.org, state: "pending" }, { $set: { state: "failed" }, $unset: { requestKey: 1, busyUntil: 1 } });
}

/** Takes every line out of stock. A line that lost its batch to another counter is allocated again. */
async function takeStock(sale: ISale, taxed: boolean): Promise<ISale> {
  const { org } = sale;
  let current = sale;
  let misses = 0;
  try {
    for (let i = 0; i < current.lines.length; ) {
      const line = current.lines[i];
      if (await takeUnits(org, line.batch, line.units, lineRef(line))) {
        i++;
        continue;
      }
      misses++;
      const medicine = await Medicine.findOne({ _id: line.medicine, org }).lean();
      if (!medicine || misses > 5) return fail(409, `The stock of ${line.name} is changing. Try again.`);
      const again = await allocate(org, [{ medicine, units: line.units, batch: line.chosen ? line.batch : undefined, discountPaise: line.discountPaise }], taxed);
      const lines = current.lines.flatMap((l, at) => (at === i ? again : [l]));
      const totalPaise = saleTotal(lines, Boolean(sale.admission));
      // Saved before taking, so a crash can always be undone from the stored lines.
      await Sale.updateOne({ _id: sale._id, org, state: "pending" }, { lines, totalPaise });
      current = { ...current, lines, totalPaise };
    }
    return current;
  } catch (err) {
    if (err instanceof HttpError) await abandonSale(current);
    throw err;
  }
}

const chargeLines = (sale: ISale) =>
  addCharges(
    sale.lines.map((l) => ({
      org: sale.org,
      patient: sale.patient!,
      admission: sale.admission,
      sale: sale._id,
      name: l.name,
      hsn: l.hsn,
      batchNo: l.batchNo,
      expiry: l.expiry,
      quantity: l.units,
      unitPaise: Math.round(l.packMrpPaise / l.unitsPerPack),
      taxRate: l.taxRate,
      amounts: { taxPaise: l.taxPaise, totalPaise: l.totalPaise },
      source: "sale" as const,
      sourceId: l._id,
      by: sale.by,
    })),
  );

/** Makes the bill of a counter sale if it is missing. */
async function ensureBill(sale: ISale): Promise<ISale> {
  if (sale.admission || sale.bill) return sale;
  const bill = await pharmacyBill(sale, keyId(sale.org, `sale-bill:${sale._id}`));
  await Sale.updateOne({ _id: sale._id, org: sale.org }, { bill: bill._id });
  return { ...sale, bill: bill._id };
}

const BUSY_MS = 20_000;

/** Takes a saved sale to the end. Only one request works on a sale at a time; the others wait for it. */
export async function finishSale(saleId: Types.ObjectId, org: Types.ObjectId): Promise<ISale> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const sale = await Sale.findOne({ _id: saleId, org }).lean();
    if (!sale) return fail(404, "This record was not found.");
    if (sale.state === "failed") return fail(409, "This sale did not go through. Check the stock and try again.");
    if (sale.state === "posted") return ensureBill(sale);
    const mine = await Sale.findOneAndUpdate(
      { _id: saleId, org, state: "pending", $or: [{ busyUntil: { $exists: false } }, { busyUntil: { $lt: new Date() } }] },
      { busyUntil: new Date(Date.now() + BUSY_MS) },
      { new: true },
    ).lean();
    if (mine) return post(mine);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return fail(409, "This sale is still being saved. Try again in a moment.");
}

async function post(pending: ISale): Promise<ISale> {
  const { org, _id } = pending;
  const sale = await takeStock(pending, await saleTaxed(org, Boolean(pending.admission)));
  if (sale.admission) {
    try {
      await chargeLines(sale);
    } catch (err) {
      if (err instanceof HttpError) await abandonSale(sale);
      throw err;
    }
  }
  await recordMoves(
    sale.lines.map((l) => ({ org, medicine: l.medicine, batch: l.batch, batchNo: l.batchNo, kind: "sale" as const, units: -l.units, reference: sale.saleNo, by: sale.by, requestKey: lineRef(l) })),
  );
  await Sale.updateOne({ _id, org, state: "pending" }, { $set: { state: "posted" }, $unset: { busyUntil: 1 } });
  return ensureBill({ ...sale, state: "posted" });
}

/* ---------- Returns ---------- */

export async function returnSale(org: Types.ObjectId, saleId: Types.ObjectId, input: { lines: { line: Types.ObjectId; units: number; restock: boolean }[]; reason: string; requestKey: string; by: By }): Promise<ISale> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const sale = await Sale.findOne({ _id: saleId, org }).lean();
    if (!sale || sale.state === "failed") return fail(404, "This record was not found.");
    if (sale.state !== "posted") fail(409, "This sale is still being saved. Try again in a moment.");
    const done = sale.returns.find((r) => r.requestKey === input.requestKey);
    if (done) return finishReturn(sale, done);
    if (sale.admission) await openAdmission(org, sale.admission);

    const lines = sale.lines.map((l) => ({ ...l }));
    const returned = input.lines.map(({ line, units, restock }) => {
      const row = lines.find((l) => l._id.equals(line)) ?? fail(400, "Choose lines of this sale.");
      const before = row.returnedUnits;
      if (units > row.units - before) fail(409, `Only ${row.units - before} units of ${row.name} can be returned.`);
      row.returnedUnits = before + units;
      const part = (total: number) => portion(total, row.returnedUnits, row.units) - portion(total, before, row.units);
      return { line, units, restock, totalPaise: part(row.totalPaise), taxPaise: part(row.taxPaise) };
    });
    const entry: ISaleReturn = { _id: new Types.ObjectId(), requestKey: input.requestKey, lines: returned, reason: input.reason, by: input.by, at: new Date() };
    const saved = await Sale.findOneAndUpdate({ _id: saleId, org, state: "posted", returns: { $size: sale.returns.length } }, { $set: { lines }, $push: { returns: entry } }, { new: true }).lean();
    if (saved) return finishReturn(saved, entry);
  }
  return fail(409, "This was changed on another device. Reload to see the latest.");
}

/** Credits the money and puts units back. Every step counts once. */
async function finishReturn(saved: ISale, entry: ISaleReturn): Promise<ISale> {
  const sale = await ensureBill(saved);
  const { org } = sale;
  const rowOf = (id: Types.ObjectId) => sale.lines.find((l) => l._id.equals(id))!;
  if (sale.admission) {
    try {
      await addCharges(
        entry.lines.map((r) => {
          const row = rowOf(r.line);
          return {
            org,
            patient: sale.patient!,
            admission: sale.admission,
            sale: sale._id,
            name: `Return: ${row.name}`,
            hsn: row.hsn,
            batchNo: row.batchNo,
            expiry: row.expiry,
            quantity: -r.units,
            unitPaise: Math.round(row.packMrpPaise / row.unitsPerPack),
            taxRate: row.taxRate,
            amounts: { taxPaise: -r.taxPaise, totalPaise: -r.totalPaise },
            source: "return" as const,
            sourceId: `${entry._id}:${r.line}`,
            by: entry.by,
          };
        }),
      );
    } catch (err) {
      // The final bill closed first, so the return is taken back as if it never happened.
      if (err instanceof HttpError) {
        const $inc = Object.fromEntries(entry.lines.map((r, i) => [`lines.$[l${i}].returnedUnits`, -r.units]));
        await Sale.updateOne({ _id: sale._id, org, "returns._id": entry._id }, { $inc, $pull: { returns: { _id: entry._id } } }, { arrayFilters: entry.lines.map((r, i) => ({ [`l${i}._id`]: r.line })) });
      }
      throw err;
    }
  } else if (sale.bill) {
    await creditBill(org, sale.bill, { lines: entry.lines.map((r) => ({ line: r.line, qty: r.units })), reason: `Return on ${sale.saleNo}: ${entry.reason}`, requestKey: `return:${entry._id}`, by: entry.by });
  }
  const moves = [];
  for (const r of entry.lines) {
    if (!r.restock) continue;
    const row = rowOf(r.line);
    const ref = `return:${entry._id}:${r.line}`;
    const done = await Batch.updateOne({ _id: row.batch, org, expiry: { $gte: today() }, postedRefs: { $ne: ref } }, { $inc: { qtyUnits: r.units }, $push: remember(ref) });
    if (done.modifiedCount || (await Batch.exists({ _id: row.batch, org, postedRefs: ref })))
      moves.push({ org, medicine: row.medicine, batch: row.batch, batchNo: row.batchNo, kind: "return" as const, units: r.units, reference: sale.saleNo, reason: entry.reason, by: entry.by, requestKey: ref });
  }
  await recordMoves(moves);
  return sale;
}

/* ---------- View ---------- */

export async function saleViews(req: Request, sales: ISale[]) {
  const org = req.orgId;
  const [bands, bills] = await Promise.all([
    patientBands(req, sales.map((s) => s.patient)),
    Bill.find({ org, _id: { $in: sales.flatMap((s) => s.bill ?? []) } }).select("balancePaise paidPaise").lean(),
  ]);
  const states = new Map(bills.map((b) => [String(b._id), payState(b)]));
  return sales.map((s) => ({
    _id: s._id,
    saleNo: s.saleNo,
    patient: s.patient ? (bands.get(String(s.patient)) ?? null) : null,
    customerName: s.customerName,
    customerPhone: s.customerPhone,
    prescriberName: s.prescriberName,
    consultation: s.consultation ?? null,
    admission: s.admission ?? null,
    lines: s.lines.map((l) => ({
      _id: l._id,
      medicine: { _id: l.medicine, name: l.name },
      schedule: l.schedule,
      batchNo: l.batchNo,
      expiry: l.expiry,
      units: l.units,
      returnedUnits: l.returnedUnits,
      packMrpPaise: l.packMrpPaise,
      unitsPerPack: l.unitsPerPack,
      taxRate: l.taxRate,
      discountPaise: l.discountPaise,
      totalPaise: l.totalPaise,
    })),
    totalPaise: s.totalPaise,
    bill: s.bill ?? null,
    payState: s.bill ? (states.get(String(s.bill)) ?? null) : null,
    by: s.by,
    at: s.createdAt,
  }));
}
