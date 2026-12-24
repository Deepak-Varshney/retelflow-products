import { Schema, model, type Types } from "mongoose";
import { APPOINTMENT_PRIORITIES, APPOINTMENT_STATUSES, type AppointmentPriority, type AppointmentStatus } from "../config/lists";
import { personSchema, uniqueWhenSet, type Person } from "./clinicalParts";

export interface IAppointment {
  org: Types.ObjectId;
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  date: string;
  slot?: string;
  /** `doctor:date:slot` while the slot is held. */
  slotKey?: string;
  /** `patient:doctor:date` while the visit is open, so a patient cannot be booked twice at once. */
  activeKey?: string;
  walkIn: boolean;
  tokenNo?: number;
  priority: AppointmentPriority;
  status: AppointmentStatus;
  reason: string;
  isFollowUp: boolean;
  feePaise: number;
  /** Place in the queue. */
  queueAt?: Date;
  arrivedAt?: Date;
  startedAt?: Date;
  doneAt?: Date;
  trackCode: string;
  cancelReason: string;
  by: Person;
  requestKey?: string;
  createdAt: Date;
}

const appointmentSchema = new Schema<IAppointment>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    date: { type: String, required: true },
    slot: String,
    slotKey: String,
    activeKey: String,
    walkIn: { type: Boolean, default: false },
    tokenNo: Number,
    priority: { type: String, enum: APPOINTMENT_PRIORITIES, default: "normal" },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: "booked" },
    reason: { type: String, default: "" },
    isFollowUp: { type: Boolean, default: false },
    feePaise: { type: Number, default: 0, min: 0 },
    queueAt: Date,
    arrivedAt: Date,
    startedAt: Date,
    doneAt: Date,
    trackCode: { type: String, required: true, unique: true },
    cancelReason: { type: String, default: "" },
    by: { type: personSchema, required: true },
    requestKey: String,
  },
  { timestamps: true },
);
appointmentSchema.index({ org: 1, slotKey: 1 }, uniqueWhenSet("slotKey"));
appointmentSchema.index({ org: 1, activeKey: 1 }, uniqueWhenSet("activeKey"));
appointmentSchema.index({ org: 1, doctor: 1, date: 1, tokenNo: 1 }, uniqueWhenSet("tokenNo"));
appointmentSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
appointmentSchema.index({ org: 1, doctor: 1, date: 1 }, { name: "one_in_consult", unique: true, partialFilterExpression: { status: "in_consult" } });
appointmentSchema.index({ org: 1, date: 1, status: 1 });
appointmentSchema.index({ org: 1, patient: 1, date: -1 });

export default model<IAppointment>("Appointment", appointmentSchema);
