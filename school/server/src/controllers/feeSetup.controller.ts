import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import Concession, { CONCESSION_KINDS, type IConcession } from "../models/concession.model";
import FeeHead, { type IFeeHead } from "../models/feeHead.model";
import FeeStructure, { type IFeeStructure, type IInstallment } from "../models/feeStructure.model";
import Invoice from "../models/invoice.model";
import Level from "../models/level.model";
import Student from "../models/student.model";
import { billInstallment } from "../services/billing.service";
import { rupees } from "../services/fees.service";
import { isDuplicate } from "../services/institution.service";
import { chosenYear, ownedId, ownedIds } from "../services/owned.service";
import { studentRefs, uniq, userNames } from "../services/refs.service";
import { calendarDay, fail, handle, objectId, ok, oneOf, paise, text } from "../utils/http";
import { logActivity } from "../utils/log";

type Id = Types.ObjectId;

const conflict = (message: string) => (err: unknown) => (isDuplicate(err) ? fail(409, message) : Promise.reject(err));

const headItem = (h: IFeeHead & { _id: Id }) => ({ _id: h._id, name: h.name, rteExempt: h.rteExempt, active: h.active });

async function structureItems(org: Id, structures: (IFeeStructure & { _id: Id })[]) {
  const [heads, levels, years] = await Promise.all([
    FeeHead.find({ org, _id: { $in: uniq(structures.flatMap((s) => s.installments.flatMap((i) => i.lines.map((l) => l.head)))) } }, "name").lean(),
    Level.find({ org, _id: { $in: uniq(structures.flatMap((s) => s.levels)) } }, "name").lean(),
    AcademicYear.find({ org, _id: { $in: uniq(structures.map((s) => s.year)) } }, "name").lean(),
  ]);
  const names = new Map([...heads, ...levels, ...years].map((r) => [String(r._id), { _id: r._id, name: r.name }]));
  const named = (id: Id) => names.get(String(id)) ?? { _id: id, name: "" };
  return structures.map((s) => {
    const installments = s.installments.map((i) => ({
      _id: i._id,
      name: i.name,
      dueDate: i.dueDate,
      transportMonths: i.transportMonths,
      lines: i.lines.map((l) => ({ head: named(l.head), amountPaise: l.amountPaise })),
      totalPaise: i.lines.reduce((sum, l) => sum + l.amountPaise, 0),
    }));
    return { _id: s._id, name: s.name, year: named(s.year), levels: s.levels.map(named), installments, totalPaise: installments.reduce((sum, i) => sum + i.totalPaise, 0), billed: s.billed };
  });
}

// GET /fees/setup
export const setup = handle(async (req, res) => {
  const year = await chosenYear(req.orgId, req.query.year);
  const [heads, structures] = await Promise.all([FeeHead.find({ org: req.orgId }).sort({ active: -1, name: 1 }).lean(), FeeStructure.find({ org: req.orgId, year: year._id }).sort({ name: 1 }).lean()]);
  ok(res, { heads: heads.map(headItem), structures: await structureItems(req.orgId, structures) });
});

// ── Heads ───────────────────────────────────────────────

const HEAD_TAKEN = "A fee head with this name already exists.";

export const createHead = handle(async (req, res) => {
  const name = text(req.body.name, 60) || fail(400, "Enter a name");
  const head = await FeeHead.create({ org: req.orgId, name, rteExempt: req.body.rteExempt === true, active: req.body.active !== false }).catch(conflict(HEAD_TAKEN));
  await logActivity(req, { action: "create", entity: "feeHead", entityId: head._id, summary: `Added the fee head ${name}` });
  ok(res, headItem(head.toObject()), 201);
});

export const updateHead = handle(async (req, res) => {
  const head = await FeeHead.findOne({ _id: objectId(req.params.id), org: req.orgId });
  if (!head) return fail(404, "Not found.");
  const before = headItem(head.toObject());
  if ("name" in req.body) head.name = text(req.body.name, 60) || fail(400, "Enter a name");
  if ("rteExempt" in req.body) head.rteExempt = req.body.rteExempt === true;
  if ("active" in req.body) head.active = req.body.active === true;
  await head.save().catch(conflict(HEAD_TAKEN));
  await logActivity(req, { action: "update", entity: "feeHead", entityId: head._id, summary: `Changed the fee head ${head.name}`, before, after: headItem(head.toObject()) });
  ok(res, headItem(head.toObject()));
});

export const deleteHead = handle(async (req, res) => {
  const head = await FeeHead.findOne({ _id: objectId(req.params.id), org: req.orgId });
  if (!head) return fail(404, "Not found.");
  const used = await Promise.all([
    FeeStructure.exists({ org: req.orgId, "installments.lines.head": head._id }),
    Invoice.exists({ org: req.orgId, "lines.head": head._id }),
    Concession.exists({ org: req.orgId, head: head._id }),
  ]);
  if (used.some(Boolean)) fail(409, "This is in use and cannot be deleted.");
  await head.deleteOne();
  await logActivity(req, { action: "delete", entity: "feeHead", entityId: head._id, summary: `Deleted the fee head ${head.name}` });
  ok(res, { ok: true });
});

// ── Structures ──────────────────────────────────────────

const STRUCTURE_TAKEN = "A fee structure with this name already exists for this year.";
const BILLED = "Invoices already exist for this structure, so its amounts cannot change.";

async function readInstallments(org: Id, value: unknown, existing: Id[] = []): Promise<Partial<IInstallment>[]> {
  if (!Array.isArray(value) || !value.length || value.length > 24) return fail(400, "Add between 1 and 24 installments");
  const known = new Set(existing.map(String));
  const installments = value.map((raw: Record<string, unknown> | null) => {
    const name = text(raw?.name, 60) || fail(400, "Name every installment");
    const months = Number(raw?.transportMonths ?? 0);
    if (!Number.isInteger(months) || months < 0 || months > 12) fail(400, "Transport months must be between 0 and 12");
    const rows = Array.isArray(raw?.lines) ? (raw.lines as Record<string, unknown>[]) : [];
    const lines = rows.slice(0, 30).map((l) => ({ head: objectId(l?.head, "Fee head"), amountPaise: paise(l?.amountPaise, "Amount", { max: 1_00_00_000_00 }) })).filter((l) => l.amountPaise > 0);
    if (new Set(lines.map((l) => String(l.head))).size !== lines.length) fail(400, `${name} has the same fee head twice`);
    if (!lines.length && !months) fail(400, `Add an amount to ${name}`);
    const id = text(raw?._id, 24);
    return { ...(known.has(id) && { _id: objectId(id) }), name, dueDate: calendarDay(raw?.dueDate, "Due date"), transportMonths: months, lines };
  });
  await ownedIds(FeeHead, org, installments.flatMap((i) => i.lines.map((l) => l.head)), "fee head", { min: 0, max: 720 });
  return installments;
}

export const createStructure = handle(async (req, res) => {
  const name = text(req.body.name, 80) || fail(400, "Enter a name");
  const [year, levels, installments] = await Promise.all([chosenYear(req.orgId, req.body.year), ownedIds(Level, req.orgId, req.body.levels, "class"), readInstallments(req.orgId, req.body.installments)]);
  const structure = await FeeStructure.create({ org: req.orgId, year: year._id, name, levels, installments }).catch(conflict(STRUCTURE_TAKEN));
  const [item] = await structureItems(req.orgId, [structure.toObject()]);
  await logActivity(req, { action: "create", entity: "feeStructure", entityId: structure._id, summary: `Added the fee structure ${name}, ${rupees(item.totalPaise)} a year`, after: item });
  ok(res, item, 201);
});

export const updateStructure = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const current = await FeeStructure.findOne({ _id: objectId(req.params.id), org }).lean();
  if (!current) return fail(404, "Not found.");
  const changes: Partial<Record<keyof IFeeStructure, unknown>> = {};
  if ("name" in body) changes.name = text(body.name, 80) || fail(400, "Enter a name");
  if ("levels" in body) changes.levels = await ownedIds(Level, org, body.levels, "class");
  const touchesAmounts = "installments" in body;
  if (touchesAmounts) {
    if (current.billed) fail(409, BILLED);
    changes.installments = await readInstallments(org, body.installments, current.installments.map((i) => i._id));
  }
  // The filter keeps a bill run that starts right now from working with amounts that are changing.
  const updated = await FeeStructure.findOneAndUpdate({ _id: current._id, org, ...(touchesAmounts && { billed: false }) }, { $set: changes }, { new: true, runValidators: true }).lean().catch(conflict(STRUCTURE_TAKEN));
  if (!updated) return fail(409, BILLED);
  const [before, after] = await structureItems(org, [current, updated]);
  await logActivity(req, { action: "update", entity: "feeStructure", entityId: updated._id, summary: `Changed the fee structure ${updated.name}`, before, after });
  ok(res, after);
});

export const deleteStructure = handle(async (req, res) => {
  const id = objectId(req.params.id);
  const deleted = await FeeStructure.findOneAndDelete({ _id: id, org: req.orgId, billed: false }).lean();
  if (!deleted) return (await FeeStructure.exists({ _id: id, org: req.orgId })) ? fail(409, "Invoices already exist for this structure, so it cannot be deleted.") : fail(404, "Not found.");
  await logActivity(req, { action: "delete", entity: "feeStructure", entityId: id, summary: `Deleted the fee structure ${deleted.name}`, before: deleted });
  ok(res, { ok: true });
});

// POST /fees/structures/:id/generate
export const generate = handle(async (req, res) => {
  const installment = objectId(req.body.installment, "Installment");
  const structure = await FeeStructure.findOneAndUpdate({ _id: objectId(req.params.id), org: req.orgId, "installments._id": installment }, { billed: true }, { new: true }).lean();
  if (!structure) return fail(404, "Not found.");
  const part = structure.installments.find((i) => i._id.equals(installment))!;
  const result = await billInstallment(req.orgId, structure, part);
  await logActivity(req, {
    action: "create",
    entity: "invoice",
    entityId: structure._id,
    summary: `Billed ${part.name} of ${structure.name}: ${result.created} invoices made, ${result.alreadyBilled} already billed, ${result.skipped} with nothing to pay`,
    after: result,
  });
  ok(res, result);
});

// ── Concessions ─────────────────────────────────────────

async function concessionItems(org: Id, rows: (IConcession & { _id: Id })[]) {
  const [students, users, years, heads] = await Promise.all([
    studentRefs(org, rows.map((r) => r.student)),
    userNames(org, rows.map((r) => r.createdBy)),
    AcademicYear.find({ org, _id: { $in: uniq(rows.map((r) => r.year)) } }, "name").lean(),
    FeeHead.find({ org, _id: { $in: uniq(rows.map((r) => r.head)) } }, "name").lean(),
  ]);
  const names = new Map([...years, ...heads].map((r) => [String(r._id), { _id: r._id, name: r.name }]));
  return rows.map((r) => ({
    _id: r._id,
    student: students.get(String(r.student))!,
    year: names.get(String(r.year)) ?? { _id: r.year, name: "" },
    head: r.head ? (names.get(String(r.head)) ?? null) : null,
    kind: r.kind,
    percent: r.percent,
    amountPaise: r.amountPaise,
    reason: r.reason,
    active: r.active,
    createdBy: users.get(String(r.createdBy)) ?? "",
  }));
}

function readValue(body: Request["body"]) {
  const kind = oneOf(body.kind, CONCESSION_KINDS, "Concession type");
  if (kind === "amount") return { kind, percent: 0, amountPaise: paise(body.amountPaise, "Amount", { min: 1 }) };
  const percent = Number(body.percent);
  if (!(percent > 0 && percent <= 100)) fail(400, "Enter a percentage from 1 to 100");
  return { kind, percent, amountPaise: 0 };
}

export const listConcessions = handle(async (req, res) => {
  const filter: FilterQuery<IConcession> = { org: req.orgId, year: (await chosenYear(req.orgId, req.query.year))._id };
  if (req.query.student) filter.student = objectId(req.query.student, "Student");
  const rows = await Concession.find(filter).sort({ active: -1, createdAt: -1 }).limit(1000).lean();
  ok(res, await concessionItems(req.orgId, rows));
});

export const createConcession = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const value = readValue(body);
  const reason = text(body.reason, 200) || fail(400, "Enter a reason");
  const [student, year, head] = await Promise.all([ownedId(Student, org, body.student, "Student"), chosenYear(org, body.year), body.head ? ownedId(FeeHead, org, body.head, "Fee head") : null]);
  const row = await Concession.create({ org, student, year: year._id, head, ...value, reason, createdBy: req.user._id });
  const [item] = await concessionItems(org, [row.toObject()]);
  await logActivity(req, { action: "create", entity: "concession", entityId: row._id, summary: `Gave ${item.student.name} a concession of ${value.kind === "percent" ? `${value.percent}%` : rupees(value.amountPaise)}: ${reason}`, after: item });
  ok(res, item, 201);
});

export const updateConcession = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const row = await Concession.findOne({ _id: objectId(req.params.id), org });
  if (!row) return fail(404, "Not found.");
  const before = row.toObject();
  if ("kind" in body || "percent" in body || "amountPaise" in body) row.set(readValue({ kind: row.kind, percent: row.percent, amountPaise: row.amountPaise, ...body }));
  if ("head" in body) row.head = body.head ? await ownedId(FeeHead, org, body.head, "Fee head") : null;
  if ("reason" in body) row.reason = text(body.reason, 200) || fail(400, "Enter a reason");
  if ("active" in body) row.active = body.active === true;
  await row.save();
  const [was, item] = await concessionItems(org, [before, row.toObject()]);
  await logActivity(req, { action: "update", entity: "concession", entityId: row._id, summary: `Changed the concession of ${item.student.name}`, before: was, after: item });
  ok(res, item);
});
