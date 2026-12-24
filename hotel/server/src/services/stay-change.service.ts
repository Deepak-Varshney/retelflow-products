import type { HydratedDocument } from "mongoose";
import { can, type AuthUser } from "../middleware/auth";
import Folio from "../models/folio.model";
import Guest from "../models/guest.model";
import RatePlan, { type IRatePlan } from "../models/ratePlan.model";
import Room from "../models/room.model";
import RoomNight from "../models/roomNight.model";
import RoomType from "../models/roomType.model";
import Stay, { type INightPrice, type IStay, type StayDoc } from "../models/stay.model";
import { byId, minutesOf, nightsText, shortDay, sum, type Oid, type Row } from "../utils/hotel";
import { fail } from "../utils/http";
import { withLock } from "../utils/lock";
import { addDays, dayRange, daysBetween, today } from "../utils/time";
import { businessDate } from "./day.service";
import { folioTotals, postedNights, voidCharge } from "./folio.service";
import { roomVacated } from "./housekeeping.service";
import { claimNights, confirmNights, freeRooms, nightsOf, releaseNights } from "./night.service";
import { checkDiscount, checkOccupancy, pricing } from "./rate.service";
import { roomStates } from "./room.service";
import { hotelSettings, type HotelSettings } from "./settings.service";
import { feeCharge, postFee, type StayLike } from "./stay-bill.service";
import { LIVE, refreshReservation } from "./stay.service";
import { withTax } from "./tax.service";

export const MAX_NIGHTS = 90;
export const MAX_DAYS_AHEAD = 540;

const EXPIRED = "This took too long and was not saved. Try again.";

export function checkDates(checkIn: string, checkOut: string) {
  if (checkOut <= checkIn) fail(422, "Check-out must be after check-in.");
  if (daysBetween(checkIn, checkOut) > MAX_NIGHTS) fail(422, `A stay can be up to ${MAX_NIGHTS} nights.`);
  if (checkIn > addDays(today(), MAX_DAYS_AHEAD)) fail(422, `Bookings can be made up to ${MAX_DAYS_AHEAD} days ahead.`);
}

export async function checkArrival(org: Oid, checkIn: string) {
  const date = await businessDate(org);
  if (checkIn < (date < today() ? date : today())) fail(422, "Arrival cannot be before today.");
}

const mustBeLive = (stay: Pick<IStay, "status">) => {
  if (!(LIVE as string[]).includes(stay.status)) fail(409, "This stay is finished and cannot be changed.");
};

async function terms(org: Oid, stay: Pick<IStay, "type" | "ratePlan">) {
  const [type, plan] = await Promise.all([RoomType.findOne({ _id: stay.type, org }).lean(), RatePlan.findOne({ _id: stay.ratePlan, org }).lean()]);
  if (!type || !plan) return fail(404, "The room type or rate plan was not found.");
  return { type, plan };
}

const postedOf = async (org: Oid, stay: Oid) => new Set((await postedNights(org, [stay])).get(String(stay)) ?? []);
const plain = (stay: HydratedDocument<IStay>) => stay.toObject<Row<IStay>>();

/** Runs `undo` steps in reverse when `work` fails, then passes the error on. */
export async function undoable<R>(work: (undo: (step: () => Promise<unknown>) => void) => Promise<R>): Promise<R> {
  const steps: (() => Promise<unknown>)[] = [];
  try {
    return await work((step) => void steps.push(step));
  } catch (err) {
    for (const step of steps.reverse()) await step().catch((failed) => console.error("[stay] could not undo:", failed));
    throw err;
  }
}

// ── Details and prices ──────────────────────────────────

export type StayEdit = {
  adults?: number;
  children?: number;
  infants?: number;
  extraBeds?: number;
  eta?: string;
  notes?: string;
  roomLocked?: boolean;
  ratePlan?: Oid;
  occupants?: Oid[];
};

export const editStay = (org: Oid, id: Oid, edit: StayEdit) =>
  withLock(Stay, org, id, async (stay) => {
    mustBeLive(stay);
    const { ratePlan, occupants, ...fields } = edit;
    const partyChanged = (edit.adults ?? stay.adults) !== stay.adults || (edit.children ?? stay.children) !== stay.children;
    const planChanged = Boolean(ratePlan && !ratePlan.equals(stay.ratePlan));
    stay.set(fields);
    if (occupants) {
      if (!occupants.length) fail(422, "Add at least one guest.");
      const unique = [...new Set(occupants.map(String))];
      if ((await Guest.countDocuments({ org, _id: { $in: occupants } })) !== unique.length) fail(404, "This guest was not found.");
      stay.occupants = occupants.filter((g, i) => occupants.findIndex((o) => o.equals(g)) === i);
      stay.guest = stay.occupants[0];
    }
    if (ratePlan) stay.ratePlan = ratePlan;
    if (partyChanged || planChanged) {
      const { type, plan } = await terms(org, stay);
      if (planChanged && !plan.active) fail(422, `${plan.name} is not in use. Choose another plan.`);
      checkOccupancy(type, stay);
      stay.mealPlan = plan.mealPlan;
      if (partyChanged && edit.extraBeds === undefined) stay.extraBeds = Math.max(0, stay.adults - type.baseOccupancy);
      const [prices, posted] = await Promise.all([pricing(org, stay.checkIn, stay.checkOut), postedOf(org, id)]);
      stay.set("nightPrices", plain(stay).nightPrices.map((night) => (posted.has(night.date) ? night : prices.reprice(night, type, plan, stay))));
    }
    await stay.save();
  });

export type RateChange = { from: string; to: string; nightlyPaise: number; includesTax: boolean };

/** Sets an agreed price on nights that are not billed yet. `to` is included. */
export const changeRates = (org: Oid, id: Oid, { from, to, nightlyPaise, includesTax }: RateChange, user: AuthUser) =>
  withLock(Stay, org, id, async (stay) => {
    mustBeLive(stay);
    if (to < from) fail(422, "The last night must be on or after the first night.");
    if (from < stay.checkIn || to >= stay.checkOut) fail(422, `Choose nights from ${shortDay(stay.checkIn)} to ${shortDay(addDays(stay.checkOut, -1))}.`);
    const [{ type, plan }, prices, posted] = await Promise.all([terms(org, stay), pricing(org, from, to), postedOf(org, id)]);
    const dates = nightsOf(from, addDays(to, 1));
    const billed = dates.find((date) => posted.has(date));
    if (billed) fail(409, `Night of ${shortDay(billed)} is already billed.`);
    const agreed = new Map(dates.map((date) => [date, prices.manual(date, { paise: nightlyPaise, includesTax })]));
    checkDiscount(user, prices.settings, dates.map((date) => prices.night(type, plan, date, stay)), [...agreed.values()]);
    stay.set("nightPrices", plain(stay).nightPrices.map((night) => agreed.get(night.date) ?? night));
    await stay.save();
  });

// ── Dates and room ──────────────────────────────────────

export async function changeDates(org: Oid, id: Oid, dates: { checkIn?: string; checkOut: string }): Promise<void> {
  const reservation = await withLock(Stay, org, id, async (stay) => {
    mustBeLive(stay);
    const before = plain(stay);
    const checkIn = dates.checkIn ?? stay.checkIn;
    const { checkOut } = dates;
    if (checkIn !== stay.checkIn) {
      if (stay.status === "in_house") fail(409, "The guest has already checked in, so the arrival date cannot change.");
      await checkArrival(org, checkIn);
    }
    checkDates(checkIn, checkOut);
    const [{ type, plan }, prices, held, posted, room] = await Promise.all([
      terms(org, stay),
      pricing(org, checkIn, checkOut),
      RoomNight.find({ org, holder: id }, "date").lean(),
      postedOf(org, id),
      Room.findOne({ _id: stay.room, org }).lean(),
    ]);
    const lastPosted = [...posted].sort().at(-1);
    if (lastPosted && checkOut <= lastPosted) fail(409, `Night of ${shortDay(lastPosted)} is already billed. Check-out cannot be earlier than ${shortDay(addDays(lastPosted, 1))}.`);
    const nights = nightsOf(checkIn, checkOut);
    if (stay.status === "booked" && (checkIn !== stay.checkIn || checkOut < stay.checkOut)) prices.checkMinNights(type._id, checkIn, nights.length);

    const have = new Set(held.map((n) => n.date));
    const claim = await claimNights({ org, room: stay.room, type: stay.type, dates: nights.filter((date) => !have.has(date)), kind: "stay", holder: id });
    if ("taken" in claim) return fail(409, `Room ${room?.number} is booked for ${shortDay(claim.taken)}. Move the guest to another room first.`);
    await undoable(async (undo) => {
      undo(() => releaseNights(org, claim.ids));
      const known = new Map(before.nightPrices.map((n) => [n.date, n]));
      stay.set({ checkIn, checkOut, nightPrices: nights.map((date) => known.get(date) ?? prices.night(type, plan, date, stay)) });
      undo(() => Stay.updateOne({ _id: id, org }, { $set: { checkIn: before.checkIn, checkOut: before.checkOut, nightPrices: before.nightPrices } }));
      await stay.save();
      if (!(await confirmNights(org, claim.ids))) fail(409, EXPIRED);
    });
    await RoomNight.deleteMany({ org, holder: id, date: { $nin: nights } });
    return stay.reservation;
  });
  await refreshReservation(org, reservation);
}

/** Nights a move would affect: all of them before arrival, the ones from the business date on for a guest in the house. */
async function movable(org: Oid, stay: Pick<IStay, "status" | "checkIn" | "checkOut">) {
  const date = await businessDate(org);
  const from = stay.status === "in_house" && date > stay.checkIn ? date : stay.checkIn;
  if (from >= stay.checkOut) fail(409, `This stay was due to end on ${shortDay(stay.checkOut)}. Extend it first.`);
  return from;
}

export async function moveOptions(org: Oid, id: Oid) {
  const stay = await Stay.findOne({ _id: id, org, status: { $ne: "holding" } }).lean();
  if (!stay) return fail(404, "This stay was not found.");
  mustBeLive(stay);
  const from = await movable(org, stay);
  const [rooms, types, states] = await Promise.all([freeRooms(org, from, stay.checkOut), RoomType.find({ org, active: true }).sort({ sort: 1 }).lean(), roomStates(org)]);
  const typeOf = byId(types);
  const rank = (state?: string) => (state === "vacant_ready" ? 0 : 1);
  return rooms
    .flatMap((room) => {
      const type = typeOf.get(String(room.type));
      if (!type || type.maxOccupancy < stay.adults + stay.children || (stay.status === "in_house" && room.currentStay)) return [];
      const state = states.get(String(room._id)) ?? "vacant_dirty";
      return [{ room: { _id: room._id, number: room.number, floor: room.floor, state }, type: { _id: type._id, name: type.name }, sameType: type._id.equals(stay.type) }];
    })
    .sort((a, b) => Number(b.sameType) - Number(a.sameType) || types.findIndex((t) => t._id.equals(a.type._id)) - types.findIndex((t) => t._id.equals(b.type._id)) || rank(a.room.state) - rank(b.room.state));
}

/** Moves a locked stay. Used on its own and as part of check-in. */
export async function moveLocked(stay: StayDoc, roomId: Oid, reprice: boolean) {
  const { org, _id: id } = stay;
  mustBeLive(stay);
  if (stay.room.equals(roomId)) return fail(422, "The guest is already in this room.");
  const before = plain(stay);
  const inHouse = stay.status === "in_house";
  const from = await movable(org, stay);
  const [room, oldRoom, { plan }] = await Promise.all([Room.findOne({ _id: roomId, org, active: true }).lean(), Room.findOne({ _id: stay.room, org }).lean(), terms(org, stay)]);
  if (!room) return fail(404, "This room was not found.");
  const type = await RoomType.findOne({ _id: room.type, org }).lean();
  if (!type) return fail(404, "This room type was not found.");
  checkOccupancy(type, stay);

  const claim = await claimNights({ org, room: roomId, type: type._id, dates: nightsOf(from, stay.checkOut), kind: "stay", holder: id });
  if ("taken" in claim) return fail(409, `Room ${room.number} was just booked for ${shortDay(claim.taken)}. Choose another room.`);
  await undoable(async (undo) => {
    undo(() => releaseNights(org, claim.ids));
    if (inHouse) {
      const taken = await Room.updateOne({ _id: roomId, org, active: true, currentStay: null }, { currentStay: id });
      if (!taken.matchedCount) fail(409, `Room ${room.number} is still occupied.`);
      undo(() => Room.updateOne({ _id: roomId, org, currentStay: id }, { currentStay: null }));
    }
    stay.set({ room: roomId, type: type._id });
    if (reprice) {
      const [prices, posted] = await Promise.all([pricing(org, from, stay.checkOut), postedOf(org, id)]);
      stay.set("nightPrices", before.nightPrices.map((n) => (n.date < from || posted.has(n.date) ? n : prices.night(type, plan, n.date, stay))));
    }
    undo(() => Stay.updateOne({ _id: id, org }, { $set: { room: before.room, type: before.type, nightPrices: before.nightPrices } }));
    await stay.save();
    if (!(await confirmNights(org, claim.ids))) fail(409, EXPIRED);
  });
  await RoomNight.deleteMany({ org, holder: id, room: before.room, date: { $gte: from } });
  if (inHouse) {
    await Room.updateOne({ _id: before.room, org, currentStay: id }, { currentStay: null });
    await roomVacated(org, before.room);
  }
  return { from: oldRoom?.number ?? "", to: room.number };
}

export const moveStay = (org: Oid, id: Oid, room: Oid, reprice: boolean) => withLock(Stay, org, id, (stay) => moveLocked(stay, room, reprice));

// ── Cancel, no-show, reinstate ──────────────────────────

export type EndKind = "cancel" | "no_show";

function feeFor(stay: Pick<IStay, "checkIn" | "nightPrices">, plan: Pick<IRatePlan, "freeCancelHours" | "cancelFee" | "cancelFeeBps" | "noShowFee" | "noShowFeeBps">, settings: HotelSettings, kind: EndKind) {
  const nights: INightPrice[] = stay.nightPrices;
  if (kind === "cancel" && plan.freeCancelHours > 0) {
    const arrival = dayRange(stay.checkIn).start.getTime() + minutesOf(settings.checkInTime) * 60_000;
    if (arrival - Date.now() >= plan.freeCancelHours * 3_600_000) return { feePaise: 0, rule: `Free until ${plan.freeCancelHours} hours before arrival` };
  }
  const [fee, bps] = kind === "cancel" ? [plan.cancelFee, plan.cancelFeeBps] : [plan.noShowFee, plan.noShowFeeBps];
  const all = sum(nights, (n) => n.taxablePaise);
  if (fee === "first_night") return { feePaise: nights[0]?.taxablePaise ?? 0, rule: "First night" };
  if (fee === "percent") return { feePaise: Math.round((all * bps) / 10_000), rule: `${bps / 100}% of the stay` };
  if (fee === "full") return { feePaise: all, rule: `Full stay, ${nightsText(nights.length)}` };
  return { feePaise: 0, rule: "No fee" };
}

async function planOf(org: Oid, stay: Pick<IStay, "ratePlan">) {
  return (await RatePlan.findOne({ _id: stay.ratePlan, org }).lean()) ?? fail(404, "This rate plan was not found.");
}

export async function feePreview(org: Oid, id: Oid, kind: EndKind) {
  const stay = await Stay.findOne({ _id: id, org, status: { $ne: "holding" } }).lean();
  if (!stay) return fail(404, "This stay was not found.");
  if (stay.status !== "booked") fail(409, "Only a booking that has not checked in can be cancelled.");
  const [plan, settings, folios] = await Promise.all([planOf(org, stay), hotelSettings(org), Folio.find({ org, stay: id }, "_id").lean()]);
  const totals = [...(await folioTotals(org, folios.map((f) => f._id))).values()];
  const { feePaise, rule } = feeFor(stay, plan, settings, kind);
  const withFee = withTax(stay.nightPrices[0]?.rateBps ?? 0, feePaise);
  const charged = sum(totals, (t) => t.totalPaise - t.roundOffPaise) + withFee;
  const paidPaise = sum(totals, (t) => t.paidPaise);
  return {
    feeTaxablePaise: feePaise,
    feeTaxPaise: withFee - feePaise,
    feeTotalPaise: withFee,
    paidPaise,
    refundPaise: paidPaise - (settings.roundToRupee ? Math.round(charged / 100) * 100 : charged),
    rule,
  };
}

/** Everything after the status change. Safe to run again: the 5-minute cleanup finishes it after a crash. */
export async function finishEnding(stay: StayLike & Pick<IStay, "status" | "pendingFeePaise">, by: Oid | null) {
  const { org, _id: id, pendingFeePaise } = stay;
  if (pendingFeePaise === null || pendingFeePaise === undefined) return;
  await RoomNight.deleteMany({ org, holder: id });
  if (pendingFeePaise > 0) await postFee(stay, stay.status === "no_show" ? "noshow" : "cancel", pendingFeePaise, by);
  await refreshReservation(org, stay.reservation);
  await Stay.updateOne({ _id: id, org }, { pendingFeePaise: null });
}

/** Returns the fee before tax. */
export const endStay = (org: Oid, id: Oid, { kind, reason, waiveFee = false }: { kind: EndKind; reason: string; waiveFee?: boolean }, by: Oid | null) =>
  withLock(Stay, org, id, async (stay) => {
    const status = kind === "cancel" ? "cancelled" : "no_show";
    if (stay.status === status) {
      await finishEnding(plain(stay), by);
      return 0;
    }
    if (stay.status === "in_house") fail(409, "This guest has already checked in. Use check-out instead.");
    if (stay.status !== "booked") fail(409, "This booking is already closed.");
    if (kind === "no_show" && stay.checkIn > [today(), await businessDate(org)].sort()[1]) fail(409, `This guest is due on ${shortDay(stay.checkIn)}. It is too early to mark a no-show.`);
    const [plan, settings] = await Promise.all([planOf(org, stay), hotelSettings(org)]);
    const { feePaise } = feeFor(stay, plan, settings, kind);
    stay.set({ status, cancelledAt: new Date(), cancelReason: reason, pendingFeePaise: waiveFee ? 0 : feePaise });
    await stay.save();
    await finishEnding(plain(stay), by);
    return waiveFee ? 0 : feePaise;
  });

export const mayWaive = (user: AuthUser) => can(user, "discounts", "update") || fail(403, "Your role cannot waive the fee. Ask a manager.");

export const reinstateStay = (org: Oid, id: Oid, by: Oid | null) =>
  withLock(Stay, org, id, async (stay) => {
    if (stay.status !== "cancelled" && stay.status !== "no_show") fail(409, "Only a cancelled booking or a no-show can be brought back.");
    await finishEnding(plain(stay), by);
    const date = await businessDate(org);
    if (stay.checkOut <= date) fail(409, `These dates ended on ${shortDay(stay.checkOut)}. Make a new booking.`);
    const room = await Room.findOne({ _id: stay.room, org, active: true }).lean();
    if (!room || !room.type.equals(stay.type)) return fail(409, "The room is no longer in use. Make a new booking.");
    const claim = await claimNights({ org, room: stay.room, type: stay.type, dates: nightsOf(stay.checkIn, stay.checkOut), kind: "stay", holder: id });
    if ("taken" in claim) return fail(409, `Room ${room.number} is no longer free on ${shortDay(claim.taken)}. Make a new booking.`);
    const before = plain(stay);
    await undoable(async (undo) => {
      undo(() => releaseNights(org, claim.ids));
      const fee = await feeCharge(org, id, ["cancel", "noshow"]);
      if (fee) await voidCharge(org, fee._id, "Booking brought back", by);
      stay.set({ status: "booked", cancelledAt: null, cancelReason: "", pendingFeePaise: null });
      undo(() => Stay.updateOne({ _id: id, org }, { $set: { status: before.status, cancelledAt: before.cancelledAt, cancelReason: before.cancelReason } }));
      await stay.save();
      if (!(await confirmNights(org, claim.ids))) fail(409, EXPIRED);
    });
    await refreshReservation(org, stay.reservation);
  });
