import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import Homework, { type IHomework } from "../models/homework.model";
import HomeworkStatus, { HOMEWORK_STATUSES } from "../models/homeworkStatus.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import { runningSection, subjectForLevel } from "../services/academics.service";
import { homeworkDetail, homeworkItems, homeworkStudents, studentHomeworkFilter, type LeanHomework } from "../services/homework.service";
import { isDuplicate } from "../services/institution.service";
import { notify } from "../services/notify.service";
import { familyUsers, webLink } from "../services/people.service";
import { assertStudentInScope, familyStudent, getScope } from "../services/scope.service";
import { required, rowsOf } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { today } from "../utils/time";

type Id = Types.ObjectId;

const missing = () => fail(404, "Not found.");

export const listHomework = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const { section, subject, due } = req.query;
  const scope = await getScope(req);
  const and: FilterQuery<IHomework>[] = [{ org }];
  let student: Id | undefined;
  if (scope.kind === "FAMILY" || req.query.student) {
    student = await familyStudent(req, req.query.student);
    const own = await studentHomeworkFilter(org, student);
    if (!own) return list(res, [], 0, req);
    and.push(own);
  }
  if (scope.kind === "TEACHER") and.push({ teacher: scope.staff._id });
  if (section) and.push({ section: objectId(section, "Section") });
  if (subject) and.push({ subject: objectId(subject, "Subject") });
  const past = due === "past";
  if (due) and.push({ dueOn: oneOf(due, ["open", "past"] as const, "Filter") === "open" ? { $gte: today() } : { $lt: today() } });
  const filter = { $and: and };
  const [docs, total] = await Promise.all([
    Homework.find(filter)
      .sort(due && !past ? { dueOn: 1, _id: -1 } : { dueOn: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean<LeanHomework[]>(),
    Homework.countDocuments(filter),
  ]);
  list(res, await homeworkItems(org, docs, student), total, req);
});

async function tellFamilies(org: Id, homework: LeanHomework, subject: string) {
  const { guardians, students } = await familyUsers(org, (await homeworkStudents(org, homework)).map((r) => r.student));
  const message = { org, title: `${subject} homework`, body: `${homework.title}. Due on ${homework.dueOn}` };
  await Promise.all([notify({ ...message, users: guardians, href: "/parent/homework" }), notify({ ...message, users: students, href: "/student/homework" })]);
}

export const createHomework = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return fail(403, "You do not have access to this");
  if (!Array.isArray(body.sections) || !body.sections.length || body.sections.length > 20) return fail(400, "Choose at least one section");
  const sectionIds = [...new Map((body.sections as unknown[]).map((s) => objectId(s, "Section")).map((s) => [String(s), s])).values()];
  const key = required(body.clientKey, "Save key", 80);
  const fields = { title: required(body.title, "Title", 160), details: text(body.details, 3000), link: webLink(body.link), dueOn: calendarDay(body.dueOn, "Due date"), assignedOn: today() };
  if (fields.dueOn < fields.assignedOn) fail(400, "The due date cannot be in the past");

  const sections = await Promise.all(sectionIds.map((id) => runningSection(org, id)));
  // Subjects belong to a class, so this also stops one homework going to two different classes.
  const subject = await subjectForLevel(org, body.subject, sections[0].level);
  if (sections.some((s) => !s.level.equals(subject.level))) fail(400, "Choose sections of the same class");
  const assigned = new Map((await TeachingAssignment.find({ org, subject: subject._id, section: { $in: sectionIds } }, "section teacher").lean()).map((a) => [String(a.section), a.teacher]));
  for (const id of sectionIds) {
    const teacher = assigned.get(String(id));
    if (scope.kind === "TEACHER" && String(teacher) !== String(scope.staff._id)) missing();
    if (!teacher) fail(400, `Assign a teacher to ${subject.name} first.`);
  }

  const saved = await Promise.all(
    sectionIds.map(async (section) => {
      const clientKey = `${key}:${section}`;
      const teacher = assigned.get(String(section)) as Id;
      try {
        const doc = (await Homework.create({ org, section, subject: subject._id, teacher, ...fields, clientKey })).toObject() as LeanHomework;
        return { doc, fresh: true };
      } catch (err) {
        if (!isDuplicate(err)) throw err;
        // The same send arrived before. Return what it made.
        return { doc: (await Homework.findOne({ org, clientKey, teacher }).lean<LeanHomework>()) ?? missing(), fresh: false };
      }
    }),
  );
  const fresh = saved.filter((s) => s.fresh).map((s) => s.doc);
  const items = await homeworkItems(org, saved.map((s) => s.doc));
  if (fresh.length) {
    await Promise.all(fresh.map((doc) => tellFamilies(org, doc, subject.name)));
    await logActivity(req, { action: "create", entity: "homework", entityId: fresh[0]._id, summary: `Set ${subject.name} homework "${fields.title}" for ${items.map((i) => i.section.label).join(", ")}` });
  }
  ok(res, items, 201);
});

/** One homework the reader may open. */
async function findHomework(req: Request): Promise<LeanHomework> {
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return missing();
  return (await Homework.findOne({ _id: objectId(req.params.id), org: req.orgId, ...(scope.kind === "TEACHER" ? { teacher: scope.staff._id } : {}) }).lean<LeanHomework>()) ?? missing();
}

async function findForStudent(req: Request, student: Id): Promise<LeanHomework | null> {
  const own = await studentHomeworkFilter(req.orgId, student);
  return own && Homework.findOne({ $and: [{ _id: objectId(req.params.id), org: req.orgId }, own] }).lean<LeanHomework>();
}

export const getHomework = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await getScope(req);
  if (scope.kind !== "FAMILY") return ok(res, await homeworkDetail(org, await findHomework(req)));
  // Without ?student= the homework may belong to any of the children.
  const children = req.query.student ? [await assertStudentInScope(req, req.query.student)] : scope.students;
  for (const child of children) {
    const homework = await findForStudent(req, child);
    if (homework) return ok(res, (await homeworkItems(org, [homework], child))[0]);
  }
  missing();
});

export const updateHomework = handle(async (req, res) => {
  const { body, orgId: org } = req;
  const homework = await findHomework(req);
  const set: Partial<IHomework> = {};
  if ("title" in body) set.title = required(body.title, "Title", 160);
  if ("details" in body) set.details = text(body.details, 3000);
  if ("link" in body) set.link = webLink(body.link);
  if ("dueOn" in body) {
    set.dueOn = calendarDay(body.dueOn, "Due date");
    if (set.dueOn < homework.assignedOn) fail(400, "The due date cannot be before the homework was set");
  }
  const after = (await Homework.findOneAndUpdate({ _id: homework._id, org }, { $set: set }, { new: true }).lean<LeanHomework>()) ?? missing();
  await logActivity(req, { action: "update", entity: "homework", entityId: after._id, summary: `Changed the homework "${after.title}"` });
  ok(res, await homeworkDetail(org, after));
});

export const deleteHomework = handle(async (req, res) => {
  const org = req.orgId;
  const homework = await findHomework(req);
  await Homework.deleteOne({ _id: homework._id, org });
  await HomeworkStatus.deleteMany({ org, homework: homework._id });
  await logActivity(req, { action: "delete", entity: "homework", entityId: homework._id, summary: `Deleted the homework "${homework.title}"` });
  ok(res, { ok: true });
});

export const saveStatuses = handle(async (req, res) => {
  const org = req.orgId;
  const homework = await findHomework(req);
  const roster = new Set((await homeworkStudents(org, homework)).map((r) => String(r.student)));
  const rows = rowsOf(req.body.rows, "The list", 500).map((row) => ({
    student: objectId(row.student, "Student"),
    status: oneOf(row.status, HOMEWORK_STATUSES, "Status"),
    ...("remark" in row ? { remark: text(row.remark, 200) } : {}),
  }));
  if (!rows.length) fail(400, "Choose at least one student");
  if (rows.some((r) => !roster.has(String(r.student)))) missing();
  const write = () =>
    HomeworkStatus.bulkWrite(
      rows.map(({ student, ...set }) => ({ updateOne: { filter: { org, homework: homework._id, student }, update: { $set: set }, upsert: true } })),
      { ordered: false },
    );
  // A student may tick "done" at the same moment; the second pass finds their row and updates it.
  await write().catch((err) => (isDuplicate(err) ? write() : Promise.reject(err)));
  await logActivity(req, { action: "update", entity: "homework", entityId: homework._id, summary: `Checked "${homework.title}" for ${rows.length} ${rows.length === 1 ? "student" : "students"}` });
  ok(res, await homeworkDetail(org, homework));
});

export const saveMine = handle(async (req, res) => {
  const org = req.orgId;
  if ((await getScope(req)).kind !== "FAMILY") fail(403, "Only the student or their family can do this.");
  const student = await familyStudent(req, req.body.student);
  if (typeof req.body.done !== "boolean") fail(400, "Status is not valid");
  const homework = (await findForStudent(req, student)) ?? missing();
  const status = req.body.done ? "done" : "pending";
  const key = { org, homework: homework._id, student };
  // A checked row does not match the filter, so the upsert hits the unique index instead of undoing the teacher's work.
  const save = () => HomeworkStatus.updateOne({ ...key, status: { $ne: "checked" } }, { $set: { status } }, { upsert: true });
  await save().catch(async (err) => {
    if (!isDuplicate(err)) throw err;
    if (await HomeworkStatus.exists({ ...key, status: "checked" })) fail(409, "Your teacher has already checked this.");
    return save();
  });
  await logActivity(req, { action: "update", entity: "homework", entityId: homework._id, summary: `Marked "${homework.title}" as ${status === "done" ? "done" : "not done"}` });
  ok(res, (await homeworkItems(org, [homework], student))[0]);
});
