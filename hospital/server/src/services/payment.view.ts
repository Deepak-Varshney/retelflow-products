import type { Types } from "mongoose";
import Admission from "../models/admission.model";
import Bill from "../models/bill.model";
import type { IPayment } from "../models/payment.model";

/** Payments in the shape the web reads, with bill and admission numbers filled in. */
export async function paymentViews(org: Types.ObjectId, payments: IPayment[]) {
  const [bills, admissions] = await Promise.all([
    Bill.find({ org, _id: { $in: payments.flatMap((p) => p.bill ?? []) } }).select("billNo").lean(),
    Admission.find({ org, _id: { $in: payments.flatMap((p) => p.admission ?? []) } }).select("ipdNo").lean(),
  ]);
  const billNo = new Map(bills.map((b) => [String(b._id), b.billNo]));
  const ipdNo = new Map(admissions.map((a) => [String(a._id), a.ipdNo]));
  return payments.map((p) => ({
    _id: p._id,
    receiptNo: p.receiptNo,
    kind: p.kind,
    status: p.status,
    mode: p.mode,
    amountPaise: p.amountPaise,
    reference: p.reference,
    reason: p.reason,
    bill: p.bill ? { _id: p.bill, billNo: billNo.get(String(p.bill)) ?? "" } : null,
    admission: p.admission ? { _id: p.admission, ipdNo: ipdNo.get(String(p.admission)) ?? "" } : null,
    patientName: p.patientName,
    by: p.by,
    at: p.at,
  }));
}
