import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { INVOICE_KINDS, type InvoiceKind, type PaymentKind, type PaymentMethod, type TaxCode } from "../config/enums";
import { billToSchema, type BillTo } from "./folio.model";

export type Totals = {
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
};
/** `code` is kept for the tax report. */
export type InvoiceLine = {
  date: string;
  description: string;
  sac: string;
  code: TaxCode;
  qty: number;
  unitPaise: number;
  discountPaise: number;
  taxablePaise: number;
  rateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
};

export interface IInvoice {
  org: Types.ObjectId;
  number: string;
  kind: InvoiceKind;
  status: "issued" | "cancelled";
  /** True only on an invoice in force: it backs the one-invoice-per-folio index. */
  live?: boolean;
  date: string;
  folio: Types.ObjectId;
  guestName: string;
  roomNumber: string;
  gstin: string;
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
  against?: Types.ObjectId | null;
  againstNumber: string;
  issuedAt: Date;
  issuedBy?: Types.ObjectId | null;
  seller: { legalName: string; address: string; stateName: string; stateCode: string; gstin: string; phone: string; email: string };
  billTo: BillTo;
  placeOfSupply: string;
  stay: { checkIn: string; checkOut: string; reservationNumber: string } | null;
  lines: InvoiceLine[];
  taxSummary: { sac: string; rateBps: number; taxablePaise: number; cgstPaise: number; sgstPaise: number }[];
  totals: Totals;
  payments: { date: string; method: PaymentMethod; kind: PaymentKind; amountPaise: number; reference: string }[];
  amountInWords: string;
  reason: string;
  createdAt: Date;
  updatedAt: Date;
}
export type InvoiceDoc = HydratedDocument<IInvoice>;

const part = (fields: Record<string, unknown>) => new Schema(fields as never, { _id: false });

const invoiceSchema = new Schema<IInvoice>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    number: { type: String, required: true },
    kind: { type: String, enum: INVOICE_KINDS, required: true },
    status: { type: String, enum: ["issued", "cancelled"], default: "issued" },
    live: Boolean,
    date: { type: String, required: true },
    folio: { type: Schema.Types.ObjectId, ref: "Folio", required: true },
    guestName: { type: String, default: "" },
    roomNumber: { type: String, default: "" },
    gstin: { type: String, default: "" },
    taxablePaise: { type: Number, required: true },
    taxPaise: { type: Number, required: true },
    totalPaise: { type: Number, required: true },
    against: { type: Schema.Types.ObjectId, ref: "Invoice", default: null },
    againstNumber: { type: String, default: "" },
    issuedAt: { type: Date, required: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    seller: { type: part({ legalName: String, address: String, stateName: String, stateCode: String, gstin: String, phone: String, email: String }), required: true },
    billTo: { type: billToSchema, required: true },
    placeOfSupply: { type: String, default: "" },
    stay: { type: part({ checkIn: String, checkOut: String, reservationNumber: String }), default: null },
    lines: [
      part({
        date: String, description: String, sac: String, code: String, qty: Number, unitPaise: Number, discountPaise: Number,
        taxablePaise: Number, rateBps: Number, cgstPaise: Number, sgstPaise: Number, totalPaise: Number,
      }),
    ],
    taxSummary: [part({ sac: String, rateBps: Number, taxablePaise: Number, cgstPaise: Number, sgstPaise: Number })],
    totals: {
      type: part({
        grossPaise: Number, discountPaise: Number, taxablePaise: Number, cgstPaise: Number, sgstPaise: Number,
        roundOffPaise: Number, totalPaise: Number, paidPaise: Number, balancePaise: Number,
      }),
      required: true,
    },
    payments: [part({ date: String, method: String, kind: String, amountPaise: Number, reference: String })],
    amountInWords: { type: String, default: "" },
    reason: { type: String, default: "" },
  },
  { timestamps: true },
);
invoiceSchema.index({ org: 1, number: 1 }, { unique: true });
invoiceSchema.index({ org: 1, folio: 1 }, { unique: true, partialFilterExpression: { live: true } });
invoiceSchema.index({ org: 1, against: 1 }, { unique: true, partialFilterExpression: { against: { $type: "objectId" } } });
invoiceSchema.index({ org: 1, date: 1 });

export default model<IInvoice>("Invoice", invoiceSchema);
