import type { FilterQuery, Types } from "mongoose";
import AttendanceCorrection, { type IAttendanceCorrection } from "../models/attendanceCorrection.model";
import AttendanceSession, { ATTENDANCE_STATUSES, type IAttendanceMark } from "../models/attendanceSession.model";
import { REQUEST_STATUSES } from "../models/leave.model";
import { countMarks, onLeave, sectionDays, settleAlerts, sheetContext, sheetRoster, studentAttendance, type LeanSession } from "../services/attendance.service";
import { isDuplicate, yearStart } from "../services/institution.service";
import { notify } from "../services/notify.service";
import { approvers } from "../services/people.service";
import { sectionRefs, studentRefs, userNames } from "../services/refs.service";
import { assertStudentInScope, getScope } from "../services/scope.service";
import { required, rowsOf, whole } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

type Id = Types.ObjectId;

const STALE = "Someone else updated this sheet. Open it again to see the latest.";
const dayOf = (value: unknown) => (value ? calendarDay(value) : today());
const periodOf = (value: unknown) => whole(value, "Period", { max: 30, fallback: 0 });

export const getSheet = handle(async (req, res) => {
  const context = await sheetContext(req, req.query.section, dayOf(req.query.date), periodOf(req.query.period));
  const { org, section, date, period, subject, session } = context;
  const roster = await sheetRoster(context);
  const [leaves, previous, labels, names] = await Promise.all([
    session ? new Set<string>() : onLeave(org, roster.map((s) => s._id), date),
    AttendanceSession.findOne({ org, section: section._id, date: { $lt: date } }, "marks").sort({ date: -1, period: -1 }).lean(),
    sectionRefs(org, [section._id]),
    userNames(org, [session?.takenBy]),
  ]);
  const saved = new Map(session?.marks.map((m) => [String(m.student), m]));
  const wasAbsent = new Set(previous?.marks.filter((m) => m.status === "absent").map((m) => String(m.student)));
  ok(res, {
    section: labels.get(String(section._id)),
    date,
    period,
    subject: subject ? { _id: subject._id, name: subject.name } : null,
    saved: Boolean(session),
    version: session?.version ?? null,
    takenBy: session ? (names.get(String(session.takenBy)) ?? null) : null,
    takenAt: session?.takenAt ?? null,
    locked: context.locked,
    canEdit: context.canEdit,
    closedReason: context.closed,
    students: roster.map((s) => {
      const mark = saved.get(String(s._id));
      return { ...s, status: mark?.status ?? (leaves.has(String(s._id)) ? "leave" : "present"), note: mark?.note ?? "", wasAbsent: wasAbsent.has(String(s._id)) };
    }),
  });
});

export const saveSheet = handle(async (req, res) => {
  const { body } = req;
  const date = calendarDay(body.date);
  const context = await sheetContext(req, body.section, date, periodOf(body.period));
  const { org, section, period, subject, session } = context;
  if (!context.mayMark) fail(403, "You cannot mark this sheet.");
  if (context.closed) fail(400, `Attendance is closed on this day: ${context.closed}.`);
  if (date > today()) fail(400, "Attendance cannot be marked for a future date.");
  if (section.status !== "active") fail(400, "This section is closed.");
  if (context.isTeacher && context.locked) fail(403, "This sheet is locked. Send a correction request.");
  const clientKey = required(body.clientKey, "Save key", 80);
  const version = body.version === null || body.version === undefined ? null : whole(body.version, "Version", { min: 1, max: 1e9 });

  const roster = await sheetRoster(context);
  if (!roster.length) fail(400, "There are no students on this sheet.");
  const exceptions = new Map<string, Pick<IAttendanceMark, "status" | "note">>();
  for (const row of rowsOf(body.exceptions ?? [], "The list", 500))
    exceptions.set(String(objectId(row.student, "Student")), { status: oneOf(row.status, ATTENDANCE_STATUSES, "Status"), note: text(row.note, 200) });
  const marks: IAttendanceMark[] = roster.map((s) => ({ student: s._id, ...(exceptions.get(String(s._id)) ?? { status: "present", note: "" }) }));
  if ([...exceptions.keys()].some((id) => !roster.some((s) => String(s._id) === id))) fail(409, "The class list has changed. Open the sheet again.");

  const fields = { marks, subject: subject?._id ?? null, clientKey, takenBy: req.user._id, takenAt: new Date() };
  const key = { org, section: section._id, date, period };
  let saved: LeanSession | null = null;
  if (version === null) {
    if (!session) {
      saved = await AttendanceSession.create({ ...key, ...fields, version: 1 })
        .then((doc) => doc.toObject() as LeanSession)
        .catch((err) => (isDuplicate(err) ? null : Promise.reject(err)));
    }
  } else if (session) {
    saved = await AttendanceSession.findOneAndUpdate({ _id: session._id, org, version }, { $set: fields, $inc: { version: 1 } }, { new: true }).lean<LeanSession>();
  }
  const written = Boolean(saved);
  // A retry of a save that already went through carries the same key and gets the same answer.
  saved ??= await AttendanceSession.findOne({ ...key, clientKey }).lean<LeanSession>();
  if (!saved) return fail(409, STALE);

  const alerted = await settleAlerts(org, saved._id);
  const counts = countMarks(saved.marks);
  if (written) {
    const label = (await sectionRefs(org, [section._id])).get(String(section._id))?.label ?? "";
    await logActivity(req, {
      action: session ? "update" : "create",
      entity: "attendance",
      entityId: saved._id,
      summary: `${session ? "Changed" : "Took"} attendance for ${label} on ${date}${period ? `, period ${period}` : ""}: ${counts.present} present, ${counts.absent} absent`,
    });
  }
  ok(res, { version: saved.version, counts, alerted });
});

export const getDay = handle(async (req, res) => {
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return fail(403, "You do not have access to this");
  ok(res, await sectionDays(req.orgId, dayOf(req.query.date), scope.kind === "TEACHER" ? scope.mySections : undefined));
});

export const getStudent = handle(async (req, res) => {
  const student = await assertStudentInScope(req, req.params.id);
  const to = dayOf(req.query.to);
  const from = req.query.from ? calendarDay(req.query.from) : await yearStart(req.orgId, to);
  if (from > to) fail(400, "The start date must be before the end date");
  ok(res, await studentAttendance(req.orgId, student, from, to));
});

// ── Corrections ─────────────────────────────────────────────

type LeanCorrection = IAttendanceCorrection & { _id: Id };

async function correctionItems(org: Id, rows: LeanCorrection[]) {
  const [students, people] = await Promise.all([studentRefs(org, rows.map((r) => r.student)), userNames(org, rows.flatMap((r) => [r.requestedBy, r.decidedBy]))]);
  return rows.map((r) => ({
    _id: r._id,
    student: students.get(String(r.student)),
    date: r.date,
    period: r.period,
    from: r.from,
    to: r.to,
    reason: r.reason,
    status: r.status,
    requestedBy: people.get(String(r.requestedBy)) ?? "",
    decidedBy: people.get(String(r.decidedBy)) ?? null,
    createdAt: r.createdAt,
  }));
}

export const listCorrections = handle(async (req, res) => {
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return fail(403, "You do not have access to this");
  const { limit, skip } = page(req);
  const filter: FilterQuery<IAttendanceCorrection> = { org: req.orgId };
  if (req.query.status) filter.status = oneOf(req.query.status, REQUEST_STATUSES, "Status");
  if (scope.kind === "TEACHER") filter.requestedBy = req.user._id;
  const [rows, total] = await Promise.all([AttendanceCorrection.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AttendanceCorrection.countDocuments(filter)]);
  list(res, await correctionItems(req.orgId, rows), total, req);
});

export const requestCorrection = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const context = await sheetContext(req, body.section, calendarDay(body.date), periodOf(body.period));
  const { session } = context;
  if (!context.isTeacher || !context.mayMark) return fail(403, "You cannot request a correction for this sheet.");
  if (!context.locked) return fail(400, "You can still edit this sheet.");
  if (!session) return fail(404, "Attendance was not taken for this lesson.");
  const student = objectId(body.student, "Student");
  const to = oneOf(body.to, ATTENDANCE_STATUSES, "Status");
  const mark = session.marks.find((m) => m.student.equals(student));
  if (!mark) return fail(404, "Not found.");
  if (mark.status === to) return fail(400, "The sheet already shows this status.");
  const correction = await AttendanceCorrection.create({
    org,
    session: session._id,
    student,
    date: session.date,
    period: session.period,
    from: mark.status,
    to,
    reason: required(body.reason, "Reason", 300),
    requestedBy: req.user._id,
  }).catch((err) => (isDuplicate(err) ? fail(409, "A correction for this student is already waiting.") : Promise.reject(err)));
  const [item] = await correctionItems(org, [correction.toObject()]);
  await Promise.all([
    notify({ org, users: await approvers(org, "attendance"), title: "Attendance correction to review", body: `${req.user.name}: ${item.student?.name}, ${mark.status} to ${to} on ${session.date}`, href: "/approvals" }),
    logActivity(req, { action: "create", entity: "attendance_correction", entityId: correction._id, summary: `Asked to change ${item.student?.name} from ${mark.status} to ${to} on ${session.date}` }),
  ]);
  ok(res, item, 201);
});

export const decideCorrection = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  const status = oneOf(req.body.status, ["approved", "rejected"] as const, "Decision");
  const decided = await AttendanceCorrection.findOneAndUpdate({ _id, org, status: "pending" }, { status, decidedBy: req.user._id }, { new: true }).lean();
  const correction = decided ?? (await AttendanceCorrection.findOne({ _id, org }).lean());
  if (!correction) return fail(404, "Not found.");
  if (correction.status !== status) return fail(409, "This request has already been decided.");
  if (status === "approved") {
    // Safe to repeat: the filter matches only while the mark still differs.
    await AttendanceSession.updateOne(
      { _id: correction.session, org, marks: { $elemMatch: { student: correction.student, status: { $ne: correction.to } } } },
      { $set: { "marks.$.status": correction.to }, $inc: { version: 1 } },
    );
    await settleAlerts(org, correction.session);
  }
  const [item] = await correctionItems(org, [correction]);
  if (decided) {
    const name = item.student?.name ?? "a student";
    await Promise.all([
      notify({ org, users: [correction.requestedBy], title: `Correction ${status}`, body: `${name} on ${correction.date}: ${correction.from} to ${correction.to}`, href: "/teacher/attendance" }),
      logActivity(req, {
        action: "update",
        entity: "attendance_correction",
        entityId: _id,
        summary: `${status === "approved" ? "Approved" : "Rejected"} the attendance correction for ${name} on ${correction.date}`,
        before: { status: correction.from },
        after: { status: status === "approved" ? correction.to : correction.from },
      }),
    ]);
  }
  ok(res, item);
});
