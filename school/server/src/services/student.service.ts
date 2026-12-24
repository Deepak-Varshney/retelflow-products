import type { Request } from "express";
import type { Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import Enrolment, { type IEnrolment } from "../models/enrolment.model";
import Guardian from "../models/guardian.model";
import Student, { type IStudent } from "../models/student.model";
import TransportRoute from "../models/transportRoute.model";
import { fail } from "../utils/http";
import { today } from "../utils/time";
import { nameMap, subjectRefs } from "./academics.service";
import { studentPercents } from "./attendance.service";
import { balances } from "./fees.service";
import { isDuplicate, yearStart } from "./institution.service";
import { primaryContacts } from "./people.service";
import { sectionRefs, studentRefs, uniq } from "./refs.service";
import { getScope, hasId } from "./scope.service";

type Id = Types.ObjectId;
export type LeanStudent = IStudent & { _id: Id };

export async function studentRows(org: Id, docs: Pick<LeanStudent, "_id" | "gender" | "status">[], withFees: boolean) {
  const ids = docs.map((d) => d._id);
  const [refs, contacts, dues] = await Promise.all([studentRefs(org, ids), primaryContacts(org, ids), withFees && ids.length ? balances(org, ids) : null]);
  return docs.flatMap((d) => {
    const key = String(d._id);
    const ref = refs.get(key);
    const contact = contacts.get(key);
    if (!ref) return [];
    return [{ ...ref, gender: d.gender, status: d.status, primaryGuardian: contact ? { name: contact.name, phone: contact.phone } : null, duePaise: dues ? (dues.get(key)?.balancePaise ?? 0) : null }];
  });
}

/** Brothers and sisters this reader may see. */
async function siblings(req: Request, student: LeanStudent) {
  const org = req.orgId;
  const scope = await getScope(req);
  let ids = (await Student.find({ org, _id: { $ne: student._id }, status: "active", "guardians.guardian": { $in: student.guardians.map((g) => g.guardian) } }, "_id").lean()).map((s) => s._id);
  if (scope.kind === "FAMILY") ids = ids.filter((id) => hasId(scope.students, id));
  if (scope.kind === "TEACHER") ids = await Enrolment.distinct("student", { org, status: "active", student: { $in: ids }, section: { $in: scope.mySections } });
  return [...(await studentRefs(org, ids)).values()];
}

export async function studentDetail(req: Request, id: Id) {
  const org = req.orgId;
  const student = (await Student.findOne({ _id: id, org }).lean<LeanStudent>()) ?? fail(404, "Not found.");
  const day = today();
  const [scope, refs, guardians, enrolments, route, family, percents] = await Promise.all([
    getScope(req),
    studentRefs(org, [id]),
    Guardian.find({ org, _id: { $in: student.guardians.map((g) => g.guardian) } }).lean(),
    Enrolment.find({ org, student: id }).sort({ from: -1, _id: -1 }).lean(),
    student.transport ? TransportRoute.findOne({ _id: student.transport.route, org }, "name stops").lean() : null,
    siblings(req, student),
    yearStart(org, day).then((from) => studentPercents(org, [id], from, day)),
  ]);
  const [years, sections, subjects] = await Promise.all([
    AcademicYear.find({ org, _id: { $in: uniq(enrolments.map((e) => e.year)) } }, "name").lean().then(nameMap),
    sectionRefs(org, enrolments.map((e) => e.section)),
    subjectRefs(org, uniq(enrolments.flatMap((e) => e.electives))),
  ]);
  const guardianOf = new Map(guardians.map((g) => [String(g._id), g]));
  const stop = route?.stops.find((s) => String(s._id) === String(student.transport?.stop));
  return {
    ...(refs.get(String(id)) ?? fail(404, "Not found.")),
    dob: student.dob,
    gender: student.gender,
    bloodGroup: student.bloodGroup,
    address: student.address,
    medicalNote: student.medicalNote,
    status: student.status,
    admittedOn: student.admittedOn,
    leftOn: student.leftOn,
    previousSchool: student.previousSchool,
    // Teachers and families never see these.
    ...(scope.kind === "ORG" ? { socialCategory: student.socialCategory, feeCategory: student.feeCategory, penNumber: student.penNumber } : {}),
    apaarId: student.apaarId,
    apaarConsent: student.apaarConsent,
    dataConsent: student.dataConsent,
    dataConsentBy: student.dataConsentBy,
    dataConsentAt: student.dataConsentAt,
    guardians: student.guardians.flatMap(({ guardian, relation, isPrimary }) => {
      const g = guardianOf.get(String(guardian));
      return g ? [{ _id: g._id, name: g.name, phone: g.phone, email: g.email, occupation: g.occupation, hasLogin: Boolean(g.user), relation, isPrimary }] : [];
    }),
    enrolments: enrolments.map((e) => ({
      _id: e._id,
      year: years.get(String(e.year)) ?? { _id: String(e.year), name: "" },
      section: sections.get(String(e.section)) ?? { _id: e.section, label: "" },
      rollNo: e.rollNo,
      status: e.status,
      electives: e.electives.flatMap((s) => subjects.get(String(s)) ?? []),
      from: e.from,
      to: e.to,
    })),
    documents: student.documents,
    transport: route && stop ? { route: { _id: route._id, name: route.name }, stop: { _id: stop._id, name: stop.name, pickupTime: stop.pickupTime, dropTime: stop.dropTime } } : null,
    siblings: family,
    hasLogin: Boolean(student.user),
    attendancePercent: percents.get(String(id)) ?? null,
  };
}

export async function nextRollNo(org: Id, section: Id): Promise<number> {
  const top = await Enrolment.findOne({ org, section, status: "active", rollNo: { $type: "number" } }, "rollNo").sort({ rollNo: -1 }).lean();
  return (top?.rollNo ?? 0) + 1;
}

export const rollTaken = (rollNo: number) => fail(409, `Roll number ${rollNo} is already used in this section.`);

type EnrolInput = { org: Id; student: Id; year: Id; section: Id; rollNo?: number | null; electives?: Id[]; from: string };

/** Adds the active enrolment. Returns the existing one when the student already has it. */
export async function enrol({ rollNo, electives = [], ...fields }: EnrolInput): Promise<IEnrolment & { _id: Id }> {
  const { org, student, section } = fields;
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await Enrolment.findOne({ org, student, status: "active" }).lean();
    if (existing) return existing;
    try {
      return (await Enrolment.create({ ...fields, electives, rollNo: rollNo ?? (await nextRollNo(org, section)) })).toObject();
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      if (rollNo && err.keyPattern?.rollNo) rollTaken(rollNo);
      // Otherwise someone else took the next number, or enrolled this student. Look again.
    }
  }
  return fail(409, "Many students are being added at once. Please try again.");
}
