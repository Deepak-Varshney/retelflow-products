import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { SKIP_REASONS, TASK_STATUSES, TASK_TYPES, type SkipReason, type TaskStatus, type TaskType } from "../config/enums";

export interface IHousekeepingTask {
  org: Types.ObjectId;
  date: string;
  room: Types.ObjectId;
  type: TaskType;
  status: TaskStatus;
  assignee?: Types.ObjectId | null;
  startedAt?: Date | null;
  doneAt?: Date | null;
  inspectedBy?: Types.ObjectId | null;
  skipReason?: SkipReason | null;
  note: string;
  createdAt: Date;
  updatedAt: Date;
}
export type HousekeepingTaskDoc = HydratedDocument<IHousekeepingTask>;

const taskSchema = new Schema<IHousekeepingTask>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    date: { type: String, required: true },
    room: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    type: { type: String, enum: TASK_TYPES, required: true },
    status: { type: String, enum: TASK_STATUSES, default: "todo" },
    assignee: { type: Schema.Types.ObjectId, ref: "User", default: null },
    startedAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
    inspectedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    skipReason: { type: String, enum: [...SKIP_REASONS, null], default: null },
    note: { type: String, default: "" },
  },
  { timestamps: true },
);
taskSchema.index({ org: 1, room: 1, date: 1 }, { unique: true });
taskSchema.index({ org: 1, date: 1, assignee: 1 });

export default model<IHousekeepingTask>("HousekeepingTask", taskSchema);
