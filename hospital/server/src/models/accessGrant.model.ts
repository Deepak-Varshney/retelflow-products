import { Schema, model, type Types } from "mongoose";

/** Lets one user open one patient outside their own list for a day. */
export interface IAccessGrant {
  org: Types.ObjectId;
  user: Types.ObjectId;
  patient: Types.ObjectId;
  reason: string;
  expiresAt: Date;
  createdAt: Date;
}

const accessGrantSchema = new Schema<IAccessGrant>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    reason: { type: String, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);
accessGrantSchema.index({ org: 1, user: 1, patient: 1 });

export default model<IAccessGrant>("AccessGrant", accessGrantSchema);
