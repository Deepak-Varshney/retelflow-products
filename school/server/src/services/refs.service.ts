import type { FilterQuery, Types } from "mongoose";
import Enrolment, { type IEnrolment } from "../models/enrolment.model";
import Institution from "../models/institution.model";
import Level from "../models/level.model";
import Programme from "../models/programme.model";
import Section, { type ISection } from "../models/section.model";
import Staff from "../models/staff.model";
import Student from "../models/student.model";
import User from "../models/user.model";
import { rx, text } from "../utils/http";

type Id = Types.ObjectId;
type Ids = Iterable<Id | null | undefined>;

export interface Ref {
  _id: Id;
  name: string;
}
export interface SectionRef {
  _id: Id;
  label: string;
}
export interface StudentRef {
  _id: Id;
  name: string;
  admissionNo: string;
  rollNo: number | null;
  section: SectionRef | null;
}
export interface StaffRef {
  _id: Id;
  name: string;
  staffNo: string;
}

/** Distinct ids with the empty ones dropped. */
export const uniq = (ids: Ids): Id[] => [...new Map([...ids].filter((id): id is Id => Boolean(id)).map((id) => [String(id), id])).values()];

/** Labels for section documents already in hand. */
export async function labelSections(org: Id, sections: (Pick<ISection, "level" | "name"> & { _id: Id })[]): Promise<Map<string, SectionRef>> {
  if (!sections.length) return new Map();
  const [institution, levels] = await Promise.all([Institution.findOne({ org }, "type").lean(), Level.find({ org, _id: { $in: uniq(sections.map((s) => s.level)) } }, "name programme").lean()]);
  const college = institution?.type === "college";
  const programmes = college ? await Programme.find({ org, _id: { $in: uniq(levels.map((l) => l.programme)) } }, "code").lean() : [];
  const codes = new Map(programmes.map((p) => [String(p._id), p.code]));
  const names = new Map(levels.map((l) => [String(l._id), college ? `${codes.get(String(l.programme)) ?? ""} ${l.name}`.trim() : l.name]));
  return new Map(sections.map((s) => [String(s._id), { _id: s._id, label: `${names.get(String(s.level)) ?? ""} ${s.name}`.trim() }]));
}

export async function sectionRefs(org: Id, ids: Ids): Promise<Map<string, SectionRef>> {
  const wanted = uniq(ids);
  return wanted.length ? labelSections(org, await Section.find({ org, _id: { $in: wanted } }, "level name").lean()) : new Map();
}

/** Section and roll number come from the active enrolment, or the latest one for a student who has left. */
export async function studentRefs(org: Id, ids: Ids): Promise<Map<string, StudentRef>> {
  const wanted = uniq(ids);
  if (!wanted.length) return new Map();
  const [students, enrolments] = await Promise.all([
    Student.find({ org, _id: { $in: wanted } }, "name admissionNo").lean(),
    Enrolment.find({ org, student: { $in: wanted } }, "student section rollNo status from").sort({ from: 1, _id: 1 }).lean(),
  ]);
  const current = new Map<string, Pick<IEnrolment, "section" | "rollNo" | "status">>();
  for (const e of enrolments) if (current.get(String(e.student))?.status !== "active") current.set(String(e.student), e);
  const sections = await sectionRefs(org, [...current.values()].map((e) => e.section));
  return new Map(
    students.map((s) => {
      const e = current.get(String(s._id));
      return [String(s._id), { _id: s._id, name: s.name, admissionNo: s.admissionNo, rollNo: e?.rollNo ?? null, section: (e && sections.get(String(e.section))) ?? null }];
    }),
  );
}

export async function staffRefs(org: Id, ids: Ids): Promise<Map<string, StaffRef>> {
  const wanted = uniq(ids);
  const rows = wanted.length ? await Staff.find({ org, _id: { $in: wanted } }, "name staffNo").lean() : [];
  return new Map(rows.map((s) => [String(s._id), { _id: s._id, name: s.name, staffNo: s.staffNo }]));
}

/** Names of the logins that did something, for "collected by" and similar. */
export async function userNames(org: Id, ids: Ids): Promise<Map<string, string>> {
  const wanted = uniq(ids);
  const rows = wanted.length ? await User.find({ _id: { $in: wanted }, org }, "name").lean() : [];
  return new Map(rows.map((u) => [String(u._id), u.name]));
}

/** Students matching a typed name or admission number, optionally inside one section. */
export async function findStudentIds(org: Id, q: unknown, section?: Id): Promise<Id[]> {
  const filter: FilterQuery<unknown> = { org };
  if (section) filter._id = { $in: await Enrolment.distinct("student", { org, section, status: "active" }) };
  if (text(q, 80)) filter.$or = [{ name: rx(q) }, { admissionNo: rx(q) }];
  return Student.distinct("_id", filter) as unknown as Promise<Id[]>;
}

/** Who a section's work covers. A closed section still lists the students who finished it. */
export async function roster(org: Id, sections: Id[]) {
  const rows = await Enrolment.find({ org, section: { $in: sections }, status: { $ne: "left" } }, "student section rollNo electives").sort({ rollNo: 1 }).lean();
  return rows;
}
