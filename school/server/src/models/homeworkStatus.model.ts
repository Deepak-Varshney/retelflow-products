import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const HOMEWORK_STATUSES = ["pending", "done", "checked", "incomplete"] as const;

export interface IHomeworkStatus {
  org: Types.ObjectId;
  homework: Types.ObjectId;
  student: Types.ObjectId;
  status: (typeof HOMEWORK_STATUSES)[number];
  remark: string;
}

const homeworkStatusSchema = new Schema<IHomeworkStatus>(
  {
    org: { type: Id, ref: "Org", required: true },
    homework: { type: Id, ref: "Homework", required: true },
    student: { type: Id, ref: "Student", required: true },
    status: { type: String, enum: HOMEWORK_STATUSES, default: "pending" },
    remark: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);
homeworkStatusSchema.index({ org: 1, homework: 1, student: 1 }, { unique: true });

export default model<IHomeworkStatus>("HomeworkStatus", homeworkStatusSchema);
