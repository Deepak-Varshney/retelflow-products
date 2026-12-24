import { Schema, model, type Types } from "mongoose";

export const EXAM_KINDS = ["unit_test", "periodic", "half_yearly", "annual", "internal", "semester_end"] as const;
export type ExamKind = (typeof EXAM_KINDS)[number];
export const EXAM_STATUSES = ["draft", "marks_open", "published"] as const;
export type ExamStatus = (typeof EXAM_STATUSES)[number];

export interface IExam {
  org: Types.ObjectId;
  year: Types.ObjectId;
  name: string;
  kind: ExamKind;
  startDate: string;
  endDate: string;
  status: ExamStatus;
  sections: Types.ObjectId[];
  scale: Types.ObjectId;
  passSeparately: boolean;
  /** Weights of earlier exams folded into this result. These plus ownWeight make 100. */
  components: { exam: Types.ObjectId; weight: number }[];
  ownWeight: number;
  /** Last time results went out. Kept when marks entry is reopened. */
  publishedAt: Date | null;
}

const ref = Schema.Types.ObjectId;

const examSchema = new Schema<IExam>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    year: { type: ref, ref: "AcademicYear", required: true },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: EXAM_KINDS, required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: { type: String, enum: EXAM_STATUSES, default: "draft" },
    sections: { type: [{ type: ref, ref: "Section" }], required: true },
    scale: { type: ref, ref: "GradingScale", required: true },
    passSeparately: { type: Boolean, default: false },
    components: { type: [new Schema({ exam: { type: ref, ref: "Exam", required: true }, weight: { type: Number, required: true } }, { _id: false })], default: [] },
    ownWeight: { type: Number, default: 100 },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
examSchema.index({ org: 1, year: 1, name: 1 }, { unique: true });
examSchema.index({ org: 1, status: 1, sections: 1 });

export default model<IExam>("Exam", examSchema);
