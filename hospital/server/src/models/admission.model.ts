import { Schema, model, type Types } from "mongoose";
import { ADMISSION_STATUSES, DISCHARGE_TYPES, WARD_TYPES, type AdmissionStatus, type DischargeType, type WardType } from "../config/lists";
import { uniqueWhenSet } from "./clinicalParts";

export interface IStay {
  bed: Types.ObjectId;
  bedLabel: string;
  ward: Types.ObjectId;
  wardName: string;
  wardType: WardType;
  ratePaise: number;
  from: Date;
  to?: Date;
  /** Why the patient was moved here. */
  reason?: string;
}

export interface IAdmission {
  org: Types.ObjectId;
  ipdNo: string;
  patient: Types.ObjectId;
  /** The patient id while not discharged, so nobody is admitted twice. */
  activeKey?: string;
  doctor: Types.ObjectId;
  coDoctors: Types.ObjectId[];
  ward: Types.ObjectId;
  bed: Types.ObjectId;
  appointment?: Types.ObjectId;
  admittedAt: Date;
  dischargedAt?: Date;
  status: AdmissionStatus;
  reason: string;
  provisionalDiagnosis: string;
  attendant: { name: string; phone: string; relation: string };
  stays: IStay[];
  dischargeType?: DischargeType;
  dueReason: string;
  finalBill?: Types.ObjectId;
  depositPaise: number;
  postedPayments: Types.ObjectId[];
  requestKey?: string;
  createdAt: Date;
}

const admissionSchema = new Schema<IAdmission>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    ipdNo: { type: String, required: true },
    patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    activeKey: String,
    doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    coDoctors: [{ type: Schema.Types.ObjectId, ref: "Doctor" }],
    ward: { type: Schema.Types.ObjectId, ref: "Ward", required: true },
    bed: { type: Schema.Types.ObjectId, ref: "Bed", required: true },
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment" },
    admittedAt: { type: Date, required: true },
    dischargedAt: Date,
    status: { type: String, enum: ADMISSION_STATUSES, default: "admitted" },
    reason: { type: String, default: "" },
    provisionalDiagnosis: { type: String, default: "" },
    attendant: { name: { type: String, default: "" }, phone: { type: String, default: "" }, relation: { type: String, default: "" } },
    stays: [
      {
        _id: false,
        bed: { type: Schema.Types.ObjectId, ref: "Bed", required: true },
        bedLabel: { type: String, required: true },
        ward: { type: Schema.Types.ObjectId, ref: "Ward", required: true },
        wardName: { type: String, required: true },
        wardType: { type: String, enum: WARD_TYPES, required: true },
        ratePaise: { type: Number, required: true },
        from: { type: Date, required: true },
        to: Date,
        reason: String,
      },
    ],
    dischargeType: { type: String, enum: DISCHARGE_TYPES },
    dueReason: { type: String, default: "" },
    finalBill: { type: Schema.Types.ObjectId, ref: "Bill" },
    depositPaise: { type: Number, default: 0, min: 0 },
    postedPayments: [Schema.Types.ObjectId],
    requestKey: String,
  },
  { timestamps: true },
);
admissionSchema.index({ org: 1, ipdNo: 1 }, { unique: true });
admissionSchema.index({ org: 1, activeKey: 1 }, uniqueWhenSet("activeKey"));
admissionSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
admissionSchema.index({ org: 1, status: 1 });
admissionSchema.index({ org: 1, doctor: 1, status: 1 });
admissionSchema.index({ org: 1, patient: 1, admittedAt: -1 });

export default model<IAdmission>("Admission", admissionSchema);
