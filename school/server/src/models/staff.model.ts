import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const STAFF_KINDS = ["teaching", "non_teaching"] as const;
export const STAFF_STATUSES = ["active", "left"] as const;

export interface IStaff {
  org: Types.ObjectId;
  staffNo: string;
  name: string;
  /** Bare 10 digits. */
  phone: string;
  email: string;
  kind: (typeof STAFF_KINDS)[number];
  designation: string;
  department: string;
  joinedOn: string;
  leftOn: string | null;
  address: string;
  qualification: string;
  status: (typeof STAFF_STATUSES)[number];
  leaveAllowed: { casual: number; sick: number; earned: number };
  user: Types.ObjectId | null;
}

const line = { type: String, default: "", trim: true };

const staffSchema = new Schema<IStaff>(
  {
    org: { type: Id, ref: "Org", required: true },
    staffNo: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: line,
    kind: { type: String, enum: STAFF_KINDS, default: "teaching" },
    designation: line,
    department: line,
    joinedOn: { type: String, required: true },
    leftOn: { type: String, default: null },
    address: line,
    qualification: line,
    status: { type: String, enum: STAFF_STATUSES, default: "active" },
    leaveAllowed: { casual: { type: Number, default: 12 }, sick: { type: Number, default: 10 }, earned: { type: Number, default: 0 } },
    user: { type: Id, ref: "User", default: null },
  },
  { timestamps: true },
);
staffSchema.index({ org: 1, staffNo: 1 }, { unique: true });
staffSchema.index({ org: 1, phone: 1 }, { unique: true });
staffSchema.index({ org: 1, status: 1, name: 1 });

export default model<IStaff>("Staff", staffSchema);
