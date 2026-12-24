import { Schema, model, type Types } from "mongoose";
import { LAB_ORDER_STATUSES, LAB_PRIORITIES, RESULT_FLAGS, RESULT_KINDS, type LabOrderStatus, type LabPriority, type ResultFlag, type ResultKind } from "../config/lists";
import { amount, bySchema, refTo, uniqueWhenSet, type By } from "./parts";

/** Name, unit and range are copied from the test when the order is made. */
export interface ILabResult {
  key: string;
  name: string;
  unit: string;
  kind: ResultKind;
  choices: string[];
  value: string | null;
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  rangeText: string;
  flag: ResultFlag | null;
}

export interface ILabOrderTest {
  test: Types.ObjectId;
  name: string;
  sampleType: string;
  pricePaise: number;
  results: ILabResult[];
}

export interface ILabOrder {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  orderNo: string;
  patient: Types.ObjectId;
  doctor?: Types.ObjectId;
  referredBy: string;
  appointment?: Types.ObjectId;
  admission?: Types.ObjectId;
  priority: LabPriority;
  clinicalNote: string;
  status: LabOrderStatus;
  tests: ILabOrderTest[];
  hasAbnormal: boolean;
  hasCritical: boolean;
  by: By;
  sampleNo?: string;
  collectedAt?: Date;
  collectedBy?: By;
  resultedAt?: Date;
  resultedBy?: By;
  verifiedAt?: Date;
  verifiedBy?: By;
  seenAt?: Date;
  seenBy?: By;
  cancelReason?: string;
  comment: string;
  revisions: { reason: string; by: By; at: Date; before: unknown }[];
  version: number;
  requestKey?: string;
  createdAt: Date;
}

const limit = { type: Number, default: null };

const resultSchema = new Schema<ILabResult>(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    unit: { type: String, default: "" },
    kind: { type: String, enum: RESULT_KINDS, required: true },
    choices: [String],
    value: { type: String, default: null },
    low: limit,
    high: limit,
    criticalLow: limit,
    criticalHigh: limit,
    rangeText: { type: String, default: "" },
    flag: { type: String, enum: [...RESULT_FLAGS, null], default: null },
  },
  { _id: false },
);

const orderTestSchema = new Schema<ILabOrderTest>(
  {
    test: refTo("LabTest", true),
    name: { type: String, required: true },
    sampleType: { type: String, default: "" },
    pricePaise: amount({ required: true, min: 0 }),
    results: [resultSchema],
  },
  { _id: false },
);

const labOrderSchema = new Schema<ILabOrder>(
  {
    org: refTo("Org", true),
    orderNo: { type: String, required: true },
    patient: refTo("Patient", true),
    doctor: refTo("Doctor"),
    referredBy: { type: String, default: "" },
    appointment: refTo("Appointment"),
    admission: refTo("Admission"),
    priority: { type: String, enum: LAB_PRIORITIES, default: "routine" },
    clinicalNote: { type: String, default: "" },
    status: { type: String, enum: LAB_ORDER_STATUSES, default: "ordered" },
    tests: [orderTestSchema],
    hasAbnormal: { type: Boolean, default: false },
    hasCritical: { type: Boolean, default: false },
    by: { type: bySchema, required: true },
    sampleNo: String,
    collectedAt: Date,
    collectedBy: bySchema,
    resultedAt: Date,
    resultedBy: bySchema,
    verifiedAt: Date,
    verifiedBy: bySchema,
    seenAt: Date,
    seenBy: bySchema,
    cancelReason: String,
    comment: { type: String, default: "" },
    revisions: [{ _id: false, reason: { type: String, required: true }, by: { type: bySchema, required: true }, at: { type: Date, required: true }, before: Schema.Types.Mixed }],
    version: { type: Number, default: 0 },
    requestKey: String,
  },
  { timestamps: true },
);
labOrderSchema.index({ org: 1, orderNo: 1 }, { unique: true });
labOrderSchema.index({ org: 1, sampleNo: 1 }, uniqueWhenSet("sampleNo"));
labOrderSchema.index({ org: 1, requestKey: 1 }, uniqueWhenSet("requestKey"));
labOrderSchema.index({ org: 1, status: 1, createdAt: -1 });
labOrderSchema.index({ org: 1, patient: 1, createdAt: -1 });
labOrderSchema.index({ org: 1, doctor: 1, seenAt: 1 });
labOrderSchema.index({ org: 1, admission: 1 });
labOrderSchema.index({ org: 1, appointment: 1 });

export default model<ILabOrder>("LabOrder", labOrderSchema);
