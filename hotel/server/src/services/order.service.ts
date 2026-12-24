import type { Types } from "mongoose";
import type { OrderStatus, OrderType } from "../config/enums";
import { nextNumber } from "../models/counter.model";
import Folio from "../models/folio.model";
import MenuItem from "../models/menuItem.model";
import Order, { type IOrder, type OrderDoc } from "../models/order.model";
import Stay from "../models/stay.model";
import { fail, objectId, text } from "../utils/http";
import { withLock } from "../utils/lock";
import { businessDate } from "./day.service";
import { postCharge } from "./folio.service";
import { FRONT_DESK, isDuplicate, KITCHEN, notifyStaff, quietly, stayInfo, uniqueIds } from "./lookup.service";

type Oid = Types.ObjectId;
type WithId<T> = T & { _id: Oid };
export const LIVE_ORDERS = ["placed", "preparing", "ready"] as const;
const BILL_CLOSED = "The room bill is closed.";

export async function orderViews(org: Oid, orders: WithId<IOrder>[]) {
  const stays = await stayInfo(org, orders.map((o) => o.stay));
  return orders.map((o) => {
    const stay = stays.get(String(o.stay));
    return {
      _id: o._id,
      number: o.number,
      type: o.type,
      stay: o.stay,
      roomNumber: stay?.roomNumber ?? "",
      guestName: stay?.guestName ?? "",
      items: o.items.map((i) => ({ menuItem: i.menuItem, name: i.name, qty: i.qty, pricePaise: i.pricePaise, diet: i.diet, note: i.note })),
      note: o.note,
      status: o.status,
      source: o.source,
      subtotalPaise: o.subtotalPaise,
      charge: o.charge ?? null,
      cancelReason: o.cancelReason,
      createdAt: o.createdAt,
      readyAt: o.readyAt ?? null,
      deliveredAt: o.deliveredAt ?? null,
    };
  });
}

/** Puts a delivered order on the room's own bill. The key makes it safe to run again. */
async function chargeOrder(org: Oid, order: WithId<IOrder>, by: Oid | null): Promise<Oid> {
  const [folio, stays, date] = await Promise.all([Folio.findOne({ org, stay: order.stay, type: "stay" }).select("status").lean(), stayInfo(org, [order.stay]), businessDate(org)]);
  if (!folio) return fail(409, BILL_CLOSED);
  const charge = await postCharge(
    org,
    folio._id,
    {
      stay: order.stay,
      roomNumber: stays.get(String(order.stay))?.roomNumber ?? "",
      businessDate: date,
      kind: "food",
      taxCode: "food",
      description: `Food order ${order.number}: ${order.items.map((i) => `${i.qty} x ${i.name}`).join(", ")}`,
      unitPaise: order.subtotalPaise,
      uniqueKey: `order:${order._id}`,
    },
    by,
  );
  await Order.updateOne({ org, _id: order._id }, { $set: { charge: charge._id } });
  return charge._id;
}

/** Orders still in the kitchen or on the way. A delivered order whose charge was cut short is charged first. */
export async function openOrders(org: Oid, filter: { stay?: Oid } = {}) {
  const scope = filter.stay ? { org, stay: filter.stay } : { org };
  const uncharged = await Order.find({ ...scope, status: "delivered", charge: null }).lean();
  for (const order of uncharged) await chargeOrder(org, order, order.createdBy ?? null).catch((err) => console.error(`[orders] ${order.number} could not be charged:`, err));
  const orders = await Order.find({ ...scope, $or: [{ status: { $in: LIVE_ORDERS } }, { status: "delivered", charge: null }] }).sort({ createdAt: 1 }).lean();
  return orderViews(org, orders);
}

export type OrderInput = { clientKey: string; stay: Oid; type: OrderType; items: unknown; note?: unknown; source: "guest" | "staff" };

/** Prices always come from the menu. The stay is locked so an order cannot slip in while the guest checks out. */
export async function placeOrder(org: Oid, input: OrderInput, by: Oid | null): Promise<OrderDoc> {
  const clientKey = text(input.clientKey, 120) || fail(400, "Refresh the page and try again.");
  const existing = () => Order.findOne({ org, clientKey });
  const first = await existing();
  if (first) return first;

  const raw = Array.isArray(input.items) ? input.items : [];
  if (!raw.length) fail(422, "Add at least one item.");
  if (raw.length > 40) fail(422, "An order can have up to 40 lines.");
  const lines = raw.map((line: Record<string, unknown> | null) => {
    const qty = Number(line?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) fail(422, "Choose a quantity from 1 to 50.");
    return { menuItem: objectId(line?.menuItem, "Menu item"), qty, note: text(line?.note, 120) };
  });
  const menu = await MenuItem.find({ org, _id: { $in: uniqueIds(lines.map((l) => l.menuItem)) }, active: true }).lean();
  const byId = new Map(menu.map((m) => [String(m._id), m]));
  const items = lines.map((l) => {
    const item = byId.get(String(l.menuItem)) ?? fail(409, "An item is no longer on the menu. Refresh and try again.");
    if (!item.available) fail(409, `${item.name} is not available right now.`);
    return { ...l, name: item.name, pricePaise: item.pricePaise, diet: item.diet };
  });

  const placed = await withLock(Stay, org, input.stay, async (stay) => {
    const again = await existing();
    if (again) return { order: again, created: false };
    if (stay.status !== "in_house") fail(409, "Orders can be placed only for guests who have checked in.");
    if (!(await Folio.exists({ org, stay: stay._id, type: "stay", status: "open" }))) fail(409, BILL_CLOSED);
    const n = await nextNumber(org, "order");
    try {
      const order = await Order.create({
        org,
        number: `K-${100 + n}`,
        clientKey,
        type: input.type,
        stay: stay._id,
        room: stay.room,
        items,
        note: text(input.note, 300),
        source: input.source,
        subtotalPaise: items.reduce((sum, i) => sum + i.qty * i.pricePaise, 0),
        createdBy: by,
      });
      return { order, created: true };
    } catch (err) {
      const winner = isDuplicate(err) ? await existing() : null;
      if (winner) return { order: winner, created: false };
      throw err;
    }
  });
  if (placed.created) {
    const room = (await stayInfo(org, [placed.order.stay])).get(String(placed.order.stay))?.roomNumber ?? "";
    void quietly(notifyStaff(org, KITCHEN, { title: `New order for room ${room}`, body: items.map((i) => `${i.qty} x ${i.name}`).join(", ").slice(0, 200), href: "/kitchen" }, { without: ["stays", "create"] }));
  }
  return placed.order;
}

const PREVIOUS: Partial<Record<OrderStatus, OrderStatus>> = { preparing: "placed", ready: "preparing", delivered: "ready" };

/** One step forward. Pressing twice does nothing the second time. */
export async function advanceOrder(org: Oid, id: Oid, status: OrderStatus, by: Oid): Promise<OrderDoc> {
  const from = PREVIOUS[status] ?? fail(422, "Choose the next step for this order.");
  const now = new Date();
  const stamps = status === "ready" ? { readyAt: now } : status === "delivered" ? { deliveredAt: now } : {};
  const moved = await Order.findOneAndUpdate({ org, _id: id, status: from }, { $set: { status, ...stamps } }, { new: true });
  const order = moved ?? (await Order.findOne({ org, _id: id })) ?? fail(404, "This order was not found.");
  if (!moved && order.status !== status) fail(409, order.status === "cancelled" ? `Order ${order.number} was cancelled.` : `Order ${order.number} is ${order.status}. Refresh and try again.`);
  if (status === "delivered" && !order.charge) {
    try {
      order.charge = await chargeOrder(org, order.toObject(), by);
    } catch (err) {
      await Order.updateOne({ org, _id: id, status: "delivered", charge: null }, { $set: { status: "ready", deliveredAt: null } });
      const folio = await Folio.findOne({ org, stay: order.stay, type: "stay" }).select("status").lean();
      if (folio?.status === "closed") fail(409, BILL_CLOSED);
      throw err;
    }
  }
  if (moved && status === "ready") {
    const room = (await stayInfo(org, [order.stay])).get(String(order.stay))?.roomNumber ?? "";
    void quietly(notifyStaff(org, FRONT_DESK, { title: `Order ${order.number} is ready`, body: `Room ${room}`, href: "/orders" }));
  }
  return order;
}

export async function cancelOrder(org: Oid, id: Oid, reason: string): Promise<OrderDoc> {
  const done = await Order.findOneAndUpdate({ org, _id: id, status: { $in: LIVE_ORDERS } }, { $set: { status: "cancelled", cancelReason: reason } }, { new: true });
  if (done) return done;
  const order = (await Order.findOne({ org, _id: id })) ?? fail(404, "This order was not found.");
  if (order.status !== "cancelled") fail(409, `Order ${order.number} was delivered. Void its charge on the room bill instead.`);
  return order;
}
