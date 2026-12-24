import { Schema, model, type Types } from "mongoose";

export const NOTICE_AUDIENCES = ["everyone", "staff", "families", "sections"] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

export interface INotice {
  org: Types.ObjectId;
  title: string;
  body: string;
  audience: NoticeAudience;
  sections: Types.ObjectId[];
  needsAck: boolean;
  pinned: boolean;
  createdBy: Types.ObjectId;
  clientKey: string;
  createdAt: Date;
}

const ref = Schema.Types.ObjectId;

const noticeSchema = new Schema<INotice>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    audience: { type: String, enum: NOTICE_AUDIENCES, required: true },
    sections: { type: [{ type: ref, ref: "Section" }], default: [] },
    needsAck: { type: Boolean, default: false },
    pinned: { type: Boolean, default: false },
    createdBy: { type: ref, ref: "User", required: true },
    clientKey: { type: String, required: true },
  },
  { timestamps: true },
);
noticeSchema.index({ org: 1, clientKey: 1 }, { unique: true });
noticeSchema.index({ org: 1, pinned: -1, createdAt: -1 });

export default model<INotice>("Notice", noticeSchema);
