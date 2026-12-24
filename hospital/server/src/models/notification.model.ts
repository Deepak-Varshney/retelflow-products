import { Schema, model, type Types } from "mongoose";

export interface INotification {
  org: Types.ObjectId;
  user: Types.ObjectId;
  title: string;
  body?: string;
  href?: string;
  readAt?: Date | null;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true },
    body: String,
    href: String,
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });

export default model<INotification>("Notification", notificationSchema);
