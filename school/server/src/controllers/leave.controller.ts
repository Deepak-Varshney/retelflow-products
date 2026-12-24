import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { OWNER_KEY } from "../config/actions";
import { can } from "../middleware/auth";
import Enrolment from "../models/enrolment.model";
import Leave, { LEAVE_TYPES, REQUEST_STATUSES, type ILeave } from "../models/leave.model";
import Section from "../models/section.model";
import Staff from "../models/staff.model";
import Student from "../models/student.model";
import Substitution from "../models/substitution.model";
import { closedDays } from "../services/institution.service";
import { addLeave, staffLeaveItems, studentLeaveItems, type LeanLeave } from "../services/leave.service";
import { notify } from "../services/notify.service";
import { approvers } from "../services/people.service";
import { assertStudentInScope, getScope, myStaff } from "../services/scope.service";
import { required } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { addDays, daysBetween, today } from "../utils/time";

type Id = Types.ObjectId;

const missing = () => fail(404, "Not found.");
const DECISIONS = ["approved", "rejected"] as const;
const span = (l: { from: string; to: string }) => (l.from === l.to ? l.from : `${l.from} to ${l.to}`);

function readDays(body: Record<string, unknown>, maxDays: number) {
  const from = calendarDay(body.from, "Start date");
  const to = calendarDay(body.to, "End date");
  if (to < from) fail(400, "The end date must be on or after the start date");
  if (Math.abs(daysBetween(today(), from)) > 366) fail(400, "Leave must start within a year of today");
  const length = daysBetween(from, to) + 1;
  if (length > maxDays) fail(400, `A leave request can cover up to ${maxDays} days`);
  return { from, to, length };
}

/** Claims a pending request. Repeating the same decision returns the request unchanged. */
async function decide(req: Request, filter: FilterQuery<ILeave>): Promise<{ leave: LeanLeave; fresh: boolean }> {
  const status = oneOf(req.body.status, DECISIONS, "Decision");
  const fresh = await Leave.findOneAndUpdate({ ...filter, status: "pending" }, { status, decidedBy: req.user._id, decisionNote: text(req.body.note, 300) }, { new: true }).lean<LeanLeave>();
  if (fresh) return { leave: fresh, fresh: true };
  const leave = (await Leave.findOne(filter).lean<LeanLeave>()) ?? missing();
  if (leave.status !== status) fail(409, "This request has already been decided.");
  return { leave, fresh: false };
}

// ── Staff ───────────────────────────────────────────────────

const seesAllStaff = async (req: Request) => (await getScope(req)).kind === "ORG" && can(req.user, "staff_attendance", "read");

export const listStaffLeaves = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const { status, mine, from, to } = req.query;
  const filter: FilterQuery<ILeave> = { org, kind: "staff" };
  if (mine === "1" || !(await seesAllStaff(req))) {
    const me = await myStaff(req);
    if (!me) return list(res, [], 0, req);
    filter.staff = me._id;
  }
  if (status) filter.status = oneOf(status, REQUEST_STATUSES, "Status");
  if (from) filter.to = { $gte: calendarDay(from, "Start date") };
  if (to) filter.from = { $lte: calendarDay(to, "End date") };
  const [rows, total] = await Promise.all([Leave.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean<LeanLeave[]>(), Leave.countDocuments(filter)]);
  list(res, await staffLeaveItems(org, rows), total, req);
});

export const requestStaffLeave = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const me = await myStaff(req);
  let staff = me;
  if (body.staff && String(body.staff) !== String(me?._id)) {
    if ((await getScope(req)).kind !== "ORG" || !can(req.user, "staff_attendance", "update")) fail(403, "You can only request your own leave.");
    staff = (await Staff.findOne({ _id: objectId(body.staff, "Staff member"), org, status: "active" }).lean()) ?? missing();
  }
  if (!staff) return fail(400, "Your login is not linked to a staff record. Ask the office to link it.");
  const { from, to, length } = readDays(body, 180);
  const days = length - (await closedDays(org, from, to)).size;
  if (!days) fail(400, "These days are already holidays.");
  const leave = await addLeave({ org, kind: "staff", staff: staff._id, type: oneOf(body.type, LEAVE_TYPES, "Leave type"), from, to, days, reason: required(body.reason, "Reason", 300), requestedBy: req.user._id });
  const others = (await approvers(org, "leaves")).filter((id) => !id.equals(req.user._id));
  await Promise.all([
    notify({ org, users: others, title: "Leave request", body: `${staff.name}: ${span(leave)}`, href: "/approvals" }),
    logActivity(req, { action: "create", entity: "leave", entityId: leave._id, summary: `Requested ${leave.type} leave for ${staff.name}, ${span(leave)}` }),
  ]);
  ok(res, (await staffLeaveItems(org, [leave]))[0], 201);
});

export const decideStaffLeave = handle(async (req, res) => {
  const org = req.orgId;
  const filter = { _id: objectId(req.params.id), org, kind: "staff" as const };
  const asked = (await Leave.findOne(filter, "staff").lean()) ?? missing();
  const own = String(asked.staff) === String(req.user.linkedTo);
  if (own && req.user.roleKey !== OWNER_KEY && !req.user.isSuperadmin) fail(403, "Someone else has to approve your leave.");
  const { leave, fresh } = await decide(req, filter);
  const [item] = await staffLeaveItems(org, [leave]);
  if (fresh) {
    const user = (await Staff.findOne({ _id: leave.staff, org }, "user").lean())?.user;
    await Promise.all([
      notify({ org, users: user ? [user] : [], title: `Leave ${leave.status}`, body: `${span(leave)}${leave.decisionNote ? `: ${leave.decisionNote}` : ""}`, href: "/notifications" }),
      logActivity(req, { action: "update", entity: "leave", entityId: leave._id, summary: `${leave.status === "approved" ? "Approved" : "Rejected"} leave for ${item?.staff.name}, ${span(leave)}` }),
    ]);
  }
  ok(res, item);
});

// ── Students ────────────────────────────────────────────────

/** Requests from the teacher's own class sections, the family's children, or everyone. */
async function studentLeaveFilter(req: Request): Promise<FilterQuery<ILeave>> {
  const scope = await getScope(req);
  const filter: FilterQuery<ILeave> = { org: req.orgId, kind: "student" };
  if (scope.kind === "FAMILY") filter.student = { $in: scope.students };
  if (scope.kind === "TEACHER") filter.student = { $in: await Enrolment.distinct("student", { org: req.orgId, status: "active", section: { $in: scope.classSections } }) };
  return filter;
}

export const listStudentLeaves = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const filter = await studentLeaveFilter(req);
  if (req.query.student) filter.$and = [{ student: await assertStudentInScope(req, req.query.student) }];
  if (req.query.status) filter.status = oneOf(req.query.status, REQUEST_STATUSES, "Status");
  const [rows, total] = await Promise.all([Leave.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean<LeanLeave[]>(), Leave.countDocuments(filter)]);
  list(res, await studentLeaveItems(req.orgId, rows), total, req);
});

async function classTeacherUser(org: Id, student: Id): Promise<Id[]> {
  const enrolment = await Enrolment.findOne({ org, student, status: "active" }, "section").lean();
  const section = enrolment && (await Section.findOne({ _id: enrolment.section, org }, "classTeacher").lean());
  const teacher = section?.classTeacher && (await Staff.findOne({ _id: section.classTeacher, org }, "user").lean());
  return teacher?.user ? [teacher.user] : [];
}

export const requestStudentLeave = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const scope = await getScope(req);
  if (scope.kind !== "FAMILY" || scope.login !== "guardian") return fail(403, "A parent or guardian has to apply for leave.");
  const id = await assertStudentInScope(req, body.student);
  const student = await Student.findOne({ _id: id, org, status: "active" }, "name").lean();
  if (!student) return fail(400, "This student is no longer studying here.");
  const { from, to, length } = readDays(body, 30);
  if (from < addDays(today(), -7)) fail(400, "Leave can start at most 7 days ago");
  const leave = await addLeave({ org, kind: "student", student: id, from, to, days: length, reason: required(body.reason, "Reason", 300), requestedBy: req.user._id });
  await Promise.all([
    notify({ org, users: await classTeacherUser(org, id), title: "Student leave request", body: `${student.name}: ${span(leave)}`, href: "/teacher/leaves" }),
    logActivity(req, { action: "create", entity: "leave", entityId: leave._id, summary: `Requested leave for ${student.name}, ${span(leave)}` }),
  ]);
  ok(res, (await studentLeaveItems(org, [leave]))[0], 201);
});

export const decideStudentLeave = handle(async (req, res) => {
  const org = req.orgId;
  if ((await getScope(req)).kind === "FAMILY") fail(403, "You do not have access to this");
  const { leave, fresh } = await decide(req, { ...(await studentLeaveFilter(req)), _id: objectId(req.params.id) });
  const [item] = await studentLeaveItems(org, [leave]);
  if (fresh) {
    const name = item?.student.name;
    await Promise.all([
      notify({ org, users: [leave.requestedBy], title: `Leave ${leave.status} for ${name}`, body: `${span(leave)}${leave.decisionNote ? `: ${leave.decisionNote}` : ""}`, href: `/parent/attendance?student=${leave.student}` }),
      logActivity(req, { action: "update", entity: "leave", entityId: leave._id, summary: `${leave.status === "approved" ? "Approved" : "Rejected"} leave for ${name}, ${span(leave)}` }),
    ]);
  }
  ok(res, item);
});

export const cancelLeave = handle(async (req, res) => {
  const org = req.orgId;
  const own = { _id: objectId(req.params.id), org, requestedBy: req.user._id };
  const cancelled = await Leave.findOneAndUpdate({ ...own, $or: [{ status: "pending" }, { status: "approved", from: { $gt: today() } }] }, { status: "cancelled" }, { new: true }).lean<LeanLeave>();
  const leave = cancelled ?? (await Leave.findOne(own).lean<LeanLeave>()) ?? missing();
  if (leave.status !== "cancelled") fail(409, "This leave can no longer be cancelled.");
  // Covers were only arranged ahead if it had been approved. Repeating the call finishes an interrupted clean-up.
  const again = { org, kind: "staff" as const, staff: leave.staff, status: "approved" as const, from: { $lte: leave.to }, to: { $gte: leave.from } };
  if (leave.kind === "staff" && leave.from > today() && !(await Leave.exists(again))) {
    const filter = { org, absentTeacher: leave.staff, date: { $gte: leave.from, $lte: leave.to } };
    const substitutes = await Substitution.distinct("substitute", filter);
    await Substitution.deleteMany(filter);
    const users = await Staff.find({ org, _id: { $in: substitutes }, user: { $ne: null } }, "user").lean();
    await notify({ org, users: users.flatMap((u) => u.user ?? []), title: "Cover cancelled", body: `A teacher is back for ${span(leave)}. Check your day for changes.`, href: "/teacher" });
  }
  if (cancelled) await logActivity(req, { action: "update", entity: "leave", entityId: leave._id, summary: `Cancelled the leave for ${span(leave)}` });
  ok(res, { ok: true });
});
