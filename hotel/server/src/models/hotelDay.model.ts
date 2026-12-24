import { Schema, model, type HydratedDocument, type Types } from "mongoose";

export interface IHotelDay {
  org: Types.ObjectId;
  businessDate: string;
}
export type HotelDayDoc = HydratedDocument<IHotelDay>;

const hotelDaySchema = new Schema<IHotelDay>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true, unique: true },
    businessDate: { type: String, required: true },
  },
  { timestamps: true },
);

export default model<IHotelDay>("HotelDay", hotelDaySchema);
