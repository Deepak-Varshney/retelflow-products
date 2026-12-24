import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES, type TicketCategory, type TicketPriority, type TicketStatus } from "../config/enums";

export interface ITicket {
  org: Types.ObjectId;
  number: string;
  room?: Types.ObjectId | null;
  area: string;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  detail: string;
  status: TicketStatus;
  assignee?: Types.ObjectId | null;
  block?: Types.ObjectId | null;
  /** null means the guest page. */
  reportedBy?: Types.ObjectId | null;
  log: { at: Date; by?: Types.ObjectId | null; text: string; status?: TicketStatus | null }[];
  repairedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type TicketDoc = HydratedDocument<ITicket>;

const ticketSchema = new Schema<ITicket>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    number: { type: String, required: true },
    room: { type: Schema.Types.ObjectId, ref: "Room", default: null },
    area: { type: String, default: "", trim: true },
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    priority: { type: String, enum: TICKET_PRIORITIES, default: "normal" },
    title: { type: String, required: true, trim: true },
    detail: { type: String, default: "", trim: true },
    status: { type: String, enum: TICKET_STATUSES, default: "open" },
    assignee: { type: Schema.Types.ObjectId, ref: "User", default: null },
    block: { type: Schema.Types.ObjectId, ref: "RoomBlock", default: null },
    reportedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    log: {
      type: [
        new Schema(
          { at: { type: Date, required: true }, by: { type: Schema.Types.ObjectId, ref: "User", default: null }, text: { type: String, default: "" }, status: { type: String, default: null } },
          { _id: false },
        ),
      ],
      default: [],
    },
    repairedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
ticketSchema.index({ org: 1, status: 1, priority: 1 });
ticketSchema.index({ org: 1, room: 1 });

export default model<ITicket>("Ticket", ticketSchema);
