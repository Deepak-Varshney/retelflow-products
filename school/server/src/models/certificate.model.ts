import { Schema, model, type Types } from "mongoose";

export const CERTIFICATE_KINDS = ["bonafide", "character", "transfer"] as const;
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

export interface ICertificate {
  org: Types.ObjectId;
  number: string;
  kind: CertificateKind;
  student: Types.ObjectId;
  issuedOn: string;
  purpose: string;
  issuedBy: Types.ObjectId;
  /** Values frozen on the day of issue. */
  snapshot: {
    studentName: string;
    guardianName: string;
    dob: string;
    admissionNo: string;
    sectionLabel: string;
    yearName: string;
    admittedOn: string;
    leftOn: string | null;
    conduct: string;
    reasonForLeaving: string;
  };
}

const ref = Schema.Types.ObjectId;

const certificateSchema = new Schema<ICertificate>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    number: { type: String, required: true },
    kind: { type: String, enum: CERTIFICATE_KINDS, required: true },
    student: { type: ref, ref: "Student", required: true },
    issuedOn: { type: String, required: true },
    purpose: { type: String, default: "" },
    issuedBy: { type: ref, ref: "User", required: true },
    snapshot: {
      type: new Schema(
        {
          studentName: String,
          guardianName: { type: String, default: "" },
          dob: String,
          admissionNo: String,
          sectionLabel: { type: String, default: "" },
          yearName: { type: String, default: "" },
          admittedOn: String,
          leftOn: { type: String, default: null },
          conduct: { type: String, default: "" },
          reasonForLeaving: { type: String, default: "" },
        },
        { _id: false },
      ),
      required: true,
    },
  },
  { timestamps: true },
);
certificateSchema.index({ org: 1, number: 1 }, { unique: true });
certificateSchema.index({ org: 1, student: 1 }, { unique: true, partialFilterExpression: { kind: "transfer" } });

export default model<ICertificate>("Certificate", certificateSchema);
