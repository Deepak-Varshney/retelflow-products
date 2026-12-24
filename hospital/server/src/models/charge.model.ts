import { Schema, model, type Types } from "mongoose";
import { CHARGE_KINDS, CHARGE_STATUSES, TAX_RATES, type ChargeKind, type ChargeStatus, type TaxRate } from "../config/lists";
import { amount, bySchema, refTo, uniqueWhenSet, type By } from "./parts";

export interface ICharge {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  patient: Types.ObjectId;
  admission?: Types.ObjectId;
  appointment?: Types.ObjectId;
  labOrder?: Types.ObjectId;
  sale?: Types.ObjectId;
  service?: Types.ObjectId;
  doctor?: Types.ObjectId;
  bill?: Types.ObjectId;
  kind: ChargeKind;
  name: string;
  hsn?: string;
  batchNo?: string;
  expiry?: string;
  qty: number;
  unitPaise: number;
  taxRate: TaxRate;
  taxPaise: number;
  /** Includes tax. Negative for returns. */
  totalPaise: number;
  date: string;
  status: ChargeStatus;
  cancelReason?: string;
  by?: By;
  /** What this charge was made from, for example "opd:<appointment>". One charge per source. */
  refKey?: string;
  requestKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const chargeSchema = new Schema<ICharge>(
  {
    org: refTo("Org", true),
    patient: refTo("Patient", true),
    admission: refTo("Admission"),
    appointment: refTo("Appointment"),
    labOrder: refTo("LabOrder"),
    sale: refTo("Sale"),
    service: refTo("Service"),
    doctor: refTo("Doctor"),
    bill: refTo("Bill"),
    kind: { type: String, enum: CHARGE_KINDS, required: true },
    name: { type: String, required: true },
    hsn: String,
    batchNo: String,
    expiry: String,
    qty: { type: Number, required: true },
    unitPaise: amount({ required: true }),
    taxRate: { type: Number, enum: TAX_RATES, default: 0 },
    taxPaise: amount(),
    totalPaise: amount({ required: true }),
    date: { type: String, required: true },
    status: { type: String, enum: CHARGE_STATUSES, default: "open" },
    cancelReason: String,
    by: bySchema,
    refKey: String,
    requestKey: String,
  },
  { timestamps: true },
);
chargeSchema.index({ org: 1, refKey: 1 }, uniqueWhenSet("refKey"));
chargeSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
chargeSchema.index({ org: 1, patient: 1, status: 1 });
chargeSchema.index({ org: 1, admission: 1, status: 1 });
chargeSchema.index({ org: 1, bill: 1 });
chargeSchema.index({ org: 1, status: 1, date: 1 });

export default model<ICharge>("Charge", chargeSchema);
