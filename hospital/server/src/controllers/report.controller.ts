import type { FilterQuery } from "mongoose";
import { can } from "../middleware/auth";
import AccessEntry, { type IAccessEntry } from "../models/accessEntry.model";
import Patient from "../models/patient.model";
import { collectionReport, h1Register, occupancyReport, opdReport, revenueReport, stockReport } from "../services/report.service";
import { hospitalSettings } from "../services/settings.service";
import { fail, handle, list, objectId, ok, page } from "../utils/http";
import { rangeOf } from "../utils/input";
import { hasDates } from "../utils/requests";
import { dayRange } from "../utils/time";

/** People without the reports permission see only the money they took themselves. */
export const collections = handle(async (req, res) => {
  const all = can(req.user, "reports", "read");
  if (!all && !can(req.user, "payments", "read")) fail(403, "You do not have access to this");
  ok(res, await collectionReport(req.orgId, rangeOf(req), all ? undefined : req.user._id));
});

export const revenue = handle(async (req, res) => ok(res, await revenueReport(req.orgId, rangeOf(req))));
export const opd = handle(async (req, res) => ok(res, await opdReport(req.orgId, rangeOf(req))));
export const occupancy = handle(async (req, res) => ok(res, await occupancyReport(req.orgId, rangeOf(req))));
export const stock = handle(async (req, res) => ok(res, await stockReport(req.orgId, (await hospitalSettings(req.orgId)).expiryAlertDays)));

export const h1 = handle(async (req, res) => {
  const { items, total } = await h1Register(req.orgId, rangeOf(req), page(req));
  list(res, items, total, req);
});

export const accessLog = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { query, orgId: org } = req;
  const filter: FilterQuery<IAccessEntry> = { org };
  if (query.patient) filter.patient = objectId(query.patient, "Patient");
  if (query.user) filter.user = objectId(query.user, "User");
  if (query.withReason === "true" || query.withReason === "1") filter.reason = { $ne: "" };
  if (hasDates(req) || (!query.patient && !query.user)) {
    const { from, to } = rangeOf(req);
    filter.createdAt = { $gte: dayRange(from).start, $lt: dayRange(to).end };
  }
  const [items, total] = await Promise.all([AccessEntry.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AccessEntry.countDocuments(filter)]);
  const patients = await Patient.find({ org, _id: { $in: items.map((i) => i.patient) } }).select("uhid name").lean();
  const byId = new Map(patients.map((p) => [String(p._id), p]));
  list(
    res,
    items.map((i) => ({
      _id: i._id,
      at: i.createdAt,
      user: { _id: i.user, name: i.userName },
      roleName: i.roleName,
      patient: { _id: i.patient, uhid: byId.get(String(i.patient))?.uhid ?? "", name: byId.get(String(i.patient))?.name ?? "" },
      view: i.view,
      reason: i.reason,
    })),
    total,
    req,
  );
});
