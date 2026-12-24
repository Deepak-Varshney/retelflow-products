import { Schema, model, type Types } from "mongoose";

export const MESSAGE_CHANNELS = ["whatsapp", "sms", "email"] as const;
/** `recorded` means no provider is connected, so nothing left the building. */
export const MESSAGE_STATUSES = ["recorded", "sent", "failed"] as const;

export interface IMessage {
  org: Types.ObjectId;
  channel: (typeof MESSAGE_CHANNELS)[number];
  to: string;
  template: string;
  body: string;
  status: (typeof MESSAGE_STATUSES)[number];
  error?: string;
  createdAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    channel: { type: String, enum: MESSAGE_CHANNELS, required: true },
    to: { type: String, required: true },
    template: { type: String, required: true },
    body: { type: String, required: true },
    status: { type: String, enum: MESSAGE_STATUSES, required: true },
    error: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
messageSchema.index({ org: 1, createdAt: -1 });

export default model<IMessage>("Message", messageSchema);
