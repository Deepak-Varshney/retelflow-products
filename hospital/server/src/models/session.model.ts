import { Schema, model, type Types } from "mongoose";

export interface ISession {
  user: Types.ObjectId;
  tokenHash: string;
  ip?: string;
  userAgent?: string;
  expiresAt: Date;
  createdAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    ip: String,
    userAgent: String,
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export default model<ISession>("Session", sessionSchema);
