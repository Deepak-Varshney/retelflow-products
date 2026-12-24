import type { FilterQuery } from "mongoose";
import { DIETS, ORDER_STATUSES, ORDER_TYPES } from "../config/enums";
import Folio from "../models/folio.model";
import MenuItem, { type IMenuItem } from "../models/menuItem.model";
import Order, { type IOrder } from "../models/order.model";
import Stay from "../models/stay.model";
import { can } from "../middleware/auth";
import { dayFilter } from "../services/folio.service";
import { searchStays, stayInfo } from "../services/lookup.service";
import { advanceOrder, cancelOrder, orderViews, placeOrder } from "../services/order.service";
import { fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { whole } from "../utils/hotel";
import { logActivity } from "../utils/log";
import { rupees } from "../utils/money";
import { dayRange } from "../utils/time";

// ── Menu ────────────────────────────────────────────────

export const MENU_FIELDS = "name category description pricePaise diet available sort";
const menuView = ({ _id, name, category, description, pricePaise, diet, available, sort }: IMenuItem & { _id: unknown }) => ({ _id, name, category, description, pricePaise, diet, available, sort });

export const listMenu = handle(async (req, res) => ok(res, await MenuItem.find({ org: req.orgId, active: true }).select(MENU_FIELDS).sort({ category: 1, sort: 1, name: 1 }).lean()));

function menuFields(body: Record<string, unknown>): Partial<IMenuItem> {
  const out: Partial<IMenuItem> = {};
  if ("name" in body) out.name = text(body.name, 80) || fail(422, "Enter the item's name.");
  if ("category" in body) out.category = text(body.category, 60) || fail(422, "Enter a category.");
  if ("description" in body) out.description = text(body.description, 300);
  if ("pricePaise" in body) out.pricePaise = paise(body.pricePaise, "Price", { max: 100_000_00 });
  if ("diet" in body) out.diet = oneOf(body.diet, DIETS, "Food type");
  if ("available" in body) out.available = body.available === true;
  if ("sort" in body) out.sort = whole(body.sort, "Order in the list", { max: 9999, fallback: 0 });
  return out;
}

export const addMenuItem = handle(async (req, res) => {
  const fields = menuFields(req.body);
  if (!fields.name) fail(422, "Enter the item's name.");
  if (!fields.category) fail(422, "Enter a category.");
  if (fields.pricePaise === undefined) fail(422, "Enter a price.");
  const item = await MenuItem.create({ ...fields, org: req.orgId });
  await logActivity(req, { action: "create", entity: "menu", entityId: item._id, summary: `Added ${item.name} to the menu, ${rupees(item.pricePaise)}` });
  ok(res, menuView(item), 201);
});

export const editMenuItem = handle(async (req, res) => {
  const before = await MenuItem.findOneAndUpdate({ org: req.orgId, _id: objectId(req.params.id, "Menu item"), active: true }, { $set: menuFields(req.body) }, { runValidators: true }).lean();
  const item = before && (await MenuItem.findById(before._id).where({ org: req.orgId }).lean());
  if (!item || !before) return fail(404, "This menu item was not found.");
  await logActivity(req, {
    action: "update",
    entity: "menu",
    entityId: item._id,
    summary:
      item.available !== before.available
        ? `Marked ${item.name} ${item.available ? "available" : "not available"}`
        : item.pricePaise !== before.pricePaise
          ? `Changed ${item.name} from ${rupees(before.pricePaise)} to ${rupees(item.pricePaise)}`
          : `Changed ${item.name}`,
  });
  ok(res, menuView(item));
});

/** Kept in the database, so past orders still point somewhere. */
export const removeMenuItem = handle(async (req, res) => {
  const item = await MenuItem.findOneAndUpdate({ org: req.orgId, _id: objectId(req.params.id, "Menu item"), active: true }, { $set: { active: false, available: false } });
  if (!item) return fail(404, "This menu item was not found.");
  await logActivity(req, { action: "delete", entity: "menu", entityId: item._id, summary: `Removed ${item.name} from the menu` });
  ok(res, {});
});

// ── Orders ──────────────────────────────────────────────

export const orderRooms = handle(async (req, res) => {
  const org = req.orgId;
  const stays = await Stay.find({ org, status: "in_house" }).select("_id").lean();
  const open = await Folio.distinct("stay", { org, stay: { $in: stays.map((s) => s._id) }, type: "stay", status: "open" });
  const info = await stayInfo(org, open);
  ok(
    res,
    [...info.values()]
      .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, "en", { numeric: true }))
      .map((s) => ({ stay: s._id, roomNumber: s.roomNumber, guestName: s.guestName, mealPlan: s.mealPlan })),
  );
});

export const listOrders = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const filter: FilterQuery<IOrder> = { org };
  if (req.query.status) filter.status = oneOf(req.query.status, ORDER_STATUSES, "Status");
  const days = dayFilter(req.query.from, req.query.to);
  if (days) filter.createdAt = { ...(days.$gte ? { $gte: dayRange(days.$gte).start } : {}), ...(days.$lte ? { $lt: dayRange(days.$lte).end } : {}) };
  if (text(req.query.search)) {
    const q = rx(req.query.search);
    filter.$or = [{ number: q }, { stay: { $in: await searchStays(org, q) } }];
  }
  const [rows, total] = await Promise.all([Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Order.countDocuments(filter)]);
  list(res, await orderViews(org, rows), total, req);
});

export const addOrder = handle(async (req, res) => {
  const order = await placeOrder(
    req.orgId,
    { clientKey: text(req.body.clientKey, 80), stay: objectId(req.body.stay, "Stay"), type: oneOf(req.body.type, ORDER_TYPES, "Order type"), items: req.body.items, note: req.body.note, source: "staff" },
    req.user._id,
  );
  const [view] = await orderViews(req.orgId, [order.toObject()]);
  await logActivity(req, { action: "create", entity: "order", entityId: order._id, summary: `Order ${order.number} for room ${view.roomNumber}, ${rupees(order.subtotalPaise)}` });
  ok(res, view, 201);
});

export const editOrder = handle(async (req, res) => {
  const id = objectId(req.params.id, "Order");
  const status = oneOf(req.body.status, ORDER_STATUSES, "Status");
  let summary: string;
  let order;
  if (status === "cancelled") {
    if (!can(req.user, "orders", "delete")) fail(403, "Your role cannot cancel orders. Ask the kitchen or a manager.");
    const reason = text(req.body.reason, 200) || fail(422, "Write a short reason.");
    order = await cancelOrder(req.orgId, id, reason);
    summary = `Cancelled order ${order.number}: ${reason}`;
  } else {
    order = await advanceOrder(req.orgId, id, status, req.user._id);
    summary = `Order ${order.number}: ${status}`;
  }
  await logActivity(req, { action: "update", entity: "order", entityId: id, summary });
  ok(res, (await orderViews(req.orgId, [order.toObject()]))[0]);
});
