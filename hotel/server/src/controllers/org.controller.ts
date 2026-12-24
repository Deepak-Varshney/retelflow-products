import type { FilterQuery } from "mongoose";
import ActivityLog, { type IActivityLog } from "../models/activityLog.model";
import LoginHistory from "../models/loginHistory.model";
import Message from "../models/message.model";
import Notification from "../models/notification.model";
import Org from "../models/org.model";
import { parseBillTo } from "../services/folio.service";
import { DEFAULT_SETTINGS, mergeSettings } from "../services/settings.service";
import { calendarDay, fail, handle, list, objectId, ok, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { dayRange } from "../utils/time";

export const getOrg = handle(async (req, res) => {
  const org = await Org.findById(req.orgId).lean();
  ok(res, { ...org, settings: { ...DEFAULT_SETTINGS, ...org?.settings } });
});

const ORG_FIELDS = ["phone", "email", "address", "city", "state", "pincode", "gstin", "logoUrl"] as const;

export const updateOrg = handle(async (req, res) => {
  const org = await Org.findById(req.orgId);
  if (!org) return fail(404, "Organisation not found");
  if ("name" in req.body) org.name = text(req.body.name, 120) || fail(400, "Enter a name");
  for (const key of ORG_FIELDS) if (key in req.body) org[key] = text(req.body[key], 300);
  if ("gstin" in req.body) org.gstin = parseBillTo({ gstin: req.body.gstin }).gstin;
  if (org.logoUrl && !/^https:\/\//.test(org.logoUrl)) fail(400, "The logo link must start with https://");
  const before = org.settings;
  if ("settings" in req.body) {
    org.settings = mergeSettings(org.settings, req.body.settings);
    org.markModified("settings");
  }
  await org.save();
  await logActivity(req, { action: "update", entity: "settings", entityId: org._id, summary: "Changed the settings", before, after: org.settings });
  ok(res, org);
});

export const listActivity = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter: FilterQuery<IActivityLog> = { org: req.orgId };
  if (req.query.entity) filter.entity = text(req.query.entity, 40);
  if (req.query.entityId) filter.entityId = text(req.query.entityId, 40);
  if (req.query.user) filter.user = objectId(req.query.user, "User");
  if (req.query.search) filter.$or = [{ summary: rx(req.query.search) }, { userName: rx(req.query.search) }];
  if (req.query.date) {
    const { start, end } = dayRange(calendarDay(req.query.date));
    filter.createdAt = { $gte: start, $lt: end };
  }
  const [items, total] = await Promise.all([ActivityLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), ActivityLog.countDocuments(filter)]);
  list(res, items, total, req);
});

export const listLogins = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter = { org: req.orgId };
  const [items, total] = await Promise.all([
    LoginHistory.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("user", "name").lean(),
    LoginHistory.countDocuments(filter),
  ]);
  list(res, items, total, req);
});

export const listMessages = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter = { org: req.orgId };
  const [items, total] = await Promise.all([Message.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Message.countDocuments(filter)]);
  list(res, items, total, req);
});

export const listNotifications = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter = { user: req.user._id };
  const [items, total] = await Promise.all([Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Notification.countDocuments(filter)]);
  list(res, items, total, req);
});

/** Marks one notification read, or all of them when no id is sent. */
export const readNotifications = handle(async (req, res) => {
  const one = req.body.id ? { _id: objectId(req.body.id) } : {};
  await Notification.updateMany({ user: req.user._id, readAt: null, ...one }, { readAt: new Date() });
  ok(res);
});
