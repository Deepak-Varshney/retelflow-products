import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const INSTITUTION_TYPES = ["school", "college"] as const;
export const ATTENDANCE_MODES = ["daily", "period"] as const;
export const LATE_FEE_KINDS = ["none", "flat", "per_day"] as const;

export interface IPeriod {
  no: number;
  name: string;
  start: string;
  end: string;
  isBreak: boolean;
}

export interface IInstitution {
  org: Types.ObjectId;
  type: (typeof INSTITUTION_TYPES)[number];
  name: string;
  board: string;
  affiliationNo: string;
  udiseCode: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  attendanceMode: (typeof ATTENDANCE_MODES)[number];
  attendanceLockTime: string;
  minAttendancePercent: number;
  workingDays: number[];
  periods: IPeriod[];
  lateFee: { kind: (typeof LATE_FEE_KINDS)[number]; amountPaise: number; graceDays: number; capPaise: number };
  upiId: string;
  upiPayeeName: string;
  libraryLoanDays: number;
  libraryFinePerDayPaise: number;
  enquirySlug: string;
  enquiryOpen: boolean;
  receiptFooter: string;
  skills: string[];
}

/** Lessons are numbered 1 to 8 so "Period 5" is always number 5; the break takes 9. */
export const DEFAULT_PERIODS: IPeriod[] = [
  ["08:00", "08:40"], ["08:40", "09:20"], ["09:20", "10:00"], ["10:00", "10:40"], ["11:20", "12:00"], ["12:00", "12:40"], ["12:40", "13:20"], ["13:20", "14:00"],
].map(([start, end], i) => ({ no: i + 1, name: `Period ${i + 1}`, start, end, isBreak: false }));
DEFAULT_PERIODS.splice(4, 0, { no: 9, name: "Break", start: "10:40", end: "11:20", isBreak: true });

const line = { type: String, default: "", trim: true };

const institutionSchema = new Schema<IInstitution>(
  {
    org: { type: Id, ref: "Org", required: true },
    type: { type: String, enum: INSTITUTION_TYPES, default: "school" },
    name: { type: String, required: true, trim: true },
    board: line,
    affiliationNo: line,
    udiseCode: line,
    address: line,
    phone: line,
    email: line,
    principalName: line,
    attendanceMode: {
      type: String,
      enum: ATTENDANCE_MODES,
      default: function (this: { type?: string }) {
        return this.type === "college" ? "period" : "daily";
      },
    },
    attendanceLockTime: { type: String, default: "23:59" },
    minAttendancePercent: { type: Number, default: 75 },
    workingDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    periods: {
      type: [{ _id: false, no: { type: Number, required: true }, name: { type: String, required: true }, start: { type: String, required: true }, end: { type: String, required: true }, isBreak: { type: Boolean, default: false } }],
      default: () => DEFAULT_PERIODS.map((p) => ({ ...p })),
    },
    lateFee: {
      kind: { type: String, enum: LATE_FEE_KINDS, default: "none" },
      amountPaise: { type: Number, default: 0 },
      graceDays: { type: Number, default: 0 },
      capPaise: { type: Number, default: 0 },
    },
    upiId: line,
    upiPayeeName: line,
    libraryLoanDays: { type: Number, default: 14 },
    libraryFinePerDayPaise: { type: Number, default: 0 },
    enquirySlug: { type: String, default: "", lowercase: true, trim: true },
    enquiryOpen: { type: Boolean, default: false },
    receiptFooter: line,
    skills: { type: [String], default: () => ["Communication", "Teamwork", "Creativity", "Self-discipline"] },
  },
  { timestamps: true },
);
institutionSchema.index({ org: 1 }, { unique: true });
// The public form is found by its slug alone, so this one is unique across every organisation.
institutionSchema.index({ enquirySlug: 1 }, { unique: true, partialFilterExpression: { enquirySlug: { $type: "string", $gt: "" } } });

export default model<IInstitution>("Institution", institutionSchema);
