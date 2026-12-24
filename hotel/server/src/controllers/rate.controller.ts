import type { FilterQuery } from "mongoose";
import { CANCEL_FEES, MEAL_PLANS, RULE_KINDS } from "../config/enums";
import RatePlan, { type IRatePlan } from "../models/ratePlan.model";
import RateRule, { type IRateRule } from "../models/rateRule.model";
import RoomType from "../models/roomType.model";
import { businessDate } from "../services/day.service";
import { pricing, rateCalendar } from "../services/rate.service";
import { byId, isDuplicate, record, rupees, shortDay, weekdays, whole, type Oid, type Row } from "../utils/hotel";
import { calendarDay, fail, handle, objectId, ok, oneOf, paise, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { addDays, daysBetween } from "../utils/time";

const MAX_DAYS = 31;
/** One-day prices typed into the grid win over every season and rule. */
const CELL_PRIORITY = 100;
const MAX_PRICE = { max: 10_000_000_00 };

// ── Plans ───────────────────────────────────────────────

const planView = (p: Row<IRatePlan>) => ({
  _id: p._id,
  code: p.code,
  name: p.name,
  mealPlan: p.mealPlan,
  mealAdultPaise: p.mealAdultPaise,
  mealChildPaise: p.mealChildPaise,
  freeCancelHours: p.freeCancelHours,
  cancelFee: p.cancelFee,
  cancelFeeBps: p.cancelFeeBps,
  noShowFee: p.noShowFee,
  noShowFeeBps: p.noShowFeeBps,
  isDefault: p.isDefault,
  active: p.active,
});

function readPlan(body: Record<string, unknown>, saved?: IRatePlan) {
  const at = <T>(key: keyof IRatePlan, read: (value: unknown) => T, fallback: T): T => (key in body ? read(body[key]) : ((saved?.[key] as T | undefined) ?? fallback));
  const plan = {
    code: at("code", (v) => text(v, 10).toUpperCase(), ""),
    name: at("name", (v) => text(v, 60), ""),
    mealPlan: at("mealPlan", (v) => oneOf(v, MEAL_PLANS, "Meal plan"), "EP" as const),
    mealAdultPaise: at("mealAdultPaise", (v) => paise(v, "Meal price per adult", MAX_PRICE), 0),
    mealChildPaise: at("mealChildPaise", (v) => paise(v, "Meal price per child", MAX_PRICE), 0),
    freeCancelHours: at("freeCancelHours", (v) => whole(v, "Free cancellation hours", { max: 2160 }), 0),
    cancelFee: at("cancelFee", (v) => oneOf(v, CANCEL_FEES, "Cancellation fee"), "none" as const),
    cancelFeeBps: at("cancelFeeBps", (v) => whole(v, "Cancellation percent", { max: 10_000 }), 0),
    noShowFee: at("noShowFee", (v) => oneOf(v, CANCEL_FEES, "No-show fee"), "none" as const),
    noShowFeeBps: at("noShowFeeBps", (v) => whole(v, "No-show percent", { max: 10_000 }), 0),
    isDefault: at("isDefault", (v) => v === true, false),
    active: at("active", (v) => v === true, true),
  };
  if (!/^[A-Z0-9-]{1,10}$/.test(plan.code)) fail(422, "The code must be 1 to 10 letters, numbers or dashes.");
  if (!plan.name) fail(422, "Enter a name for the plan.");
  if (saved?.isDefault && !plan.isDefault) fail(422, "Make another plan the default instead.");
  if (plan.isDefault && !plan.active) fail(422, "The default plan must stay in use. Make another plan the default first.");
  return plan;
}

const sameCode = (err: unknown): never | Promise<never> => (isDuplicate(err) ? fail(409, "Another plan already uses this code.") : Promise.reject(err));
const clearOtherDefaults = (org: Oid, keep: Oid) => RatePlan.updateMany({ org, _id: { $ne: keep }, isDefault: true }, { isDefault: false });

export const listPlans = handle(async (req, res) => {
  const plans = await RatePlan.find({ org: req.orgId }).sort({ isDefault: -1, active: -1, name: 1 }).lean();
  ok(res, plans.map(planView));
});

export const createPlan = handle(async (req, res) => {
  const org = req.orgId;
  const input = readPlan(record(req.body));
  if (input.active && !(await RatePlan.exists({ org, isDefault: true }))) input.isDefault = true;
  const plan = await RatePlan.create({ ...input, org }).catch(sameCode);
  if (plan.isDefault) await clearOtherDefaults(org, plan._id);
  await logActivity(req, { action: "create", entity: "ratePlan", entityId: plan._id, summary: `Added the rate plan ${plan.name}` });
  ok(res, planView(plan.toObject()), 201);
});

export const updatePlan = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const before = await RatePlan.findOne({ _id, org }).lean();
  if (!before) return fail(404, "This rate plan was not found.");
  const changes = readPlan(record(req.body), before);
  const plan = await RatePlan.findOneAndUpdate({ _id, org }, { $set: changes }, { new: true }).lean().catch(sameCode);
  if (!plan) return fail(404, "This rate plan was not found.");
  if (plan.isDefault) await clearOtherDefaults(org, _id);
  await logActivity(req, { action: "update", entity: "ratePlan", entityId: _id, summary: `Changed the rate plan ${plan.name}`, before, after: changes });
  ok(res, planView(plan));
});

// ── Rules ───────────────────────────────────────────────

async function ruleViews(org: Oid, filter: FilterQuery<IRateRule> = {}) {
  const [rules, types] = await Promise.all([RateRule.find({ ...filter, org }).sort({ from: 1, priority: -1 }).limit(2000).lean(), RoomType.find({ org }, "name").lean()]);
  const typeOf = byId(types);
  return rules.map((r) => ({
    _id: r._id,
    name: r.name,
    roomTypes: r.roomTypes.map((id) => ({ _id: id, name: typeOf.get(String(id))?.name ?? "" })),
    from: r.from,
    to: r.to,
    weekdays: r.weekdays,
    kind: r.kind,
    value: r.value,
    minNights: r.minNights,
    priority: r.priority,
    active: r.active,
  }));
}

async function readRule(org: Oid, body: Record<string, unknown>, saved?: IRateRule) {
  const at = <T>(key: keyof IRateRule, read: (value: unknown) => T, fallback: T): T => (key in body ? read(body[key]) : ((saved?.[key] as T | undefined) ?? fallback));
  const kind = at("kind", (v) => oneOf(v, RULE_KINDS, "Rule type"), "percent" as const);
  const rule = {
    name: at("name", (v) => text(v, 60), "") || fail(422, "Enter a name for the rule."),
    roomTypes: at("roomTypes", (v) => (Array.isArray(v) ? v.slice(0, 100).map((id) => objectId(id, "Room type")) : []), [] as Oid[]),
    from: at("from", (v) => calendarDay(v, "Start date"), "") || fail(422, "Choose a start date."),
    to: at("to", (v) => calendarDay(v, "End date"), "") || fail(422, "Choose an end date."),
    weekdays: at("weekdays", weekdays, [] as number[]),
    kind,
    value: at("value", (v) => (typeof v === "string" && v.trim() ? Number(v) : (v as number)), NaN),
    minNights: at("minNights", (v) => whole(v, "Minimum nights", { min: 1, max: 30 }), 1),
    priority: at("priority", (v) => whole(v, "Priority", { max: CELL_PRIORITY }), 0),
    active: at("active", (v) => v === true, true),
  };
  if (rule.to < rule.from) fail(422, "The end date must be on or after the start date.");
  if (kind === "percent" && !(Number.isInteger(rule.value) && rule.value >= -10_000 && rule.value <= 100_000)) fail(422, "Enter a percent from -100 to 1000.");
  if (kind !== "percent") paise(rule.value, "Price", { min: kind === "amount" ? -MAX_PRICE.max : 0, ...MAX_PRICE });
  if (rule.roomTypes.length) {
    const unique = [...new Map(rule.roomTypes.map((id) => [String(id), id])).values()];
    if ((await RoomType.countDocuments({ org, _id: { $in: unique } })) !== unique.length) fail(404, "This room type was not found.");
    rule.roomTypes = unique;
  }
  return rule;
}

export const listRules = handle(async (req, res) => ok(res, await ruleViews(req.orgId)));

export const createRule = handle(async (req, res) => {
  const org = req.orgId;
  const rule = await RateRule.create({ ...(await readRule(org, record(req.body))), org });
  await logActivity(req, { action: "create", entity: "rateRule", entityId: rule._id, summary: `Added the rate rule ${rule.name}` });
  ok(res, (await ruleViews(org, { _id: rule._id }))[0], 201);
});

export const updateRule = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const before = await RateRule.findOne({ _id, org }).lean();
  if (!before) return fail(404, "This rate rule was not found.");
  const changes = await readRule(org, record(req.body), before);
  await RateRule.updateOne({ _id, org }, { $set: changes });
  await logActivity(req, { action: "update", entity: "rateRule", entityId: _id, summary: `Changed the rate rule ${changes.name}`, before, after: changes });
  ok(res, (await ruleViews(org, { _id }))[0]);
});

export const deleteRule = handle(async (req, res) => {
  const _id = objectId(req.params.id);
  const rule = await RateRule.findOneAndDelete({ _id, org: req.orgId }).lean();
  if (!rule) return fail(404, "This rate rule was not found.");
  await logActivity(req, { action: "delete", entity: "rateRule", entityId: _id, summary: `Removed the rate rule ${rule.name}`, before: rule });
  ok(res, {});
});

// ── Price grid ──────────────────────────────────────────

export const getRateCalendar = handle(async (req, res) => {
  const from = req.query.from ? calendarDay(req.query.from) : await businessDate(req.orgId);
  ok(res, await rateCalendar(req.orgId, from, whole(req.query.days, "Days", { min: 1, max: MAX_DAYS, fallback: 14 })));
});

export const setCells = handle(async (req, res) => {
  const org = req.orgId;
  const { body } = req;
  const type = await RoomType.findOne({ _id: objectId(body.type, "Room type"), org }).lean();
  if (!type) return fail(404, "This room type was not found.");
  if (!Array.isArray(body.dates) || !body.dates.length || body.dates.length > 100) fail(422, "Choose between 1 and 100 dates.");
  const dates = [...new Set((body.dates as unknown[]).map((d) => calendarDay(d)))].sort();
  const price = body.pricePaise === null ? null : paise(body.pricePaise, "Price", MAX_PRICE);
  const cell = (date: string) => ({ org, roomTypes: [type._id], from: date, to: date, kind: "fixed" as const, priority: CELL_PRIORITY });
  // A season's minimum stay still counts on a day whose price is typed in.
  const prices = await pricing(org, dates[0], dates.at(-1)!);
  await RateRule.bulkWrite(
    dates.map((date) =>
      price === null
        ? { deleteMany: { filter: cell(date) } }
        : { updateOne: { filter: cell(date), update: { $set: { value: price, active: true, weekdays: [] }, $setOnInsert: { name: `Price for ${shortDay(date)}`, minNights: prices.roomPrice(type, date).rule?.minNights ?? 1 } }, upsert: true } },
    ),
  );
  const span = dates.length === 1 ? shortDay(dates[0]) : `${dates.length} dates from ${shortDay(dates[0])}`;
  await logActivity(req, { action: "update", entity: "rateRule", summary: `${price === null ? "Cleared the price of" : `Set ${rupees(price)} for`} ${type.name} on ${span}` });
  // The grid can say which window it shows; otherwise it gets back the dates it changed.
  const from = body.from ? calendarDay(body.from) : dates[0];
  const days = whole(body.days, "Days", { min: 1, max: MAX_DAYS, fallback: Math.min(MAX_DAYS, daysBetween(from, addDays(dates.at(-1)!, 1))) || 1 });
  ok(res, await rateCalendar(org, from, days));
});
