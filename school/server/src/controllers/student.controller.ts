import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { can } from "../middleware/auth";
import { nextNumber } from "../models/counter.model";
import Enquiry from "../models/enquiry.model";
import Enrolment, { type IEnrolment } from "../models/enrolment.model";
import Guardian, { type IGuardian } from "../models/guardian.model";
import Org from "../models/org.model";
import Section from "../models/section.model";
import Student, { CONSENT_STATES, FEE_CATEGORIES, GENDERS, GUARDIAN_RELATIONS, SOCIAL_CATEGORIES, STUDENT_STATUSES, type IStudent } from "../models/student.model";
import Subject from "../models/subject.model";
import TransportRoute from "../models/transportRoute.model";
import { runningSection } from "../services/academics.service";
import { getInstitution, isDuplicate } from "../services/institution.service";
import { createLogin, roleByKey } from "../services/login.service";
import { emailAddress, mobile } from "../services/people.service";
import { sectionRefs } from "../services/refs.service";
import { assertStudentInScope, getScope } from "../services/scope.service";
import { enrol, nextRollNo, rollTaken, studentDetail, studentRows } from "../services/student.service";
import { required, rowsOf, whole } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

type Id = Types.ObjectId;

const missing = () => fail(404, "Not found.");

// ── List ────────────────────────────────────────────────────

export const listStudents = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const { q, section, level, route } = req.query;
  const scope = await getScope(req);
  const status = req.query.status ? oneOf(req.query.status, STUDENT_STATUSES, "Status") : scope.kind === "FAMILY" ? null : "active";
  const filter: FilterQuery<IStudent> = { org, ...(status ? { status } : {}) };
  const and: FilterQuery<IStudent>[] = [];
  if (scope.kind === "FAMILY") and.push({ _id: { $in: scope.students } });
  if (scope.kind === "TEACHER" || section || level) {
    const enrolled: FilterQuery<IEnrolment> = { org };
    if (status === "active" || scope.kind === "TEACHER") enrolled.status = "active";
    const sections: FilterQuery<unknown>[] = [];
    if (scope.kind === "TEACHER") sections.push({ section: { $in: scope.mySections } });
    if (section) sections.push({ section: objectId(section, "Section") });
    if (level) sections.push({ section: { $in: await Section.distinct("_id", { org, level: objectId(level, "Class") }) } });
    enrolled.$and = sections;
    and.push({ _id: { $in: await Enrolment.distinct("student", enrolled) } });
  }
  if (route) filter["transport.route"] = objectId(route, "Route");
  if (q) {
    const digits = text(q, 20).replace(/\D/g, "");
    const byPhone = digits.length >= 4 ? await Guardian.distinct("_id", { org, phone: rx(digits.slice(-10)) }) : [];
    and.push({ $or: [{ name: rx(q) }, { admissionNo: rx(q) }, ...(byPhone.length ? [{ "guardians.guardian": { $in: byPhone } }] : [])] });
  }
  if (and.length) filter.$and = and;
  const [docs, total] = await Promise.all([Student.find(filter, "gender status").sort({ name: 1, _id: 1 }).skip(skip).limit(limit).lean(), Student.countDocuments(filter)]);
  list(res, await studentRows(org, docs, can(req.user, "fees", "read")), total, req);
});

export const getStudent = handle(async (req, res) => ok(res, await studentDetail(req, await assertStudentInScope(req, req.params.id))));

// ── Guardians ───────────────────────────────────────────────

type GuardianInput = Pick<IGuardian, "name" | "phone" | "email" | "occupation"> & { id: Id | null; relation: (typeof GUARDIAN_RELATIONS)[number]; isPrimary: boolean };

function readGuardians(value: unknown): GuardianInput[] {
  const rows = rowsOf(value, "Guardians", 4).map((row) => ({
    id: row.guardian ? objectId(row.guardian, "Guardian") : null,
    name: required(row.name, "Guardian name", 100),
    phone: mobile(row.phone, "Guardian phone"),
    email: emailAddress(row.email),
    occupation: text(row.occupation, 80),
    relation: oneOf(row.relation ?? "guardian", GUARDIAN_RELATIONS, "Relation"),
    isPrimary: row.isPrimary === true,
  }));
  if (!rows.length) fail(400, "Add at least one guardian");
  if (rows.length === 1) rows[0].isPrimary = true;
  if (rows.filter((r) => r.isPrimary).length !== 1) fail(400, "Mark one guardian as the main contact");
  if (new Set(rows.map((r) => r.phone)).size !== rows.length) fail(400, "Each guardian needs a different phone number");
  return rows;
}

/**
 * Finds guardians by phone or adds them, which is what links siblings.
 * A stored guardian keeps their details unless `editable` names them, meaning the person opened that record and changed it.
 */
async function saveGuardians(org: Id, rows: GuardianInput[], editable: Set<string> = new Set()): Promise<IStudent["guardians"]> {
  const result: IStudent["guardians"] = [];
  for (const { id, relation, isPrimary, ...person } of rows) {
    const byPhone = await Guardian.findOne({ org, phone: person.phone }, "_id").lean();
    const mine = id && editable.has(String(id)) ? id : null;
    let guardian = byPhone?._id;
    if (mine && (!guardian || guardian.equals(mine))) {
      await Guardian.updateOne({ _id: mine, org }, { $set: person }).catch((err) => (isDuplicate(err) ? fail(409, "Another guardian has this phone number.") : Promise.reject(err)));
      guardian = mine;
    }
    guardian ??= await Guardian.create({ org, ...person })
      .then((g) => g._id)
      .catch(async (err) => {
        if (!isDuplicate(err)) throw err;
        return (await Guardian.findOne({ org, phone: person.phone }, "_id").lean())?._id ?? fail(409, "Please try again.");
      });
    result.push({ guardian, relation, isPrimary });
  }
  return result;
}

export const updateGuardians = handle(async (req, res) => {
  const org = req.orgId;
  // The list itself is the body; an object holding it is accepted too.
  const rows = readGuardians(Array.isArray(req.body) ? req.body : req.body.guardians);
  const student = (await Student.findOne({ _id: objectId(req.params.id), org }, "name guardians").lean()) ?? missing();
  const guardians = await saveGuardians(org, rows, new Set(student.guardians.map((g) => String(g.guardian))));
  await Student.updateOne({ _id: student._id, org }, { $set: { guardians } }, { runValidators: true });
  await logActivity(req, { action: "update", entity: "student", entityId: student._id, summary: `Changed the guardians of ${student.name}`, before: student.guardians, after: guardians });
  ok(res, await studentDetail(req, student._id));
});

// ── Admission ───────────────────────────────────────────────

async function readElectives(org: Id, value: unknown, level: Id): Promise<Id[]> {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 20) return fail(400, "Electives are not valid");
  const ids = [...new Set(value.map((v) => String(objectId(v, "Elective"))))];
  const found = await Subject.find({ org, _id: { $in: ids }, level, elective: true }, "_id").lean();
  if (found.length !== ids.length) fail(400, "Choose electives offered in this class");
  return found.map((s) => s._id);
}

const birthDay = (value: unknown) => {
  const dob = calendarDay(value, "Date of birth");
  return dob < today() ? dob : fail(400, "Date of birth is not valid");
};

const PLAIN = { bloodGroup: 10, address: 300, medicalNote: 500 } as const;
const OFFICE = { previousSchool: 160, penNumber: 40 } as const;

function readProfile(body: Record<string, unknown>) {
  const set: Partial<IStudent> = {};
  if ("name" in body) set.name = required(body.name, "Name", 100);
  if ("dob" in body) set.dob = birthDay(body.dob);
  if ("gender" in body) set.gender = oneOf(body.gender, GENDERS, "Gender");
  if (body.admittedOn) {
    set.admittedOn = calendarDay(body.admittedOn, "Admission date");
    if (set.admittedOn > today()) fail(400, "The admission date cannot be in the future");
  }
  for (const key of Object.keys(PLAIN) as (keyof typeof PLAIN)[]) if (key in body) set[key] = text(body[key], PLAIN[key]);
  for (const key of Object.keys(OFFICE) as (keyof typeof OFFICE)[]) if (key in body) set[key] = text(body[key], OFFICE[key]);
  if (body.socialCategory) set.socialCategory = oneOf(body.socialCategory, SOCIAL_CATEGORIES, "Social category");
  if (body.feeCategory) set.feeCategory = oneOf(body.feeCategory, FEE_CATEGORIES, "Fee category");
  return set;
}

export const admit = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const profile = { admittedOn: today(), ...readProfile(body), name: required(body.name, "Name", 100), dob: birthDay(body.dob), gender: oneOf(body.gender, GENDERS, "Gender") };
  const people = readGuardians(body.guardians);
  const section = await runningSection(org, body.section);
  const electives = await readElectives(org, body.electives, section.level);
  const rollNo = body.rollNo === undefined || body.rollNo === null || body.rollNo === "" ? null : whole(body.rollNo, "Roll number", { min: 1, max: 9999 });
  const consent = oneOf(body.dataConsent ?? "not_asked", CONSENT_STATES, "Consent");
  const enquiry = body.enquiry ? ((await Enquiry.findOne({ _id: objectId(body.enquiry, "Enquiry"), org }, "number").lean()) ?? missing()) : null;

  // Every step below can be repeated, so a request that stopped half way is finished by sending it again.
  const guardians = await saveGuardians(org, people);
  let student: { _id: Id; name: string; admissionNo: string } | null = enquiry ? await Student.findOne({ org, enquiry: enquiry._id }, "name admissionNo").lean() : null;
  if (!student && !enquiry) {
    const same = await Student.findOne({ org, status: "active", dob: profile.dob, name: profile.name, "guardians.guardian": { $in: guardians.map((g) => g.guardian) } }, "name admissionNo").lean();
    if (same && (await Enrolment.exists({ org, student: same._id }))) fail(409, `${same.name} is already admitted as ${same.admissionNo}.`);
    student = same;
  }
  const enrolled = student ? await Enrolment.exists({ org, student: student._id }) : null;
  if (rollNo && !enrolled && (await Enrolment.exists({ org, section: section._id, status: "active", rollNo }))) rollTaken(rollNo);
  let fresh = false;
  if (!student) {
    const asked = consent !== "not_asked";
    const admissionKey = enquiry ? undefined : `${profile.dob}|${people.find((p) => p.isPrimary)?.phone}|${profile.name}`;
    try {
      const created = await Student.create({
        ...profile,
        org,
        admissionNo: `ADM-${String(await nextNumber(org, "admission")).padStart(5, "0")}`,
        guardians,
        enquiry: enquiry?._id ?? null,
        admissionKey,
        dataConsent: consent,
        dataConsentBy: asked ? people.find((p) => p.isPrimary)?.name : "",
        dataConsentAt: asked ? new Date() : null,
      });
      student = { _id: created._id, name: created.name, admissionNo: created.admissionNo };
      fresh = true;
    } catch (err) {
      if (admissionKey && isDuplicate(err) && err.keyPattern?.admissionKey) {
        // The key is free again once that student has left or their name or birth date was corrected.
        const changed = [{ status: { $ne: "active" as const } }, { name: { $ne: profile.name } }, { dob: { $ne: profile.dob } }];
        const { modifiedCount } = await Student.updateOne({ org, admissionKey, $or: changed }, { $unset: { admissionKey: 1 } });
        fail(409, modifiedCount ? "Please try again." : `${profile.name} is already admitted.`);
      }
      if (!enquiry || !isDuplicate(err) || !err.keyPattern?.enquiry) throw err;
      student = await Student.findOne({ org, enquiry: enquiry._id }, "name admissionNo").lean();
    }
  }
  if (!student) return fail(409, "Please try again.");
  // A repeat for a student who has since moved on must not enrol them again.
  if (!enrolled) await enrol({ org, student: student._id, year: section.year, section: section._id, rollNo, electives, from: profile.admittedOn });
  if (enquiry) await Enquiry.updateOne({ _id: enquiry._id, org }, { stage: "enrolled", followUpOn: null });
  if (fresh) await logActivity(req, { action: "create", entity: "student", entityId: student._id, summary: `Admitted ${student.name} as ${student.admissionNo}${enquiry ? ` from the enquiry ${enquiry.number}` : ""}` });
  ok(res, await studentDetail(req, student._id), 201);
});

// ── Record ──────────────────────────────────────────────────

export const updateStudent = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const id = await assertStudentInScope(req, req.params.id);
  const before = (await Student.findOne({ _id: id, org }).lean()) ?? missing();
  let set = readProfile(body);
  // A teacher or family role that was given update may correct contact and health details only.
  if ((await getScope(req)).kind !== "ORG") set = Object.fromEntries(Object.entries(set).filter(([key]) => key in PLAIN));
  else {
    if ("status" in body && body.status !== before.status) fail(400, "Issue a transfer certificate to mark a student as left.");
    if ("documents" in body)
      set.documents = rowsOf(body.documents, "Documents", 30).map((row) => ({
        name: required(row.name, "Document name", 80),
        received: row.received === true,
        receivedOn: row.received === true ? (row.receivedOn ? calendarDay(row.receivedOn, "Received date") : today()) : null,
      }));
    if ("apaarId" in body) set.apaarId = text(body.apaarId, 40);
  }
  // The consent is checked in the filter too, so a refusal at the same moment wins.
  const guard = set.apaarId ? { apaarConsent: "given" as const } : {};
  const after = await Student.findOneAndUpdate({ _id: id, org, ...guard }, { $set: set }, { new: true, runValidators: true }).lean();
  if (!after) return fail(400, "Record the family's consent before saving the APAAR ID.");
  const changed = Object.keys(set) as (keyof IStudent)[];
  await logActivity(req, {
    action: "update",
    entity: "student",
    entityId: id,
    summary: `Changed the record of ${after.name}`,
    before: Object.fromEntries(changed.map((k) => [k, before[k]])),
    after: set,
  });
  ok(res, await studentDetail(req, id));
});

export const updateEnrolment = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const id = objectId(req.params.id);
  const [student, enrolment] = await Promise.all([Student.findOne({ _id: id, org }, "name").lean(), Enrolment.findOne({ org, student: id, status: "active" }).lean()]);
  if (!student) return missing();
  if (!enrolment) return fail(400, "This student has no active class.");
  const current = (await Section.findOne({ _id: enrolment.section, org }).lean()) ?? missing();
  const target = body.section ? await runningSection(org, body.section) : current;
  if (!target.level.equals(current.level) || !target.year.equals(current.year)) fail(400, "Use promotion to change the class.");
  const moved = !target._id.equals(current._id);
  const set: Partial<IEnrolment> = { section: target._id };
  if ("electives" in body) set.electives = await readElectives(org, body.electives, target.level);
  const asked = "rollNo" in body;
  if (asked) set.rollNo = body.rollNo === null || body.rollNo === "" ? null : whole(body.rollNo, "Roll number", { min: 1, max: 9999 });

  let after: IEnrolment | null = null;
  for (let attempt = 0; attempt < 5 && !after; attempt++) {
    // Moving without a number takes the next free one in the new section.
    if (moved && !asked) set.rollNo = await nextRollNo(org, target._id);
    try {
      after = await Enrolment.findOneAndUpdate({ _id: enrolment._id, org, status: "active", section: enrolment.section }, { $set: set }, { new: true }).lean();
      if (!after) fail(409, "This record just changed. Open it again to see the latest.");
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      if (asked && set.rollNo) rollTaken(set.rollNo);
    }
  }
  if (!after) return fail(409, "Please try again.");
  const label = (await sectionRefs(org, [target._id])).get(String(target._id))?.label;
  await logActivity(req, {
    action: "update",
    entity: "student",
    entityId: id,
    summary: moved ? `Moved ${student.name} to ${label}` : `Changed the class details of ${student.name}`,
    before: { section: enrolment.section, rollNo: enrolment.rollNo, electives: enrolment.electives },
    after: { section: after.section, rollNo: after.rollNo, electives: after.electives },
  });
  ok(res, await studentDetail(req, id));
});

export const updateTransport = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const id = objectId(req.params.id);
  const student = (await Student.findOne({ _id: id, org }, "name status transport").lean()) ?? missing();
  let transport: IStudent["transport"] = null;
  let summary = `Removed ${student.name} from transport`;
  if (body?.route) {
    if (student.status !== "active") fail(400, "This student is no longer studying here.");
    const route = (await TransportRoute.findOne({ _id: objectId(body.route, "Route"), org, active: true }, "name stops").lean()) ?? missing();
    const stopId = objectId(body.stop, "Stop");
    const stop = route.stops.find((s) => String(s._id) === String(stopId)) ?? fail(400, "Choose a stop on this route");
    transport = { route: route._id, stop: stopId };
    summary = `Set ${student.name} to ${route.name}, ${stop.name}`;
  }
  await Student.updateOne({ _id: id, org }, { $set: { transport } });
  await logActivity(req, { action: "update", entity: "student", entityId: id, summary, before: { transport: student.transport }, after: { transport } });
  ok(res, await studentDetail(req, id));
});

const ANSWERS = ["given", "refused"] as const;

export const updateConsent = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const id = await assertStudentInScope(req, req.params.id);
  const scope = await getScope(req);
  let by: string;
  if (scope.kind === "FAMILY") {
    if (scope.login !== "guardian") fail(403, "A parent or guardian has to answer this.");
    by = (await Guardian.findOne({ _id: req.user.linkedTo, org }, "name").lean())?.name ?? req.user.name;
  } else {
    if (scope.kind !== "ORG" || !can(req.user, "students", "update")) fail(403, "You do not have access to this");
    by = required(body.by, "Guardian name", 100);
  }
  const before = (await Student.findOne({ _id: id, org }, "name dataConsent apaarConsent apaarId").lean()) ?? missing();
  const set: Partial<IStudent> = {};
  if (body.dataConsent) {
    set.dataConsent = oneOf(body.dataConsent, ANSWERS, "Consent");
    set.dataConsentBy = by;
    set.dataConsentAt = new Date();
  }
  if (body.apaarConsent) {
    set.apaarConsent = oneOf(body.apaarConsent, ANSWERS, "Consent");
    if (set.apaarConsent === "refused") set.apaarId = "";
  }
  if (!Object.keys(set).length) fail(400, "Choose allow or do not allow");
  await Student.updateOne({ _id: id, org }, { $set: set });
  const said = [set.dataConsent && `data use ${set.dataConsent}`, set.apaarConsent && `APAAR ${set.apaarConsent}`].filter(Boolean).join(", ");
  const cleared = set.apaarConsent === "refused" && before.apaarId ? ". The saved APAAR ID was removed" : "";
  await logActivity(req, {
    action: "update",
    entity: "consent",
    entityId: id,
    summary: `${by} answered consent for ${before.name}: ${said}${cleared}`,
    before: { dataConsent: before.dataConsent, apaarConsent: before.apaarConsent },
    after: { dataConsent: set.dataConsent, apaarConsent: set.apaarConsent },
  });
  ok(res, await studentDetail(req, id));
});

// ── Logins ──────────────────────────────────────────────────

/** Family logins can be made by anyone who admits students. */
export const canMakeFamilyLogin = handle(async (req: Request, _res, next) => {
  if (!can(req.user, "users", "create") && !can(req.user, "students", "create")) fail(403, "You do not have access to this");
  next();
});

export const studentLogin = handle(async (req, res) => {
  const org = req.orgId;
  const student = (await Student.findOne({ _id: objectId(req.params.id), org }, "name admissionNo status user").lean()) ?? missing();
  if (student.status !== "active") fail(400, "This student is no longer studying here.");
  const [role, institution, owner] = await Promise.all([roleByKey(org, "student"), getInstitution(org), Org.findById(org, "slug").lean()]);
  const email = `${student.admissionNo.toLowerCase().replace(/[^a-z0-9.-]+/g, "-")}@${institution.enquirySlug || owner?.slug}.local`;
  const link = (user: Id) => Student.updateOne({ _id: student._id, org }, { user });
  ok(res, await createLogin(req, { _id: student._id, name: student.name, entity: "student", role, email, linked: Boolean(student.user), link }, req.body.reset === true), 201);
});

export const guardianLogin = handle(async (req, res) => {
  const org = req.orgId;
  const guardian = (await Guardian.findOne({ _id: objectId(req.params.id), org }, "name phone user").lean()) ?? missing();
  if (!guardian.phone) fail(400, "Add a phone number first.");
  const role = await roleByKey(org, "parent");
  const link = (user: Id) => Guardian.updateOne({ _id: guardian._id, org }, { user });
  ok(res, await createLogin(req, { _id: guardian._id, name: guardian.name, entity: "guardian", role, phone: `+91${guardian.phone}`, linked: Boolean(guardian.user), link }, req.body.reset === true), 201);
});
