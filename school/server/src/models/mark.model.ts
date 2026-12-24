import { Schema, model, type Types } from "mongoose";

export const MARK_STATES = ["scored", "absent", "exempt"] as const;
export type MarkState = (typeof MARK_STATES)[number];

export interface IMark {
  org: Types.ObjectId;
  paper: Types.ObjectId;
  student: Types.ObjectId;
  state: MarkState;
  theory: number | null;
  internal: number | null;
  enteredBy: Types.ObjectId;
}

const ref = Schema.Types.ObjectId;

const markSchema = new Schema<IMark>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    paper: { type: ref, ref: "ExamPaper", required: true },
    student: { type: ref, ref: "Student", required: true },
    state: { type: String, enum: MARK_STATES, required: true },
    theory: { type: Number, default: null },
    internal: { type: Number, default: null },
    enteredBy: { type: ref, ref: "User", required: true },
  },
  { timestamps: true },
);
markSchema.index({ org: 1, paper: 1, student: 1 }, { unique: true });

export default model<IMark>("Mark", markSchema);
