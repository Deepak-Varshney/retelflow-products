import { Schema, model, type Types } from "mongoose";
import { NOTE_STATUSES, type NoteStatus } from "../config/lists";
import { addendumSchema, allergyAckSchema, rxItemSchema, uniqueWhenSet, type IAddendum, type IAllergyAck, type IRxItem } from "./clinicalParts";

export interface IConsultation {
  org: Types.ObjectId;
  rxNo?: string;
  appointment: Types.ObjectId;
  patient: Types.ObjectId;
  patientName: string;
  doctor: Types.ObjectId;
  /** The doctor's details as they were at signing. */
  doctorSnapshot?: { name: string; qualification: string; department: string; regNo: string; regCouncil: string };
  date: string;
  complaint: string;
  history: string;
  examination: string;
  diagnoses: string[];
  items: IRxItem[];
  advice: string;
  followUpOn?: string;
  privateNote: string;
  status: NoteStatus;
  signedAt?: Date;
  allergyAck?: IAllergyAck;
  addenda: IAddendum[];
  remindedAt?: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const consultationSchema = new Schema<IConsultation>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    rxNo: String,
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    patientName: { type: String, default: "" },
    doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    doctorSnapshot: new Schema({ name: String, qualification: String, department: String, regNo: String, regCouncil: String }, { _id: false }),
    date: { type: String, required: true },
    complaint: { type: String, default: "" },
    history: { type: String, default: "" },
    examination: { type: String, default: "" },
    diagnoses: [String],
    items: [rxItemSchema],
    advice: { type: String, default: "" },
    followUpOn: String,
    privateNote: { type: String, default: "" },
    status: { type: String, enum: NOTE_STATUSES, default: "draft" },
    signedAt: Date,
    allergyAck: allergyAckSchema,
    addenda: [addendumSchema],
    remindedAt: Date,
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
consultationSchema.index({ org: 1, appointment: 1 }, { unique: true });
consultationSchema.index({ org: 1, rxNo: 1 }, uniqueWhenSet("rxNo"));
consultationSchema.index({ org: 1, patient: 1, signedAt: -1 });
consultationSchema.index({ org: 1, followUpOn: 1 });
consultationSchema.index({ org: 1, doctor: 1, status: 1 });

export default model<IConsultation>("Consultation", consultationSchema);
