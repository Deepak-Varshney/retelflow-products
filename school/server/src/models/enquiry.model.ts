import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export const ENQUIRY_STAGES = ["new", "contacted", "visit", "applied", "offered", "enrolled", "lost"] as const;
export const ENQUIRY_SOURCES = ["walk_in", "phone", "website", "referral", "event", "other"] as const;
export const ENQUIRY_GENDERS = ["female", "male", "other", null] as const;

export interface IEnquiry {
  org: Types.ObjectId;
  number: string;
  studentName: string;
  guardianName: string;
  phone: string;
  email: string;
  dob: string | null;
  gender: (typeof ENQUIRY_GENDERS)[number];
  level: Types.ObjectId | null;
  source: (typeof ENQUIRY_SOURCES)[number];
  stage: (typeof ENQUIRY_STAGES)[number];
  followUpOn: string | null;
  assignedTo: Types.ObjectId | null;
  address: string;
  previousSchool: string;
  lostReason: string;
  notes: { _id: Types.ObjectId; text: string; by: string; at: Date }[];
  createdAt: Date;
}

const line = { type: String, default: "", trim: true };

const enquirySchema = new Schema<IEnquiry>(
  {
    org: { type: Id, ref: "Org", required: true },
    number: { type: String, required: true },
    studentName: { type: String, required: true, trim: true },
    guardianName: { type: String, required: true, trim: true },
    phone: { type: String, required: true },
    email: line,
    dob: { type: String, default: null },
    gender: { type: String, enum: ENQUIRY_GENDERS, default: null },
    level: { type: Id, ref: "Level", default: null },
    source: { type: String, enum: ENQUIRY_SOURCES, default: "walk_in" },
    stage: { type: String, enum: ENQUIRY_STAGES, default: "new" },
    followUpOn: { type: String, default: null },
    assignedTo: { type: Id, ref: "User", default: null },
    address: line,
    previousSchool: line,
    lostReason: line,
    notes: [{ text: { type: String, required: true }, by: { type: String, required: true }, at: { type: Date, default: Date.now } }],
  },
  { timestamps: true },
);
enquirySchema.index({ org: 1, number: 1 }, { unique: true });
enquirySchema.index({ org: 1, stage: 1, followUpOn: 1 });
enquirySchema.index({ org: 1, phone: 1 });

export default model<IEnquiry>("Enquiry", enquirySchema);
