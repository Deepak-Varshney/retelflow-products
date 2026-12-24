import { Schema, model, type Types } from "mongoose";

export const CLAIM_STATUSES = ["submitted", "confirming", "confirmed", "rejected"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface IPaymentClaim {
  org: Types.ObjectId;
  student: Types.ObjectId;
  amountPaise: number;
  utr: string;
  paidOn: string;
  status: ClaimStatus;
  /** False once rejected, which frees the UTR for a corrected claim. */
  live: boolean;
  submittedBy: Types.ObjectId;
  rejectReason: string;
  receipt: Types.ObjectId | null;
  createdAt: Date;
}

const ref = Schema.Types.ObjectId;

const paymentClaimSchema = new Schema<IPaymentClaim>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    student: { type: ref, ref: "Student", required: true },
    amountPaise: { type: Number, required: true },
    utr: { type: String, required: true },
    paidOn: { type: String, required: true },
    status: { type: String, enum: CLAIM_STATUSES, default: "submitted" },
    live: { type: Boolean, default: true },
    submittedBy: { type: ref, ref: "User", required: true },
    rejectReason: { type: String, default: "" },
    receipt: { type: ref, ref: "Receipt", default: null },
  },
  { timestamps: true },
);
paymentClaimSchema.index({ org: 1, utr: 1 }, { unique: true, partialFilterExpression: { live: true } });
paymentClaimSchema.index({ org: 1, status: 1, createdAt: -1 });
paymentClaimSchema.index({ org: 1, student: 1 });

export default model<IPaymentClaim>("PaymentClaim", paymentClaimSchema);
