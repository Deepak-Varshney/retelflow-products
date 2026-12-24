import type { RoomState, Source } from "../config/enums";
import { can, type AuthUser } from "../middleware/auth";
import Guest from "../models/guest.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomBlock from "../models/roomBlock.model";
import RoomNight from "../models/roomNight.model";
import RoomType from "../models/roomType.model";
import Stay from "../models/stay.model";
import { byId, type Oid } from "../utils/hotel";
import { addDays, daysBetween } from "../utils/time";
import { businessDate } from "./day.service";
import { freeRooms, nightsOf } from "./night.service";
import { pricing } from "./rate.service";
import { roomStates } from "./room.service";
import { bookingMoney } from "./stay.service";

export async function availability(org: Oid, checkIn: string, checkOut: string) {
  const [types, totals, taken, free, states, prices] = await Promise.all([
    RoomType.find({ org, active: true }).sort({ sort: 1, name: 1 }).lean(),
    Room.aggregate<{ _id: Oid; count: number }>([{ $match: { org, active: true } }, { $group: { _id: "$type", count: { $sum: 1 } } }]),
    RoomNight.aggregate<{ _id: { type: Oid; date: string }; count: number }>([
      { $match: { org, date: { $gte: checkIn, $lt: checkOut } } },
      { $group: { _id: { type: "$type", date: "$date" }, count: { $sum: 1 } } },
    ]),
    freeRooms(org, checkIn, checkOut),
    roomStates(org),
    pricing(org, checkIn, checkOut),
  ]);
  const dates = nightsOf(checkIn, checkOut);
  return {
    checkIn,
    checkOut,
    nights: dates.length,
    rows: types.map((type) => {
      const rooms = free.filter((r) => r.type.equals(type._id));
      const total = totals.find((t) => t._id.equals(type._id))?.count ?? 0;
      const busiest = Math.max(0, ...taken.filter((t) => t._id.type.equals(type._id)).map((t) => t.count));
      return {
        type: { _id: type._id, name: type.name, code: type.code, baseOccupancy: type.baseOccupancy, maxOccupancy: type.maxOccupancy },
        free: rooms.length,
        freeAnyNight: Math.max(rooms.length, total - busiest),
        rooms: rooms.map((r) => ({ _id: r._id, number: r.number, floor: r.floor, state: states.get(String(r._id)) ?? ("vacant_dirty" as RoomState) })),
        minNights: prices.roomPrice(type, checkIn).rule?.minNights ?? 1,
        fromPaise: Math.min(...dates.map((date) => prices.roomPrice(type, date).paise)),
      };
    }),
  };
}

type Bar =
  | {
      kind: "stay"; id: Oid; reservation: Oid; start: string; nights: number; checkIn: string; checkOut: string; guestName: string; groupName: string;
      status: string; duePaise: number; source: Source; roomLocked: boolean;
    }
  | { kind: "block"; id: Oid; start: string; nights: number; from: string; to: string; reason: string };

/** The tape chart. Bars are built from the nights themselves, so a guest who moved shows in both rooms. */
export async function calendar(org: Oid, from: string, days: number, user: AuthUser) {
  const to = addDays(from, days);
  const [date, types, rooms, nights, states] = await Promise.all([
    businessDate(org),
    RoomType.find({ org }).sort({ sort: 1, name: 1 }).lean(),
    Room.find({ org, active: true }).sort({ sort: 1, number: 1 }).lean(),
    RoomNight.find({ org, date: { $gte: from, $lt: to }, expiresAt: null }, "room date kind holder").sort({ room: 1, date: 1 }).lean(),
    roomStates(org),
  ]);
  const holders = [...new Map(nights.map((n) => [String(n.holder), n.holder])).values()];
  const [stays, blocks] = await Promise.all([
    Stay.find({ org, _id: { $in: holders }, status: { $in: ["booked", "in_house", "checked_out"] } }, "reservation guest checkIn checkOut status roomLocked").lean(),
    RoomBlock.find({ org, _id: { $in: holders } }, "from to reason").lean(),
  ]);
  const reservations = [...new Map(stays.map((s) => [String(s.reservation), s.reservation])).values()];
  const seesMoney = can(user, "guests", "read");
  const [guests, bookings, money] = await Promise.all([
    Guest.find({ org, _id: { $in: stays.map((s) => s.guest) } }, "name").lean(),
    Reservation.find({ org, _id: { $in: reservations } }, "groupName source").lean(),
    seesMoney ? bookingMoney(org, reservations) : [],
  ]);
  const [stayOf, blockOf, guestOf, bookingOf] = [byId(stays), byId(blocks), byId(guests), byId(bookings)];
  const due = new Map<string, number>();
  for (const { folio, balancePaise } of money) if (folio.stay) due.set(String(folio.stay), (due.get(String(folio.stay)) ?? 0) + balancePaise);

  const bars = new Map<string, Bar[]>();
  const counts = new Map(nightsOf(from, to).map((day) => [day, { sold: 0, blocked: 0 }]));
  const active = new Set(rooms.map((r) => String(r._id)));
  for (const night of nights) {
    const key = String(night.room);
    const count = counts.get(night.date);
    if (count && active.has(key)) count[night.kind === "stay" ? "sold" : "blocked"]++;
    const row = bars.get(key) ?? [];
    bars.set(key, row);
    const last = row.at(-1);
    if (last && last.id.equals(night.holder) && addDays(last.start, last.nights) === night.date) {
      last.nights++;
      continue;
    }
    const stay = stayOf.get(String(night.holder));
    const block = blockOf.get(String(night.holder));
    if (stay) {
      const booking = bookingOf.get(String(stay.reservation));
      row.push({
        kind: "stay",
        id: stay._id,
        reservation: stay.reservation,
        start: night.date,
        nights: 1,
        checkIn: stay.checkIn,
        checkOut: stay.checkOut,
        guestName: guestOf.get(String(stay.guest))?.name ?? "",
        groupName: booking?.groupName ?? "",
        status: stay.status,
        duePaise: Math.max(0, due.get(String(stay._id)) ?? 0),
        source: booking?.source ?? "other",
        roomLocked: stay.roomLocked,
      });
    } else if (block) row.push({ kind: "block", id: block._id, start: night.date, nights: 1, from: block.from, to: block.to, reason: block.reason });
  }
  return {
    from,
    days: daysBetween(from, to),
    businessDate: date,
    summary: [...counts].map(([day, { sold, blocked }]) => ({ date: day, sold, blocked, free: rooms.length - sold - blocked, total: rooms.length })),
    groups: types
      .map((type) => ({
        type: { _id: type._id, name: type.name },
        rooms: rooms
          .filter((r) => r.type.equals(type._id))
          .map((r) => ({ _id: r._id, number: r.number, floor: r.floor, state: states.get(String(r._id)) ?? ("vacant_dirty" as RoomState), bars: bars.get(String(r._id)) ?? [] })),
      }))
      .filter((group) => group.rooms.length),
  };
}
