import { Schema, model, type Types } from "mongoose";

export interface INoticeRead {
  org: Types.ObjectId;
  notice: Types.ObjectId;
  user: Types.ObjectId;
  readAt: Date;
  acknowledgedAt: Date | null;
}

const ref = Schema.Types.ObjectId;

const noticeReadSchema = new Schema<INoticeRead>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    notice: { type: ref, ref: "Notice", required: true },
    user: { type: ref, ref: "User", required: true },
    readAt: { type: Date, required: true },
    acknowledgedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
noticeReadSchema.index({ org: 1, notice: 1, user: 1 }, { unique: true });

export default model<INoticeRead>("NoticeRead", noticeReadSchema);
