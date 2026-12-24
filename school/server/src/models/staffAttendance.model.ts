import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const STAFF_DAY_STATUSES = ["present", "absent", "half_day", "leave"] as const;

export interface IStaffAttendance {
  org: Types.ObjectId;
  date: string;
  version: number;
  rows: { staff: Types.ObjectId; status: (typeof STAFF_DAY_STATUSES)[number]; inTime: string; note: string }[];
}

const staffAttendanceSchema = new Schema<IStaffAttendance>(
  {
    org: { type: Id, ref: "Org", required: true },
    date: { type: String, required: true },
    version: { type: Number, default: 1 },
    rows: [
      {
        _id: false,
        staff: { type: Id, ref: "Staff", required: true },
        status: { type: String, enum: STAFF_DAY_STATUSES, required: true },
        inTime: { type: String, default: "" },
        note: { type: String, default: "" },
      },
    ],
  },
  { timestamps: true },
);
staffAttendanceSchema.index({ org: 1, date: 1 }, { unique: true });

export default model<IStaffAttendance>("StaffAttendance", staffAttendanceSchema);
