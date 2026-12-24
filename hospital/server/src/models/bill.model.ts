import { Schema, model, type Types } from "mongoose";
import { BILL_KINDS, BILL_STATUSES, CHARGE_KINDS, TAX_RATES, type BillKind, type BillStatus, type ChargeKind, type TaxRate } from "../config/lists";
import { amount, bySchema, refTo, uniqueWhenSet, type By } from "./parts";

export interface IBillLine {
  _id: Types.ObjectId;
  charge?: Types.ObjectId;
  kind: ChargeKind;
  name: string;
  hsn: string;
  batchNo: string;
  expiry: string;
  qty: number;
  creditedQty: number;
  unitPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxRate: TaxRate;
  taxPaise: number;
  totalPaise: number;
  creditedTaxablePaise: number;
  creditedTaxPaise: number;
}

export interface IBillCredit {
  _id: Types.ObjectId;
  creditNo: string;
  requestKey: string;
  amountPaise: number;
  reason: string;
  by: By;
  at: Date;
}

export interface IBill {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  billNo: string;
  kind: BillKind;
  patient?: Types.ObjectId;
  customerName: string;
  admission?: Types.ObjectId;
  appointment?: Types.ObjectId;
  doctor?: Types.ObjectId;
  sale?: Types.ObjectId;
  date: string;
  lines: IBillLine[];
  subtotalPaise: number;
  discountPaise: number;
  discountReason: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  creditedPaise: number;
  depositAppliedPaise: number;
  /** Includes the applied deposit. */
  paidPaise: number;
  refundedPaise: number;
  /** total - credited - (paid - refunded). Changed in the same update as its parts. */
  balancePaise: number;
  credits: IBillCredit[];
  status: BillStatus;
  cancelReason: string;
  finalKey?: string;
  postedPayments: Types.ObjectId[];
  /** Set when a cancelled final bill hands its deposit back, so that happens once. */
  depositReturn?: { _id: Types.ObjectId; amountPaise: number };
  requestKey?: string;
  by: By;
  createdAt: Date;
}

const lineSchema = new Schema<IBillLine>({
  charge: refTo("Charge"),
  kind: { type: String, enum: CHARGE_KINDS, required: true },
  name: { type: String, required: true },
  hsn: { type: String, default: "" },
  batchNo: { type: String, default: "" },
  expiry: { type: String, default: "" },
  qty: { type: Number, required: true },
  creditedQty: { type: Number, default: 0 },
  unitPaise: amount({ required: true }),
  discountPaise: amount(),
  taxablePaise: amount({ required: true }),
  taxRate: { type: Number, enum: TAX_RATES, default: 0 },
  taxPaise: amount(),
  totalPaise: amount({ required: true }),
  creditedTaxablePaise: amount(),
  creditedTaxPaise: amount(),
});

const creditSchema = new Schema<IBillCredit>({
  creditNo: { type: String, required: true },
  requestKey: { type: String, required: true },
  amountPaise: amount({ required: true }),
  reason: { type: String, required: true },
  by: { type: bySchema, required: true },
  at: { type: Date, required: true },
});

const billSchema = new Schema<IBill>(
  {
    org: refTo("Org", true),
    billNo: { type: String, required: true },
    kind: { type: String, enum: BILL_KINDS, required: true },
    patient: refTo("Patient"),
    customerName: { type: String, default: "" },
    admission: refTo("Admission"),
    appointment: refTo("Appointment"),
    doctor: refTo("Doctor"),
    sale: refTo("Sale"),
    date: { type: String, required: true },
    lines: [lineSchema],
    subtotalPaise: amount(),
    discountPaise: amount(),
    discountReason: { type: String, default: "" },
    taxablePaise: amount(),
    cgstPaise: amount(),
    sgstPaise: amount(),
    roundOffPaise: amount(),
    totalPaise: amount({ required: true }),
    creditedPaise: amount(),
    depositAppliedPaise: amount(),
    paidPaise: amount(),
    refundedPaise: amount(),
    balancePaise: amount({ required: true }),
    credits: [creditSchema],
    status: { type: String, enum: BILL_STATUSES, default: "issued" },
    cancelReason: { type: String, default: "" },
    finalKey: String,
    postedPayments: [Schema.Types.ObjectId],
    depositReturn: { type: new Schema({ _id: Schema.Types.ObjectId, amountPaise: Number }), default: undefined },
    requestKey: String,
    by: { type: bySchema, required: true },
  },
  { timestamps: true },
);
billSchema.index({ org: 1, billNo: 1 }, { unique: true });
billSchema.index({ org: 1, finalKey: 1 }, uniqueWhenSet("finalKey"));
billSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
billSchema.index({ org: 1, date: 1 });
billSchema.index({ org: 1, patient: 1, createdAt: -1 });
billSchema.index({ org: 1, balancePaise: 1 });

export default model<IBill>("Bill", billSchema);
