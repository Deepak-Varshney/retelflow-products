import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export interface INightAudit {
  org: Types.ObjectId;
  businessDate: string;
  status: "running" | "done";
  auto: boolean;
  by: Types.ObjectId | null;
  startedAt: Date;
  finishedAt: Date | null;
  posted: number;
  noShows: number;
  /** A DaySnapshot from the report service, as it was that night. */
  snapshot: Record<string, unknown> | null;
  createdAt: Date;
}
export type NightAuditDoc = HydratedDocument<INightAudit>;

const nightAuditSchema = new Schema<INightAudit>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    businessDate: { type: String, required: true },
    status: { type: String, enum: ["running", "done"], default: "running" },
    auto: { type: Boolean, default: false },
    by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    posted: { type: Number, default: 0 },
    noShows: { type: Number, default: 0 },
    snapshot: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);
nightAuditSchema.index({ org: 1, businessDate: 1 }, { unique: true });

export default model<INightAudit>("NightAudit", nightAuditSchema);
