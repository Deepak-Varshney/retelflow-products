import Folio from "../models/folio.model";
import HotelDay from "../models/hotelDay.model";
import NightAudit from "../models/nightAudit.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomBlock from "../models/roomBlock.model";
import RoomNight from "../models/roomNight.model";
import Stay, { type IStay } from "../models/stay.model";
import { byId, type Oid, type Row } from "../utils/hotel";
import { withLock } from "../utils/lock";
import { businessDate } from "./day.service";
import { finishCheckOut } from "./front-desk.service";
import { finishEnding } from "./stay-change.service";

const HOLDING_MS = 5 * 60_000;
const isBusy = (stay: Pick<IStay, "busyUntil">) => Boolean(stay.busyUntil && stay.busyUntil > new Date());

/** Removes a booking that was never finished. The booking itself goes last, so a crash here is picked up next time. */
export async function discardHolding(org: Oid, stays: Oid[], reservation?: Oid) {
  await RoomNight.deleteMany({ org, holder: { $in: stays } });
  await Folio.deleteMany({ org, ...(reservation ? { reservation } : { stay: { $in: stays } }) });
  await Stay.deleteMany({ org, _id: { $in: stays } });
  if (reservation) await Reservation.deleteOne({ _id: reservation, org, status: "holding" });
}

/** Half-finished bookings and cancellations. Runs at server start and every 5 minutes. */
export async function cleanUp(org: Oid): Promise<void> {
  const before = new Date(Date.now() - HOLDING_MS);
  const stale = await Reservation.find({ org, status: "holding", createdAt: { $lt: before } }, "_id").lean();
  for (const { _id } of stale) {
    const stays = await Stay.find({ org, reservation: _id }, "_id").lean();
    await discardHolding(org, stays.map((s) => s._id), _id);
  }
  // Rooms being added to an existing booking.
  const loose = await Stay.find({ org, status: "holding", createdAt: { $lt: before } }, "_id").lean();
  if (loose.length) await discardHolding(org, loose.map((s) => s._id));

  const ending = await Stay.find({ org, status: { $in: ["cancelled", "no_show"] }, pendingFeePaise: { $ne: null } }, "_id").lean();
  for (const { _id } of ending)
    await withLock(Stay, org, _id, (stay) => finishEnding(stay.toObject<Row<IStay>>(), null)).catch((err) => console.error("[cleanup] cancellation not finished:", err));
}

/**
 * Puts right what a crash can leave behind when a stay is changed. Runs once, shortly after server start.
 * Stays being changed right now are left alone.
 * A live stay must hold exactly the nights of its dates, and a room must not point at a guest who is not in it.
 */
export async function repair(org: Oid): Promise<void> {
  const date = await businessDate(org);
  const nights = await RoomNight.find({ org, $or: [{ date: { $gte: date } }, { expiresAt: { $ne: null } }] }).lean();
  const holders = [...new Map(nights.map((n) => [String(n.holder), n.holder])).values()];
  const [stays, blocks] = await Promise.all([
    Stay.find({ org, _id: { $in: holders } }, "status room checkIn checkOut busyUntil").lean(),
    RoomBlock.find({ org, _id: { $in: holders }, status: "active" }, "room from to").lean(),
  ]);
  const [stayOf, blockOf] = [byId(stays), byId(blocks)];
  const keep: Oid[] = [];
  const drop: Oid[] = [];
  for (const night of nights) {
    const stay = stayOf.get(String(night.holder));
    const block = blockOf.get(String(night.holder));
    if (stay && (stay.status === "holding" || isBusy(stay))) continue;
    // A booking or block being made right now: its nights come before its record, and expire by themselves.
    if (!stay && !block && night.expiresAt && night.expiresAt > new Date()) continue;
    const belongs = stay
      ? stay.status !== "cancelled" && stay.status !== "no_show" && (stay.room.equals(night.room) || night.date < date) && night.date >= stay.checkIn && night.date < stay.checkOut
      : Boolean(block && block.room.equals(night.room) && night.date >= block.from && night.date < block.to);
    if (!belongs) drop.push(night._id);
    else if (night.expiresAt) keep.push(night._id);
  }
  if (keep.length) await RoomNight.updateMany({ org, _id: { $in: keep } }, { $unset: { expiresAt: 1 } });
  if (drop.length) await RoomNight.deleteMany({ org, _id: { $in: drop } });

  const occupied = await Room.find({ org, currentStay: { $ne: null } }, "currentStay").lean();
  const guests = byId(await Stay.find({ org, _id: { $in: occupied.map((r) => r.currentStay) } }).lean());
  for (const room of occupied) {
    const stay = guests.get(String(room.currentStay));
    if (stay && (isBusy(stay) || (stay.status === "in_house" && stay.room.equals(room._id)))) continue;
    if (stay?.status === "checked_out" && stay.room.equals(room._id)) await finishCheckOut(stay);
    else await Room.updateOne({ _id: room._id, org, currentStay: room.currentStay }, { currentStay: null });
  }

  const day = await HotelDay.findOne({ org }).lean();
  if (day) await NightAudit.updateMany({ org, status: "running", businessDate: { $lt: day.businessDate } }, { status: "done", finishedAt: new Date() });
}

