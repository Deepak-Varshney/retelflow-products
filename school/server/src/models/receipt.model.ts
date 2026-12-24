import { Schema, model, type Types } from "mongoose";

export const PAYMENT_MODES = ["cash", "upi", "card", "cheque", "bank_transfer"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const RECEIPT_STATUSES = ["processing", "posted", "cancelled", "failed"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

export interface IAllocation {
  invoice: Types.ObjectId;
  principalPaise: number;
  lateFeePaise: number;
  /** The invoice's figures when this was worked out. It is applied only if they have not changed. */
  seen: { paidPaise: number; lateFeePaidPaise: number; lateFeeWaivedPaise: number };
}

export interface IReceipt {
  org: Types.ObjectId;
  number?: string;
  idempotencyKey: string;
  student: Types.ObjectId;
  amountPaise: number;
  mode: PaymentMode;
  reference: string;
  paidOn: string;
  allocations: IAllocation[];
  status: ReceiptStatus;
  balanceAfterPaise: number;
  collectedBy: Types.ObjectId;
  cancelReason: string;
  cancelledBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ref = Schema.Types.ObjectId;

const allocationSchema = new Schema(
  {
    invoice: { type: ref, ref: "Invoice", required: true },
    principalPaise: { type: Number, required: true },
    lateFeePaise: { type: Number, required: true },
    seen: { type: new Schema({ paidPaise: Number, lateFeePaidPaise: Number, lateFeeWaivedPaise: Number }, { _id: false }), required: true },
  },
  { _id: false },
);

const receiptSchema = new Schema<IReceipt>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    number: String,
    idempotencyKey: { type: String, required: true },
    student: { type: ref, ref: "Student", required: true },
    amountPaise: { type: Number, required: true },
    mode: { type: String, enum: PAYMENT_MODES, required: true },
    reference: { type: String, default: "" },
    paidOn: { type: String, required: true },
    allocations: { type: [allocationSchema], required: true },
    status: { type: String, enum: RECEIPT_STATUSES, default: "processing" },
    balanceAfterPaise: { type: Number, default: 0 },
    collectedBy: { type: ref, ref: "User", required: true },
    cancelReason: { type: String, default: "" },
    cancelledBy: { type: ref, ref: "User", default: null },
  },
  { timestamps: true },
);
receiptSchema.index({ org: 1, idempotencyKey: 1 }, { unique: true });
receiptSchema.index({ org: 1, number: 1 }, { unique: true, partialFilterExpression: { number: { $type: "string" } } });
// One UPI reference can stand behind one posted receipt only.
receiptSchema.index({ org: 1, reference: 1 }, { unique: true, partialFilterExpression: { mode: "upi", status: "posted" } });
receiptSchema.index({ org: 1, status: 1, paidOn: 1 });
receiptSchema.index({ org: 1, student: 1 });
receiptSchema.index({ status: 1, updatedAt: 1 });

export default model<IReceipt>("Receipt", receiptSchema);
