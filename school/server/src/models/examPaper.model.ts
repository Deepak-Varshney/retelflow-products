import { Schema, model, type Types } from "mongoose";

export const PAPER_STATUSES = ["open", "submitted"] as const;
export type PaperStatus = (typeof PAPER_STATUSES)[number];

export interface IExamPaper {
  org: Types.ObjectId;
  exam: Types.ObjectId;
  section: Types.ObjectId;
  subject: Types.ObjectId;
  date: string | null;
  startTime: string;
  endTime: string;
  room: string;
  maxTheory: number;
  maxInternal: number;
  status: PaperStatus;
}

const ref = Schema.Types.ObjectId;

const examPaperSchema = new Schema<IExamPaper>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    exam: { type: ref, ref: "Exam", required: true },
    section: { type: ref, ref: "Section", required: true },
    subject: { type: ref, ref: "Subject", required: true },
    date: { type: String, default: null },
    startTime: { type: String, default: "" },
    endTime: { type: String, default: "" },
    room: { type: String, default: "" },
    maxTheory: { type: Number, required: true },
    maxInternal: { type: Number, default: 0 },
    status: { type: String, enum: PAPER_STATUSES, default: "open" },
  },
  { timestamps: true },
);
examPaperSchema.index({ org: 1, exam: 1, section: 1, subject: 1 }, { unique: true });
examPaperSchema.index({ org: 1, section: 1, date: 1 });

export default model<IExamPaper>("ExamPaper", examPaperSchema);
