import { Schema, model, type Types } from "mongoose";

export interface ILoginHistory {
  org?: Types.ObjectId | null;
  user?: Types.ObjectId | null;
  identifier: string;
  success: boolean;
  reason?: string;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const loginHistorySchema = new Schema<ILoginHistory>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", default: null },
    user: { type: Schema.Types.ObjectId, ref: "User", default: null },
    identifier: { type: String, required: true },
    success: { type: Boolean, required: true },
    reason: String,
    ip: String,
    userAgent: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
loginHistorySchema.index({ org: 1, createdAt: -1 });

export default model<ILoginHistory>("LoginHistory", loginHistorySchema);
