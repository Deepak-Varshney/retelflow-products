import { Schema, model, type Types } from "mongoose";

export interface IActivityLog {
  org: Types.ObjectId;
  user?: Types.ObjectId | null;
  userName: string;
  roleName?: string;
  action: string;
  entity: string;
  entityId?: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
  createdAt: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", default: null },
    userName: { type: String, required: true },
    roleName: String,
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: String,
    summary: { type: String, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
activityLogSchema.index({ org: 1, createdAt: -1 });
activityLogSchema.index({ org: 1, entity: 1, entityId: 1, createdAt: -1 });

export default model<IActivityLog>("ActivityLog", activityLogSchema);
