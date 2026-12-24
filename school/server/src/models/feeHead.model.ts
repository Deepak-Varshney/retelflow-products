import { Schema, model, type Types } from "mongoose";

export interface IFeeHead {
  org: Types.ObjectId;
  name: string;
  rteExempt: boolean;
  active: boolean;
}

const feeHeadSchema = new Schema<IFeeHead>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true, index: true },
    name: { type: String, required: true, trim: true },
    rteExempt: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
feeHeadSchema.index({ org: 1, name: 1 }, { unique: true });

export default model<IFeeHead>("FeeHead", feeHeadSchema);
