import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import AttendanceSession from "../models/attendanceSession.model";
import Enquiry from "../models/enquiry.model";
import Enrolment from "../models/enrolment.model";
import Exam from "../models/exam.model";
import ExamPaper from "../models/examPaper.model";
import FeeStructure from "../models/feeStructure.model";
import GradingScale from "../models/gradingScale.model";
import Homework from "../models/homework.model";
import Level, { LEVEL_ASSESSMENTS } from "../models/level.model";
import Programme from "../models/programme.model";
import Section, { SECTION_STATUSES } from "../models/section.model";
import Staff from "../models/staff.model";
import Subject, { SUBJECT_KINDS, type ISubject } from "../models/subject.model";
import TeachingAssignment, { type ITeachingAssignment } from "../models/teachingAssignment.model";
import TimetableEntry from "../models/timetableEntry.model";
import { activeAssignments, assignmentItems, nameMap, runningSection, sectionItems, subjectForLevel } from "../services/academics.service";
import { activeYear, isDuplicate } from "../services/institution.service";
import { getScope } from "../services/scope.service";
import { amount, required, rowsOf, whole } from "../utils/fields";
import { calendarDay, fail, handle, objectId, ok, oneOf, text } from "../utils/http";
import { logActivity } from "../utils/log";

type Id = Types.ObjectId;

const missing = () => fail(404, "Not found.");
const inUse = () => fail(409, "This is in use and cannot be deleted.");
const taken = (message: string) => (err: unknown) => (isDuplicate(err) ? fail(409, message) : Promise.reject(err));
const idOf = (req: Request) => objectId(req.params.id);

async function yearOf(org: Id, value: unknown) {
  if (!value) return activeYear(org);
  return (await AcademicYear.findOne({ _id: objectId(value, "Academic year"), org }).lean()) ?? missing();
}

const yearItem = (y: { _id: Id; name: string; startDate: string; endDate: string; status: string }) => ({ _id: y._id, name: y.name, startDate: y.startDate, endDate: y.endDate, status: y.status });

const SUBJECT_FIELDS = "name code level kind elective credits order active";

async function levelItems(org: Id, filter = {}) {
  const [levels, programmes] = await Promise.all([Level.find({ org, ...filter }).sort({ order: 1 }).lean(), Programme.find({ org }, "name order").sort({ order: 1 }).lean()]);
  const names = nameMap(programmes);
  const rank = new Map(programmes.map((p, i) => [String(p._id), i]));
  return levels
    .sort((a, b) => (rank.get(String(a.programme)) ?? 0) - (rank.get(String(b.programme)) ?? 0) || a.order - b.order)
    .map((l) => ({
      _id: l._id,
      name: l.name,
      programme: names.get(String(l.programme)) ?? { _id: String(l.programme), name: "" },
      order: l.order,
      assessment: l.assessment,
      isFinal: l.isFinal,
      repeatAllowed: l.repeatAllowed,
    }));
}

const subjectItem = (s: ISubject & { _id: Id }, levels: ReturnType<typeof nameMap>) => ({
  _id: s._id,
  name: s.name,
  code: s.code,
  level: levels.get(String(s.level)) ?? { _id: String(s.level), name: "" },
  kind: s.kind,
  elective: s.elective,
  credits: s.credits,
  order: s.order,
  active: s.active,
});

const SCALE_FIELDS = "name passPercent bands isDefault";
const PROGRAMME_FIELDS = "name code department order active";

export const setup = handle(async (req, res) => {
  const org = req.orgId;
  if ((await getScope(req)).kind === "FAMILY") fail(403, "You do not have access to this");
  const [year, years] = await Promise.all([yearOf(org, req.query.year), AcademicYear.find({ org }).sort({ startDate: -1 }).lean()]);
  const [programmes, levels, sections, subjects, scales] = await Promise.all([
    Programme.find({ org }, PROGRAMME_FIELDS).sort({ order: 1, name: 1 }).lean(),
    levelItems(org),
    year ? sectionItems(org, { year: year._id }) : [],
    Subject.find({ org }, SUBJECT_FIELDS).sort({ order: 1, name: 1 }).lean(),
    GradingScale.find({ org }, SCALE_FIELDS).sort({ isDefault: -1, name: 1 }).lean(),
  ]);
  const active = years.find((y) => y.status === "active");
  const levelNames = nameMap(levels);
  ok(res, { years: years.map(yearItem), activeYear: active ? yearItem(active) : null, programmes, levels, sections, subjects: subjects.map((s) => subjectItem(s, levelNames)), scales });
});

// ── Years ───────────────────────────────────────────────────

const YEAR_TAKEN = "There is already an academic year with this name.";

export const createYear = handle(async (req, res) => {
  const { body } = req;
  const fields = { name: required(body.name, "Name", 20), startDate: calendarDay(body.startDate, "Start date"), endDate: calendarDay(body.endDate, "End date") };
  if (fields.endDate <= fields.startDate) fail(400, "The end date must be after the start date");
  const year = await AcademicYear.create({ ...fields, org: req.orgId }).catch(taken(YEAR_TAKEN));
  await logActivity(req, { action: "create", entity: "academic_year", entityId: year._id, summary: `Added the academic year ${year.name}` });
  ok(res, yearItem(year), 201);
});

export const updateYear = handle(async (req, res) => {
  const { body } = req;
  const year = (await AcademicYear.findOne({ _id: idOf(req), org: req.orgId })) ?? missing();
  const before = yearItem(year);
  if ("name" in body) year.name = required(body.name, "Name", 20);
  if ("startDate" in body) year.startDate = calendarDay(body.startDate, "Start date");
  if ("endDate" in body) year.endDate = calendarDay(body.endDate, "End date");
  if (year.endDate <= year.startDate) fail(400, "The end date must be after the start date");
  await year.save().catch(taken(YEAR_TAKEN));
  await logActivity(req, { action: "update", entity: "academic_year", entityId: year._id, summary: `Changed the academic year ${year.name}`, before, after: yearItem(year) });
  ok(res, yearItem(year));
});

export const activateYear = handle(async (req, res) => {
  const org = req.orgId;
  const year = (await AcademicYear.findOne({ _id: idOf(req), org }).lean()) ?? missing();
  if (year.status !== "active") {
    // Close first, then open. If the second write fails, repeating the call finishes it.
    await AcademicYear.updateMany({ org, status: "active", _id: { $ne: year._id } }, { status: "closed" });
    await AcademicYear.updateOne({ _id: year._id, org }, { status: "active" }).catch(taken("Another academic year was just activated. Please try again."));
    await logActivity(req, { action: "update", entity: "academic_year", entityId: year._id, summary: `Made ${year.name} the active academic year` });
  }
  ok(res, yearItem({ ...year, status: "active" }));
});

export const copySections = handle(async (req, res) => {
  const org = req.orgId;
  const [year, from] = await Promise.all([AcademicYear.findOne({ _id: idOf(req), org }).lean(), AcademicYear.findOne({ _id: objectId(req.body.fromYear, "Academic year"), org }).lean()]);
  if (!year || !from) return missing();
  if (year._id.equals(from._id)) fail(400, "Choose a different year to copy from");
  if (year.status === "closed") fail(400, "This academic year is closed.");
  const [source, existing] = await Promise.all([Section.find({ org, year: from._id }, "level name room capacity").lean(), Section.find({ org, year: year._id }, "level name").lean()]);
  const have = new Set(existing.map((s) => `${s.level}|${s.name}`));
  const rows = source.filter((s) => !have.has(`${s.level}|${s.name}`)).map((s) => ({ org, year: year._id, level: s.level, name: s.name, room: s.room, capacity: s.capacity }));
  let created = 0;
  if (rows.length) {
    created = await Section.insertMany(rows, { ordered: false })
      .then((docs) => docs.length)
      .catch((err) => (isDuplicate(err) ? ((err as { insertedDocs?: unknown[] }).insertedDocs?.length ?? 0) : Promise.reject(err)));
  }
  if (created) await logActivity(req, { action: "create", entity: "section", entityId: year._id, summary: `Copied ${created} sections from ${from.name} to ${year.name}` });
  ok(res, { created });
});

// ── Programmes ──────────────────────────────────────────────

const CODE_TAKEN = "This code is already used.";
const programmeItem = (p: { _id: Id; name: string; code: string; department: string; order: number; active: boolean }) => ({ _id: p._id, name: p.name, code: p.code, department: p.department, order: p.order, active: p.active });

export const createProgramme = handle(async (req, res) => {
  const { body } = req;
  const programme = await Programme.create({
    org: req.orgId,
    name: required(body.name, "Name"),
    code: required(body.code, "Code", 20),
    department: text(body.department, 80),
    order: whole(body.order, "Order", { fallback: 0 }),
    active: body.active !== false,
  }).catch(taken(CODE_TAKEN));
  await logActivity(req, { action: "create", entity: "programme", entityId: programme._id, summary: `Added ${programme.name}` });
  ok(res, programmeItem(programme), 201);
});

export const updateProgramme = handle(async (req, res) => {
  const { body } = req;
  const programme = (await Programme.findOne({ _id: idOf(req), org: req.orgId })) ?? missing();
  if ("name" in body) programme.name = required(body.name, "Name");
  if ("code" in body) programme.code = required(body.code, "Code", 20);
  if ("department" in body) programme.department = text(body.department, 80);
  if ("order" in body) programme.order = whole(body.order, "Order");
  if ("active" in body) programme.active = body.active === true;
  await programme.save().catch(taken(CODE_TAKEN));
  await logActivity(req, { action: "update", entity: "programme", entityId: programme._id, summary: `Changed ${programme.name}` });
  ok(res, programmeItem(programme));
});

export const deleteProgramme = handle(async (req, res) => {
  const filter = { _id: idOf(req), org: req.orgId };
  const programme = (await Programme.findOne(filter).lean()) ?? missing();
  if (await Level.exists({ org: req.orgId, programme: programme._id })) inUse();
  await Programme.deleteOne(filter);
  await logActivity(req, { action: "delete", entity: "programme", entityId: programme._id, summary: `Deleted ${programme.name}` });
  ok(res, { ok: true });
});

// ── Levels ──────────────────────────────────────────────────

const NAME_TAKEN = "This name is already used here.";
const levelItem = async (org: Id, id: Id) => (await levelItems(org, { _id: id }))[0];

async function programmeId(org: Id, value: unknown) {
  const id = objectId(value, "Programme");
  if (!(await Programme.exists({ _id: id, org }))) missing();
  return id;
}

export const createLevel = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const level = await Level.create({
    org,
    programme: await programmeId(org, body.programme),
    name: required(body.name, "Name", 60),
    order: whole(body.order, "Order"),
    assessment: oneOf(body.assessment ?? "marks", LEVEL_ASSESSMENTS, "Assessment"),
    isFinal: body.isFinal === true,
    repeatAllowed: body.repeatAllowed !== false,
  }).catch(taken(NAME_TAKEN));
  await logActivity(req, { action: "create", entity: "level", entityId: level._id, summary: `Added ${level.name}` });
  ok(res, await levelItem(org, level._id), 201);
});

export const updateLevel = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const level = (await Level.findOne({ _id: idOf(req), org })) ?? missing();
  if ("programme" in body) level.programme = await programmeId(org, body.programme);
  if ("name" in body) level.name = required(body.name, "Name", 60);
  if ("order" in body) level.order = whole(body.order, "Order");
  if ("assessment" in body) level.assessment = oneOf(body.assessment, LEVEL_ASSESSMENTS, "Assessment");
  if ("isFinal" in body) level.isFinal = body.isFinal === true;
  if ("repeatAllowed" in body) level.repeatAllowed = body.repeatAllowed === true;
  await level.save().catch(taken(NAME_TAKEN));
  await logActivity(req, { action: "update", entity: "level", entityId: level._id, summary: `Changed ${level.name}` });
  ok(res, await levelItem(org, level._id));
});

export const deleteLevel = handle(async (req, res) => {
  const org = req.orgId;
  const level = (await Level.findOne({ _id: idOf(req), org }).lean()) ?? missing();
  const used = await Promise.all([
    Section.exists({ org, level: level._id }),
    Subject.exists({ org, level: level._id }),
    Enquiry.exists({ org, level: level._id }),
    FeeStructure.exists({ org, levels: level._id }),
  ]);
  if (used.some(Boolean)) inUse();
  await Level.deleteOne({ _id: level._id, org });
  await logActivity(req, { action: "delete", entity: "level", entityId: level._id, summary: `Deleted ${level.name}` });
  ok(res, { ok: true });
});

// ── Sections ────────────────────────────────────────────────

const SECTION_TAKEN = "This section already exists in this year.";
const sectionItem = async (org: Id, id: Id) => (await sectionItems(org, { _id: id }))[0];

async function activeStaff(org: Id, value: unknown, label = "Teacher") {
  if (value === null || value === "" || value === undefined) return null;
  const staff = await Staff.findOne({ _id: objectId(value, label), org }, "name status").lean();
  if (!staff) return missing();
  if (staff.status !== "active") fail(400, `${staff.name} no longer works here.`);
  return staff._id;
}

const sectionUsed = async (org: Id, section: Id) =>
  (
    await Promise.all([
      Enrolment.exists({ org, section }),
      TeachingAssignment.exists({ org, section }),
      TimetableEntry.exists({ org, section }),
      AttendanceSession.exists({ org, section }),
      Homework.exists({ org, section }),
      Exam.exists({ org, sections: section }),
    ])
  ).some(Boolean);

export const createSection = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const levelId = objectId(body.level, "Class");
  const [year, level] = await Promise.all([yearOf(org, body.year), Level.exists({ _id: levelId, org })]);
  if (!year) return fail(400, "Activate an academic year first.");
  if (!level) return missing();
  if (year.status === "closed") fail(400, "This academic year is closed.");
  const section = await Section.create({
    org,
    year: year._id,
    level: level._id,
    name: required(body.name, "Name", 20),
    classTeacher: await activeStaff(org, body.classTeacher),
    room: text(body.room, 40),
    capacity: whole(body.capacity, "Capacity", { min: 1, max: 500, fallback: 40 }),
  }).catch(taken(SECTION_TAKEN));
  const item = await sectionItem(org, section._id);
  await logActivity(req, { action: "create", entity: "section", entityId: section._id, summary: `Added the section ${item.label}` });
  ok(res, item, 201);
});

export const updateSection = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const section = (await Section.findOne({ _id: idOf(req), org })) ?? missing();
  const moves = (body.level && String(body.level) !== String(section.level)) || (body.year && String(body.year) !== String(section.year));
  if (moves) {
    if (await sectionUsed(org, section._id)) fail(409, "This section is in use, so its class and year cannot change.");
    if (body.level) section.level = (await Level.exists({ _id: objectId(body.level, "Class"), org }))?._id ?? missing();
    if (body.year) section.year = (await yearOf(org, body.year))?._id ?? missing();
  }
  if ("name" in body) section.name = required(body.name, "Name", 20);
  if ("classTeacher" in body && String(body.classTeacher ?? "") !== String(section.classTeacher ?? "")) section.classTeacher = await activeStaff(org, body.classTeacher);
  if ("room" in body) section.room = text(body.room, 40);
  if ("capacity" in body) section.capacity = whole(body.capacity, "Capacity", { min: 1, max: 500 });
  if ("status" in body) {
    section.status = oneOf(body.status, SECTION_STATUSES, "Status");
    if (section.status === "closed" && (await Enrolment.exists({ org, section: section._id, status: "active" }))) fail(409, "Move its students to another section first.");
  }
  await section.save().catch(taken(SECTION_TAKEN));
  // Closing frees its teachers and rooms.
  if (section.status === "closed") await TimetableEntry.updateMany({ org, section: section._id, active: true }, { active: false });
  const item = await sectionItem(org, section._id);
  await logActivity(req, { action: "update", entity: "section", entityId: section._id, summary: `Changed the section ${item.label}` });
  ok(res, item);
});

export const deleteSection = handle(async (req, res) => {
  const org = req.orgId;
  const id = idOf(req);
  const item = (await sectionItem(org, id)) ?? missing();
  if (await sectionUsed(org, id)) inUse();
  await Section.deleteOne({ _id: id, org });
  await logActivity(req, { action: "delete", entity: "section", entityId: id, summary: `Deleted the section ${item.label}` });
  ok(res, { ok: true });
});

// ── Subjects ────────────────────────────────────────────────

async function readSubject(org: Id, id: Id) {
  const subject = (await Subject.findOne({ _id: id, org }, SUBJECT_FIELDS).lean()) ?? missing();
  return subjectItem(subject, nameMap(await Level.find({ org, _id: subject.level }, "name").lean()));
}

const subjectUsed = async (org: Id, subject: Id) =>
  (
    await Promise.all([
      TeachingAssignment.exists({ org, subject }),
      TimetableEntry.exists({ org, subject }),
      Enrolment.exists({ org, electives: subject }),
      AttendanceSession.exists({ org, subject }),
      Homework.exists({ org, subject }),
      ExamPaper.exists({ org, subject }),
    ])
  ).some(Boolean);

export const createSubject = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const level = (await Level.exists({ _id: objectId(body.level, "Class"), org })) ?? missing();
  const subject = await Subject.create({
    org,
    level: level._id,
    name: required(body.name, "Name", 80),
    code: text(body.code, 20),
    kind: oneOf(body.kind ?? "theory", SUBJECT_KINDS, "Kind"),
    elective: body.elective === true,
    credits: amount(body.credits, "Credits", { max: 50, fallback: 0 }),
    order: whole(body.order, "Order", { fallback: 0 }),
    active: body.active !== false,
  }).catch(taken(NAME_TAKEN));
  await logActivity(req, { action: "create", entity: "subject", entityId: subject._id, summary: `Added the subject ${subject.name}` });
  ok(res, await readSubject(org, subject._id), 201);
});

export const updateSubject = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const subject = (await Subject.findOne({ _id: idOf(req), org })) ?? missing();
  if (body.level && String(body.level) !== String(subject.level)) {
    if (await subjectUsed(org, subject._id)) fail(409, "This subject is in use, so its class cannot change.");
    subject.level = (await Level.exists({ _id: objectId(body.level, "Class"), org }))?._id ?? missing();
  }
  if ("name" in body) subject.name = required(body.name, "Name", 80);
  if ("code" in body) subject.code = text(body.code, 20);
  if ("kind" in body) subject.kind = oneOf(body.kind, SUBJECT_KINDS, "Kind");
  if ("elective" in body) subject.elective = body.elective === true;
  if ("credits" in body) subject.credits = amount(body.credits, "Credits", { max: 50 });
  if ("order" in body) subject.order = whole(body.order, "Order");
  if ("active" in body) subject.active = body.active === true;
  await subject.save().catch(taken(NAME_TAKEN));
  await logActivity(req, { action: "update", entity: "subject", entityId: subject._id, summary: `Changed the subject ${subject.name}` });
  ok(res, await readSubject(org, subject._id));
});

export const deleteSubject = handle(async (req, res) => {
  const org = req.orgId;
  const subject = (await Subject.findOne({ _id: idOf(req), org }).lean()) ?? missing();
  if (await subjectUsed(org, subject._id)) inUse();
  await Subject.deleteOne({ _id: subject._id, org });
  await logActivity(req, { action: "delete", entity: "subject", entityId: subject._id, summary: `Deleted the subject ${subject.name}` });
  ok(res, { ok: true });
});

// ── Grading scales ──────────────────────────────────────────

function readBands(value: unknown) {
  const bands = rowsOf(value, "Grades", 20)
    .map((row) => ({
      grade: required(row.grade, "Grade", 10),
      minPercent: amount(row.minPercent, "Lowest percent", { max: 100 }),
      point: amount(row.point, "Grade point", { max: 100, fallback: 0 }),
      label: text(row.label, 60),
    }))
    .sort((a, b) => b.minPercent - a.minPercent);
  if (!bands.length) fail(400, "Add at least one grade");
  if (new Set(bands.map((b) => b.minPercent)).size !== bands.length) fail(400, "Two grades start at the same percent");
  if (bands[bands.length - 1].minPercent !== 0) fail(400, "The lowest grade must start at 0 percent");
  return bands;
}

const scaleItem = (s: { _id: Id; name: string; passPercent: number; bands: unknown; isDefault: boolean }) => ({ _id: s._id, name: s.name, passPercent: s.passPercent, bands: s.bands, isDefault: s.isDefault });

export const createScale = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const isDefault = body.isDefault === true || !(await GradingScale.exists({ org, isDefault: true }));
  const scale = await GradingScale.create({ org, name: required(body.name, "Name", 60), passPercent: amount(body.passPercent, "Pass percent", { max: 100 }), bands: readBands(body.bands), isDefault }).catch(taken(NAME_TAKEN));
  if (isDefault) await GradingScale.updateMany({ org, _id: { $ne: scale._id } }, { isDefault: false });
  await logActivity(req, { action: "create", entity: "grading_scale", entityId: scale._id, summary: `Added the grading scale ${scale.name}`, after: scaleItem(scale) });
  ok(res, scaleItem(scale), 201);
});

export const updateScale = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const scale = (await GradingScale.findOne({ _id: idOf(req), org })) ?? missing();
  const before = scaleItem(scale.toObject());
  if ("name" in body) scale.name = required(body.name, "Name", 60);
  if ("passPercent" in body) scale.passPercent = amount(body.passPercent, "Pass percent", { max: 100 });
  if ("bands" in body) scale.bands = readBands(body.bands);
  if (body.isDefault === true) scale.isDefault = true;
  await scale.save().catch(taken(NAME_TAKEN));
  if (body.isDefault === true) await GradingScale.updateMany({ org, _id: { $ne: scale._id } }, { isDefault: false });
  await logActivity(req, { action: "update", entity: "grading_scale", entityId: scale._id, summary: `Changed the grading scale ${scale.name}`, before, after: scaleItem(scale.toObject()) });
  ok(res, scaleItem(scale));
});

export const deleteScale = handle(async (req, res) => {
  const org = req.orgId;
  const scale = (await GradingScale.findOne({ _id: idOf(req), org }).lean()) ?? missing();
  if (await Exam.exists({ org, scale: scale._id })) inUse();
  await GradingScale.deleteOne({ _id: scale._id, org });
  await logActivity(req, { action: "delete", entity: "grading_scale", entityId: scale._id, summary: `Deleted the grading scale ${scale.name}` });
  ok(res, { ok: true });
});

// ── Teaching assignments ────────────────────────────────────

export const listAssignments = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return fail(403, "You do not have access to this");
  const filter: FilterQuery<ITeachingAssignment> = { org };
  if (req.query.section) filter.section = objectId(req.query.section, "Section");
  if (req.query.teacher) filter.teacher = objectId(req.query.teacher, "Teacher");
  if (scope.kind === "TEACHER") filter.teacher = scope.staff._id;
  // One named section is shown even after it has closed; otherwise only running ones.
  ok(res, filter.section ? await assignmentItems(org, await TeachingAssignment.find(filter).lean()) : await activeAssignments(org, filter));
});

export const setAssignment = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const section = await runningSection(org, body.section);
  const subject = await subjectForLevel(org, body.subject, section.level);
  const teacher = await activeStaff(org, body.teacher);
  const key = { org, section: section._id, subject: subject._id };
  const save = () => TeachingAssignment.findOneAndUpdate(key, { teacher }, { upsert: true }).lean();
  // Two first saves at once can both try to insert; the loser retries as an update.
  const before = teacher ? await save().catch((err) => (isDuplicate(err) ? save() : Promise.reject(err))) : await TeachingAssignment.findOneAndDelete(key).lean();
  const label = (await sectionItem(org, section._id)).label;
  await logActivity(req, {
    action: "update",
    entity: "teaching_assignment",
    entityId: section._id,
    summary: teacher ? `Assigned a teacher to ${subject.name} in ${label}` : `Removed the teacher of ${subject.name} in ${label}`,
    before: { teacher: before?.teacher ?? null },
    after: { teacher },
  });
  ok(res, { ok: true });
});
