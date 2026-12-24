import type { Types } from "mongoose";
import { PAYMENT_METHODS, type PaymentMethod, type Source, type TaxCode } from "../config/enums";
import Charge from "../models/charge.model";
import Invoice from "../models/invoice.model";
import Payment from "../models/payment.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomNight from "../models/roomNight.model";
import RoomType from "../models/roomType.model";
import Stay from "../models/stay.model";
import { addDays, dayRange, daysBetween, today } from "../utils/time";
import { businessDate } from "./day.service";
import { INVOICE_ROW_FIELDS, paymentViews, postedNights } from "./folio.service";
import { uniqueIds, userRefs } from "./lookup.service";

type Oid = Types.ObjectId;
export type DaySnapshot = {
  date: string;
  total: number;
  blocked: number;
  available: number;
  sold: number;
  arrivals: number;
  departures: number;
  noShows: number;
  cancellations: number;
  occupancyBps: number;
  adrPaise: number;
  revparPaise: number;
  roomRevenuePaise: number;
  mealRevenuePaise: number;
  foodRevenuePaise: number;
  otherRevenuePaise: number;
  taxPaise: number;
  collectedPaise: number;
  refundedPaise: number;
};

const ratio = (a: number, b: number, scale = 1) => (b ? Math.round((a * scale) / b) : 0);
const withRatios = <T extends Omit<DaySnapshot, "date" | "occupancyBps" | "adrPaise" | "revparPaise">>(day: T) => ({
  ...day,
  occupancyBps: ratio(day.sold, day.available, 10_000),
  adrPaise: ratio(day.roomRevenuePaise, day.sold),
  revparPaise: ratio(day.roomRevenuePaise, day.available),
});
const between = (from: string, to: string) => ({ $gte: from, $lte: to });
export const datesIn = (from: string, to: string): string[] => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));
/**
 * One row per day, worked out from live data with one round of queries.
 * `expected` adds tonight's room prices that night audit has not charged yet, for the home screens.
 */
export async function daySnapshots(org: Oid, from: string, to: string, { expected = false } = {}): Promise<DaySnapshot[]> {
  const dates = between(from, to);
  const moments = { $gte: dayRange(from).start, $lt: dayRange(to).end };
  const [rooms, nights, arrivals, departures, cancellations, charges, payments, cleared] = await Promise.all([
    Room.find({ org, active: true }).select("_id").lean(),
    RoomNight.aggregate<{ _id: { date: string; kind: "stay" | "block" }; count: number }>([
      { $match: { org, date: dates, expiresAt: null } },
      { $group: { _id: { date: "$date", kind: "$kind" }, count: { $sum: 1 } } },
    ]),
    Stay.aggregate<{ _id: { date: string; status: string }; count: number }>([
      { $match: { org, status: { $in: ["in_house", "checked_out", "no_show"] }, checkIn: dates } },
      { $group: { _id: { date: "$checkIn", status: "$status" }, count: { $sum: 1 } } },
    ]),
    Stay.aggregate<{ _id: string; count: number }>([{ $match: { org, status: "checked_out", checkOut: dates } }, { $group: { _id: "$checkOut", count: { $sum: 1 } } }]),
    Stay.find({ org, status: "cancelled", cancelledAt: moments }).select("cancelledAt").lean(),
    Charge.aggregate<{ _id: { date: string; kind: string }; taxable: number; meal: number; tax: number }>([
      { $match: { org, businessDate: dates, status: "posted" } },
      { $group: { _id: { date: "$businessDate", kind: "$kind" }, taxable: { $sum: "$taxablePaise" }, meal: { $sum: "$mealPaise" }, tax: { $sum: { $add: ["$cgstPaise", "$sgstPaise"] } } } },
    ]),
    Payment.aggregate<{ _id: { date: string; refund: boolean }; amount: number }>([
      { $match: { org, businessDate: dates, status: "recorded", method: { $ne: "credit" } } },
      { $group: { _id: { date: "$businessDate", refund: { $eq: ["$kind", "refund"] } }, amount: { $sum: "$amountPaise" } } },
    ]),
    Payment.aggregate<{ _id: string; amount: number }>([
      { $match: { org, clearedDate: dates, method: "credit", status: "recorded" } },
      { $group: { _id: "$clearedDate", amount: { $sum: "$amountPaise" } } },
    ]),
  ]);
  const rows = new Map(
    datesIn(from, to).map((date) => [
      date,
      {
        date, total: rooms.length, blocked: 0, available: rooms.length, sold: 0, arrivals: 0, departures: 0, noShows: 0, cancellations: 0,
        roomRevenuePaise: 0, mealRevenuePaise: 0, foodRevenuePaise: 0, otherRevenuePaise: 0, taxPaise: 0, collectedPaise: 0, refundedPaise: 0,
      },
    ]),
  );
  const add = (date: string, change: (row: NonNullable<ReturnType<typeof rows.get>>) => void) => {
    const row = rows.get(date);
    if (row) change(row);
  };
  for (const n of nights) add(n._id.date, (r) => void (n._id.kind === "stay" ? (r.sold += n.count) : (r.blocked += n.count)));
  for (const a of arrivals) add(a._id.date, (r) => void (a._id.status === "no_show" ? (r.noShows += a.count) : (r.arrivals += a.count)));
  for (const d of departures) add(d._id, (r) => void (r.departures += d.count));
  for (const c of cancellations) if (c.cancelledAt) add(today(c.cancelledAt), (r) => void (r.cancellations += 1));
  for (const c of charges)
    add(c._id.date, (r) => {
      r.taxPaise += c.tax;
      if (c._id.kind === "room") {
        r.roomRevenuePaise += c.taxable - c.meal;
        r.mealRevenuePaise += c.meal;
      } else if (c._id.kind === "food") r.foodRevenuePaise += c.taxable;
      else r.otherRevenuePaise += c.taxable;
    });
  for (const p of payments) add(p._id.date, (r) => void (p._id.refund ? (r.refundedPaise += p.amount) : (r.collectedPaise += p.amount)));
  for (const p of cleared) add(p._id, (r) => void (r.collectedPaise += p.amount));

  if (expected) {
    const date = await businessDate(org);
    if (rows.has(date)) {
      const stays = await Stay.find({ org, status: { $in: ["booked", "in_house"] }, checkIn: { $lte: date }, checkOut: { $gt: date } }).select("nightPrices").lean();
      const posted = await postedNights(org, stays.map((s) => s._id));
      add(date, (r) => {
        for (const stay of stays) {
          const night = posted.get(String(stay._id))?.includes(date) ? undefined : stay.nightPrices.find((n) => n.date === date);
          if (!night) continue;
          const meal = ratio(night.mealPaise * night.taxablePaise, night.taxablePaise + night.discountPaise);
          r.roomRevenuePaise += night.taxablePaise - meal;
          r.mealRevenuePaise += meal;
          r.taxPaise += night.cgstPaise + night.sgstPaise;
        }
      });
    }
  }
  return [...rows.values()].map((row) => withRatios({ ...row, available: Math.max(0, row.total - row.blocked) }));
}

export const daySnapshot = async (org: Oid, date: string): Promise<DaySnapshot> => (await daySnapshots(org, date, date))[0];

function addUp(days: DaySnapshot[], rooms: number): Omit<DaySnapshot, "date"> {
  const sum = (key: Exclude<keyof DaySnapshot, "date">) => days.reduce((total, d) => total + d[key], 0);
  return withRatios({
    total: days.length ? sum("total") : rooms,
    blocked: sum("blocked"),
    available: sum("available"),
    sold: sum("sold"),
    arrivals: sum("arrivals"),
    departures: sum("departures"),
    noShows: sum("noShows"),
    cancellations: sum("cancellations"),
    roomRevenuePaise: sum("roomRevenuePaise"),
    mealRevenuePaise: sum("mealRevenuePaise"),
    foodRevenuePaise: sum("foodRevenuePaise"),
    otherRevenuePaise: sum("otherRevenuePaise"),
    taxPaise: sum("taxPaise"),
    collectedPaise: sum("collectedPaise"),
    refundedPaise: sum("refundedPaise"),
  });
}

const clamp = async (org: Oid, to: string) => {
  const date = await businessDate(org);
  return to > date ? date : to;
};

export async function occupancyReport(org: Oid, from: string, to: string) {
  const last = await clamp(org, to);
  const dates = between(from, last);
  const [days, types, rooms, nights, revenue] = await Promise.all([
    daySnapshots(org, from, last),
    RoomType.find({ org }).sort({ sort: 1, name: 1 }).select("name").lean(),
    Room.aggregate<{ _id: Oid; count: number }>([{ $match: { org, active: true } }, { $group: { _id: "$type", count: { $sum: 1 } } }]),
    RoomNight.aggregate<{ _id: { kind: "stay" | "block"; type: Oid; holder: Oid }; count: number }>([
      { $match: { org, date: dates, expiresAt: null } },
      { $group: { _id: { kind: "$kind", type: "$type", holder: "$holder" }, count: { $sum: 1 } } },
    ]),
    Charge.aggregate<{ _id: Oid | null; amount: number }>([
      { $match: { org, businessDate: dates, kind: "room", status: "posted" } },
      { $group: { _id: "$stay", amount: { $sum: { $subtract: ["$taxablePaise", "$mealPaise"] } } } },
    ]),
  ]);
  const sold = nights.filter((n) => n._id.kind === "stay");
  const stays = await Stay.find({ org, _id: { $in: uniqueIds([...sold.map((n) => n._id.holder), ...revenue.map((r) => r._id)]) } }).select("reservation type").lean();
  const bookings = await Reservation.find({ org, _id: { $in: uniqueIds(stays.map((s) => s.reservation)) } }).select("source").lean();
  const sourceOf = new Map(bookings.map((b) => [String(b._id), b.source]));
  const stayOf = new Map(stays.map((s) => [String(s._id), { type: String(s.type), source: sourceOf.get(String(s.reservation)) ?? ("other" as Source) }]));
  const bySource = new Map<Source, { source: Source; nights: number; revenuePaise: number }>();
  const source = (key: Source) => bySource.get(key) ?? bySource.set(key, { source: key, nights: 0, revenuePaise: 0 }).get(key)!;
  const roomsOf = new Map(rooms.map((r) => [String(r._id), r.count]));
  const byType = new Map(types.map((t) => [String(t._id), { type: { _id: String(t._id), name: t.name }, nights: 0, available: (roomsOf.get(String(t._id)) ?? 0) * days.length, revenuePaise: 0 }]));
  for (const n of nights) {
    const type = byType.get(String(n._id.type));
    if (n._id.kind === "block") {
      if (type) type.available = Math.max(0, type.available - n.count);
      continue;
    }
    if (type) type.nights += n.count;
    source(stayOf.get(String(n._id.holder))?.source ?? "other").nights += n.count;
  }
  for (const r of revenue) {
    const stay = stayOf.get(String(r._id));
    source(stay?.source ?? "other").revenuePaise += r.amount;
    const type = byType.get(stay?.type ?? "");
    if (type) type.revenuePaise += r.amount;
  }
  return { from, to: last, totals: addUp(days, 0), days, bySource: [...bySource.values()].sort((a, b) => b.nights - a.nights), byType: [...byType.values()].filter((t) => t.available || t.nights) };
}

type Money = { date: string; method: PaymentMethod; refund: boolean; user: Oid | null; amount: number; count: number };

/** Money in and out by day, method and person. A pay-later amount counts on the day it is received, under how it was received. */
async function moneyMoves(org: Oid, from: string, to: string): Promise<Money[]> {
  const dates = between(from, to);
  const group = (date: string, method: string, user: string) => ({
    $group: { _id: { date, method, user, refund: { $eq: ["$kind", "refund"] } }, amount: { $sum: "$amountPaise" }, count: { $sum: 1 } },
  });
  type Row = { _id: { date: string; method: PaymentMethod; user: Oid | null; refund: boolean }; amount: number; count: number };
  const [direct, cleared] = await Promise.all([
    Payment.aggregate<Row>([{ $match: { org, businessDate: dates, status: "recorded", method: { $ne: "credit" } } }, group("$businessDate", "$method", "$createdBy")]),
    Payment.aggregate<Row>([{ $match: { org, clearedDate: dates, status: "recorded", method: "credit" } }, group("$clearedDate", "$clearedMethod", "$clearedBy")]),
  ]);
  return [...direct, ...cleared].map((r) => ({ date: r._id.date, method: r._id.method, refund: r._id.refund, user: r._id.user ?? null, amount: r.amount, count: r.count }));
}

const net = (rows: Money[]) => rows.reduce((sum, r) => sum + (r.refund ? -r.amount : r.amount), 0);

function byMethod(rows: Money[]) {
  return PAYMENT_METHODS.filter((m) => m !== "credit").map((method) => {
    const own = rows.filter((r) => r.method === method);
    const inPaise = own.filter((r) => !r.refund).reduce((s, r) => s + r.amount, 0);
    const outPaise = own.filter((r) => r.refund).reduce((s, r) => s + r.amount, 0);
    return { method, inPaise, outPaise, netPaise: inPaise - outPaise, count: own.reduce((s, r) => s + r.count, 0) };
  });
}

export async function dayCollections(org: Oid, date: string) {
  const rows = await moneyMoves(org, date, date);
  return { methods: byMethod(rows), netPaise: net(rows) };
}

export async function collectionsReport(org: Oid, from: string, to: string) {
  const last = await clamp(org, to);
  const [rows, credit] = await Promise.all([
    moneyMoves(org, from, last),
    Payment.aggregate<{ amount: number }>([{ $match: { org, businessDate: between(from, last), method: "credit", status: "recorded" } }, { $group: { _id: null, amount: { $sum: "$amountPaise" } } }]),
  ]);
  const users = await userRefs(org, rows.map((r) => r.user));
  const people = new Map<string, { user: { _id: string; name: string }; inPaise: number; outPaise: number; cashNetPaise: number }>();
  const days = new Map(datesIn(from, last).map((date) => [date, { date, inPaise: 0, outPaise: 0 }]));
  for (const row of rows) {
    const key = String(row.user ?? "");
    const person = people.get(key) ?? { user: users.get(key) ?? { _id: key, name: row.user ? "Former user" : "System" }, inPaise: 0, outPaise: 0, cashNetPaise: 0 };
    const day = days.get(row.date);
    const side = row.refund ? "outPaise" : "inPaise";
    person[side] += row.amount;
    if (row.method === "cash") person.cashNetPaise += row.refund ? -row.amount : row.amount;
    if (day) day[side] += row.amount;
    people.set(key, person);
  }
  return {
    from,
    to: last,
    byMethod: byMethod(rows),
    byUser: [...people.values()].sort((a, b) => b.inPaise - a.inPaise),
    days: [...days.values()],
    netPaise: net(rows),
    creditGivenPaise: credit[0]?.amount ?? 0,
  };
}

/** Adds invoice lines by invoice date and takes credit notes off on their own date. */
export async function taxReport(org: Oid, from: string, to: string) {
  const last = await clamp(org, to);
  const date = between(from, last);
  const signed = (field: string) => ({ $sum: { $cond: [{ $eq: ["$kind", "credit_note"] }, { $multiply: [`$lines.${field}`, -1] }, `$lines.${field}`] } });
  const [groups, invoices, highest] = await Promise.all([
    Invoice.aggregate<{ _id: { sac: string; code: TaxCode; rateBps: number }; taxablePaise: number; cgstPaise: number; sgstPaise: number }>([
      { $match: { org, date } },
      { $unwind: "$lines" },
      { $group: { _id: { sac: "$lines.sac", code: "$lines.code", rateBps: "$lines.rateBps" }, taxablePaise: signed("taxablePaise"), cgstPaise: signed("cgstPaise"), sgstPaise: signed("sgstPaise") } },
      { $sort: { "_id.sac": 1, "_id.rateBps": 1 } },
    ]),
    Invoice.find({ org, date }).select(INVOICE_ROW_FIELDS).sort({ date: 1, number: 1 }).lean(),
    // A split night is added back together before it is compared.
    Charge.aggregate<{ amount: number }>([
      { $match: { org, businessDate: date, kind: "room", status: "posted" } },
      { $group: { _id: { stay: "$stay", date: "$businessDate" }, amount: { $sum: "$taxablePaise" } } },
      { $sort: { amount: -1 } },
      { $limit: 1 },
    ]),
  ]);
  const rows = groups.map(({ _id, ...g }) => ({ ..._id, ...g, totalPaise: g.taxablePaise + g.cgstPaise + g.sgstPaise }));
  const sum = (key: "taxablePaise" | "cgstPaise" | "sgstPaise" | "totalPaise") => rows.reduce((total, r) => total + r[key], 0);
  return {
    from,
    to: last,
    rows,
    totals: {
      taxablePaise: sum("taxablePaise"),
      cgstPaise: sum("cgstPaise"),
      sgstPaise: sum("sgstPaise"),
      totalPaise: sum("totalPaise"),
      creditNotesPaise: invoices.filter((i) => i.kind === "credit_note").reduce((s, i) => s + i.totalPaise, 0),
    },
    invoices,
    highestRoomValuePaise: highest[0]?.amount ?? 0,
  };
}

const uncleared = (org: Oid) => ({ org, method: "credit" as const, clearedAt: null, status: "recorded" as const });

export async function receivablesSummary(org: Oid) {
  const [row] = await Payment.aggregate<{ count: number; total: number; oldest: string }>([
    { $match: uncleared(org) },
    { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$amountPaise" }, oldest: { $min: "$businessDate" } } },
  ]);
  return { count: row?.count ?? 0, totalPaise: row?.total ?? 0, oldest: row?.oldest ?? null };
}

export async function receivablesReport(org: Oid) {
  const [summary, items] = await Promise.all([receivablesSummary(org), Payment.find(uncleared(org)).sort({ businessDate: 1, createdAt: 1 }).limit(1000).lean()]);
  return { totalPaise: summary.totalPaise, items: await paymentViews(org, items) };
}
