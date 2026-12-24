import type { Request } from "express";
import type { Types } from "mongoose";
import { DEFAULT_ROLES } from "../config/permissions";
import Enrolment from "../models/enrolment.model";
import Guardian from "../models/guardian.model";
import Section from "../models/section.model";
import Staff, { type IStaff } from "../models/staff.model";
import Student from "../models/student.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import { fail, handle, objectId } from "../utils/http";

type Id = Types.ObjectId;
export type LeanStaff = IStaff & { _id: Id };

export type Scope =
  | { kind: "ORG" }
  | { kind: "TEACHER"; staff: LeanStaff; classSections: Id[]; taughtSections: Id[]; mySections: Id[] }
  | { kind: "FAMILY"; login: "guardian" | "student"; students: Id[] };

const NOT_LINKED = "Your login is not linked to a record yet. Ask the office to link it.";
const NOT_FOUND = "Not found.";
const DEFAULT_KEYS = new Set(DEFAULT_ROLES.map((r) => r.key));
const cache = new WeakMap<Request, Promise<Scope>>();

export const hasId = (ids: Id[], id: unknown) => ids.some((one) => String(one) === String(id));

async function teacherScope(org: Id, staff: LeanStaff): Promise<Scope> {
  const assigned = await TeachingAssignment.distinct("section", { org, teacher: staff._id });
  const sections = await Section.find({ org, status: "active", $or: [{ classTeacher: staff._id }, { _id: { $in: assigned } }] }, "classTeacher").lean();
  const taught = new Set(assigned.map(String));
  return {
    kind: "TEACHER",
    staff,
    classSections: sections.filter((s) => String(s.classTeacher) === String(staff._id)).map((s) => s._id),
    taughtSections: sections.filter((s) => taught.has(String(s._id))).map((s) => s._id),
    mySections: sections.map((s) => s._id),
  };
}

async function resolveScope(req: Request): Promise<Scope> {
  const { linkedTo, roleKey, isSuperadmin } = req.user;
  const org = req.orgId;
  if (isSuperadmin) return { kind: "ORG" };
  if (linkedTo) {
    const [guardian, student, staff] = await Promise.all([
      Guardian.exists({ _id: linkedTo, org }),
      Student.exists({ _id: linkedTo, org }),
      Staff.findOne({ _id: linkedTo, org }).lean<LeanStaff>(),
    ]);
    if (guardian) {
      // "active" sorts before "alumni" and "left", so a current child is always the first one.
      const children = await Student.find({ org, "guardians.guardian": linkedTo }, "_id").sort({ status: 1, dob: 1 }).lean();
      return { kind: "FAMILY", login: "guardian", students: children.map((c) => c._id) };
    }
    if (student) return { kind: "FAMILY", login: "student", students: [linkedTo] };
    const custom = !DEFAULT_KEYS.has(roleKey);
    if (staff?.status === "active" && (roleKey === "teacher" || (custom && staff.kind === "teaching"))) return teacherScope(org, staff);
    // A custom role pointing at a missing record must not fall through to the whole organisation.
    if (custom && !staff) fail(403, NOT_LINKED);
  }
  if (["teacher", "student", "parent"].includes(roleKey)) fail(403, NOT_LINKED);
  return { kind: "ORG" };
}

/** Which rows this login may reach. Worked out once per request. */
export function getScope(req: Request): Promise<Scope> {
  let scope = cache.get(req);
  if (!scope) cache.set(req, (scope = resolveScope(req)));
  return scope;
}

/** Route guard for work that only organisation-wide logins do. */
export const orgOnly = handle(async (req, _res, next) => {
  if ((await getScope(req)).kind !== "ORG") fail(403, "You do not have access to this");
  next();
});

export async function assertStudentInScope(req: Request, studentId: unknown): Promise<Id> {
  const id = objectId(studentId, "Student");
  const scope = await getScope(req);
  const allowed =
    scope.kind === "FAMILY"
      ? hasId(scope.students, id)
      : scope.kind === "TEACHER"
        ? await Enrolment.exists({ org: req.orgId, student: id, status: "active", section: { $in: scope.mySections } })
        : await Student.exists({ _id: id, org: req.orgId });
  if (!allowed) fail(404, NOT_FOUND);
  return id;
}

export async function assertSectionInScope(req: Request, sectionId: unknown): Promise<Id> {
  const id = objectId(sectionId, "Section");
  const scope = await getScope(req);
  const allowed =
    scope.kind === "FAMILY"
      ? await Enrolment.exists({ org: req.orgId, section: id, status: "active", student: { $in: scope.students } })
      : scope.kind === "TEACHER"
        ? hasId(scope.mySections, id)
        : await Section.exists({ _id: id, org: req.orgId });
  if (!allowed) fail(404, NOT_FOUND);
  return id;
}

/** The student a page is about: the one asked for, or a family's only or first child. */
export async function familyStudent(req: Request, requestedId?: unknown): Promise<Id> {
  if (requestedId) return assertStudentInScope(req, requestedId);
  const scope = await getScope(req);
  if (scope.kind !== "FAMILY") return fail(400, "Choose a student");
  return scope.students[0] ?? fail(404, "No student is linked to this login.");
}

/** The staff record behind this login, whatever its role. */
export const myStaff = async (req: Request): Promise<LeanStaff | null> =>
  req.user.linkedTo ? Staff.findOne({ _id: req.user.linkedTo, org: req.orgId }).lean<LeanStaff>() : null;
