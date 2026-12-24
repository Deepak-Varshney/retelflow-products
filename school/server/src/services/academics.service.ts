import type { FilterQuery, Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import Enrolment from "../models/enrolment.model";
import Level from "../models/level.model";
import Programme from "../models/programme.model";
import Section, { type ISection } from "../models/section.model";
import Subject, { type ISubject } from "../models/subject.model";
import TeachingAssignment, { type ITeachingAssignment } from "../models/teachingAssignment.model";
import { fail, objectId } from "../utils/http";
import { sectionRefs, staffRefs } from "./refs.service";

type Id = Types.ObjectId;

export const nameMap = <T extends { _id: Id; name: string }>(rows: T[]) => new Map(rows.map((r) => [String(r._id), { _id: String(r._id), name: r.name }]));

export async function sectionItems(org: Id, filter: FilterQuery<ISection>) {
  const sections = await Section.find({ ...filter, org }).lean();
  const ids = sections.map((s) => s._id);
  const levels = await Level.find({ org, _id: { $in: sections.map((s) => s.level) } }, "name programme order").lean();
  const [programmes, years, labels, teachers, strengths] = await Promise.all([
    Programme.find({ org, _id: { $in: levels.map((l) => l.programme) } }, "name order").lean(),
    AcademicYear.find({ org, _id: { $in: sections.map((s) => s.year) } }, "name").lean(),
    sectionRefs(org, ids),
    staffRefs(org, sections.flatMap((s) => s.classTeacher ?? [])),
    Enrolment.aggregate<{ _id: Id; count: number }>([{ $match: { org, section: { $in: ids }, status: "active" } }, { $group: { _id: "$section", count: { $sum: 1 } } }]),
  ]);
  const levelOf = new Map(levels.map((l) => [String(l._id), l]));
  const programmeOf = new Map(programmes.map((p) => [String(p._id), p]));
  const yearOf = nameMap(years);
  const strengthOf = new Map(strengths.map((s) => [String(s._id), s.count]));
  const blank = { _id: "", name: "" };
  return sections
    .map((s) => {
      const level = levelOf.get(String(s.level));
      const programme = programmeOf.get(String(level?.programme));
      return {
        rank: (programme?.order ?? 0) * 1000 + (level?.order ?? 0),
        row: {
          _id: s._id,
          name: s.name,
          label: labels.get(String(s._id))?.label ?? s.name,
          year: yearOf.get(String(s.year)) ?? blank,
          level: level ? { _id: level._id, name: level.name } : blank,
          programme: programme ? { _id: programme._id, name: programme.name } : blank,
          classTeacher: s.classTeacher ? (teachers.get(String(s.classTeacher)) ?? null) : null,
          room: s.room,
          capacity: s.capacity,
          strength: strengthOf.get(String(s._id)) ?? 0,
          status: s.status,
        },
      };
    })
    .sort((a, b) => a.rank - b.rank || a.row.label.localeCompare(b.row.label, "en", { numeric: true }))
    .map((s) => s.row);
}

export async function assignmentItems(org: Id, rows: (ITeachingAssignment & { _id: Id })[]) {
  const [sections, subjects, teachers] = await Promise.all([
    sectionRefs(org, rows.map((r) => r.section)),
    subjectRefs(org, rows.map((r) => r.subject)),
    staffRefs(org, rows.map((r) => r.teacher)),
  ]);
  return rows.flatMap((r) => {
    const section = sections.get(String(r.section));
    const subject = subjects.get(String(r.subject));
    const teacher = teachers.get(String(r.teacher));
    return section && subject && teacher ? [{ _id: r._id, section, subject, teacher }] : [];
  });
}

/** Teaching assignments in sections that are still running. */
export async function activeAssignments(org: Id, filter: FilterQuery<ITeachingAssignment>) {
  const rows = await TeachingAssignment.find({ ...filter, org }).lean();
  const active = new Set((await Section.find({ org, status: "active", _id: { $in: rows.map((r) => r.section) } }, "_id").lean()).map((s) => String(s._id)));
  return assignmentItems(org, rows.filter((r) => active.has(String(r.section))));
}

export async function subjectRefs(org: Id, ids: (Id | null)[]) {
  return nameMap(await Subject.find({ org, _id: { $in: ids.filter(Boolean) } }, "name").lean());
}

/** A running section with the pieces most writes need. */
export async function runningSection(org: Id, id: unknown) {
  const section = await Section.findOne({ _id: objectId(id, "Section"), org }).lean();
  if (!section) return fail(404, "Not found.");
  if (section.status !== "active") return fail(400, "This section is closed.");
  return section;
}

/** Checks that a subject is taught in the section's class. */
export async function subjectForLevel(org: Id, id: unknown, level: Id): Promise<ISubject & { _id: Id }> {
  const subject = await Subject.findOne({ _id: objectId(id, "Subject"), org }).lean();
  if (!subject) return fail(404, "Not found.");
  if (String(subject.level) !== String(level)) return fail(400, "This subject is not taught in this class.");
  return subject;
}

export type RosterRow = { student: Id; section: Id; rollNo: number | null; electives: Id[]; from: string };

/** Active enrolments per section, in roll number order. */
export async function rosters(org: Id, sections: Id[]): Promise<Map<string, RosterRow[]>> {
  const rows = await Enrolment.find({ org, section: { $in: sections }, status: "active" }, "student section rollNo electives from").sort({ rollNo: 1, _id: 1 }).lean<RosterRow[]>();
  const map = new Map<string, RosterRow[]>(sections.map((s) => [String(s), []]));
  for (const row of rows) map.get(String(row.section))?.push(row);
  return map;
}

/** Everyone takes a compulsory subject; only those who chose it take an elective. */
export const takes = (row: { electives: Id[] }, subject: { _id: Id; elective: boolean } | null | undefined) =>
  !subject?.elective || row.electives.some((e) => String(e) === String(subject._id));
