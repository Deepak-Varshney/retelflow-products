import { Schema, model, type Types } from "mongoose";
import type { MarkState } from "./mark.model";

export const SKILL_LEVELS = ["beginner", "progressing", "proficient"] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];
export const RESULTS = ["pass", "needs_improvement", "not_applicable"] as const;
export type Result = (typeof RESULTS)[number];

export interface IReportLine {
  /** Kept so a later exam can use this line as a component. Not sent to clients. */
  subjectId: Types.ObjectId;
  subject: string;
  kind: string;
  credits: number;
  state: MarkState;
  theory: number | null;
  internal: number | null;
  maxTheory: number;
  maxInternal: number;
  components: { exam: string; percent: number | null; weight: number }[];
  percent: number | null;
  grade: string;
  point: number;
  passed: boolean;
}

export interface IReportCard {
  org: Types.ObjectId;
  exam: Types.ObjectId;
  student: Types.ObjectId;
  section: Types.ObjectId;
  remark: string;
  skills: { name: string; level: SkillLevel | null }[];
  // Everything below is filled when the exam is published.
  year: string;
  rollNo: number | null;
  guardianName: string;
  dob: string;
  assessment: "marks" | "descriptors";
  lines: IReportLine[];
  obtained: number;
  max: number;
  percent: number | null;
  grade: string;
  sgpa: number | null;
  cgpa: number | null;
  result: Result;
  attendancePercent: number | null;
  classTeacher: string;
  publishedAt: Date | null;
}

const ref = Schema.Types.ObjectId;

const lineSchema = new Schema(
  {
    subjectId: { type: ref, ref: "Subject", required: true },
    subject: String,
    kind: String,
    credits: Number,
    state: String,
    theory: { type: Number, default: null },
    internal: { type: Number, default: null },
    maxTheory: Number,
    maxInternal: Number,
    components: { type: [new Schema({ exam: String, percent: { type: Number, default: null }, weight: Number }, { _id: false })], default: [] },
    percent: { type: Number, default: null },
    grade: String,
    point: Number,
    passed: Boolean,
  },
  { _id: false },
);

const reportCardSchema = new Schema<IReportCard>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    exam: { type: ref, ref: "Exam", required: true },
    student: { type: ref, ref: "Student", required: true },
    section: { type: ref, ref: "Section", required: true },
    remark: { type: String, default: "" },
    skills: { type: [new Schema({ name: String, level: { type: String, enum: [...SKILL_LEVELS, null], default: null } }, { _id: false })], default: [] },
    year: { type: String, default: "" },
    rollNo: { type: Number, default: null },
    guardianName: { type: String, default: "" },
    dob: { type: String, default: "" },
    assessment: { type: String, enum: ["marks", "descriptors"], default: "marks" },
    lines: { type: [lineSchema], default: [] },
    obtained: { type: Number, default: 0 },
    max: { type: Number, default: 0 },
    percent: { type: Number, default: null },
    grade: { type: String, default: "" },
    sgpa: { type: Number, default: null },
    cgpa: { type: Number, default: null },
    result: { type: String, enum: RESULTS, default: "not_applicable" },
    attendancePercent: { type: Number, default: null },
    classTeacher: { type: String, default: "" },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
reportCardSchema.index({ org: 1, exam: 1, student: 1 }, { unique: true });
reportCardSchema.index({ org: 1, student: 1 });
reportCardSchema.index({ org: 1, section: 1, exam: 1 });

export default model<IReportCard>("ReportCard", reportCardSchema);
