import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const GENDERS = ["female", "male", "other"] as const;
export const STUDENT_STATUSES = ["active", "left", "alumni"] as const;
export const SOCIAL_CATEGORIES = ["general", "obc", "sc", "st", "not_stated"] as const;
export const FEE_CATEGORIES = ["regular", "rte", "staff_ward"] as const;
export const CONSENT_STATES = ["not_asked", "given", "refused"] as const;
export const GUARDIAN_RELATIONS = ["mother", "father", "guardian"] as const;
export const DEFAULT_DOCUMENTS = ["Birth certificate", "Previous transfer certificate", "Address proof", "Photographs"];

export interface IStudent {
  org: Types.ObjectId;
  admissionNo: string;
  name: string;
  dob: string;
  gender: (typeof GENDERS)[number];
  bloodGroup: string;
  address: string;
  medicalNote: string;
  status: (typeof STUDENT_STATUSES)[number];
  admittedOn: string;
  leftOn: string | null;
  previousSchool: string;
  socialCategory: (typeof SOCIAL_CATEGORIES)[number];
  feeCategory: (typeof FEE_CATEGORIES)[number];
  penNumber: string;
  apaarId: string;
  apaarConsent: (typeof CONSENT_STATES)[number];
  dataConsent: (typeof CONSENT_STATES)[number];
  dataConsentBy: string;
  dataConsentAt: Date | null;
  guardians: { guardian: Types.ObjectId; relation: (typeof GUARDIAN_RELATIONS)[number]; isPrimary: boolean }[];
  documents: { name: string; received: boolean; receivedOn: string | null }[];
  transport: { route: Types.ObjectId; stop: Types.ObjectId } | null;
  user: Types.ObjectId | null;
  enquiry: Types.ObjectId | null;
  /** Stops a walk-in admission sent twice at once from making two students. */
  admissionKey?: string;
  lastFeeReminderOn: string | null;
  createdAt: Date;
}

const line = { type: String, default: "", trim: true };

const studentSchema = new Schema<IStudent>(
  {
    org: { type: Id, ref: "Org", required: true },
    admissionNo: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    dob: { type: String, required: true },
    gender: { type: String, enum: GENDERS, required: true },
    bloodGroup: line,
    address: line,
    medicalNote: line,
    status: { type: String, enum: STUDENT_STATUSES, default: "active" },
    admittedOn: { type: String, required: true },
    leftOn: { type: String, default: null },
    previousSchool: line,
    socialCategory: { type: String, enum: SOCIAL_CATEGORIES, default: "not_stated" },
    feeCategory: { type: String, enum: FEE_CATEGORIES, default: "regular" },
    penNumber: line,
    apaarId: line,
    apaarConsent: { type: String, enum: CONSENT_STATES, default: "not_asked" },
    dataConsent: { type: String, enum: CONSENT_STATES, default: "not_asked" },
    dataConsentBy: line,
    dataConsentAt: { type: Date, default: null },
    guardians: {
      type: [{ _id: false, guardian: { type: Id, ref: "Guardian", required: true }, relation: { type: String, enum: GUARDIAN_RELATIONS, default: "guardian" }, isPrimary: { type: Boolean, default: false } }],
      validate: {
        validator: (rows: IStudent["guardians"]) => rows.length >= 1 && rows.length <= 4 && rows.filter((g) => g.isPrimary).length === 1,
        message: "Add one to four guardians and mark one as the main contact",
      },
    },
    documents: {
      type: [{ _id: false, name: { type: String, required: true }, received: { type: Boolean, default: false }, receivedOn: { type: String, default: null } }],
      default: () => DEFAULT_DOCUMENTS.map((name) => ({ name, received: false, receivedOn: null })),
    },
    transport: { type: new Schema({ route: { type: Id, ref: "TransportRoute", required: true }, stop: { type: Id, required: true } }, { _id: false }), default: null },
    user: { type: Id, ref: "User", default: null },
    enquiry: { type: Id, ref: "Enquiry", default: null },
    admissionKey: String,
    lastFeeReminderOn: { type: String, default: null },
  },
  { timestamps: true },
);
studentSchema.index({ org: 1, admissionNo: 1 }, { unique: true });
studentSchema.index({ org: 1, enquiry: 1 }, { unique: true, partialFilterExpression: { enquiry: { $type: "objectId" } } });
studentSchema.index({ org: 1, admissionKey: 1 }, { unique: true, partialFilterExpression: { admissionKey: { $type: "string" } } });
studentSchema.index({ org: 1, status: 1, name: 1 });
studentSchema.index({ org: 1, "guardians.guardian": 1 });
studentSchema.index({ org: 1, "transport.route": 1 });

export default model<IStudent>("Student", studentSchema);
