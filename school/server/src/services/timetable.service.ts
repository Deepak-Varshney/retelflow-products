import type { FilterQuery, Types } from "mongoose";
import AttendanceSession from "../models/attendanceSession.model";
import Enrolment from "../models/enrolment.model";
import Leave from "../models/leave.model";
import Staff from "../models/staff.model";
import StaffAttendance from "../models/staffAttendance.model";
import Subject from "../models/subject.model";
import Substitution, { type ISubstitution } from "../models/substitution.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import TimetableEntry, { type ITimetableEntry } from "../models/timetableEntry.model";
import { today } from "../utils/time";
import { subjectRefs, takes } from "./academics.service";
import { closedReason, getInstitution, schoolWeekday } from "./institution.service";
import { sectionRefs, staffRefs, uniq } from "./refs.service";

type Id = Types.ObjectId;
export type LeanEntry = ITimetableEntry & { _id: Id };
type LeanCover = ISubstitution & { _id: Id };

const slot = (section: unknown, period: number) => `${section}|${period}`;
const teacherSlot = (teacher: unknown, period: number) => `${teacher}|${period}`;

export async function entryItems(org: Id, entries: LeanEntry[]) {
  const [sections, subjects, teachers] = await Promise.all([
    sectionRefs(org, entries.map((e) => e.section)),
    subjectRefs(org, uniq(entries.map((e) => e.subject))),
    staffRefs(org, entries.map((e) => e.teacher)),
  ]);
  return entries.flatMap((e) => {
    const section = sections.get(String(e.section));
    const subject = subjects.get(String(e.subject));
    const teacher = teachers.get(String(e.teacher));
    return section && subject && teacher ? [{ _id: e._id, section, weekday: e.weekday, period: e.period, subject, teacher, room: e.room }] : [];
  });
}

/** The lessons a student attends: their section, without electives they did not choose. */
export async function studentEntries(org: Id, student: Id, weekday?: number): Promise<LeanEntry[]> {
  const enrolment = await Enrolment.findOne({ org, student, status: "active" }, "section electives").lean();
  if (!enrolment) return [];
  const entries = await TimetableEntry.find({ org, section: enrolment.section, active: true, ...(weekday ? { weekday } : {}) }).lean<LeanEntry[]>();
  const electives = await Subject.find({ org, _id: { $in: entries.map((e) => e.subject) }, elective: true }, "elective").lean();
  const byId = new Map(electives.map((s) => [String(s._id), s]));
  return entries.filter((e) => takes(enrolment, byId.get(String(e.subject))));
}

/** A cover only counts while the lesson still belongs to the teacher it was arranged for. */
export const coverFor = (entry: Pick<LeanEntry, "section" | "period" | "teacher">, covers: LeanCover[]) =>
  covers.find((c) => String(c.section) === String(entry.section) && c.period === entry.period && String(c.absentTeacher) === String(entry.teacher));

/** Lessons on a real date after substitutions, in period order. Empty on a closed day. */
export async function dayLessons({ org, date, teacher, section, student }: { org: Id; date: string; teacher?: Id; section?: Id; student?: Id }) {
  if (await closedReason(org, date)) return [];
  const weekday = schoolWeekday(date);
  const base = { org, weekday, active: true };
  const [institution, covers] = await Promise.all([getInstitution(org), Substitution.find({ org, date }).lean<LeanCover[]>()]);
  let entries: LeanEntry[];
  if (teacher) {
    const covering = covers.filter((c) => String(c.substitute) === String(teacher));
    const filter: FilterQuery<ITimetableEntry> = { ...base, $or: [{ teacher }, ...covering.map((c) => ({ section: c.section, period: c.period }))] };
    entries = (await TimetableEntry.find(filter).lean<LeanEntry[]>()).filter((e) => String(coverFor(e, covers)?.substitute ?? e.teacher) === String(teacher));
  } else if (section) entries = await TimetableEntry.find({ ...base, section }).lean<LeanEntry[]>();
  else if (student) entries = await studentEntries(org, student, weekday);
  else return [];

  const taking = entries.map((e) => coverFor(e, covers));
  const [items, teachers, sessions] = await Promise.all([
    entryItems(org, entries),
    staffRefs(org, taking.map((c) => c?.substitute)),
    AttendanceSession.find({ org, date, section: { $in: uniq(entries.map((e) => e.section)) } }, "section period").lean(),
  ]);
  const taken = new Set(sessions.map((s) => slot(s.section, s.period)));
  const coverOf = new Map(entries.map((e, i) => [String(e._id), taking[i]]));
  const bells = new Map(institution.periods.map((p) => [p.no, p]));
  return items
    .map((item) => {
      const cover = coverOf.get(String(item._id));
      const substitute = cover ? teachers.get(String(cover.substitute)) : undefined;
      const bell = bells.get(item.period);
      return {
        period: item.period,
        start: bell?.start ?? "",
        end: bell?.end ?? "",
        section: item.section,
        subject: item.subject,
        teacher: substitute ?? item.teacher,
        room: item.room,
        coveringFor: substitute ? item.teacher : null,
        attendanceTaken: taken.has(slot(item.section._id, institution.attendanceMode === "daily" ? 0 : item.period)),
      };
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.period - b.period);
}

/** Staff on approved leave, or marked absent or on leave, that day. */
export async function awayStaff(org: Id, date: string): Promise<Set<string>> {
  const [leaves, day] = await Promise.all([
    Leave.find({ org, kind: "staff", status: "approved", from: { $lte: date }, to: { $gte: date } }, "staff").lean(),
    StaffAttendance.findOne({ org, date }, "rows").lean(),
  ]);
  const away = leaves.map((l) => String(l.staff));
  for (const row of day?.rows ?? []) if (row.status === "absent" || row.status === "leave") away.push(String(row.staff));
  return new Set(away);
}

/** Every lesson that day whose teacher is away, with who could take it. */
export async function coverNeeds(org: Id, date: string) {
  const [closed, away] = await Promise.all([closedReason(org, date), awayStaff(org, date)]);
  if (closed || !away.size) return [];
  const [institution, entries, covers, staff, assignments] = await Promise.all([
    getInstitution(org),
    TimetableEntry.find({ org, weekday: schoolWeekday(date), active: true }).lean<LeanEntry[]>(),
    Substitution.find({ org, date }).lean<LeanCover[]>(),
    Staff.find({ org, status: "active", kind: "teaching" }, "name staffNo").lean(),
    TeachingAssignment.find({ org }, "teacher subject").lean(),
  ]);
  const open = entries.filter((e) => away.has(String(e.teacher)));
  if (!open.length) return [];
  const live = covers.filter((c) => entries.some((e) => coverFor(e, [c])));
  const [items, subjects, substitutes] = await Promise.all([
    entryItems(org, open),
    subjectRefs(org, uniq([...assignments.map((a) => a.subject), ...open.map((e) => e.subject)])),
    staffRefs(org, live.map((c) => c.substitute)),
  ]);

  // Subjects belong to a class, so "same subject" compares names: a Class 7 Maths teacher can cover Class 8 Maths.
  const teaches = new Set(assignments.map((a) => `${a.teacher}|${subjects.get(String(a.subject))?.name.toLowerCase()}`));
  const busy = new Set<string>();
  const load = new Map<string, number>();
  const occupy = (teacher: Id, period: number) => {
    busy.add(teacherSlot(teacher, period));
    load.set(String(teacher), (load.get(String(teacher)) ?? 0) + 1);
  };
  for (const e of entries) occupy(e.teacher, e.period);
  for (const c of live) occupy(c.substitute, c.period);

  const bells = new Map(institution.periods.map((p) => [p.no, p]));
  return items
    .map((item) => {
      const cover = live.find((c) => String(c.section) === String(item.section._id) && c.period === item.period);
      const substitute = cover && substitutes.get(String(cover.substitute));
      const bell = bells.get(item.period);
      return {
        date,
        period: item.period,
        start: bell?.start ?? "",
        end: bell?.end ?? "",
        section: item.section,
        subject: item.subject,
        absentTeacher: item.teacher,
        substitution: cover && substitute ? { _id: cover._id, substitute } : null,
        suggestions: staff
          .filter((s) => !away.has(String(s._id)) && !busy.has(teacherSlot(s._id, item.period)))
          .map((s) => ({ _id: s._id, name: s.name, staffNo: s.staffNo, lessonsToday: load.get(String(s._id)) ?? 0, sameSubject: teaches.has(`${s._id}|${item.subject.name.toLowerCase()}`) }))
          .sort((a, b) => Number(b.sameSubject) - Number(a.sameSubject) || a.lessonsToday - b.lessonsToday || a.name.localeCompare(b.name)),
      };
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.section.label.localeCompare(b.section.label, "en", { numeric: true }));
}

/** Removes upcoming covers of a lesson that was moved, changed or deleted. */
export async function dropCovers(org: Id, section: Id, weekday: number, period: number) {
  const covers = await Substitution.find({ org, section, period, date: { $gte: today() } }, "date").lean();
  const stale = covers.filter((c) => schoolWeekday(c.date) === weekday).map((c) => c._id);
  if (stale.length) await Substitution.deleteMany({ org, _id: { $in: stale } });
}
