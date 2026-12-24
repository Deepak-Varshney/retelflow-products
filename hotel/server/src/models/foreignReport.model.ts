import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { VISIT_PURPOSES, type VisitPurpose } from "../config/enums";

export interface IForeignReport {
  org: Types.ObjectId;
  stay: Types.ObjectId;
  guest: Types.ObjectId;
  visaNumberEnc: string;
  visaType: string;
  oci: boolean;
  arrivedFrom: string;
  arrivedAt: Date;
  purpose: VisitPurpose;
  previousStay: string;
  contactPhone: string;
  contactEmail: string;
  remarks: string;
  arrivalDueAt: Date;
  arrivalFiledAt?: Date | null;
  arrivalReference: string;
  departedAt?: Date | null;
  nextDestination: string;
  departureDueAt?: Date | null;
  departureFiledAt?: Date | null;
  /** So the desk is reminded once for each half. */
  arrivalRemindedAt?: Date | null;
  departureRemindedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type ForeignReportDoc = HydratedDocument<IForeignReport>;

const line = { type: String, default: "", trim: true };
const moment = { type: Date, default: null };

const foreignReportSchema = new Schema<IForeignReport>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    stay: { type: Schema.Types.ObjectId, ref: "Stay", required: true },
    guest: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    visaNumberEnc: { type: String, default: "" },
    visaType: line,
    oci: { type: Boolean, default: false },
    arrivedFrom: line,
    arrivedAt: { type: Date, required: true },
    purpose: { type: String, enum: VISIT_PURPOSES, default: "tourism" },
    previousStay: line,
    contactPhone: line,
    contactEmail: line,
    remarks: line,
    arrivalDueAt: { type: Date, required: true },
    arrivalFiledAt: moment,
    arrivalReference: line,
    departedAt: moment,
    nextDestination: line,
    departureDueAt: moment,
    departureFiledAt: moment,
    arrivalRemindedAt: moment,
    departureRemindedAt: moment,
  },
  { timestamps: true },
);
foreignReportSchema.index({ org: 1, stay: 1, guest: 1 }, { unique: true });
foreignReportSchema.index({ org: 1, arrivalFiledAt: 1 });

export default model<IForeignReport>("ForeignReport", foreignReportSchema);
