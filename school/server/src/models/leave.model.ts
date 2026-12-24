import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const LEAVE_KINDS = ["student", "staff"] as const;
export const LEAVE_TYPES = ["casual", "sick", "earned", "unpaid"] as const;
export const REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;

export interface ILeave {
  org: Types.ObjectId;
  kind: (typeof LEAVE_KINDS)[number];
  student: Types.ObjectId | null;
  staff: Types.ObjectId | null;
  /** Staff leave only. */
  type?: (typeof LEAVE_TYPES)[number];
  from: string;
  to: string;
  days: number;
  reason: string;
  status: (typeof REQUEST_STATUSES)[number];
  requestedBy: Types.ObjectId;
  decidedBy: Types.ObjectId | null;
  decisionNote: string;
  createdAt: Date;
}

const leaveSchema = new Schema<ILeave>(
  {
    org: { type: Id, ref: "Org", required: true },
    kind: { type: String, enum: LEAVE_KINDS, required: true },
    student: { type: Id, ref: "Student", default: null },
    staff: { type: Id, ref: "Staff", default: null },
    type: { type: String, enum: LEAVE_TYPES },
    from: { type: String, required: true },
    to: { type: String, required: true },
    days: { type: Number, default: 1 },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
    requestedBy: { type: Id, ref: "User", required: true },
    decidedBy: { type: Id, ref: "User", default: null },
    decisionNote: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);
leaveSchema.index({ org: 1, kind: 1, status: 1 });
leaveSchema.index({ org: 1, student: 1, from: 1 });
leaveSchema.index({ org: 1, staff: 1, from: 1 });

export default model<ILeave>("Leave", leaveSchema);
