import type { Request } from "express";
import type { Types } from "mongoose";
import { can } from "../middleware/auth";
import ActivityLog from "../models/activityLog.model";
import Charge from "../models/charge.model";
import ForeignReport from "../models/foreignReport.model";
import GuestRequest from "../models/guestRequest.model";
import HousekeepingTask from "../models/housekeepingTask.model";
import Invoice from "../models/invoice.model";
import Order from "../models/order.model";
import Room from "../models/room.model";
import Stay from "../models/stay.model";
import Ticket from "../models/ticket.model";
import { businessDate } from "../services/day.service";
import { INVOICE_ROW_FIELDS, openBalances, toRefund } from "../services/folio.service";
import { pendingReports } from "../services/guest.service";
import { staffWith } from "../services/lookup.service";
import { LIVE_ORDERS, orderViews } from "../services/order.service";
import { collectionsReport, dayCollections, daySnapshots, occupancyReport, receivablesReport, receivablesSummary, taxReport } from "../services/report.service";
import { requestViews } from "../services/request.service";
import { roomCounts } from "../services/room.service";
import { stayRows, veilStay } from "../services/stay.service";
import { calendarDay, fail, handle, ok } from "../utils/http";
import { addDays, dayRange, daysBetween, today } from "../utils/time";

type Oid = Types.ObjectId;
const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);
const count = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
/** The later of the business date and the calendar date: after midnight, today's guests count even if night audit is late. */
const workingDay = (date: string) => (today() > date ? today() : date);

// ── Reports ─────────────────────────────────────────────

function range(req: Request): [from: string, to: string] {
  const from = calendarDay(req.query.from, "Start date");
  const to = calendarDay(req.query.to, "End date");
  if (to < from) fail(422, "The end date must be on or after the start date.");
  if (daysBetween(from, to) >= 366) fail(422, "Choose up to 366 days.");
  return [from, to];
}

export const occupancy = handle(async (req, res) => ok(res, await occupancyReport(req.orgId, ...range(req))));
export const collections = handle(async (req, res) => ok(res, await collectionsReport(req.orgId, ...range(req))));
export const tax = handle(async (req, res) => ok(res, await taxReport(req.orgId, ...range(req))));
export const receivables = handle(async (req, res) => ok(res, await receivablesReport(req.orgId)));

// ── Front desk ──────────────────────────────────────────

export const frontDesk = handle(async (req, res) => {
  const org = req.orgId;
  const date = await businessDate(org);
  const day = workingDay(date);
  const [rooms, arrivals, inHouse, requests, foreignPending] = await Promise.all([
    roomCounts(org),
    stayRows(org, { status: "booked", checkIn: { $lte: day } }),
    stayRows(org, { status: "in_house" }, { sort: { checkOut: 1, _id: 1 } }),
    can(req.user, "requests", "read") ? GuestRequest.find({ org, status: { $in: ["open", "accepted"] } }).sort({ createdAt: 1 }).limit(50).lean() : [],
    can(req.user, "identity", "read") ? ForeignReport.countDocuments(pendingReports(org)) : 0,
  ]);
  const staying = inHouse.map((row) => veilStay(req.user, row));
  ok(res, {
    businessDate: date,
    auditDue: today() > date,
    rooms,
    arrivals: arrivals.map((row) => veilStay(req.user, row)),
    departures: staying.filter((row) => row.checkOut <= day),
    inHouse: staying,
    requests: await requestViews(org, requests),
    foreignPending,
  });
});

// ── Manager ─────────────────────────────────────────────

async function teamToday(org: Oid, date: string) {
  const [housekeeping, repairs, tasks, tickets] = await Promise.all([
    staffWith(org, ["housekeeping", "update"], { without: ["reservations", "read"] }),
    staffWith(org, ["maintenance", "update"], { without: ["reservations", "read"] }),
    HousekeepingTask.aggregate<{ _id: Oid; total: number; done: number }>([
      { $match: { org, date, assignee: { $ne: null } } },
      { $group: { _id: "$assignee", total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ["$status", "done"] }, 1, 0] } } } },
    ]),
    Ticket.aggregate<{ _id: Oid; total: number }>([{ $match: { org, assignee: { $ne: null }, status: { $nin: ["repaired", "closed"] } } }, { $group: { _id: "$assignee", total: { $sum: 1 } } }]),
  ]);
  const people = new Map([...housekeeping, ...repairs].map((p) => [String(p._id), p]));
  return [...people.entries()].flatMap(([id, person]) => {
    const rooms = tasks.find((t) => String(t._id) === id);
    const open = tickets.find((t) => String(t._id) === id)?.total;
    const parts = [rooms ? `${rooms.done} of ${rooms.total} ${count(rooms.total, "room")} done` : "", open ? `${open} ${count(open, "open repair")}` : ""].filter(Boolean);
    return parts.length ? [{ name: person.name, roleName: person.roleName, text: parts.join(", ") }] : [];
  });
}

export const manager = handle(async (req, res) => {
  const org = req.orgId;
  const date = await businessDate(org);
  const day = workingDay(date);
  const now = Date.now();
  const [rooms, week, arrivals, arrived, departures, departed, late, overstay, dirtyRooms, urgent, waiting, slowOrders, foreign, refunds, team, recent] = await Promise.all([
    roomCounts(org),
    daySnapshots(org, addDays(date, -6), date, { expected: true }),
    Stay.countDocuments({ org, status: { $in: ["booked", "in_house", "checked_out"] }, checkIn: date }),
    Stay.countDocuments({ org, status: { $in: ["in_house", "checked_out"] }, checkIn: date }),
    Stay.countDocuments({ org, status: { $in: ["in_house", "checked_out"] }, checkOut: date }),
    Stay.countDocuments({ org, status: "checked_out", checkOut: date }),
    Stay.countDocuments({ org, status: "booked", checkIn: { $lt: day } }),
    Stay.countDocuments({ org, status: "in_house", checkOut: { $lt: day } }),
    Room.find({ org, active: true, currentStay: null, hk: { $in: ["dirty", "cleaning"] } }).select("_id").lean(),
    Ticket.countDocuments({ org, priority: "urgent", status: { $nin: ["repaired", "closed"] } }),
    GuestRequest.countDocuments({ org, status: "open", createdAt: { $lt: new Date(now - 15 * 60_000) } }),
    Order.countDocuments({ org, status: { $in: LIVE_ORDERS }, createdAt: { $lt: new Date(now - 40 * 60_000) } }),
    ForeignReport.countDocuments(pendingReports(org)),
    toRefund(org),
    teamToday(org, date),
    can(req.user, "activity", "read") ? ActivityLog.find({ org }).sort({ createdAt: -1 }).limit(10).select("summary userName createdAt").lean() : [],
  ]);
  const notReady = await Stay.countDocuments({ org, status: "booked", checkIn: { $lte: day }, room: { $in: dirtyRooms.map((r) => r._id) } });
  const attention = [
    { key: "urgent", count: urgent, text: count(urgent, "Urgent repair is open", "Urgent repairs are open"), href: "/maintenance" },
    { key: "not_ready", count: notReady, text: count(notReady, "Arrival today has a room that is not ready", "Arrivals today have rooms that are not ready"), href: "/housekeeping/board" },
    { key: "overstay", count: overstay, text: count(overstay, "Guest is past the check-out date", "Guests are past their check-out date"), href: "/night-audit" },
    { key: "late", count: late, text: count(late, "Booking was due earlier and has not arrived", "Bookings were due earlier and have not arrived"), href: "/night-audit" },
    { key: "requests", count: waiting, text: count(waiting, "Guest request has waited over 15 minutes", "Guest requests have waited over 15 minutes"), href: "/requests" },
    { key: "orders", count: slowOrders, text: count(slowOrders, "Food order is over 40 minutes old", "Food orders are over 40 minutes old"), href: "/orders" },
    { key: "foreign", count: foreign, text: count(foreign, "Foreigner report is still to be filed", "Foreigner reports are still to be filed"), href: "/foreign-guests" },
    { key: "refunds", count: refunds.length, text: count(refunds.length, "Guest is owed money back", "Guests are owed money back"), href: refunds.length === 1 ? `/folios/${refunds[0].folio}` : "/payments" },
  ].filter((a) => a.count);
  const tonight = week[week.length - 1];
  ok(res, {
    businessDate: date,
    auditDue: today() > date,
    rooms,
    attention,
    today: { arrivals, arrived, departures, departed, collectedPaise: tonight.collectedPaise - tonight.refundedPaise },
    week: week.map((d) => ({ date: d.date, sold: d.sold, available: d.available, revenuePaise: d.roomRevenuePaise })),
    team,
    recent: recent.map((r) => ({ at: r.createdAt, text: r.summary, by: r.userName })),
  });
});

// ── Owner ───────────────────────────────────────────────

/** The same days one month back. A shorter month ends on its last day. */
function lastMonth(date: string): [string, string] {
  const end = addDays(`${date.slice(0, 7)}-01`, -1);
  const start = `${end.slice(0, 7)}-01`;
  const same = `${end.slice(0, 7)}-${date.slice(8)}`;
  return [start, same < end ? same : end];
}

export const owner = handle(async (req, res) => {
  const org = req.orgId;
  const date = await businessDate(org);
  const { start, end } = dayRange(workingDay(date));
  const [before, beforeTo] = lastMonth(date);
  const monthStart = `${date.slice(0, 7)}-01`;
  const trendStart = addDays(date, -13);
  const [recent, previous, ahead, money, balances, receivable, voids, discounts, urgent, foreign] = await Promise.all([
    daySnapshots(org, monthStart < trendStart ? monthStart : trendStart, date, { expected: true }),
    daySnapshots(org, before, beforeTo),
    daySnapshots(org, addDays(date, 1), addDays(date, 7)),
    dayCollections(org, date),
    openBalances(org),
    receivablesSummary(org),
    Charge.aggregate<{ count: number; amount: number }>([{ $match: { org, status: "void", voidedAt: { $gte: start, $lt: end } } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$totalPaise" } } }]),
    Charge.aggregate<{ amount: number }>([{ $match: { org, businessDate: date, status: "posted", discountPaise: { $gt: 0 } } }, { $group: { _id: null, amount: { $sum: "$discountPaise" } } }]),
    Ticket.countDocuments({ org, priority: "urgent", status: { $nin: ["repaired", "closed"] } }),
    ForeignReport.countDocuments({ org, $or: [{ arrivalFiledAt: null, arrivalDueAt: { $lt: new Date() } }, { departureFiledAt: null, departureDueAt: { $ne: null, $lt: new Date() } }] }),
  ]);
  const refunds = await toRefund(org, balances);
  const now = recent[recent.length - 1];
  const due = sum(balances.filter((b) => b.balancePaise > 0), (b) => b.balancePaise);
  const watch = [
    { key: "credit", show: receivable.count, text: `${receivable.count} pay later ${count(receivable.count, "bill")} not received yet`, amountPaise: receivable.totalPaise, href: "/reports?tab=receivables" },
    { key: "voids", show: voids[0]?.count, text: `${voids[0]?.count ?? 0} ${count(voids[0]?.count ?? 0, "charge")} voided today`, amountPaise: voids[0]?.amount ?? 0, href: "/activity" },
    { key: "discounts", show: discounts[0]?.amount, text: "Discounts given today", amountPaise: discounts[0]?.amount ?? 0, href: "/activity" },
    { key: "refunds", show: refunds.length, text: `${refunds.length} ${count(refunds.length, "guest is", "guests are")} owed money back`, amountPaise: sum(refunds, (r) => r.amountPaise), href: "/payments" },
    { key: "foreign", show: foreign, text: `${foreign} foreigner ${count(foreign, "report")} overdue`, amountPaise: null, href: "/foreign-guests" },
    { key: "urgent", show: urgent, text: `${urgent} urgent ${count(urgent, "repair")} open`, amountPaise: null, href: "/maintenance" },
  ];
  ok(res, {
    businessDate: date,
    occupancyBps: now.occupancyBps,
    sold: now.sold,
    available: now.available,
    adrPaise: now.adrPaise,
    revparPaise: now.revparPaise,
    todayRevenuePaise: now.roomRevenuePaise,
    collected: money.methods.filter((m) => m.count).map((m) => ({ method: m.method, amountPaise: m.netPaise })),
    collectedPaise: money.netPaise,
    outstandingPaise: due + receivable.totalPaise,
    monthRevenuePaise: sum(recent.filter((d) => d.date >= monthStart), (d) => d.roomRevenuePaise),
    lastMonthSameDaysPaise: sum(previous, (d) => d.roomRevenuePaise),
    trend: recent.filter((d) => d.date >= trendStart).map((d) => ({ date: d.date, occupancyBps: d.occupancyBps, revenuePaise: d.roomRevenuePaise })),
    next7: ahead.map((d) => ({ date: d.date, sold: d.sold, available: d.available })),
    watch: watch.filter((w) => w.show).map(({ show: _show, ...w }) => w),
  });
});

// ── Accounts and kitchen ────────────────────────────────

export const accounts = handle(async (req, res) => {
  const org = req.orgId;
  const date = await businessDate(org);
  const [money, leaving, refunds, receivable, recentInvoices] = await Promise.all([
    dayCollections(org, date),
    stayRows(org, { status: "in_house", checkOut: { $lte: workingDay(date) } }, { sort: { checkOut: 1, _id: 1 } }),
    toRefund(org),
    receivablesSummary(org),
    Invoice.find({ org }).select(INVOICE_ROW_FIELDS).sort({ issuedAt: -1 }).limit(8).lean(),
  ]);
  ok(res, {
    businessDate: date,
    collected: money.methods.filter((m) => m.count).map(({ method, inPaise, outPaise }) => ({ method, inPaise, outPaise })),
    netPaise: money.netPaise,
    dueToday: leaving.filter((s) => s.balancePaise > 0).map((row) => veilStay(req.user, row)),
    toRefund: refunds,
    receivables: receivable,
    recentInvoices,
  });
});

export const kitchen = handle(async (req, res) => {
  const org = req.orgId;
  const { start, end } = dayRange(today());
  const [orders, doneToday] = await Promise.all([
    Order.find({ org, status: { $in: LIVE_ORDERS } }).sort({ createdAt: 1 }).limit(200).lean(),
    Order.countDocuments({ org, status: "delivered", deliveredAt: { $gte: start, $lt: end } }),
  ]);
  ok(res, { orders: await orderViews(org, orders), doneToday });
});
