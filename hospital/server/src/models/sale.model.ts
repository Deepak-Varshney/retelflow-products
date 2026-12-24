import { Schema, model, type Types } from "mongoose";
import { DRUG_SCHEDULES, TAX_RATES, type DrugSchedule, type TaxRate } from "../config/lists";
import { amount, bySchema, refTo, uniqueWhenSet, type By } from "./parts";

export interface ISaleLine {
  _id: Types.ObjectId;
  medicine: Types.ObjectId;
  name: string;
  hsn: string;
  schedule: DrugSchedule;
  batch: Types.ObjectId;
  /** The pharmacist picked this batch, so another one is never used instead. */
  chosen: boolean;
  batchNo: string;
  expiry: string;
  units: number;
  returnedUnits: number;
  packMrpPaise: number;
  unitsPerPack: number;
  taxRate: TaxRate;
  discountPaise: number;
  /** Tax included, after discount. */
  totalPaise: number;
  taxPaise: number;
}

export interface ISaleReturn {
  _id: Types.ObjectId;
  requestKey: string;
  lines: { line: Types.ObjectId; units: number; restock: boolean; totalPaise: number; taxPaise: number }[];
  reason: string;
  by: By;
  at: Date;
}

export interface ISale {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  saleNo: string;
  state: "pending" | "posted" | "failed";
  /** While this is in the future, one request is taking stock for the sale. */
  busyUntil?: Date;
  patient?: Types.ObjectId;
  customerName: string;
  customerPhone: string;
  prescriberName: string;
  prescriberAddress: string;
  consultation?: Types.ObjectId;
  admission?: Types.ObjectId;
  lines: ISaleLine[];
  totalPaise: number;
  bill?: Types.ObjectId;
  returns: ISaleReturn[];
  requestKey?: string;
  by: By;
  createdAt: Date;
}

const saleLineSchema = new Schema<ISaleLine>({
  medicine: refTo("Medicine", true),
  name: { type: String, required: true },
  hsn: { type: String, default: "" },
  schedule: { type: String, enum: DRUG_SCHEDULES, default: "none" },
  batch: refTo("Batch", true),
  chosen: { type: Boolean, default: false },
  batchNo: { type: String, required: true },
  expiry: { type: String, required: true },
  units: { type: Number, required: true, min: 1 },
  returnedUnits: { type: Number, default: 0 },
  packMrpPaise: amount({ required: true }),
  unitsPerPack: { type: Number, required: true },
  taxRate: { type: Number, enum: TAX_RATES, default: 0 },
  discountPaise: amount(),
  totalPaise: amount({ required: true }),
  taxPaise: amount(),
});

const saleSchema = new Schema<ISale>(
  {
    org: refTo("Org", true),
    saleNo: { type: String, required: true },
    state: { type: String, enum: ["pending", "posted", "failed"], default: "pending" },
    busyUntil: Date,
    patient: refTo("Patient"),
    customerName: { type: String, default: "" },
    customerPhone: { type: String, default: "" },
    prescriberName: { type: String, default: "" },
    prescriberAddress: { type: String, default: "" },
    consultation: refTo("Consultation"),
    admission: refTo("Admission"),
    lines: [saleLineSchema],
    totalPaise: amount({ required: true }),
    bill: refTo("Bill"),
    returns: [
      {
        requestKey: { type: String, required: true },
        lines: [{ _id: false, line: Schema.Types.ObjectId, units: Number, restock: Boolean, totalPaise: Number, taxPaise: Number }],
        reason: { type: String, default: "" },
        by: { type: bySchema, required: true },
        at: { type: Date, required: true },
      },
    ],
    requestKey: String,
    by: { type: bySchema, required: true },
  },
  { timestamps: true },
);
saleSchema.index({ org: 1, saleNo: 1 }, { unique: true });
saleSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
saleSchema.index({ org: 1, consultation: 1 });
saleSchema.index({ org: 1, createdAt: -1 });

export default model<ISale>("Sale", saleSchema);
