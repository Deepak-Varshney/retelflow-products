import { Schema, model, type Types } from "mongoose";

export const CONCESSION_KINDS = ["percent", "amount"] as const;
export type ConcessionKind = (typeof CONCESSION_KINDS)[number];

export interface IConcession {
  org: Types.ObjectId;
  student: Types.ObjectId;
  year: Types.ObjectId;
  /** null applies to every head except transport. */
  head: Types.ObjectId | null;
  kind: ConcessionKind;
  percent: number;
  amountPaise: number;
  reason: string;
  active: boolean;
  createdBy: Types.ObjectId;
}

const ref = Schema.Types.ObjectId;

const concessionSchema = new Schema<IConcession>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    student: { type: ref, ref: "Student", required: true },
    year: { type: ref, ref: "AcademicYear", required: true },
    head: { type: ref, ref: "FeeHead", default: null },
    kind: { type: String, enum: CONCESSION_KINDS, required: true },
    percent: { type: Number, default: 0 },
    amountPaise: { type: Number, default: 0 },
    reason: { type: String, required: true },
    active: { type: Boolean, default: true },
    createdBy: { type: ref, ref: "User", required: true },
  },
  { timestamps: true },
);
concessionSchema.index({ org: 1, year: 1, student: 1 });

export default model<IConcession>("Concession", concessionSchema);
