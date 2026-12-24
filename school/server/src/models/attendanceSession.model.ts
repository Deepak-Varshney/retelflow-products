import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const ATTENDANCE_STATUSES = ["present", "absent", "late", "leave"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export interface IAttendanceMark {
  student: Types.ObjectId;
  status: AttendanceStatus;
  note: string;
}

export interface IAttendanceSession {
  org: Types.ObjectId;
  section: Types.ObjectId;
  date: string;
  /** 0 in daily mode. */
  period: number;
  subject: Types.ObjectId | null;
  marks: IAttendanceMark[];
  version: number;
  clientKey: string;
  takenBy: Types.ObjectId | null;
  takenAt: Date;
  /** Students whose family has been told about this absence. */
  alerted: Types.ObjectId[];
}

const attendanceSessionSchema = new Schema<IAttendanceSession>(
  {
    org: { type: Id, ref: "Org", required: true },
    section: { type: Id, ref: "Section", required: true },
    date: { type: String, required: true },
    period: { type: Number, default: 0 },
    subject: { type: Id, ref: "Subject", default: null },
    marks: [{ _id: false, student: { type: Id, ref: "Student", required: true }, status: { type: String, enum: ATTENDANCE_STATUSES, required: true }, note: { type: String, default: "" } }],
    version: { type: Number, default: 1 },
    clientKey: { type: String, default: "" },
    takenBy: { type: Id, ref: "User", default: null },
    takenAt: { type: Date, default: Date.now },
    alerted: [{ type: Id, ref: "Student" }],
  },
  { timestamps: true },
);
attendanceSessionSchema.index({ org: 1, section: 1, date: 1, period: 1 }, { unique: true });
attendanceSessionSchema.index({ org: 1, "marks.student": 1, date: 1 });
attendanceSessionSchema.index({ org: 1, date: 1 });

export default model<IAttendanceSession>("AttendanceSession", attendanceSessionSchema);
