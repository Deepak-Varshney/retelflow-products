import type { Request } from "express";
import type { FilterQuery, PipelineStage, Types } from "mongoose";
import type { StockFilter } from "../config/lists";
import Batch, { type IBatch } from "../models/batch.model";
import Medicine, { type IMedicine } from "../models/medicine.model";
import type { By } from "../models/parts";
import Purchase, { type IPurchase } from "../models/purchase.model";
import StockMove, { type IStockMove } from "../models/stockMove.model";
import { fail } from "../utils/http";
import { isDuplicate } from "../utils/input";
import { addDays, today } from "../utils/time";

/* ---------- Figures ---------- */

export type Stock = { units: number; nearestExpiry: string | null };
const NONE: Stock = { units: 0, nearestExpiry: null };

/** Units that can be sold, from batches that have not expired. */
export async function stockOf(org: Types.ObjectId, medicines?: Types.ObjectId[]): Promise<Map<string, Stock>> {
  const rows = await Batch.aggregate<{ _id: Types.ObjectId; units: number; nearestExpiry: string }>([
    { $match: { org, qtyUnits: { $gt: 0 }, expiry: { $gte: today() }, ...(medicines ? { medicine: { $in: medicines } } : {}) } },
    { $group: { _id: "$medicine", units: { $sum: "$qtyUnits" }, nearestExpiry: { $min: "$expiry" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { units: r.units, nearestExpiry: r.nearestExpiry }]));
}

export function medicineView(m: IMedicine, stock: Stock = NONE) {
  return {
    _id: m._id,
    name: m.name,
    generic: m.generic,
    strength: m.strength,
    form: m.form,
    manufacturer: m.manufacturer,
    hsn: m.hsn,
    schedule: m.schedule,
    taxRate: m.taxRate,
    unit: m.unit,
    unitsPerPack: m.unitsPerPack,
    reorderUnits: m.reorderUnits,
    rack: m.rack,
    allergyGroups: m.allergyGroups,
    active: m.active,
    stockUnits: stock.units,
    nearestExpiry: stock.nearestExpiry,
  };
}

export async function medicineViews(org: Types.ObjectId, medicines: IMedicine[]) {
  const stock = await stockOf(org, medicines.map((m) => m._id));
  return medicines.map((m) => medicineView(m, stock.get(String(m._id))));
}

export const batchView = (b: IBatch) => ({
  _id: b._id,
  medicine: b.medicine,
  batchNo: b.batchNo,
  expiry: b.expiry,
  qtyUnits: b.qtyUnits,
  packMrpPaise: b.packMrpPaise,
  packCostPaise: b.packCostPaise,
  unitsPerPack: b.unitsPerPack,
  receivedAt: b.receivedAt,
});

export const expiringRange = (alertDays: number) => ({ $gte: today(), $lte: addDays(today(), alertDays) });

/** Limits a medicine list to one stock filter. */
export async function stockFilter(org: Types.ObjectId, filter: StockFilter, alertDays: number): Promise<FilterQuery<IMedicine>> {
  if (filter === "all") return {};
  if (filter === "expiring" || filter === "expired") {
    const expiry = filter === "expired" ? { $lt: today() } : expiringRange(alertDays);
    return { _id: { $in: await Batch.distinct("medicine", { org, qtyUnits: { $gt: 0 }, expiry }) } };
  }
  const [stock, medicines] = await Promise.all([stockOf(org), Medicine.find({ org }).select("reorderUnits").lean()]);
  const units = (id: Types.ObjectId) => stock.get(String(id))?.units ?? 0;
  const matches = medicines.filter((m) => (filter === "out" ? units(m._id) === 0 : m.reorderUnits > 0 && units(m._id) <= m.reorderUnits));
  return { _id: { $in: matches.map((m) => m._id) } };
}

/** Active medicines at or under their reorder level, emptiest first. */
export async function lowStock(org: Types.ObjectId, limit: number) {
  const low = await stockFilter(org, "low", 0);
  const medicines = await Medicine.find({ org, active: true, ...low }).sort({ name: 1 }).limit(500).lean();
  return (await medicineViews(org, medicines)).sort((a, b) => a.stockUnits / (a.reorderUnits || 1) - b.stockUnits / (b.reorderUnits || 1)).slice(0, limit);
}

/** Batches with stock left and an expiry in the range, with the medicine's name. */
export async function batchesByExpiry(org: Types.ObjectId, expiry: Record<string, string>, limit: number) {
  const pipeline: PipelineStage[] = [
    { $match: { org, qtyUnits: { $gt: 0 }, expiry } },
    { $sort: { expiry: 1, _id: 1 } },
    { $limit: limit },
    { $lookup: { from: Medicine.collection.name, localField: "medicine", foreignField: "_id", as: "info" } },
  ];
  const rows = await Batch.aggregate<IBatch & { info: IMedicine[] }>(pipeline);
  return rows.map((b) => ({ ...batchView(b), medicineName: [b.info[0]?.name, b.info[0]?.strength].filter(Boolean).join(" ") }));
}

/* ---------- Changes ---------- */

type Move = Pick<IStockMove, "org" | "medicine" | "batch" | "batchNo" | "kind" | "units" | "reference" | "by"> & { reason?: string; requestKey: string };

/** Writes stock history. The key on each row stops a repeat from adding it twice. */
export async function recordMoves(moves: Move[]) {
  if (!moves.length) return;
  await StockMove.insertMany(moves, { ordered: false }).catch((err) => {
    if (!isDuplicate(err)) throw err;
  });
}

export const remember = (ref: string) => ({ postedRefs: { $each: [ref], $slice: -500 } });

/** Takes units out of one batch. True when they are out, now or from an earlier try with the same ref. */
export async function takeUnits(org: Types.ObjectId, batch: Types.ObjectId, units: number, ref: string): Promise<boolean> {
  const done = await Batch.updateOne({ _id: batch, org, qtyUnits: { $gte: units }, postedRefs: { $ne: ref } }, { $inc: { qtyUnits: -units }, $push: remember(ref) });
  return done.modifiedCount > 0 || Boolean(await Batch.exists({ _id: batch, org, postedRefs: ref }));
}

/** Undoes `takeUnits` for a sale that did not go through. */
export const putBack = (org: Types.ObjectId, batch: Types.ObjectId, units: number, ref: string) =>
  Batch.updateOne({ _id: batch, org, postedRefs: ref }, { $inc: { qtyUnits: units }, $pull: { postedRefs: ref } });

/** Adds a supplier invoice to the stock. Every line counts once, so this can be called again after a crash. */
export async function postPurchase(purchase: IPurchase) {
  const { org } = purchase;
  const batches = new Map<string, IBatch>();
  for (const line of purchase.lines) {
    const ref = `purchase:${line._id}`;
    const key = { org, medicine: line.medicine, batchNo: line.batchNo, expiry: line.expiry, packMrpPaise: line.packMrpPaise };
    const add = () =>
      Batch.updateOne(
        { ...key, postedRefs: { $ne: ref } },
        { $inc: { qtyUnits: (line.packs + line.freePacks) * line.unitsPerPack }, $push: remember(ref), $setOnInsert: { packCostPaise: line.packCostPaise, unitsPerPack: line.unitsPerPack, receivedAt: new Date() } },
        { upsert: true, setDefaultsOnInsert: false },
      );
    for (let attempt = 0; ; attempt++) {
      try {
        await add();
        break;
      } catch (err) {
        if (!isDuplicate(err)) throw err;
        // Either this line is already in, or another invoice created the same batch a moment ago.
        if (await Batch.exists({ ...key, postedRefs: ref })) break;
        if (attempt === 4) throw err;
      }
    }
    const batch = await Batch.findOne(key).lean();
    if (batch) batches.set(ref, batch);
  }
  await recordMoves(
    purchase.lines.flatMap((line) => {
      const ref = `purchase:${line._id}`;
      const batch = batches.get(ref);
      return batch
        ? [{ org, medicine: line.medicine, batch: batch._id, batchNo: line.batchNo, kind: "purchase" as const, units: (line.packs + line.freePacks) * line.unitsPerPack, reference: purchase.purchaseNo, by: purchase.by, requestKey: ref }]
        : [];
    }),
  );
  await Purchase.updateOne({ _id: purchase._id, org }, { posted: true });
}

/** Corrects the count of one batch. */
export async function adjustBatch(req: Request, batchId: Types.ObjectId, input: { units: number; kind: "adjust" | "expired"; reason: string; requestKey: string; by: By }) {
  const org = req.orgId;
  const batch = await Batch.findOne({ _id: batchId, org }).lean();
  if (!batch) return fail(404, "This record was not found.");
  const ref = `adjust:${input.requestKey}`;
  if (!batch.postedRefs.includes(ref) && !(await StockMove.exists({ org, requestKey: ref }))) {
    if (input.kind === "expired" && batch.expiry >= today()) fail(400, "This batch has not expired yet.");
    const done = await Batch.updateOne({ _id: batchId, org, qtyUnits: { $gte: -input.units }, postedRefs: { $ne: ref } }, { $inc: { qtyUnits: input.units }, $push: remember(ref) });
    if (!done.modifiedCount && !(await Batch.exists({ _id: batchId, org, postedRefs: ref }))) fail(409, `Only ${batch.qtyUnits} units are left in this batch.`);
  }
  await recordMoves([{ org, medicine: batch.medicine, batch: batchId, batchNo: batch.batchNo, kind: input.kind, units: input.units, reference: "", reason: input.reason, by: input.by, requestKey: ref }]);
  return (await Batch.findOne({ _id: batchId, org }).lean()) ?? batch;
}
