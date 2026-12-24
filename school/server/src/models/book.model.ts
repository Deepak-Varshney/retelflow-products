import { Schema, model, type Types } from "mongoose";

export interface IBook {
  org: Types.ObjectId;
  title: string;
  author: string;
  isbn: string;
  category: string;
  shelf: string;
  copies: number;
  available: number;
  active: boolean;
}

const bookSchema = new Schema<IBook>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true, index: true },
    title: { type: String, required: true, trim: true },
    author: { type: String, default: "" },
    isbn: { type: String, default: "" },
    category: { type: String, default: "" },
    shelf: { type: String, default: "" },
    copies: { type: Number, default: 1 },
    available: { type: Number, default: 1 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
bookSchema.index({ org: 1, title: 1 });

export default model<IBook>("Book", bookSchema);
