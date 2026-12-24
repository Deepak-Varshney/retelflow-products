import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { BILLING_MODES, RESERVATION_STATUSES, SOURCES, type BillingMode, type ReservationStatus, type Source } from "../config/enums";

export interface IReservation {
  org: Types.ObjectId;
  number: string;
  clientKey: string;
  guest: Types.ObjectId;
  groupName: string;
  company: string;
  source: Source;
  sourceRef: string;
  billing: BillingMode;
  notes: string;
  /** "holding" is a booking still being saved. It never leaves the server. */
  status: "holding" | ReservationStatus;
  checkIn: string;
  checkOut: string;
  createdBy: Types.ObjectId | null;
  busyUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type ReservationDoc = HydratedDocument<IReservation>;

const reservationSchema = new Schema<IReservation>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    number: { type: String, required: true },
    clientKey: { type: String, required: true },
    guest: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    groupName: { type: String, default: "" },
    company: { type: String, default: "" },
    source: { type: String, enum: SOURCES, required: true },
    sourceRef: { type: String, default: "" },
    billing: { type: String, enum: BILLING_MODES, default: "each" },
    notes: { type: String, default: "" },
    status: { type: String, enum: ["holding", ...RESERVATION_STATUSES], default: "holding" },
    checkIn: { type: String, required: true },
    checkOut: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    busyUntil: { type: Date, default: null },
  },
  { timestamps: true },
);
reservationSchema.index({ org: 1, number: 1 }, { unique: true });
reservationSchema.index({ org: 1, clientKey: 1 }, { unique: true });
reservationSchema.index({ org: 1, status: 1, checkIn: 1 });

export default model<IReservation>("Reservation", reservationSchema);
