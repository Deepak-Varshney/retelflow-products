import { Schema, model, type Types } from "mongoose";
import { rxItemSchema, type IRxItem } from "./clinicalParts";

export interface IRxTemplate {
  org: Types.ObjectId;
  doctor: Types.ObjectId;
  name: string;
  diagnoses: string[];
  items: IRxItem[];
  advice: string;
  updatedAt: Date;
}

const rxTemplateSchema = new Schema<IRxTemplate>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    name: { type: String, required: true },
    diagnoses: [String],
    items: [rxItemSchema],
    advice: { type: String, default: "" },
  },
  { timestamps: true },
);
rxTemplateSchema.index({ org: 1, doctor: 1, name: 1 }, { unique: true });

export default model<IRxTemplate>("RxTemplate", rxTemplateSchema);
