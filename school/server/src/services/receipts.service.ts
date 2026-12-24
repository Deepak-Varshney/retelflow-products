import type { Types } from "mongoose";
import Invoice from "../models/invoice.model";
import PaymentClaim from "../models/paymentClaim.model";
import Receipt, { type IAllocation, type IReceipt, type PaymentMode } from "../models/receipt.model";
import { fail, HttpError } from "../utils/http";
import { alertFamilies } from "./families.service";
import { balances, lateFeeDue, rupees, type LateFeeRule, type LeanInvoice } from "./fees.service";
import { getInstitution } from "./institution.service";
import { documentNumber } from "./numbers.service";
import { studentRefs } from "./refs.service";

/*
 * MongoDB runs without transactions here, so a payment is a small state machine on the receipt:
 *   processing -> posted -> cancelled
 *   processing -> failed
 * - Each invoice remembers the receipts applied to it, so applying or undoing one twice does nothing.
 * - The status always moves first, in one atomic step, and money is undone only after it says failed or cancelled.
 *   A posted receipt is therefore always fully applied, whoever else was working on it.
 * - Anything left half done by a crash is finished by resuming the receipt or by settleStragglers.
 */

type Id = Types.ObjectId;
export type LeanReceipt = IReceipt & { _id: Id };

export interface Payment {
  org: Id;
  student: Id;
  amountPaise: number;
  mode: PaymentMode;
  reference: string;
  paidOn: string;
  /** Limits the payment to these invoices. */
  invoices?: Id[];
  idempotencyKey: string;
  collectedBy: Id;
}

const CHANGED = "This account changed while you were saving. Check the balance and try again.";
const REFERENCE_USED = "This UPI reference is already on another receipt.";
const RESUME_AFTER_MS = 2 * 60_000;

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Splits an amount over invoices, oldest due date first, late fee before principal on each. */
export function allocate(invoices: LeanInvoice[], amountPaise: number, rule: LateFeeRule, asOf: string): { allocations: IAllocation[]; duePaise: number } {
  let left = amountPaise;
  let duePaise = 0;
  const allocations: IAllocation[] = [];
  for (const invoice of [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || String(a._id).localeCompare(String(b._id)))) {
    const { paidPaise, lateFeePaidPaise, lateFeeWaivedPaise } = invoice;
    const late = lateFeeDue(invoice, rule, asOf);
    const principal = Math.max(0, invoice.netPaise - paidPaise);
    duePaise += late + principal;
    const lateFeePaise = Math.min(left, late);
    const principalPaise = Math.min(left - lateFeePaise, principal);
    left -= lateFeePaise + principalPaise;
    if (lateFeePaise + principalPaise > 0) allocations.push({ invoice: invoice._id, principalPaise, lateFeePaise, seen: { paidPaise, lateFeePaidPaise, lateFeeWaivedPaise } });
  }
  return { allocations, duePaise };
}

async function applyOne(receipt: LeanReceipt, a: IAllocation): Promise<boolean> {
  const { modifiedCount } = await Invoice.updateOne(
    { _id: a.invoice, org: receipt.org, state: "open", ...a.seen, receiptIds: { $ne: receipt._id } },
    { $inc: { paidPaise: a.principalPaise, lateFeePaidPaise: a.lateFeePaise }, $push: { receiptIds: receipt._id } },
  );
  return modifiedCount === 1 || Boolean(await Invoice.exists({ _id: a.invoice, org: receipt.org, receiptIds: receipt._id }));
}

/** Takes a receipt's money back off its invoices. Safe to repeat. Call only once the receipt says failed or cancelled. */
async function undo(receipt: LeanReceipt) {
  for (const a of receipt.allocations)
    await Invoice.updateOne(
      { _id: a.invoice, org: receipt.org, receiptIds: receipt._id },
      { $inc: { paidPaise: -a.principalPaise, lateFeePaidPaise: -a.lateFeePaise }, $pull: { receiptIds: receipt._id } },
    );
}

/** Gives up on a receipt. If someone else posted it first, that receipt stands and is returned. */
async function abandon(receipt: LeanReceipt, message: string): Promise<LeanReceipt> {
  // A claim always uses the same key, so a failed attempt has to give it back for the next try.
  const freed = receipt.idempotencyKey.startsWith("claim:") ? { idempotencyKey: `${receipt.idempotencyKey}:failed:${receipt._id}` } : {};
  await Receipt.updateOne({ _id: receipt._id, status: "processing" }, { status: "failed", ...freed });
  return settled(receipt, message);
}

/** The outcome of a receipt that is no longer processing. */
async function settled(receipt: LeanReceipt, message = CHANGED): Promise<LeanReceipt> {
  const now = await Receipt.findById(receipt._id).lean<LeanReceipt>();
  if (now?.status === "posted") return now;
  await undo(receipt);
  return fail(409, now?.status === "cancelled" ? "This receipt has been cancelled." : message);
}

/** Applies a processing receipt and posts it. Several callers may run this for the same receipt at once. */
async function finish(receipt: LeanReceipt): Promise<LeanReceipt> {
  for (const allocation of receipt.allocations) if (!(await applyOne(receipt, allocation))) return abandon(receipt, CHANGED);

  const [number, owed] = await Promise.all([documentNumber(receipt.org, "receipt", "RCP", 5), balances(receipt.org, [receipt.student])]);
  let posted: LeanReceipt | null;
  try {
    posted = await Receipt.findOneAndUpdate(
      { _id: receipt._id, status: "processing" },
      { status: "posted", number, balanceAfterPaise: owed.get(String(receipt.student))?.balancePaise ?? 0 },
      { new: true },
    ).lean<LeanReceipt>();
  } catch (err) {
    if (isDuplicate(err)) return abandon(receipt, receipt.mode === "upi" ? REFERENCE_USED : CHANGED);
    throw err;
  }
  if (!posted) return settled(receipt);

  const student = (await studentRefs(posted.org, [posted.student])).get(String(posted.student));
  alertFamilies(posted.org, [
    {
      student: posted.student,
      title: "Fee received",
      body: `${rupees(posted.amountPaise)} received for ${student?.name ?? "your child"}. Receipt ${number}. Balance ${rupees(posted.balanceAfterPaise)}.`,
      page: "fees",
      template: "fee_receipt",
    },
  ]);
  return posted;
}

/** The receipt already made with this key, finished if needed. Null when the key is new. */
async function repeated(payment: Payment): Promise<LeanReceipt | null> {
  const find = () => Receipt.findOne({ org: payment.org, idempotencyKey: payment.idempotencyKey }).lean<LeanReceipt>();
  let receipt = await find();
  if (!receipt) return null;
  if (String(receipt.student) !== String(payment.student) || receipt.amountPaise !== payment.amountPaise) fail(409, "This payment form was already used. Open a new one and try again.");
  // A double tap usually finds the first request still working. Let it finish before stepping in.
  for (let i = 0; i < 10 && receipt?.status === "processing" && Date.now() - receipt.createdAt.getTime() < 10_000; i++) {
    await pause(200);
    receipt = await find();
  }
  if (!receipt) return null;
  return receipt.status === "processing" ? finish(receipt) : receipt.status === "cancelled" ? receipt : settled(receipt);
}

/** Records a payment once, whatever the number of times it is sent. Dates and mode are checked by the caller. */
export async function collect(payment: Payment): Promise<LeanReceipt> {
  const { org, student, amountPaise, mode, reference, paidOn, idempotencyKey, collectedBy } = payment;
  // The key comes before every other check: a repeat of a saved payment must return it, not "more than the due".
  const earlier = await repeated(payment);
  if (earlier) return earlier;

  await settleStragglers({ org, student });
  if (mode === "upi" && (await Receipt.exists({ org, reference, mode: "upi", status: "posted" }))) return (await repeated(payment)) ?? fail(409, REFERENCE_USED);

  const [institution, invoices] = await Promise.all([
    getInstitution(org),
    Invoice.find({ org, student, state: "open", $expr: { $lt: ["$paidPaise", "$netPaise"] }, ...(payment.invoices?.length ? { _id: { $in: payment.invoices } } : {}) }).lean<LeanInvoice[]>(),
  ]);
  const { allocations, duePaise } = allocate(invoices, amountPaise, institution.lateFee, paidOn);
  if (amountPaise > duePaise) return (await repeated(payment)) ?? fail(400, duePaise ? `The amount is more than the ${rupees(duePaise)} due.` : "Nothing is due on this account.");

  let receipt: LeanReceipt;
  try {
    receipt = (await Receipt.create({ org, student, amountPaise, mode, reference, paidOn, idempotencyKey, collectedBy, allocations, status: "processing" })).toObject() as LeanReceipt;
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    return (await repeated(payment)) ?? fail(409, CHANGED);
  }
  return finish(receipt);
}

/** Cancels a posted receipt and puts the amount back on its invoices. Repeating it finishes an interrupted undo. */
export async function cancelReceipt(org: Id, id: Id, reason: string, cancelledBy: Id): Promise<{ receipt: LeanReceipt; changed: boolean }> {
  const cancelled = await Receipt.findOneAndUpdate({ _id: id, org, status: "posted" }, { status: "cancelled", cancelReason: reason, cancelledBy }, { new: true }).lean<LeanReceipt>();
  const receipt = cancelled ?? (await Receipt.findOne({ _id: id, org }).lean<LeanReceipt>());
  if (!receipt) return fail(404, "Not found.");
  if (receipt.status === "processing") fail(409, "This receipt is still being saved. Try again in a minute.");
  if (receipt.status === "failed") fail(409, "This payment was not saved, so there is nothing to cancel.");
  await undo(receipt);
  return { receipt, changed: Boolean(cancelled) };
}

/**
 * Finishes work a crash left behind: old processing receipts are resumed, and money still held by failed or
 * cancelled receipts is returned. Runs before each new payment for that student, and on a schedule for everyone.
 */
export async function settleStragglers({ org, student }: { org?: Id; student?: Id } = {}) {
  const scope = { ...(org && { org }), ...(student && { student }) };
  const stuck = await Receipt.find({ ...scope, status: "processing", updatedAt: { $lt: new Date(Date.now() - RESUME_AFTER_MS) } })
    .sort({ createdAt: 1 })
    .limit(50)
    .lean<LeanReceipt[]>();
  for (const receipt of stuck)
    await finish(receipt).catch((err) => {
      if (!(err instanceof HttpError)) throw err;
    });

  const recent = student ? {} : { updatedAt: { $gt: new Date(Date.now() - 7 * 86_400_000) } };
  const ended = await Receipt.find({ ...scope, ...recent, status: { $in: ["failed", "cancelled"] } }).lean<LeanReceipt[]>();
  if (!ended.length) return;
  const held = new Set((await Invoice.distinct("receiptIds", { receiptIds: { $in: ended.map((r) => r._id) } } as Record<string, unknown>)).map(String));
  for (const receipt of ended) if (held.has(String(receipt._id))) await undo(receipt);
}

/** A confirmed claim becomes a receipt under the key claim:<id>, so confirming twice can only make one. */
export async function confirmClaim(org: Id, id: Id, by: Id) {
  const claim = await PaymentClaim.findOneAndUpdate({ _id: id, org, status: { $in: ["submitted", "confirming"] } }, { status: "confirming" }, { new: true }).lean();
  if (!claim) return false;
  try {
    const receipt = await collect({ org, student: claim.student, amountPaise: claim.amountPaise, mode: "upi", reference: claim.utr, paidOn: claim.paidOn, idempotencyKey: `claim:${id}`, collectedBy: by });
    if (receipt.status !== "posted") fail(409, "The receipt for this payment was cancelled.");
    await PaymentClaim.updateOne({ _id: id, org }, { status: "confirmed", live: true, rejectReason: "", receipt: receipt._id });
    return true;
  } catch (err) {
    // A refusal the user can act on puts the claim back. After a crash it stays "confirming" and can be repeated.
    if (err instanceof HttpError) await PaymentClaim.updateOne({ _id: id, org, status: "confirming" }, { status: "submitted" });
    throw err;
  }
}

/** False when the claim is not waiting, or its money is already on a receipt. */
export async function rejectClaim(org: Id, id: Id, reason: string) {
  if (await Receipt.exists({ org, idempotencyKey: `claim:${id}`, status: { $in: ["processing", "posted"] } })) return false;
  const { modifiedCount } = await PaymentClaim.updateOne({ _id: id, org, status: "submitted" }, { status: "rejected", live: false, rejectReason: reason });
  return modifiedCount === 1;
}

