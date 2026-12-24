import { Schema, model, type Types } from "mongoose";
import { amount, refTo } from "./parts";

export interface IBatch {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  medicine: Types.ObjectId;
  batchNo: string;
  /** Last day of the printed month. */
  expiry: string;
  qtyUnits: number;
  packMrpPaise: number;
  packCostPaise: number;
  unitsPerPack: number;
  receivedAt: Date;
  /** Latest stock changes already applied, so a repeated request cannot apply one twice. */
  postedRefs: string[];
}

const batchSchema = new Schema<IBatch>(
  {
    org: refTo("Org", true),
    medicine: refTo("Medicine", true),
    batchNo: { type: String, required: true, uppercase: true, trim: true },
    expiry: { type: String, required: true },
    qtyUnits: { type: Number, default: 0, min: 0 },
    packMrpPaise: amount({ required: true, min: 0 }),
    packCostPaise: amount({ required: true, min: 0 }),
    unitsPerPack: { type: Number, required: true, min: 1 },
    receivedAt: { type: Date, required: true },
    postedRefs: [String],
  },
  { timestamps: true },
);
batchSchema.index({ org: 1, medicine: 1, batchNo: 1, expiry: 1, packMrpPaise: 1 }, { unique: true });
batchSchema.index({ org: 1, medicine: 1, expiry: 1 });

export default model<IBatch>("Batch", batchSchema);
