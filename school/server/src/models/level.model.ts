import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const LEVEL_ASSESSMENTS = ["marks", "descriptors"] as const;

export interface ILevel {
  org: Types.ObjectId;
  programme: Types.ObjectId;
  name: string;
  order: number;
  assessment: (typeof LEVEL_ASSESSMENTS)[number];
  isFinal: boolean;
  repeatAllowed: boolean;
}

const levelSchema = new Schema<ILevel>(
  {
    org: { type: Id, ref: "Org", required: true },
    programme: { type: Id, ref: "Programme", required: true },
    name: { type: String, required: true, trim: true },
    order: { type: Number, required: true },
    assessment: { type: String, enum: LEVEL_ASSESSMENTS, default: "marks" },
    isFinal: { type: Boolean, default: false },
    repeatAllowed: { type: Boolean, default: true },
  },
  { timestamps: true },
);
levelSchema.index({ org: 1, programme: 1, name: 1 }, { unique: true });

export default model<ILevel>("Level", levelSchema);
