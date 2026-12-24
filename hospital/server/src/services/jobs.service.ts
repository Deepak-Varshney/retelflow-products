import cron from "node-cron";
import mongoose, { type Types } from "mongoose";
import Admission from "../models/admission.model";
import Bill from "../models/bill.model";
import Charge from "../models/charge.model";
import Org from "../models/org.model";
import Payment from "../models/payment.model";
import Purchase from "../models/purchase.model";
import Sale from "../models/sale.model";
import { finishCancel } from "./bill.service";
import { settlePayment } from "./payment.service";
import { finishSale } from "./sale.service";
import { postPurchase } from "./stock.service";

/** Only work that no request can still be doing. */
const STALE_MS = 10 * 60_000;

/** Finishes money and stock changes that stopped halfway because the server went down. */
async function recover(org: Types.ObjectId) {
  const stale = { $lt: new Date(Date.now() - STALE_MS) };
  const each = async <T extends { _id: Types.ObjectId }>(name: string, rows: T[], work: (row: T) => Promise<unknown>) => {
    for (const row of rows) await work(row).catch((err) => console.error(`[recover] ${name} ${row._id}:`, err instanceof Error ? err.message : err));
  };

  await each("payment", await Payment.find({ org, status: "pending", at: stale }).limit(100).lean(), settlePayment);
  await each("purchase", await Purchase.find({ org, posted: false, createdAt: stale }).limit(50).lean(), postPurchase);
  await each("sale", await Sale.find({ org, state: "pending", createdAt: stale }).limit(50).lean(), (sale) => finishSale(sale._id, org));
  await each("sale bill", await Sale.find({ org, state: "posted", createdAt: stale, admission: { $exists: false }, bill: { $exists: false } }).limit(50).lean(), (sale) => finishSale(sale._id, org));
  await each("cancelled bill", await Bill.find({ org, status: "cancelled", finalKey: { $exists: true }, updatedAt: stale }).limit(50).lean(), finishCancel);

  // A final bill that was started but never made: the running bill opens again.
  const started = await Admission.find({ org, finalBill: { $exists: true }, status: "discharge_ready", updatedAt: stale }).select("finalBill").lean();
  const made = new Set((await Bill.distinct("_id", { org, _id: { $in: started.map((a) => a.finalBill) } })).map(String));
  await each("final bill", started.filter((a) => !made.has(String(a.finalBill))), async ({ _id, finalBill }) => {
    const claimed = { org, admission: _id, bill: finalBill, status: "billed" };
    await Charge.updateMany({ ...claimed, kind: "bed" }, { $set: { status: "cancelled", cancelReason: "Final bill not made" }, $unset: { refKey: 1 } });
    await Charge.updateMany(claimed, { $set: { status: "open" }, $unset: { bill: 1 } });
    await Admission.updateOne({ _id, org, finalBill }, { $unset: { finalBill: 1 } });
  });

  // Counter charges claimed for a bill that was never saved.
  const recent = { $lt: stale.$lt, $gt: new Date(Date.now() - 3 * 86_400_000) };
  const claimedBills = await Charge.distinct("bill", { org, status: "billed", admission: { $exists: false }, updatedAt: recent });
  if (claimedBills.length) {
    const saved = new Set((await Bill.distinct("_id", { org, _id: { $in: claimedBills } })).map(String));
    const lost = claimedBills.filter((id) => !saved.has(String(id)));
    if (lost.length) await Charge.updateMany({ org, bill: { $in: lost }, status: "billed" }, { $set: { status: "open" }, $unset: { bill: 1 } });
  }
}

let running = false;

async function recoverAll() {
  if (running || mongoose.connection.readyState !== 1) return;
  running = true;
  try {
    for (const { _id } of await Org.find({ status: "active" }).select("_id").lean()) await recover(_id);
  } catch (err) {
    console.error("[recover] failed:", err);
  } finally {
    running = false;
  }
}

/** Scheduled jobs, on Asia/Kolkata time. */
export function startJobs() {
  cron.schedule("*/10 * * * *", recoverAll, { timezone: "Asia/Kolkata" });
}
