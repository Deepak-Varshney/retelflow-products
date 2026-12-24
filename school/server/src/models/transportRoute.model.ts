import { Schema, model, type Types } from "mongoose";

export interface ITransportStop {
  _id: Types.ObjectId;
  name: string;
  pickupTime: string;
  dropTime: string;
  monthlyFeePaise: number;
}

export interface ITransportRoute {
  org: Types.ObjectId;
  name: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  attendantName: string;
  attendantPhone: string;
  capacity: number;
  stops: ITransportStop[];
  active: boolean;
}

const transportRouteSchema = new Schema<ITransportRoute>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true, index: true },
    name: { type: String, required: true, trim: true },
    vehicleNo: { type: String, default: "" },
    driverName: { type: String, default: "" },
    driverPhone: { type: String, default: "" },
    attendantName: { type: String, default: "" },
    attendantPhone: { type: String, default: "" },
    capacity: { type: Number, default: 40 },
    stops: [
      new Schema<ITransportStop>({
        name: { type: String, required: true, trim: true },
        pickupTime: { type: String, default: "" },
        dropTime: { type: String, default: "" },
        monthlyFeePaise: { type: Number, default: 0 },
      }),
    ],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
transportRouteSchema.index({ org: 1, name: 1 }, { unique: true });

export default model<ITransportRoute>("TransportRoute", transportRouteSchema);
