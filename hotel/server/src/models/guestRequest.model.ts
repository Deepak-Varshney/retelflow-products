import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { REQUEST_CATEGORIES, REQUEST_STATUSES, type RequestCategory, type RequestStatus } from "../config/enums";

export interface IGuestRequest {
  org: Types.ObjectId;
  stay: Types.ObjectId;
  room: Types.ObjectId;
  category: RequestCategory;
  text: string;
  status: RequestStatus;
  source: "guest" | "staff";
  handler?: Types.ObjectId | null;
  doneAt?: Date | null;
  ticket?: Types.ObjectId | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}
export type GuestRequestDoc = HydratedDocument<IGuestRequest>;

const requestSchema = new Schema<IGuestRequest>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    stay: { type: Schema.Types.ObjectId, ref: "Stay", required: true },
    room: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    category: { type: String, enum: REQUEST_CATEGORIES, required: true },
    text: { type: String, default: "", trim: true },
    status: { type: String, enum: REQUEST_STATUSES, default: "open" },
    source: { type: String, enum: ["guest", "staff"], required: true },
    handler: { type: Schema.Types.ObjectId, ref: "User", default: null },
    doneAt: { type: Date, default: null },
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
requestSchema.index({ org: 1, status: 1, createdAt: 1 });
requestSchema.index({ org: 1, stay: 1 });

export default model<IGuestRequest>("GuestRequest", requestSchema);
