import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface IProgramme {
  org: Types.ObjectId;
  name: string;
  code: string;
  department: string;
  order: number;
  active: boolean;
}

const programmeSchema = new Schema<IProgramme>(
  {
    org: { type: Id, ref: "Org", required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    department: { type: String, default: "", trim: true },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
programmeSchema.index({ org: 1, code: 1 }, { unique: true });

export default model<IProgramme>("Programme", programmeSchema);
