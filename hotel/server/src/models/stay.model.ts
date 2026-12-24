import { Schema, model, type HydratedDocument, type Types } from "mongoose";
import { MEAL_PLANS, STAY_STATUSES, type MealPlan, type StayStatus } from "../config/enums";

export interface INightPrice {
  date: string;
  roomPaise: number;
  extraPaise: number;
  mealPaise: number;
  discountPaise: number;
  taxablePaise: number;
  rateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  source: "rack" | "rule" | "manual";
}

/** One room in a reservation. */
export interface IStay {
  org: Types.ObjectId;
  reservation: Types.ObjectId;
  guest: Types.ObjectId;
  /** The first one is the main guest. */
  occupants: Types.ObjectId[];
  room: Types.ObjectId;
  type: Types.ObjectId;
  roomLocked: boolean;
  ratePlan: Types.ObjectId;
  mealPlan: MealPlan;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  infants: number;
  extraBeds: number;
  status: "holding" | StayStatus;
  nightPrices: INightPrice[];
  eta: string;
  notes: string;
  checkedInAt: Date | null;
  checkedInBy: Types.ObjectId | null;
  checkedOutAt: Date | null;
  checkedOutBy: Types.ObjectId | null;
  cancelledAt: Date | null;
  cancelReason: string;
  /** Not selected by default: anyone holding it can open the guest page. */
  guestToken: string;
  guestDetailsAt: Date | null;
  /** clientKey of the "add a room" request that made this stay. */
  batchKey?: string;
  /** Fee still to be posted after a cancel or no-show. null when that work is finished. */
  pendingFeePaise: number | null;
  busyUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type StayDoc = HydratedDocument<IStay>;

const paise = { type: Number, default: 0 };
const nightPriceSchema = new Schema<INightPrice>(
  {
    date: { type: String, required: true },
    roomPaise: paise,
    extraPaise: paise,
    mealPaise: paise,
    discountPaise: paise,
    taxablePaise: paise,
    rateBps: paise,
    cgstPaise: paise,
    sgstPaise: paise,
    totalPaise: paise,
    source: { type: String, enum: ["rack", "rule", "manual"], default: "rack" },
  },
  { _id: false },
);

const staySchema = new Schema<IStay>(
  {
    org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
    reservation: { type: Schema.Types.ObjectId, ref: "Reservation", required: true },
    guest: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    occupants: [{ type: Schema.Types.ObjectId, ref: "Guest" }],
    room: { type: Schema.Types.ObjectId, ref: "Room", required: true },
    type: { type: Schema.Types.ObjectId, ref: "RoomType", required: true },
    roomLocked: { type: Boolean, default: false },
    ratePlan: { type: Schema.Types.ObjectId, ref: "RatePlan", required: true },
    mealPlan: { type: String, enum: MEAL_PLANS, required: true },
    checkIn: { type: String, required: true },
    checkOut: { type: String, required: true },
    adults: { type: Number, required: true },
    children: { type: Number, default: 0 },
    infants: { type: Number, default: 0 },
    extraBeds: { type: Number, default: 0 },
    status: { type: String, enum: ["holding", ...STAY_STATUSES], default: "holding" },
    nightPrices: [nightPriceSchema],
    eta: { type: String, default: "" },
    notes: { type: String, default: "" },
    checkedInAt: { type: Date, default: null },
    checkedInBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    checkedOutAt: { type: Date, default: null },
    checkedOutBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: "" },
    guestToken: { type: String, required: true, select: false },
    guestDetailsAt: { type: Date, default: null },
    batchKey: String,
    pendingFeePaise: { type: Number, default: null },
    busyUntil: { type: Date, default: null },
  },
  { timestamps: true },
);
staySchema.index({ org: 1, guestToken: 1 }, { unique: true });
staySchema.index({ org: 1, status: 1, checkIn: 1 });
staySchema.index({ org: 1, status: 1, checkOut: 1 });
staySchema.index({ org: 1, reservation: 1 });
staySchema.index({ org: 1, guest: 1 });
staySchema.index({ org: 1, room: 1, checkIn: 1 });

export default model<IStay>("Stay", staySchema);
