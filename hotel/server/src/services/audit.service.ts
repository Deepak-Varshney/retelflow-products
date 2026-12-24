import HotelDay from "../models/hotelDay.model";
import NightAudit, { type INightAudit, type NightAuditDoc } from "../models/nightAudit.model";
import Notification from "../models/notification.model";
import Stay from "../models/stay.model";
import { isDuplicate, minutesOf, shortDay, sum, type Oid, type Row } from "../utils/hotel";
import { fail } from "../utils/http";
import { withLock } from "../utils/lock";
import { addDays, minutesNow, today } from "../utils/time";
import { businessDate, usersWith } from "./day.service";
import { postedNights } from "./folio.service";
import { eraseOldIds } from "./guest.service";
import { rollTasks } from "./housekeeping.service";
import { userRefs } from "./lookup.service";
import { nightsOf } from "./night.service";
import { notify } from "./notify.service";
import { openOrders } from "./order.service";
import { daySnapshot } from "./report.service";
import { hotelSettings } from "./settings.service";
import { postNights } from "./stay-bill.service";
import { endStay } from "./stay-change.service";
import { stayRows } from "./stay.service";

const OPENS_AT = 22 * 60;
/** An audit still running after this long was interrupted, so another run may take it over. */
const TAKE_OVER_MS = 2 * 60_000;

const isTooEarly = (date: string) => today() < date || (today() === date && minutesNow() < OPENS_AT);

const blockers = (org: Oid, date: string) =>
  Promise.all([stayRows(org, { status: "booked", checkIn: { $lte: date } }), stayRows(org, { status: "in_house", checkOut: { $lte: date } }), openOrders(org)]);

export async function auditPreview(org: Oid) {
  const date = await businessDate(org);
  const [[pendingArrivals, overdueDepartures, orders], staying, snapshot, running] = await Promise.all([
    blockers(org, date),
    Stay.find({ org, status: "in_house", checkIn: { $lte: date }, checkOut: { $gt: date } }, "nightPrices").lean(),
    daySnapshot(org, date),
    NightAudit.exists({ org, businessDate: date, status: "running", startedAt: { $gt: new Date(Date.now() - TAKE_OVER_MS) } }),
  ]);
  const [posted, rows] = await Promise.all([postedNights(org, staying.map((s) => s._id)), stayRows(org, { _id: { $in: staying.map((s) => s._id) } })]);
  const toPost = rows.flatMap((row) => {
    const night = staying.find((s) => s._id.equals(row._id))?.nightPrices.find((n) => n.date === date);
    if (!night || posted.get(String(row._id))?.includes(date)) return [];
    return [{ stay: row._id, roomNumber: row.room.number, guestName: row.guest.name, totalPaise: night.totalPaise }];
  });
  const tooEarly = isTooEarly(date);
  return {
    businessDate: date,
    nextDate: addDays(date, 1),
    canRun: !tooEarly && !running && !overdueDepartures.length && !orders.length,
    tooEarly,
    running: Boolean(running),
    pendingArrivals,
    overdueDepartures,
    openOrders: orders,
    toPost,
    toPostPaise: sum(toPost, (n) => n.totalPaise),
    snapshot,
  };
}

/** Starts the audit for a date, carries on an interrupted one, or gives back the finished one. */
async function claimAudit(org: Oid, date: string, by: Oid | null, auto: boolean): Promise<NightAuditDoc> {
  try {
    return await NightAudit.create({ org, businessDate: date, status: "running", auto, by, startedAt: new Date() });
  } catch (err) {
    if (!isDuplicate(err)) throw err;
  }
  const taken = await NightAudit.findOneAndUpdate(
    { org, businessDate: date, status: "running", startedAt: { $lt: new Date(Date.now() - TAKE_OVER_MS) } },
    { startedAt: new Date(), by, auto },
    { new: true },
  );
  if (taken) return taken;
  const current = await NightAudit.findOne({ org, businessDate: date });
  if (current?.status === "done") return current;
  return fail(409, "Night audit is already running. Check again in a minute.");
}

export async function runAudit(org: Oid, input: { businessDate: string; noShows: Oid[]; keep: Oid[] }, by: Oid | null, auto = false): Promise<Row<INightAudit>> {
  const date = input.businessDate;
  const current = await businessDate(org);
  if (date !== current) {
    const old = date < current ? await NightAudit.findOne({ org, businessDate: date }).lean() : null;
    return old ?? fail(409, `The hotel is now working on ${shortDay(current)}. Refresh the page.`);
  }
  if (isTooEarly(date)) fail(422, `Night audit for ${shortDay(date)} can run after 10 pm.`);
  const [arrivals, overdue, orders] = await blockers(org, date);
  if (overdue.length) fail(409, `Room ${overdue[0].room.number} was due to leave on ${shortDay(overdue[0].checkOut)}. Extend or check out first.`);
  if (orders.length) fail(409, `Order ${orders[0].number} is still open.`);
  const listed = (ids: Oid[], id: Oid) => ids.some((other) => other.equals(id));
  const open = arrivals.find((a) => !listed(input.noShows, a._id) && !listed(input.keep, a._id));
  if (open) fail(409, `Choose what to do with ${open.guest.name}, booking ${open.reservationNumber}.`);

  const audit = await claimAudit(org, date, by, auto);
  if (audit.status === "done") return audit.toObject<Row<INightAudit>>();
  try {
    for (const arrival of arrivals) if (listed(input.noShows, arrival._id)) await endStay(org, arrival._id, { kind: "no_show", reason: "Did not arrive" }, by);

    const staying = await Stay.find({ org, status: "in_house", checkIn: { $lte: date }, checkOut: { $gt: date } }, "_id").lean();
    for (const { _id } of staying)
      await withLock(Stay, org, _id, async (stay) => {
        // Earlier nights too, in case one was missed while the server was down.
        if (stay.status === "in_house") await postNights(stay, nightsOf(stay.checkIn, addDays(date, 1)), by);
      });

    await rollTasks(org, date, addDays(date, 1));
    await eraseOldIds(org);
    const [snapshot, noShows] = await Promise.all([daySnapshot(org, date), Stay.countDocuments({ org, status: "no_show", checkIn: { $lte: date }, cancelledAt: { $gte: audit.createdAt } })]);
    await NightAudit.updateOne({ _id: audit._id, org }, { snapshot, posted: staying.length, noShows });
    await HotelDay.updateOne({ org, businessDate: date }, { businessDate: addDays(date, 1) });
    const done = await NightAudit.findOneAndUpdate({ _id: audit._id, org }, { status: "done", finishedAt: new Date() }, { new: true }).lean();
    return done ?? fail(404, "This night audit was not found.");
  } catch (err) {
    // Lets the next try start at once instead of waiting for the takeover time.
    await NightAudit.updateOne({ _id: audit._id, org, status: "running" }, { startedAt: new Date(0) });
    throw err;
  }
}

export async function auditViews(org: Oid, audits: Row<INightAudit>[]) {
  const users = await userRefs(org, audits.map((a) => a.by));
  return audits.map(({ _id, businessDate: date, status, auto, by, startedAt, finishedAt, posted, noShows, snapshot }) => ({
    _id,
    businessDate: date,
    status,
    auto,
    by: users.get(String(by)) ?? null,
    startedAt,
    finishedAt,
    posted,
    noShows,
    snapshot,
  }));
}

/** Called by the 5-minute timer. Runs the audit by itself, or tells the owner and managers once why it cannot. */
export async function autoAudit(org: Oid): Promise<void> {
  const { autoAuditTime } = await hotelSettings(org);
  if (!autoAuditTime) return;
  const date = await businessDate(org);
  const next = addDays(date, 1);
  if (today() < next || (today() === next && minutesNow() < minutesOf(autoAuditTime))) return;
  const [arrivals, overdue, orders] = await blockers(org, date);
  if (!overdue.length && !orders.length) {
    await runAudit(org, { businessDate: date, noShows: [], keep: arrivals.map((a) => a._id) }, null, true);
    return;
  }
  const [auditors, readers] = await Promise.all([usersWith(org, "audit", "create"), usersWith(org, "reports", "read")]);
  const users = auditors.filter((id) => readers.some((other) => other.equals(id)));
  const title = `Night audit for ${shortDay(date)} is waiting`;
  if (await Notification.exists({ org, user: { $in: users }, title, createdAt: { $gt: new Date(Date.now() - 300 * 86_400_000) } })) return;
  const reasons = [overdue.length && `${overdue.length} guests to check out or extend`, orders.length && `${orders.length} open food orders`].filter(Boolean);
  await notify({ org, users, title, body: reasons.join(", "), href: "/night-audit" });
}
