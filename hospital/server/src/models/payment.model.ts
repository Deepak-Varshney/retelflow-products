import { Schema, model, type Types } from "mongoose";
import { PAYMENT_KINDS, PAYMENT_MODES, PAYMENT_STATUSES, type PaymentKind, type PaymentMode, type PaymentStatus } from "../config/lists";
import { amount, bySchema, refTo, type By } from "./parts";

export interface IPayment {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  receiptNo: string;
  kind: PaymentKind;
  status: PaymentStatus;
  mode: PaymentMode;
  amountPaise: number;
  reference: string;
  reason: string;
  patient?: Types.ObjectId;
  patientName: string;
  bill?: Types.ObjectId;
  admission?: Types.ObjectId;
  by: By;
  at: Date;
  requestKey: string;
  createdAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    org: refTo("Org", true),
    receiptNo: { type: String, required: true },
    kind: { type: String, enum: PAYMENT_KINDS, required: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: "pending" },
    mode: { type: String, enum: PAYMENT_MODES, required: true },
    amountPaise: amount({ required: true, min: 1 }),
    reference: { type: String, default: "" },
    reason: { type: String, default: "" },
    patient: refTo("Patient"),
    patientName: { type: String, default: "" },
    bill: refTo("Bill"),
    admission: refTo("Admission"),
    by: { type: bySchema, required: true },
    at: { type: Date, required: true },
    requestKey: { type: String, required: true },
  },
  { timestamps: true },
);
paymentSchema.index({ org: 1, receiptNo: 1 }, { unique: true });
paymentSchema.index({ org: 1, requestKey: 1 }, { unique: true });
paymentSchema.index({ org: 1, at: -1, status: 1 });
paymentSchema.index({ org: 1, bill: 1 });
paymentSchema.index({ org: 1, admission: 1 });

export default model<IPayment>("Payment", paymentSchema);
