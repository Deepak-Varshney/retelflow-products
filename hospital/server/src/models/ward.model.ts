import { Schema, model, type Types } from "mongoose";
import { WARD_TYPES, type WardType } from "../config/lists";

export interface IWard {
  org: Types.ObjectId;
  name: string;
  type: WardType;
  floor: string;
  /** Per patient per day. */
  ratePaise: number;
  nurses: Types.ObjectId[];
  active: boolean;
}

const wardSchema = new Schema<IWard>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    name: { type: String, required: true },
    type: { type: String, enum: WARD_TYPES, required: true },
    floor: { type: String, default: "" },
    ratePaise: { type: Number, default: 0, min: 0 },
    nurses: [{ type: Schema.Types.ObjectId, ref: "User" }],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
wardSchema.index({ org: 1, name: 1 }, { unique: true });

export default model<IWard>("Ward", wardSchema);
