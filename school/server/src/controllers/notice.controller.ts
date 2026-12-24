import type { FilterQuery, Types } from "mongoose";
import CalendarEvent, { EVENT_KINDS, type ICalendarEvent } from "../models/calendarEvent.model";
import Notice, { NOTICE_AUDIENCES, type INotice } from "../models/notice.model";
import NoticeRead from "../models/noticeRead.model";
import Role from "../models/role.model";
import Section from "../models/section.model";
import User from "../models/user.model";
import { activeYear, isDuplicate } from "../services/institution.service";
import { notify } from "../services/notify.service";
import { audienceFilter, audienceUsers, noticeItems, visibleFilter, type LeanNotice } from "../services/notices.service";
import { ownedIds, requestKey } from "../services/owned.service";
import { getScope, hasId } from "../services/scope.service";
import { required } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { addDays, today } from "../utils/time";

type Id = Types.ObjectId;

// GET /notices
export const listNotices = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter = await visibleFilter(req);
  const [rows, total] = await Promise.all([Notice.find(filter).sort({ pinned: -1, createdAt: -1 }).skip(skip).limit(limit).lean<LeanNotice[]>(), Notice.countDocuments(filter)]);
  list(res, await noticeItems(req, rows), total, req);
});

const HOME: Record<string, string> = { teacher: "/teacher/notices", student: "/student/notices", parent: "/parent/notices" };

/** One notification per recipient, linked to the notices page of their own role. */
async function announce(org: Id, notice: LeanNotice) {
  const recipients = [...(await audienceUsers(org, [notice]))(notice)].filter((id) => id !== String(notice.createdBy));
  const [users, roles] = await Promise.all([User.find({ org, _id: { $in: recipients } }, "role").lean(), Role.find({ org }, "key").lean()]);
  const keyOf = new Map(roles.map((r) => [String(r._id), r.key]));
  const groups = new Map<string, Id[]>();
  for (const user of users) {
    const href = HOME[keyOf.get(String(user.role)) ?? ""] ?? "/notices";
    groups.set(href, [...(groups.get(href) ?? []), user._id]);
  }
  await Promise.all([...groups].map(([href, ids]) => notify({ org, users: ids, title: notice.title, body: notice.body.slice(0, 160), href })));
}

// POST /notices
export const createNotice = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") fail(403, "You do not have access to this");
  const clientKey = requestKey(body.clientKey);
  const title = required(body.title, "Title", 120);
  const message = required(body.body, "Message", 4000);
  const audience = oneOf(body.audience, NOTICE_AUDIENCES, "Audience");
  if (scope.kind === "TEACHER" && audience !== "sections") fail(403, "You can send notices to your own sections only.");
  const sections = audience === "sections" ? await ownedIds(Section, org, body.sections, "section") : [];
  if (scope.kind === "TEACHER" && sections.some((s) => !hasId(scope.mySections, s))) fail(404, "Not found.");
  const pinned = scope.kind === "ORG" && body.pinned === true;
  let notice: LeanNotice;
  try {
    notice = (await Notice.create({ org, title, body: message, audience, sections, needsAck: body.needsAck === true, pinned, createdBy: req.user._id, clientKey })).toObject() as LeanNotice;
  } catch (err) {
    const saved = isDuplicate(err) ? await Notice.findOne({ org, clientKey, createdBy: req.user._id }).lean<LeanNotice>() : null;
    if (!saved) throw err;
    return ok(res, (await noticeItems(req, [saved]))[0]);
  }
  await Promise.all([announce(org, notice), logActivity(req, { action: "create", entity: "notice", entityId: notice._id, summary: `Sent the notice "${title}"` })]);
  ok(res, (await noticeItems(req, [notice]))[0], 201);
});

export const updateNotice = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const changes: Partial<INotice> = {};
  if ("title" in body) changes.title = required(body.title, "Title", 120);
  if ("body" in body) changes.body = required(body.body, "Message", 4000);
  if ("needsAck" in body) changes.needsAck = body.needsAck === true;
  if ("pinned" in body) changes.pinned = body.pinned === true;
  if ("audience" in body) {
    changes.audience = oneOf(body.audience, NOTICE_AUDIENCES, "Audience");
    changes.sections = changes.audience === "sections" ? await ownedIds(Section, org, body.sections, "section") : [];
  }
  const before = await Notice.findOneAndUpdate({ _id: objectId(req.params.id), org }, { $set: changes }).lean<LeanNotice>();
  if (!before) return fail(404, "Not found.");
  const notice = { ...before, ...changes };
  await logActivity(req, { action: "update", entity: "notice", entityId: notice._id, summary: `Changed the notice "${notice.title}"`, before, after: notice });
  ok(res, (await noticeItems(req, [notice]))[0]);
});

export const deleteNotice = handle(async (req, res) => {
  const org = req.orgId;
  const notice = await Notice.findOneAndDelete({ _id: objectId(req.params.id), org }).lean();
  if (!notice) return fail(404, "Not found.");
  await NoticeRead.deleteMany({ org, notice: notice._id });
  await logActivity(req, { action: "delete", entity: "notice", entityId: notice._id, summary: `Deleted the notice "${notice.title}"`, before: notice });
  ok(res, { ok: true });
});

// POST /notices/:id/read
export const readNotice = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const visible: FilterQuery<INotice> = { $and: [await visibleFilter(req), { _id }] };
  const notice = await Notice.findOne(visible, "audience sections needsAck").lean();
  if (!notice) return fail(404, "Not found.");
  // Someone who can only see the notice because they manage it is not part of its reach.
  const member = await Notice.exists({ $and: [await audienceFilter(req), { _id }] });
  if (!member || (notice.audience !== "everyone" && !(await audienceUsers(org, [notice]))(notice).has(String(req.user._id)))) return ok(res, { ok: true });
  const key = { org, notice: _id, user: req.user._id };
  const now = new Date();
  await NoticeRead.updateOne(key, { $setOnInsert: { readAt: now } }, { upsert: true }).catch((err) => (isDuplicate(err) ? null : Promise.reject(err)));
  if (req.body.acknowledge === true && notice.needsAck) await NoticeRead.updateOne({ ...key, acknowledgedAt: null }, { acknowledgedAt: now });
  ok(res, { ok: true });
});

// ── Calendar ────────────────────────────────────────────

const eventItem = (e: ICalendarEvent & { _id: Id }) => ({ _id: e._id, title: e.title, kind: e.kind, from: e.from, to: e.to, details: e.details });

export const eventsBetween = async (org: Id, from: string, to: string, limit = 500) =>
  (await CalendarEvent.find({ org, from: { $lte: to }, to: { $gte: from } }).sort({ from: 1, _id: 1 }).limit(limit).lean()).map(eventItem);

export const listEvents = handle(async (req, res) => {
  const year = req.query.from && req.query.to ? null : await activeYear(req.orgId);
  const from = req.query.from ? calendarDay(req.query.from) : (year?.startDate ?? addDays(today(), -31));
  const to = req.query.to ? calendarDay(req.query.to) : (year?.endDate ?? addDays(today(), 365));
  ok(res, await eventsBetween(req.orgId, from, to));
});

function readEvent(body: Record<string, unknown>, current?: ICalendarEvent) {
  const source = { ...current, ...body };
  const event = {
    title: required(source.title, "Title", 120),
    kind: oneOf(source.kind, EVENT_KINDS, "Type"),
    from: calendarDay(source.from, "Start date"),
    to: calendarDay(source.to || source.from, "End date"),
    details: text(source.details, 1000),
  };
  if (event.to < event.from) fail(400, "The end date cannot be before the start date.");
  return event;
}

export const createEvent = handle(async (req, res) => {
  const event = await CalendarEvent.create({ org: req.orgId, ...readEvent(req.body) });
  await logActivity(req, { action: "create", entity: "calendar", entityId: event._id, summary: `Added "${event.title}" to the calendar` });
  ok(res, eventItem(event), 201);
});

export const updateEvent = handle(async (req, res) => {
  const event = await CalendarEvent.findOne({ _id: objectId(req.params.id), org: req.orgId });
  if (!event) return fail(404, "Not found.");
  const before = eventItem(event.toObject());
  event.set(readEvent(req.body, event.toObject()));
  await event.save();
  await logActivity(req, { action: "update", entity: "calendar", entityId: event._id, summary: `Changed "${event.title}" in the calendar`, before, after: eventItem(event.toObject()) });
  ok(res, eventItem(event));
});

export const deleteEvent = handle(async (req, res) => {
  const event = await CalendarEvent.findOneAndDelete({ _id: objectId(req.params.id), org: req.orgId }).lean();
  if (!event) return fail(404, "Not found.");
  await logActivity(req, { action: "delete", entity: "calendar", entityId: event._id, summary: `Removed "${event.title}" from the calendar`, before: event });
  ok(res, { ok: true });
});
