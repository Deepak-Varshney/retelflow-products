import type { AuthUser } from "../middleware/auth";
import { can } from "../middleware/auth";
import type { IRatePlan } from "../models/ratePlan.model";
import RateRule, { type IRateRule } from "../models/rateRule.model";
import Room from "../models/room.model";
import RoomNight from "../models/roomNight.model";
import RoomType, { type IRoomType } from "../models/roomType.model";
import type { INightPrice } from "../models/stay.model";
import { sum, type Oid, type Row } from "../utils/hotel";
import { fail } from "../utils/http";
import { addDays, daysBetween, weekday } from "../utils/time";
import { nightsOf } from "./night.service";
import { hotelSettings, type HotelSettings } from "./settings.service";
import { taxTable } from "./tax.service";

export type Party = { adults: number; children: number };
export type ManualPrice = { paise: number; includesTax: boolean };
export type RateCell = { date: string; pricePaise: number; ruleId: Oid | null; ruleName: string | null; minNights: number; free: number };
export type RateCalendar = { from: string; days: number; rows: { type: { _id: Oid; name: string }; total: number; cells: RateCell[] }[] };

/** Loads rules, weekend days and tax once for a range of dates (`to` included), then prices any night in it. */
export async function pricing(org: Oid, from: string, to: string) {
  const [settings, rules, tax] = await Promise.all([hotelSettings(org), RateRule.find({ org, active: true, from: { $lte: to }, to: { $gte: from } }).lean(), taxTable(org)]);
  const span = (rule: Row<IRateRule>) => daysBetween(rule.from, rule.to);
  rules.sort((a, b) => b.priority - a.priority || span(a) - span(b) || String(b._id).localeCompare(String(a._id)));

  const ruleFor = (type: Oid, date: string) =>
    rules.find(
      (rule) =>
        rule.from <= date && rule.to >= date && (!rule.weekdays.length || rule.weekdays.includes(weekday(date))) && (!rule.roomTypes.length || rule.roomTypes.some((t) => t.equals(type))),
    ) ?? null;

  function roomPrice(type: Row<IRoomType>, date: string) {
    const base = settings.weekendDays.includes(weekday(date)) ? type.weekendPaise : type.basePaise;
    const rule = ruleFor(type._id, date);
    if (!rule) return { paise: base, rule };
    const price = rule.kind === "fixed" ? rule.value : base + (rule.kind === "percent" ? Math.round((base * rule.value) / 10_000) : rule.value);
    return { paise: Math.max(0, price), rule };
  }

  const extraPrice = (type: Row<IRoomType>, { adults, children }: Party) =>
    Math.max(0, adults - type.baseOccupancy) * type.extraAdultPaise + Math.max(0, children - Math.max(0, type.baseOccupancy - adults)) * type.extraChildPaise;

  function build(date: string, roomPaise: number, extraPaise: number, mealPaise: number, source: INightPrice["source"]): INightPrice {
    const taxablePaise = roomPaise + extraPaise + mealPaise;
    const { rateBps, cgstPaise, sgstPaise } = tax.at("room", date, taxablePaise);
    return { date, roomPaise, extraPaise, mealPaise, discountPaise: 0, taxablePaise, rateBps, cgstPaise, sgstPaise, totalPaise: taxablePaise + cgstPaise + sgstPaise, source };
  }

  const meals = (plan: Row<IRatePlan>, { adults, children }: Party) => adults * plan.mealAdultPaise + children * plan.mealChildPaise;

  return {
    settings,
    roomPrice,
    night(type: Row<IRoomType>, plan: Row<IRatePlan>, date: string, party: Party): INightPrice {
      const { paise, rule } = roomPrice(type, date);
      return build(date, paise, extraPrice(type, party), meals(plan, party), rule ? "rule" : "rack");
    },
    /** One agreed amount for the night in place of room, extra guests and meals. */
    manual: (date: string, { paise, includesTax }: ManualPrice): INightPrice => build(date, includesTax ? tax.fromGross("room", date, paise) : paise, 0, 0, "manual"),
    /** Same room price as booked, with extra guests and meals worked out again. An agreed price stays as it is. */
    reprice: (night: INightPrice, type: Row<IRoomType>, plan: Row<IRatePlan>, party: Party): INightPrice =>
      night.source === "manual" ? night : build(night.date, night.roomPaise, extraPrice(type, party), meals(plan, party), night.source),
    checkMinNights(type: Oid, checkIn: string, nights: number) {
      const rule = ruleFor(type, checkIn);
      if (rule && nights < rule.minNights) fail(422, `${rule.name} needs at least ${rule.minNights} nights.`);
    },
  };
}
export type Pricing = Awaited<ReturnType<typeof pricing>>;

export function checkOccupancy(type: Pick<IRoomType, "name" | "maxOccupancy">, { adults, children }: Party) {
  if (adults + children > type.maxOccupancy) fail(422, `${type.name} takes up to ${type.maxOccupancy} ${type.maxOccupancy === 1 ? "guest" : "guests"}.`);
}

/** An agreed price below the normal one counts as a discount, with the same limit as a discount on a bill. */
export function checkDiscount(user: AuthUser, settings: HotelSettings, normal: INightPrice[], agreed: INightPrice[]) {
  const before = sum(normal, (n) => n.taxablePaise);
  const given = before - sum(agreed, (n) => n.taxablePaise);
  if (given <= 0 || can(user, "discounts", "update")) return;
  if (!can(user, "discounts", "create")) fail(403, "Your role cannot lower the price. Ask a manager.");
  if (given * 10_000 > before * settings.deskDiscountMaxBps) fail(403, `Your role can give up to ${settings.deskDiscountMaxBps / 100}% off. Ask a manager.`);
}

/** Price, rule and free rooms for every type on every day. */
export async function rateCalendar(org: Oid, from: string, days: number): Promise<RateCalendar> {
  const last = addDays(from, days - 1);
  const [types, totals, taken, prices] = await Promise.all([
    RoomType.find({ org, active: true }).sort({ sort: 1, name: 1 }).lean(),
    Room.aggregate<{ _id: Oid; count: number }>([{ $match: { org, active: true } }, { $group: { _id: "$type", count: { $sum: 1 } } }]),
    RoomNight.aggregate<{ _id: { date: string; type: Oid }; count: number }>([
      { $match: { org, date: { $gte: from, $lte: last } } },
      { $group: { _id: { date: "$date", type: "$type" }, count: { $sum: 1 } } },
    ]),
    pricing(org, from, last),
  ]);
  const totalOf = new Map(totals.map((t) => [String(t._id), t.count]));
  const takenOf = new Map(taken.map((t) => [`${t._id.type}:${t._id.date}`, t.count]));
  return {
    from,
    days,
    rows: types.map((type) => {
      const total = totalOf.get(String(type._id)) ?? 0;
      return {
        type: { _id: type._id, name: type.name },
        total,
        cells: nightsOf(from, addDays(from, days)).map((date) => {
          const { paise, rule } = prices.roomPrice(type, date);
          const free = Math.max(0, total - (takenOf.get(`${type._id}:${date}`) ?? 0));
          return { date, pricePaise: paise, ruleId: rule?._id ?? null, ruleName: rule?.name ?? null, minNights: rule?.minNights ?? 1, free };
        }),
      };
    }),
  };
}
