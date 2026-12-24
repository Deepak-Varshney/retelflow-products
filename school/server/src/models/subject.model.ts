import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const SUBJECT_KINDS = ["theory", "practical", "activity"] as const;

export interface ISubject {
  org: Types.ObjectId;
  level: Types.ObjectId;
  name: string;
  code: string;
  kind: (typeof SUBJECT_KINDS)[number];
  elective: boolean;
  credits: number;
  order: number;
  active: boolean;
}

const subjectSchema = new Schema<ISubject>(
  {
    org: { type: Id, ref: "Org", required: true },
    level: { type: Id, ref: "Level", required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, default: "", trim: true },
    kind: { type: String, enum: SUBJECT_KINDS, default: "theory" },
    elective: { type: Boolean, default: false },
    credits: { type: Number, default: 0 },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
subjectSchema.index({ org: 1, level: 1, name: 1 }, { unique: true });

export default model<ISubject>("Subject", subjectSchema);
