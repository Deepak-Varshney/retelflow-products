import { Schema, model, type Types } from "mongoose";

export const EVENT_KINDS = ["holiday", "event", "ptm", "exam"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface ICalendarEvent {
  org: Types.ObjectId;
  title: string;
  kind: EventKind;
  from: string;
  to: string;
  details: string;
}

const calendarEventSchema = new Schema<ICalendarEvent>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true, index: true },
    title: { type: String, required: true, trim: true },
    kind: { type: String, enum: EVENT_KINDS, required: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    details: { type: String, default: "" },
  },
  { timestamps: true },
);
calendarEventSchema.index({ org: 1, from: 1 });

export default model<ICalendarEvent>("CalendarEvent", calendarEventSchema);
