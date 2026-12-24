import { Schema, model, type Types } from "mongoose";
import { ACCESS_VIEWS, type AccessView } from "../config/lists";

export interface IAccessEntry {
  org: Types.ObjectId;
  user: Types.ObjectId;
  userName: string;
  roleName: string;
  patient: Types.ObjectId;
  view: AccessView;
  reason: string;
  /** Number of the 5-minute window, so repeats inside it stay one row. */
  bucket: number;
  createdAt: Date;
}

const accessEntrySchema = new Schema<IAccessEntry>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    userName: { type: String, required: true },
    roleName: { type: String, default: "" },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    view: { type: String, enum: ACCESS_VIEWS, required: true },
    reason: { type: String, default: "" },
    bucket: { type: Number, required: true },
  },
  { timestamps: true },
);
accessEntrySchema.index({ org: 1, user: 1, patient: 1, view: 1, bucket: 1 }, { unique: true });
accessEntrySchema.index({ org: 1, patient: 1, createdAt: -1 });
accessEntrySchema.index({ org: 1, createdAt: -1 });

export default model<IAccessEntry>("AccessEntry", accessEntrySchema);
