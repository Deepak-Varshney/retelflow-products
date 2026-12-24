import { Schema, model, type Types } from "mongoose";
import { BED_STATUSES, type BedStatus } from "../config/lists";

export interface IBed {
  org: Types.ObjectId;
  ward: Types.ObjectId;
  label: string;
  status: BedStatus;
  note: string;
  admission?: Types.ObjectId;
}

const bedSchema = new Schema<IBed>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    ward: { type: Schema.Types.ObjectId, ref: "Ward", required: true },
    label: { type: String, required: true },
    status: { type: String, enum: BED_STATUSES, default: "free" },
    note: { type: String, default: "" },
    admission: { type: Schema.Types.ObjectId, ref: "Admission" },
  },
  { timestamps: true },
);
bedSchema.index({ org: 1, ward: 1, label: 1 }, { unique: true });
bedSchema.index({ org: 1, status: 1 });

export default model<IBed>("Bed", bedSchema);
