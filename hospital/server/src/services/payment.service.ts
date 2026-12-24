import type { Request } from "express";
import type { Types } from "mongoose";
import { PAYMENT_MODES, type PaymentKind, type PaymentMode } from "../config/lists";
import { can } from "../middleware/auth";
import Admission from "../models/admission.model";
import Bill, { type IBill } from "../models/bill.model";
import type { By } from "../models/parts";
import Payment, { type IPayment } from "../models/payment.model";
import { fail, oneOf, paise, text } from "../utils/http";
import { asObject, isDuplicate } from "../utils/input";
import { documentNo, rupees } from "../utils/money";

export type PaymentInput = { mode: PaymentMode; amountPaise: number; reference: string };

type NewPayment = PaymentInput & {
  org: Types.ObjectId;
  kind: PaymentKind;
  reason?: string;
  bill?: Types.ObjectId;
  admission?: Types.ObjectId;
  patient?: Types.ObjectId;
  patientName: string;
  requestKey: string;
  by: By;
};

export function readPayment(value: unknown): PaymentInput {
  const body = asObject(value);
  return { mode: oneOf(body.mode, PAYMENT_MODES, "Payment mode"), amountPaise: paise(body.amountPaise, "Amount", { min: 1 }), reference: text(body.reference, 80) };
}

/** Moves the money figure on the bill or admission once. The payment id in `postedPayments` proves it was done. */
async function apply(payment: IPayment): Promise<boolean> {
  const { org, _id, amountPaise: amount, kind } = payment;
  const once = { org, postedPayments: { $ne: _id } };
  const push = { $push: { postedPayments: _id } };
  if (payment.bill) {
    const done =
      kind === "refund"
        ? await Bill.updateOne({ ...once, _id: payment.bill, balancePaise: { $lte: -amount } }, { $inc: { refundedPaise: amount, balancePaise: amount }, ...push })
        : await Bill.updateOne({ ...once, _id: payment.bill, status: "issued", balancePaise: { $gte: amount } }, { $inc: { paidPaise: amount, balancePaise: -amount }, ...push });
    return done.modifiedCount > 0 || Boolean(await Bill.exists({ _id: payment.bill, org, postedPayments: _id }));
  }
  const done =
    kind === "refund"
      ? await Admission.updateOne({ ...once, _id: payment.admission, depositPaise: { $gte: amount } }, { $inc: { depositPaise: -amount }, ...push })
      : await Admission.updateOne({ ...once, _id: payment.admission, status: { $ne: "discharged" }, finalBill: { $exists: false } }, { $inc: { depositPaise: amount }, ...push });
  return done.modifiedCount > 0 || Boolean(await Admission.exists({ _id: payment.admission, org, postedPayments: _id }));
}

/** Finishes a pending payment one way or the other. Safe to call again. */
export async function settlePayment(payment: IPayment): Promise<IPayment> {
  const { org, _id } = payment;
  if (await apply(payment)) {
    await Payment.updateOne({ _id, org }, { status: "posted" });
    return { ...payment, status: "posted" };
  }
  // The key is released so the person can correct the amount and send the same form again.
  await Payment.updateOne({ _id, org, status: "pending" }, { status: "failed", requestKey: `${payment.requestKey}:failed:${_id}` });
  return { ...payment, status: "failed" };
}

async function refusal({ org, kind, bill, admission }: IPayment): Promise<never> {
  if (kind === "deposit") return fail(409, "The final bill is already made. Take the payment on the bill.");
  if (kind === "payment") return fail(409, "The amount is more than the balance.");
  const left = bill ? -((await Bill.findOne({ _id: bill, org }).select("balancePaise").lean())?.balancePaise ?? 0) : ((await Admission.findOne({ _id: admission, org }).select("depositPaise").lean())?.depositPaise ?? 0);
  return fail(409, `Only ${rupees(Math.max(left, 0))} can be refunded.`);
}

/** Records money in or out. The same request key gives the same payment. */
export async function recordPayment(input: NewPayment): Promise<IPayment> {
  const { org, requestKey } = input;
  const find = () => Payment.findOne({ org, requestKey }).lean();
  let payment: IPayment | null = await find();
  if (!payment) {
    try {
      payment = (await Payment.create({ ...input, status: "pending", at: new Date(), receiptNo: await documentNo(org, "receipt", "R") })).toObject();
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      payment = (await find()) ?? fail(409, "This payment was just tried from another device. Refresh and check the balance.");
    }
  }
  if (payment.status === "pending") payment = await settlePayment(payment);
  if (payment.status === "failed") return refusal(payment);
  return payment;
}

/** Reads the optional `payment` of a bill or sale before anything is saved. */
export function readInlinePayment(req: Request): PaymentInput | null {
  if (!req.body.payment) return null;
  const payment = readPayment(req.body.payment);
  if (!can(req.user, "payments", "create")) fail(403, "You do not have access to take payments.");
  return payment;
}

/** Takes the payment that came with a bill or sale. When it is refused, the bill stays unpaid. */
export async function payWithBill(bill: IBill, payment: PaymentInput | null, parentKey: string, by: By) {
  if (!payment) return;
  // A counter that added up the lines before rounding still settles the bill in full.
  const amountPaise = payment.amountPaise === bill.totalPaise - bill.roundOffPaise ? bill.totalPaise : payment.amountPaise;
  if (amountPaise < 1) return;
  try {
    await recordPayment({ ...payment, amountPaise, org: bill.org, kind: "payment", bill: bill._id, patient: bill.patient, patientName: bill.customerName, requestKey: `${parentKey}:pay`, by });
  } catch (err) {
    console.error(`[billing] payment with bill ${bill.billNo} was not saved:`, err instanceof Error ? err.message : err);
  }
}
