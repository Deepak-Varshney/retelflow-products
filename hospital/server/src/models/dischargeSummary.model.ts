import { Schema, model, type Types } from "mongoose";
import { DISCHARGE_TYPES, NOTE_STATUSES, type DischargeType, type NoteStatus } from "../config/lists";
import { addendumSchema, allergyAckSchema, rxItemSchema, type IAddendum, type IAllergyAck, type IRxItem, type Person } from "./clinicalParts";

export interface IDischargeSummary {
  org: Types.ObjectId;
  admission: Types.ObjectId;
  patient: Types.ObjectId;
  dischargeType: DischargeType;
  finalDiagnosis: string;
  presentingHistory: string;
  hospitalCourse: string;
  procedures: string;
  investigations: string;
  conditionAtDischarge: string;
  items: IRxItem[];
  advice: string;
  followUpOn?: string;
  status: NoteStatus;
  signedBy?: Person & { regNo: string };
  signedAt?: Date;
  allergyAck?: IAllergyAck;
  addenda: IAddendum[];
  version: number;
}

const dischargeSummarySchema = new Schema<IDischargeSummary>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    admission: { type: Schema.Types.ObjectId, ref: "Admission", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    dischargeType: { type: String, enum: DISCHARGE_TYPES, default: "normal" },
    finalDiagnosis: { type: String, default: "" },
    presentingHistory: { type: String, default: "" },
    hospitalCourse: { type: String, default: "" },
    procedures: { type: String, default: "" },
    investigations: { type: String, default: "" },
    conditionAtDischarge: { type: String, default: "" },
    items: [rxItemSchema],
    advice: { type: String, default: "" },
    followUpOn: String,
    status: { type: String, enum: NOTE_STATUSES, default: "draft" },
    signedBy: new Schema({ _id: Schema.Types.ObjectId, name: String, regNo: String }, { _id: false }),
    signedAt: Date,
    allergyAck: allergyAckSchema,
    addenda: [addendumSchema],
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
dischargeSummarySchema.index({ org: 1, admission: 1 }, { unique: true });

export default model<IDischargeSummary>("DischargeSummary", dischargeSummarySchema);
