import NightAudit from "../models/nightAudit.model";
import { auditPreview, auditViews, runAudit } from "../services/audit.service";
import { veilStay } from "../services/stay.service";
import { shortDay } from "../utils/hotel";
import { calendarDay, fail, handle, list, objectId, ok, page } from "../utils/http";
import { logActivity } from "../utils/log";

export const getPreview = handle(async (req, res) => {
  const preview = await auditPreview(req.orgId);
  const veil = preview.pendingArrivals.map((row) => veilStay(req.user, row));
  ok(res, { ...preview, pendingArrivals: veil, overdueDepartures: preview.overdueDepartures.map((row) => veilStay(req.user, row)) });
});

const ids = (value: unknown) => (Array.isArray(value) ? (value.length > 500 ? fail(422, "Too many bookings were sent.") : value.map((id) => objectId(id, "Stay"))) : []);

export const run = handle(async (req, res) => {
  const input = { businessDate: calendarDay(req.body.businessDate, "Business date"), noShows: ids(req.body.noShows), keep: ids(req.body.keep) };
  const audit = await runAudit(req.orgId, input, req.user._id);
  await logActivity(req, { action: "create", entity: "nightAudit", entityId: audit._id, summary: `Ran the night audit for ${shortDay(input.businessDate)}` });
  ok(res, (await auditViews(req.orgId, [audit]))[0]);
});

export const history = handle(async (req, res) => {
  const { skip, limit } = page(req);
  const filter = { org: req.orgId };
  const [audits, total] = await Promise.all([NightAudit.find(filter).sort({ businessDate: -1 }).skip(skip).limit(limit).lean(), NightAudit.countDocuments(filter)]);
  list(res, await auditViews(req.orgId, audits), total, req);
});
