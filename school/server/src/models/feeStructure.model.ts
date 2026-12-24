import { Schema, model, type Types } from "mongoose";

export interface IInstallment {
  _id: Types.ObjectId;
  name: string;
  dueDate: string;
  transportMonths: number;
  lines: { head: Types.ObjectId; amountPaise: number }[];
}

export interface IFeeStructure {
  org: Types.ObjectId;
  year: Types.ObjectId;
  name: string;
  levels: Types.ObjectId[];
  installments: IInstallment[];
  billed: boolean;
}

const ref = Schema.Types.ObjectId;

const installmentSchema = new Schema<IInstallment>({
  name: { type: String, required: true, trim: true },
  dueDate: { type: String, required: true },
  transportMonths: { type: Number, default: 0 },
  lines: [new Schema({ head: { type: ref, ref: "FeeHead", required: true }, amountPaise: { type: Number, required: true } }, { _id: false })],
});

const feeStructureSchema = new Schema<IFeeStructure>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    year: { type: ref, ref: "AcademicYear", required: true },
    name: { type: String, required: true, trim: true },
    levels: { type: [{ type: ref, ref: "Level" }], required: true },
    installments: { type: [installmentSchema], default: [] },
    billed: { type: Boolean, default: false },
  },
  { timestamps: true },
);
feeStructureSchema.index({ org: 1, year: 1, name: 1 }, { unique: true });

export default model<IFeeStructure>("FeeStructure", feeStructureSchema);
