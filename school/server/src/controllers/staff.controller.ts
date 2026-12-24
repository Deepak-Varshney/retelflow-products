import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { nextNumber } from "../models/counter.model";
import Role from "../models/role.model";
import Section from "../models/section.model";
import Staff, { STAFF_KINDS, STAFF_STATUSES, type IStaff } from "../models/staff.model";
import StaffAttendance, { STAFF_DAY_STATUSES, type IStaffAttendance } from "../models/staffAttendance.model";
import TimetableEntry from "../models/timetableEntry.model";
import User from "../models/user.model";
import { isDuplicate } from "../services/institution.service";
import { assertCovers, createLogin, disableLogin, roleByKey } from "../services/login.service";
import { emailAddress, mobile } from "../services/people.service";
import { myStaff } from "../services/scope.service";
import { staffDay, staffDetail, staffRows } from "../services/staff.service";
import { amount, clock, record, required, rowsOf, whole } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

type Id = Types.ObjectId;

const missing = () => fail(404, "Not found.");
const phoneTaken = (err: unknown) => (isDuplicate(err) ? fail(409, "Another staff member has this phone number.") : Promise.reject(err));

export const listStaff = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { q, kind, status } = req.query;
  const filter: FilterQuery<IStaff> = { org: req.orgId };
  if (kind) filter.kind = oneOf(kind, STAFF_KINDS, "Kind");
  if (status) filter.status = oneOf(status, STAFF_STATUSES, "Status");
  if (q) filter.$or = [{ name: rx(q) }, { staffNo: rx(q) }, { phone: rx(q) }, { designation: rx(q) }];
  const [docs, total] = await Promise.all([Staff.find(filter, "-address -qualification").sort({ status: 1, name: 1, _id: 1 }).skip(skip).limit(limit).lean(), Staff.countDocuments(filter)]);
  list(res, await staffRows(req.orgId, docs), total, req);
});

function readFields(body: Record<string, unknown>) {
  const set: Partial<IStaff> = {};
  if ("name" in body) set.name = required(body.name, "Name", 100);
  if ("phone" in body) set.phone = mobile(body.phone);
  if ("email" in body) set.email = emailAddress(body.email);
  if ("kind" in body) set.kind = oneOf(body.kind, STAFF_KINDS, "Kind");
  for (const key of ["designation", "department", "qualification", "address"] as const) if (key in body) set[key] = text(body[key], key === "address" ? 300 : 120);
  if ("joinedOn" in body) set.joinedOn = calendarDay(body.joinedOn, "Joining date");
  if ("leaveAllowed" in body) {
    const allowed = record(body.leaveAllowed);
    set.leaveAllowed = {
      casual: amount(allowed.casual, "Casual leave", { max: 365, fallback: 12 }),
      sick: amount(allowed.sick, "Sick leave", { max: 365, fallback: 10 }),
      earned: amount(allowed.earned, "Earned leave", { max: 365, fallback: 0 }),
    };
  }
  return set;
}

export const createStaff = handle(async (req, res) => {
  const org = req.orgId;
  const fields = { joinedOn: today(), ...readFields(req.body) };
  required(req.body.name, "Name");
  mobile(req.body.phone);
  // Checked first so a repeated phone does not use up a staff number.
  if (await Staff.exists({ org, phone: fields.phone })) fail(409, "Another staff member has this phone number.");
  const staffNo = `STF-${String(await nextNumber(org, "staff")).padStart(4, "0")}`;
  const staff = await Staff.create({ ...fields, org, staffNo }).catch(phoneTaken);
  await logActivity(req, { action: "create", entity: "staff", entityId: staff._id, summary: `Added ${staff.name} (${staff.staffNo})` });
  ok(res, await staffDetail(org, staff._id), 201);
});

export const getStaff = handle(async (req, res) => ok(res, await staffDetail(req.orgId, objectId(req.params.id))));

export const getMine = handle(async (req, res) => {
  const me = await myStaff(req);
  if (!me) return fail(404, "Your login is not linked to a staff record. Ask the office to link it.");
  ok(res, await staffDetail(req.orgId, me._id));
});

export const updateStaff = handle(async (req, res) => {
  const org = req.orgId;
  const staff = (await Staff.findOneAndUpdate({ _id: objectId(req.params.id), org }, { $set: readFields(req.body) }, { new: true, runValidators: true }).lean().catch(phoneTaken)) ?? missing();
  await logActivity(req, { action: "update", entity: "staff", entityId: staff._id, summary: `Changed the record of ${staff.name}` });
  ok(res, await staffDetail(org, staff._id));
});

export const endService = handle(async (req, res) => {
  const org = req.orgId;
  const staff = (await Staff.findOne({ _id: objectId(req.params.id), org }, "name joinedOn").lean()) ?? missing();
  if (String(req.user.linkedTo) === String(staff._id)) fail(400, "You cannot end your own service.");
  const leftOn = calendarDay(req.body.leftOn, "Last day");
  if (leftOn < staff.joinedOn) fail(400, "The last day is before the joining date");
  const users = await User.find({ org, linkedTo: staff._id }, "role").lean();
  for (const role of await Role.find({ org, _id: { $in: users.map((u) => u.role) } }).lean()) assertCovers(req, role);
  const busy = await Promise.all([TimetableEntry.exists({ org, teacher: staff._id, active: true }), Section.exists({ org, classTeacher: staff._id, status: "active" })]);
  if (busy.some(Boolean)) fail(409, "Move their lessons and class sections first.");
  await Staff.updateOne({ _id: staff._id, org }, { status: "left", leftOn });
  await disableLogin(org, staff._id);
  await logActivity(req, { action: "update", entity: "staff", entityId: staff._id, summary: `Ended the service of ${staff.name} on ${leftOn}` });
  ok(res, await staffDetail(org, staff._id));
});

export const staffLogin = handle(async (req: Request, res) => {
  const org = req.orgId;
  const staff = (await Staff.findOne({ _id: objectId(req.params.id), org }).lean()) ?? missing();
  if (staff.status !== "active") fail(400, `${staff.name} no longer works here.`);
  const reset = req.body.reset === true;
  const linked = Boolean(await User.exists({ org, linkedTo: staff._id }));
  const roleKey = text(req.body.roleKey, 60) || (reset && linked ? "teacher" : fail(400, "Choose a role"));
  if (["student", "parent"].includes(roleKey)) fail(400, "Choose a staff role");
  if (!staff.phone) fail(400, "Add a phone number first.");
  const role = await roleByKey(org, roleKey);
  // On a reset the login keeps its own role, which createLogin checks.
  if (!linked) assertCovers(req, role);
  ok(
    res,
    await createLogin(
      req,
      {
        _id: staff._id,
        name: staff.name,
        entity: "staff",
        role,
        email: staff.email,
        phone: `+91${staff.phone.slice(-10)}`,
        linked: Boolean(staff.user),
        link: (user: Id) => Staff.updateOne({ _id: staff._id, org }, { user }),
      },
      reset,
    ),
    201,
  );
});

// ── Attendance ──────────────────────────────────────────────

export const getStaffDay = handle(async (req, res) => ok(res, await staffDay(req.orgId, req.query.date ? calendarDay(req.query.date) : today())));

export const saveStaffDay = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const date = calendarDay(body.date);
  if (date > today()) fail(400, "Attendance cannot be marked for a future date.");
  const version = body.version === null || body.version === undefined ? null : whole(body.version, "Version", { min: 1, max: 1e9 });
  const sent = rowsOf(body.rows, "The list", 1000).map((row) => ({
    staff: objectId(row.staff, "Staff member"),
    status: row.status ? oneOf(row.status, STAFF_DAY_STATUSES, "Status") : null,
    inTime: row.inTime ? clock(row.inTime, "In time") : "",
    note: text(row.note, 200),
  }));
  const ids = new Set(sent.map((r) => String(r.staff)));
  if (ids.size !== sent.length) fail(400, "A staff member is listed twice");
  if ((await Staff.countDocuments({ org, _id: { $in: sent.map((r) => r.staff) } })) !== sent.length) missing();

  const stale = () => fail(409, "Someone else updated this sheet. Open it again to see the latest.");
  const current = await StaffAttendance.findOne({ org, date }).lean();
  if ((current?.version ?? null) !== version) stale();
  const rows = [...(current?.rows.filter((r) => !ids.has(String(r.staff))) ?? []), ...sent.filter((r) => r.status)] as IStaffAttendance["rows"];
  if (current) {
    const { matchedCount } = await StaffAttendance.updateOne({ _id: current._id, org, version: current.version }, { $set: { rows }, $inc: { version: 1 } });
    if (!matchedCount) stale();
  } else await StaffAttendance.create({ org, date, rows }).catch((err) => (isDuplicate(err) ? stale() : Promise.reject(err)));
  const present = rows.filter((r) => r.status === "present" || r.status === "half_day").length;
  await logActivity(req, { action: current ? "update" : "create", entity: "staff_attendance", entityId: date, summary: `Saved staff attendance for ${date}: ${present} of ${rows.length} present` });
  ok(res, await staffDay(org, date));
});
