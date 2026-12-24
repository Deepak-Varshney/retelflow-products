import { Schema, model, type Types } from "mongoose";

const Id = Schema.Types.ObjectId;
export interface IGradeBand {
  grade: string;
  minPercent: number;
  point: number;
  label: string;
}

export interface IGradingScale {
  org: Types.ObjectId;
  name: string;
  passPercent: number;
  /** Highest band first. */
  bands: IGradeBand[];
  isDefault: boolean;
}

const gradingScaleSchema = new Schema<IGradingScale>(
  {
    org: { type: Id, ref: "Org", required: true },
    name: { type: String, required: true, trim: true },
    passPercent: { type: Number, required: true },
    bands: [{ _id: false, grade: { type: String, required: true }, minPercent: { type: Number, required: true }, point: { type: Number, default: 0 }, label: { type: String, default: "" } }],
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);
gradingScaleSchema.index({ org: 1, name: 1 }, { unique: true });
gradingScaleSchema.pre("save", function (next) {
  this.bands.sort((a, b) => b.minPercent - a.minPercent);
  next();
});

export default model<IGradingScale>("GradingScale", gradingScaleSchema);
