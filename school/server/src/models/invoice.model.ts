import { Schema, model, type Types } from "mongoose";

/** What a client sees. Worked out from state, dates and amounts, never stored. */
export const INVOICE_STATUSES = ["due", "partial", "paid", "overdue", "cancelled"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export interface IInvoice {
  org: Types.ObjectId;
  number: string;
  student: Types.ObjectId;
  year: Types.ObjectId;
  section: Types.ObjectId;
  structure: Types.ObjectId | null;
  installmentKey: string;
  title: string;
  dueDate: string;
  lines: { head: Types.ObjectId | null; name: string; amountPaise: number; concessionPaise: number }[];
  grossPaise: number;
  concessionPaise: number;
  netPaise: number;
  paidPaise: number;
  lateFeePaidPaise: number;
  lateFeeWaivedPaise: number;
  /** Receipts whose allocation is applied here. Applying and undoing check this, so neither can happen twice. */
  receiptIds: Types.ObjectId[];
  state: "open" | "cancelled";
}

const ref = Schema.Types.ObjectId;

const invoiceSchema = new Schema<IInvoice>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    number: { type: String, required: true },
    student: { type: ref, ref: "Student", required: true },
    year: { type: ref, ref: "AcademicYear", required: true },
    section: { type: ref, ref: "Section", required: true },
    structure: { type: ref, ref: "FeeStructure", default: null },
    installmentKey: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    dueDate: { type: String, required: true },
    lines: [
      new Schema(
        { head: { type: ref, ref: "FeeHead", default: null }, name: { type: String, required: true }, amountPaise: { type: Number, required: true }, concessionPaise: { type: Number, default: 0 } },
        { _id: false },
      ),
    ],
    grossPaise: { type: Number, required: true },
    concessionPaise: { type: Number, default: 0 },
    netPaise: { type: Number, required: true },
    paidPaise: { type: Number, default: 0 },
    lateFeePaidPaise: { type: Number, default: 0 },
    lateFeeWaivedPaise: { type: Number, default: 0 },
    receiptIds: { type: [{ type: ref, ref: "Receipt" }], default: [] },
    state: { type: String, enum: ["open", "cancelled"], default: "open" },
  },
  { timestamps: true },
);
invoiceSchema.index({ org: 1, number: 1 }, { unique: true });
invoiceSchema.index({ org: 1, student: 1, installmentKey: 1 }, { unique: true, partialFilterExpression: { state: "open" } });
invoiceSchema.index({ org: 1, state: 1, dueDate: 1 });
invoiceSchema.index({ receiptIds: 1 });

export default model<IInvoice>("Invoice", invoiceSchema);
