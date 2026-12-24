import type { Request } from "express";
import type { Types } from "mongoose";
import AttendanceSession, { type AttendanceStatus, type IAttendanceSession } from "../models/attendanceSession.model";
import Enrolment from "../models/enrolment.model";
import Leave from "../models/leave.model";
import Section from "../models/section.model";
import Student from "../models/student.model";
import Subject from "../models/subject.model";
import Substitution from "../models/substitution.model";
import TimetableEntry from "../models/timetableEntry.model";
import { can } from "../middleware/auth";
import { clockMinutes } from "../utils/fields";
import { fail, objectId } from "../utils/http";
import { minutesNow, today } from "../utils/time";
import { sectionItems, subjectRefs, takes } from "./academics.service";
import { closedReason, getInstitution, schoolWeekday } from "./institution.service";
import { notify, sendMessage } from "./notify.service";
import { familyUsers, primaryContacts } from "./people.service";
import { sectionRefs, studentRefs, uniq } from "./refs.service";
import { getScope, hasId } from "./scope.service";
import { coverFor, type LeanEntry } from "./timetable.service";

type Id = Types.ObjectId;
export type LeanSession = IAttendanceSession & { _id: Id };
export type Counts = Record<AttendanceStatus | "total", number>;

export const emptyCounts = (): Counts => ({ present: 0, absent: 0, late: 0, leave: 0, total: 0 });
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Present and late count as attended; leave does not. Null when nothing was marked. */
export const percentOf = (c: Pick<Counts, "present" | "late" | "total">) => (c.total ? round2(((c.present + c.late) / c.total) * 100) : null);

export function countMarks(marks: { status: AttendanceStatus }[]): Counts {
  const counts = emptyCounts();
  for (const mark of marks) {
    counts[mark.status] += 1;
    counts.total += 1;
  }
  return counts;
}

export async function studentCounts(org: Id, students: Id[], from: string, to: string): Promise<Map<string, Counts>> {
  const map = new Map<string, Counts>();
  if (!students.length) return map;
  const rows = await AttendanceSession.aggregate<{ _id: { student: Id; status: AttendanceStatus }; count: number }>([
    { $match: { org, "marks.student": { $in: students }, date: { $gte: from, $lte: to } } },
    { $project: { "marks.student": 1, "marks.status": 1 } },
    { $unwind: "$marks" },
    { $match: { "marks.student": { $in: students } } },
    { $group: { _id: { student: "$marks.student", status: "$marks.status" }, count: { $sum: 1 } } },
  ]);
  for (const { _id, count } of rows) {
    const counts = map.get(String(_id.student)) ?? emptyCounts();
    counts[_id.status] = count;
    counts.total += count;
    map.set(String(_id.student), counts);
  }
  return map;
}

export async function studentPercents(org: Id, students: Id[], from: string, to: string): Promise<Map<string, number | null>> {
  const counts = await studentCounts(org, students, from, to);
  return new Map(students.map((id) => [String(id), percentOf(counts.get(String(id)) ?? emptyCounts())]));
}

/** How far each running section is with its register on a date. In period mode the counts add up every lesson. */
export async function sectionDays(org: Id, date: string, sectionIds?: Id[]) {
  const sections = await sectionItems(org, { status: "active", ...(sectionIds ? { _id: { $in: sectionIds } } : {}) });
  const ids = sections.map((s) => s._id);
  const [institution, closed, lessons, sessions] = await Promise.all([
    getInstitution(org),
    closedReason(org, date),
    TimetableEntry.aggregate<{ _id: Id; count: number }>([{ $match: { org, section: { $in: ids }, weekday: schoolWeekday(date), active: true } }, { $group: { _id: "$section", count: { $sum: 1 } } }]),
    AttendanceSession.find({ org, date, section: { $in: ids } }, "section period marks.status").lean(),
  ]);
  const daily = institution.attendanceMode === "daily";
  const lessonsOf = new Map(lessons.map((l) => [String(l._id), l.count]));
  return sections.map((s) => {
    const mine = sessions.filter((x) => String(x.section) === String(s._id) && (x.period === 0) === daily);
    return {
      section: { _id: s._id, label: s.label },
      classTeacher: s.classTeacher,
      expected: closed ? 0 : daily ? 1 : (lessonsOf.get(String(s._id)) ?? 0),
      taken: mine.length,
      counts: countMarks(mine.flatMap((x) => x.marks)),
    };
  });
}

export async function studentAttendance(org: Id, student: Id, from: string, to: string) {
  const [institution, refs, sessions] = await Promise.all([
    getInstitution(org),
    studentRefs(org, [student]),
    AttendanceSession.find({ org, "marks.student": student, date: { $gte: from, $lte: to } }, { date: 1, period: 1, subject: 1, marks: { $elemMatch: { student } } })
      .sort({ date: 1, period: 1 })
      .lean(),
  ]);
  const subjects = await subjectRefs(org, uniq(sessions.map((s) => s.subject)));
  const days = sessions.flatMap((s) => (s.marks[0] ? [{ date: s.date, period: s.period, subject: subjects.get(String(s.subject)) ?? null, status: s.marks[0].status, note: s.marks[0].note }] : []));
  const counts = countMarks(days);
  const tally = new Map<string, { subject: { _id: string; name: string }; counts: Counts }>();
  if (institution.attendanceMode === "period") {
    for (const day of days) {
      if (!day.subject) continue;
      const row = tally.get(day.subject._id) ?? { subject: day.subject, counts: emptyCounts() };
      row.counts[day.status] += 1;
      row.counts.total += 1;
      tally.set(day.subject._id, row);
    }
  }
  return {
    student: refs.get(String(student)) ?? fail(404, "Not found."),
    from,
    to,
    counts,
    percent: percentOf(counts),
    minPercent: institution.minAttendancePercent,
    days,
    bySubject: [...tally.values()].map((t) => ({ subject: t.subject, attended: t.counts.present + t.counts.late, total: t.counts.total, percent: percentOf(t.counts) ?? 0 })),
  };
}

export const lockPassed = (date: string, lockTime: string) => date < today() || (date === today() && minutesNow() > clockMinutes(lockTime));

export type SheetContext = Awaited<ReturnType<typeof sheetContext>>;

/** Finds the sheet for a section, date and period, and whether this login may mark it. */
export async function sheetContext(req: Request, sectionId: unknown, date: string, askedPeriod: number) {
  const org = req.orgId;
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return fail(404, "Not found.");
  const [institution, section] = await Promise.all([getInstitution(org), Section.findOne({ _id: objectId(sectionId, "Section"), org }).lean()]);
  if (!section) return fail(404, "Not found.");
  const daily = institution.attendanceMode === "daily";
  const period = daily ? 0 : askedPeriod;
  const [closed, lessons, covers, session] = await Promise.all([
    closedReason(org, date),
    TimetableEntry.find({ org, section: section._id, weekday: schoolWeekday(date), active: true }).lean<LeanEntry[]>(),
    Substitution.find({ org, date, section: section._id }).lean(),
    AttendanceSession.findOne({ org, section: section._id, date, period }).lean<LeanSession>(),
  ]);
  const startOf = new Map(institution.periods.map((p) => [p.no, p.start]));
  lessons.sort((a, b) => (startOf.get(a.period) ?? "").localeCompare(startOf.get(b.period) ?? ""));
  const lesson = daily ? lessons[0] : lessons.find((l) => l.period === period);

  let mayMark = can(req.user, "attendance", "update");
  if (scope.kind === "TEACHER") {
    const me = String(scope.staff._id);
    const teaches = lesson && (String(lesson.teacher) === me || String(coverFor(lesson, covers)?.substitute) === me);
    const marker = Boolean(teaches) || (daily && hasId(scope.classSections, section._id));
    if (!marker && !hasId(scope.mySections, section._id)) return fail(404, "Not found.");
    mayMark = mayMark && marker;
  }
  if (!daily && !lesson && !session && !closed) return fail(400, "There is no lesson in this period.");

  const locked = lockPassed(date, institution.attendanceLockTime);
  const subjectId = session?.subject ?? (daily ? null : (lesson?.subject ?? null));
  const subject = subjectId ? await Subject.findOne({ _id: subjectId, org }, "name elective").lean() : null;
  return {
    org,
    section,
    date,
    period,
    subject,
    session,
    closed,
    locked,
    mayMark,
    isTeacher: scope.kind === "TEACHER",
    canEdit: mayMark && !closed && date <= today() && section.status === "active" && !(scope.kind === "TEACHER" && locked),
  };
}

/** Who belongs on the sheet: the class as it is today, or as it was marked on a past day. */
export async function sheetRoster({ org, section, date, session, subject }: Pick<SheetContext, "org" | "section" | "date" | "session" | "subject">) {
  const past = session && date < today();
  const enrolments = await Enrolment.find(
    past ? { org, student: { $in: session.marks.map((m) => m.student) } } : { org, section: section._id, status: "active", from: { $lte: date } },
    "student section rollNo electives",
  ).lean();
  const rollOf = new Map<string, number | null>();
  const ids: Id[] = [];
  for (const e of enrolments) {
    if (!past && takes(e, subject)) ids.push(e.student);
    if (String(e.section) === String(section._id)) rollOf.set(String(e.student), e.rollNo);
  }
  const students = await Student.find({ org, _id: { $in: past ? session.marks.map((m) => m.student) : ids } }, "name gender").lean();
  return students
    .map((s) => ({ _id: s._id, name: s.name, gender: s.gender, rollNo: rollOf.get(String(s._id)) ?? null }))
    .sort((a, b) => (a.rollNo ?? 1e9) - (b.rollNo ?? 1e9) || a.name.localeCompare(b.name));
}

export const onLeave = async (org: Id, students: Id[], date: string) =>
  new Set((await Leave.find({ org, kind: "student", status: "approved", student: { $in: students }, from: { $lte: date }, to: { $gte: date } }, "student").lean()).map((l) => String(l.student)));

type Tell = { student: Id; name: string; absent: boolean };

/** Tells families without holding up the teacher's save. */
async function tellFamilies(org: Id, date: string, section: string, period: number, rows: Tell[]) {
  const contacts = await primaryContacts(org, rows.map((r) => r.student));
  const when = `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}${period ? `, period ${period}` : ""}`;
  for (const row of rows) {
    const title = row.absent ? `${row.name} is marked absent` : `${row.name} is marked present`;
    const body = row.absent
      ? `${row.name} of ${section} was marked absent on ${when}. Please contact the school if this is a mistake.`
      : `Correction: ${row.name} of ${section} was present on ${when}. Please ignore the earlier absence message.`;
    const { guardians } = await familyUsers(org, [row.student]);
    await notify({ org, users: guardians, title, body, href: `/parent/attendance?student=${row.student}` });
    const phone = contacts.get(String(row.student))?.phone;
    if (phone) await sendMessage({ org, to: `+91${phone}`, channel: "whatsapp", template: row.absent ? "absence_alert" : "absence_correction", body });
  }
}

/**
 * Compares a saved sheet with the families already told and claims each difference once,
 * so repeating a save or two saves at the same moment never message a family twice.
 */
export async function settleAlerts(org: Id, sessionId: Id): Promise<number> {
  const session = await AttendanceSession.findOne({ _id: sessionId, org }, "section date period marks alerted").lean();
  if (!session) return 0;
  const told = new Set(session.alerted.map(String));
  const absent = session.marks.filter((m) => m.status === "absent" && !told.has(String(m.student))).map((m) => m.student);
  const cleared = session.marks.filter((m) => (m.status === "present" || m.status === "late") && told.has(String(m.student))).map((m) => m.student);
  if (!absent.length && !cleared.length) return 0;

  const claim = async (student: Id, isAbsent: boolean) => {
    const { modifiedCount } = isAbsent
      ? await AttendanceSession.updateOne({ _id: sessionId, org, alerted: { $ne: student } }, { $push: { alerted: student } })
      : await AttendanceSession.updateOne({ _id: sessionId, org, alerted: student }, { $pull: { alerted: student } });
    return modifiedCount ? [{ student, absent: isAbsent }] : [];
  };
  const claimed = (await Promise.all([...absent.map((s) => claim(s, true)), ...cleared.map((s) => claim(s, false))])).flat();
  if (claimed.length) {
    const [names, sections] = await Promise.all([Student.find({ org, _id: { $in: claimed.map((c) => c.student) } }, "name").lean(), sectionRefs(org, [session.section])]);
    const nameOf = new Map(names.map((s) => [String(s._id), s.name]));
    const rows = claimed.map((c) => ({ ...c, name: nameOf.get(String(c.student)) ?? "Your child" }));
    void tellFamilies(org, session.date, sections.get(String(session.section))?.label ?? "", session.period, rows).catch((err) => console.error("[absence-alert]", err));
  }
  return claimed.filter((c) => c.absent).length;
}
