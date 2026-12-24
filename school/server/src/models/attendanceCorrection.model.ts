import { Schema, model, type Types } from "mongoose";
import { ATTENDANCE_STATUSES, type AttendanceStatus } from "./attendanceSession.model";
import { REQUEST_STATUSES } from "./leave.model";

const Id = Schema.Types.ObjectId;

export interface IAttendanceCorrection {
  org: Types.ObjectId;
  session: Types.ObjectId;
  student: Types.ObjectId;
  date: string;
  period: number;
  from: AttendanceStatus;
  to: AttendanceStatus;
  reason: string;
  status: (typeof REQUEST_STATUSES)[number];
  requestedBy: Types.ObjectId;
  decidedBy: Types.ObjectId | null;
  createdAt: Date;
}

const attendanceCorrectionSchema = new Schema<IAttendanceCorrection>(
  {
    org: { type: Id, ref: "Org", required: true },
    session: { type: Id, ref: "AttendanceSession", required: true },
    student: { type: Id, ref: "Student", required: true },
    date: { type: String, required: true },
    period: { type: Number, default: 0 },
    from: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    to: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
    requestedBy: { type: Id, ref: "User", required: true },
    decidedBy: { type: Id, ref: "User", default: null },
  },
  { timestamps: true },
);
attendanceCorrectionSchema.index({ org: 1, session: 1, student: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });
attendanceCorrectionSchema.index({ org: 1, status: 1, createdAt: -1 });

export default model<IAttendanceCorrection>("AttendanceCorrection", attendanceCorrectionSchema);
