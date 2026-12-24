import type { ChargeKind } from "../config/enums";
import Charge from "../models/charge.model";
import Folio from "../models/folio.model";
import Guest from "../models/guest.model";
import Room from "../models/room.model";
import RoomNight from "../models/roomNight.model";
import type { IStay } from "../models/stay.model";
import { byId, type Oid, type Row } from "../utils/hotel";
import { addDays, today } from "../utils/time";
import { businessDate } from "./day.service";
import { createFolio, postCharge, postedNights } from "./folio.service";
import { nightLabel } from "./stay.service";

export type StayLike = Pick<Row<IStay>, "_id" | "org" | "reservation" | "guest" | "room" | "checkIn" | "checkOut" | "nightPrices">;

/** The bill that carries the room: the group's bill when there is one, else the stay's own. */
export async function roomFolio(stay: StayLike): Promise<Oid> {
  const { org } = stay;
  const folios = await Folio.find({ org, reservation: stay.reservation, $or: [{ stay: stay._id }, { type: "master" }] }, "type status").sort({ _id: 1 }).lean();
  const main = folios.find((f) => f.type === "master") ?? folios.find((f) => f.type === "stay");
  if (main?.status === "open") return main._id;
  // The bill was invoiced early. Later charges go to another open bill of this room, or a new one.
  const spare = folios.find((f) => f.type !== "master" && f.status === "open");
  if (spare) return spare._id;
  const guest = await Guest.findOne({ _id: stay.guest, org }, "name").lean();
  const folio = await createFolio(org, { reservation: stay.reservation, stay: stay._id, type: "split", label: "Later charges", billTo: { name: guest?.name ?? "" } });
  return folio._id;
}

/**
 * Puts these nights on the bill. A night already there is left alone, so this can run again after a crash.
 * Call it with the stay locked. Returns how many nights were posted.
 */
export async function postNights(stay: StayLike, dates: string[], by: Oid | null): Promise<number> {
  const { org } = stay;
  const posted = new Set((await postedNights(org, [stay._id])).get(String(stay._id)) ?? []);
  const nights = stay.nightPrices.filter((n) => dates.includes(n.date) && !posted.has(n.date));
  if (!nights.length) return 0;
  const [folio, held] = await Promise.all([roomFolio(stay), RoomNight.find({ org, holder: stay._id, date: { $in: nights.map((n) => n.date) } }, "date room").lean()]);
  // After a move, earlier nights belong to the room the guest slept in.
  const roomOn = new Map(held.map((n) => [n.date, String(n.room)]));
  const rooms = byId(await Room.find({ org, _id: { $in: [stay.room, ...held.map((n) => n.room)] } }, "number").lean());
  for (const night of nights) {
    const roomNumber = rooms.get(roomOn.get(night.date) ?? String(stay.room))?.number ?? "";
    const parts = [
      { label: "Room", amountPaise: night.roomPaise },
      { label: "Extra guests", amountPaise: night.extraPaise },
      { label: "Meals", amountPaise: night.mealPaise },
    ];
    await postCharge(
      org,
      folio,
      {
        stay: stay._id,
        roomNumber,
        businessDate: night.date,
        kind: "room",
        taxCode: "room",
        description: nightLabel(roomNumber, night.date),
        parts: parts.filter((p, i) => !i || p.amountPaise),
        unitPaise: night.roomPaise + night.extraPaise + night.mealPaise,
        mealPaise: night.mealPaise,
        discountPaise: night.discountPaise,
        rateBps: night.rateBps,
        uniqueKey: `night:${stay._id}:${night.date}`,
      },
      by,
    );
  }
  return nights.length;
}

/** The day the guest leaves if they check out now. Never before the end of the first night, or of a night already billed. */
export async function leaveDate(stay: StayLike): Promise<string> {
  const posted = ((await postedNights(stay.org, [stay._id])).get(String(stay._id)) ?? []).sort();
  const earliest = [today(), addDays(stay.checkIn, 1), ...(posted.length ? [addDays(posted.at(-1)!, 1)] : [])].sort().at(-1)!;
  return earliest < stay.checkOut ? earliest : stay.checkOut;
}

type FeeKey = "early" | "late" | "cancel" | "noshow";
const FEES: Record<FeeKey, { kind: ChargeKind; text: string }> = {
  early: { kind: "early_check_in", text: "Early check-in" },
  late: { kind: "late_check_out", text: "Late check-out" },
  cancel: { kind: "cancellation", text: "Cancellation fee" },
  noshow: { kind: "no_show", text: "No-show fee" },
};

/** Posts a fee once per stay. It is taxed at the rate of the first night, or the last one for a late check-out. */
export async function postFee(stay: StayLike, key: FeeKey, amountPaise: number, by: Oid | null) {
  const [folio, room, date] = await Promise.all([roomFolio(stay), Room.findOne({ _id: stay.room, org: stay.org }, "number").lean(), businessDate(stay.org)]);
  const night = key === "late" ? stay.nightPrices.at(-1) : stay.nightPrices[0];
  const { kind, text } = FEES[key];
  return postCharge(
    stay.org,
    folio,
    {
      stay: stay._id,
      roomNumber: room?.number ?? "",
      businessDate: date,
      kind,
      taxCode: "room",
      description: text,
      unitPaise: amountPaise,
      rateBps: night?.rateBps ?? 0,
      uniqueKey: `${key}:${stay._id}`,
    },
    by,
  );
}

export const feeCharge = (org: Oid, stay: Oid, keys: FeeKey[]) => Charge.findOne({ org, uniqueKey: { $in: keys.map((key) => `${key}:${stay}`) } }, "_id").lean();
