import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { PAYMENT_KINDS, PAYMENT_METHODS, type PaymentKind, type PaymentMethod } from "../config/enums";

export interface IPayment {
  org: Types.ObjectId;
  number: string;
  clientKey: string;
  folio: Types.ObjectId;
  reservation: Types.ObjectId;
  stay?: Types.ObjectId | null;
  kind: PaymentKind;
  method: PaymentMethod;
  amountPaise: number;
  reference: string;
  dueFrom: string;
  clearedAt?: Date | null;
  /** Business date of clearing: collections count a pay-later amount on this day. */
  clearedDate?: string | null;
  clearedMethod?: Exclude<PaymentMethod, "credit"> | null;
  clearedReference: string;
  clearedBy?: Types.ObjectId | null;
  businessDate: string;
  status: "recorded" | "void";
  voidReason: string;
  voidedBy?: Types.ObjectId | null;
  voidedAt?: Date | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}
export type PaymentDoc = HydratedDocument<IPayment>;

const paymentSchema = new Schema<IPayment>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    number: { type: String, required: true },
    clientKey: { type: String, required: true },
    folio: { type: Schema.Types.ObjectId, ref: "Folio", required: true },
    reservation: { type: Schema.Types.ObjectId, ref: "Reservation", required: true },
    stay: { type: Schema.Types.ObjectId, ref: "Stay", default: null },
    kind: { type: String, enum: PAYMENT_KINDS, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amountPaise: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: "Amount is not valid" } },
    reference: { type: String, default: "" },
    dueFrom: { type: String, default: "" },
    clearedAt: { type: Date, default: null },
    clearedDate: { type: String, default: null },
    clearedMethod: { type: String, enum: [...PAYMENT_METHODS.filter((m) => m !== "credit"), null], default: null },
    clearedReference: { type: String, default: "" },
    clearedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    businessDate: { type: String, required: true },
    status: { type: String, enum: ["recorded", "void"], default: "recorded" },
    voidReason: { type: String, default: "" },
    voidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    voidedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
paymentSchema.index({ org: 1, clientKey: 1 }, { unique: true });
paymentSchema.index({ org: 1, number: 1 }, { unique: true });
paymentSchema.index({ org: 1, folio: 1 });
paymentSchema.index({ org: 1, businessDate: 1, method: 1 });
paymentSchema.index({ org: 1, method: 1, clearedAt: 1 });
paymentSchema.index({ org: 1, clearedDate: 1 });

export default model<IPayment>("Payment", paymentSchema);
