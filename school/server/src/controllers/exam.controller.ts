import type { FilterQuery, Types } from "mongoose";
import Enrolment from "../models/enrolment.model";
import Exam, { EXAM_KINDS, EXAM_STATUSES, type IExam } from "../models/exam.model";
import ExamPaper, { type IExamPaper } from "../models/examPaper.model";
import GradingScale from "../models/gradingScale.model";
import Mark from "../models/mark.model";
import ReportCard, { type IReportCard } from "../models/reportCard.model";
import Section from "../models/section.model";
import {
  addPapers, buildReportCards, CARD_ROW, examDetail, examRows, paperItems, publishedExams, reportCardItems, reportCardRows, upcomingPapers, type LeanCard, type LeanExam, type LeanPaper,
} from "../services/exams.service";
import { alertFamilies } from "../services/families.service";
import { isDuplicate } from "../services/institution.service";
import { chosenYear, ownedId, ownedIds } from "../services/owned.service";
import { studentRefs } from "../services/refs.service";
import { assertStudentInScope, familyStudent, getScope, hasId } from "../services/scope.service";
import { amount, clock, required, rowsOf, whole } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, text } from "../utils/http";
import { logActivity } from "../utils/log";

type Id = Types.ObjectId;

const NAME_TAKEN = "An exam with this name already exists this year.";
const nameTaken = (err: unknown) => (isDuplicate(err) ? fail(409, NAME_TAKEN) : Promise.reject(err));

async function findExam(org: Id, id: unknown): Promise<LeanExam> {
  return (await Exam.findOne({ _id: objectId(id, "Exam"), org }).lean<LeanExam>()) ?? fail(404, "Not found.");
}

// GET /exams
export const listExams = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await getScope(req);
  const filter: FilterQuery<IExam> = { org, year: (await chosenYear(org, req.query.year))._id };
  if (req.query.status) filter.status = oneOf(req.query.status, EXAM_STATUSES, "Status");
  let sections: Id[] | undefined;
  if (scope.kind === "TEACHER") sections = scope.mySections;
  if (scope.kind === "FAMILY") {
    sections = await Enrolment.distinct("section", { org, student: { $in: scope.students } });
    if (filter.status === "draft") return ok(res, []);
    filter.status ??= { $ne: "draft" };
  }
  if (sections) filter.sections = { $in: sections };
  const exams = await Exam.find(filter).sort({ startDate: -1, _id: -1 }).lean<LeanExam[]>();
  ok(res, await examRows(org, exams, sections));
});

// GET /exams/:id
export const getExam = handle(async (req, res) => {
  const [scope, exam] = await Promise.all([getScope(req), findExam(req.orgId, req.params.id)]);
  if (scope.kind === "FAMILY") fail(404, "Not found.");
  const mine = scope.kind === "TEACHER" ? exam.sections.filter((s) => hasId(scope.mySections, s)) : undefined;
  if (mine && !mine.length) fail(404, "Not found.");
  ok(res, await examDetail(req.orgId, exam, mine));
});

async function readComponents(org: Id, value: unknown, ownWeight: unknown, self?: Id) {
  const rows = rowsOf(value ?? [], "Earlier exams", 6).map((r) => ({ exam: objectId(r.exam, "Exam"), weight: amount(r.weight, "Weight", { min: 1, max: 100 }) }));
  if (self && rows.some((r) => r.exam.equals(self))) fail(400, "An exam cannot be part of its own result.");
  if (new Set(rows.map((r) => String(r.exam))).size !== rows.length) fail(400, "Each earlier exam can be added once.");
  const own = amount(ownWeight, "Weight of this exam", { min: 0, max: 100, fallback: 100 });
  if (Math.abs(own + rows.reduce((sum, r) => sum + r.weight, 0) - 100) > 1e-9) fail(400, "Weights must add up to 100.");
  await ownedIds(Exam, org, rows.map((r) => r.exam), "exam", { min: 0 });
  return { components: rows, ownWeight: own };
}

async function readSections(org: Id, year: Id, value: unknown) {
  const sections = await ownedIds(Section, org, value, "section");
  if ((await Section.countDocuments({ org, year, _id: { $in: sections } })) !== sections.length) fail(400, "Choose sections of the same academic year as the exam.");
  return sections;
}

function readDates(start: unknown, end: unknown) {
  const startDate = calendarDay(start, "Start date");
  const endDate = calendarDay(end, "End date");
  if (endDate < startDate) fail(400, "The exam cannot end before it starts.");
  return { startDate, endDate };
}

const maxima = (body: Record<string, unknown>) => ({ theory: whole(body.defaultMaxTheory, "Theory marks", { min: 1, fallback: 80 }), internal: whole(body.defaultMaxInternal, "Internal marks", { fallback: 20 }) });

// POST /exams
export const createExam = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const name = required(body.name, "Name", 80);
  const kind = oneOf(body.kind, EXAM_KINDS, "Exam type");
  const dates = readDates(body.startDate, body.endDate);
  const max = maxima(body);
  const year = await chosenYear(org, body.year);
  const [sections, scale, weights] = await Promise.all([readSections(org, year._id, body.sections), ownedId(GradingScale, org, body.scale, "Grading scale"), readComponents(org, body.components, body.ownWeight)]);
  const exam = (await Exam.create({ org, year: year._id, name, kind, ...dates, sections, scale, ...weights, passSeparately: body.passSeparately === true }).catch(nameTaken)).toObject() as LeanExam;
  await addPapers(org, exam, max.theory, max.internal);
  const item = await examDetail(org, exam);
  await logActivity(req, { action: "create", entity: "exam", entityId: exam._id, summary: `Added the exam ${name} with ${item.papers} papers` });
  ok(res, item, 201);
});

// PATCH /exams/:id
export const updateExam = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const exam = await findExam(org, req.params.id);
  const changes: Partial<IExam> = {};
  if ("name" in body) changes.name = required(body.name, "Name", 80);
  if ("kind" in body) changes.kind = oneOf(body.kind, EXAM_KINDS, "Exam type");
  if ("startDate" in body || "endDate" in body) Object.assign(changes, readDates(body.startDate ?? exam.startDate, body.endDate ?? exam.endDate));
  if ("scale" in body) changes.scale = await ownedId(GradingScale, org, body.scale, "Grading scale");
  if ("passSeparately" in body) changes.passSeparately = body.passSeparately === true;
  if ("components" in body || "ownWeight" in body) Object.assign(changes, await readComponents(org, body.components ?? exam.components, body.ownWeight ?? exam.ownWeight, exam._id));
  if ("sections" in body) changes.sections = await readSections(org, exam.year, body.sections);

  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const changed = (key: keyof IExam) => key in changes && !same(changes[key], exam[key]);
  const sectionsChanged = "sections" in changes && !same(changes.sections!.map(String).sort(), exam.sections.map(String).sort());
  const fixed = sectionsChanged || changed("ownWeight") || ("components" in changes && !same(changes.components!.map((c) => [c.exam, c.weight]), exam.components.map((c) => [c.exam, c.weight])));
  if (fixed && exam.status !== "draft") fail(409, "Sections and weights cannot change after marks entry has opened.");
  if (exam.status === "published" && (changed("scale") || changed("passSeparately") || changed("kind"))) fail(409, "Reopen marks entry before changing how this exam is graded.");

  const updated = await Exam.findOneAndUpdate({ _id: exam._id, org, status: exam.status }, { $set: changes }, { new: true, runValidators: true }).lean<LeanExam>().catch(nameTaken);
  if (!updated) return fail(409, "Someone else changed this exam. Reload and try again.");
  if (sectionsChanged) {
    const dropped = await ExamPaper.find({ org, exam: exam._id, section: { $nin: updated.sections } }, "_id").lean();
    await Mark.deleteMany({ org, paper: { $in: dropped.map((p) => p._id) } });
    await ExamPaper.deleteMany({ org, _id: { $in: dropped.map((p) => p._id) } });
    const max = maxima(body);
    await addPapers(org, updated, max.theory, max.internal);
  }
  await logActivity(req, { action: "update", entity: "exam", entityId: exam._id, summary: `Changed the exam ${updated.name}`, before: exam, after: updated });
  ok(res, await examDetail(org, updated));
});

export const deleteExam = handle(async (req, res) => {
  const org = req.orgId;
  const exam = await findExam(org, req.params.id);
  if (exam.status !== "draft") fail(409, "Only a draft exam can be deleted.");
  if (await Exam.exists({ org, "components.exam": exam._id })) fail(409, "This is in use and cannot be deleted.");
  const { deletedCount } = await Exam.deleteOne({ _id: exam._id, org, status: "draft" });
  if (!deletedCount) fail(409, "Only a draft exam can be deleted.");
  const papers = await ExamPaper.distinct("_id", { org, exam: exam._id });
  await Promise.all([Mark.deleteMany({ org, paper: { $in: papers } }), ExamPaper.deleteMany({ org, exam: exam._id }), ReportCard.deleteMany({ org, exam: exam._id })]);
  await logActivity(req, { action: "delete", entity: "exam", entityId: exam._id, summary: `Deleted the exam ${exam.name}`, before: exam });
  ok(res, { ok: true });
});

// POST /exams/:id/papers
export const addMissingPapers = handle(async (req, res) => {
  const org = req.orgId;
  const exam = await findExam(org, req.params.id);
  if (exam.status === "published") fail(409, "Reopen marks entry before adding papers.");
  const usual = await ExamPaper.findOne({ org, exam: exam._id }, "maxTheory maxInternal").lean();
  const added = await addPapers(org, exam, usual?.maxTheory ?? 80, usual?.maxInternal ?? 20);
  if (added) await logActivity(req, { action: "update", entity: "exam", entityId: exam._id, summary: `Added ${added} papers to ${exam.name}` });
  ok(res, await examDetail(org, exam));
});

// PATCH /exams/:id/papers/:paperId
export const updatePaper = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const exam = await findExam(org, req.params.id);
  const paper = await ExamPaper.findOne({ _id: objectId(req.params.paperId, "Paper"), org, exam: exam._id }).lean<LeanPaper>();
  if (!paper) return fail(404, "Not found.");
  const changes: Partial<IExamPaper> = {};
  if ("date" in body) changes.date = body.date ? calendarDay(body.date) : null;
  if ("startTime" in body) changes.startTime = body.startTime ? clock(body.startTime, "Start time") : "";
  if ("endTime" in body) changes.endTime = body.endTime ? clock(body.endTime, "End time") : "";
  const [start, end] = [changes.startTime ?? paper.startTime, changes.endTime ?? paper.endTime];
  if (start && end && end <= start) fail(400, "The paper cannot end before it starts.");
  if ("room" in body) changes.room = text(body.room, 40);
  if ("maxTheory" in body) changes.maxTheory = whole(body.maxTheory, "Theory marks", { min: 1 });
  if ("maxInternal" in body) changes.maxInternal = whole(body.maxInternal, "Internal marks");
  const maximaChanged = (changes.maxTheory ?? paper.maxTheory) !== paper.maxTheory || (changes.maxInternal ?? paper.maxInternal) !== paper.maxInternal;
  if (maximaChanged) {
    if (exam.status === "published" || paper.status === "submitted") fail(409, "Reopen this paper before changing its maximum marks.");
    const over = await Mark.exists({ org, paper: paper._id, $or: [{ theory: { $gt: changes.maxTheory ?? paper.maxTheory } }, { internal: { $gt: changes.maxInternal ?? paper.maxInternal } }] });
    if (over) fail(409, "Marks above this maximum have already been entered.");
  }
  if ("status" in body) {
    if (body.status !== "open") fail(400, "A paper can only be reopened here.");
    if (exam.status === "published") fail(409, "Reopen marks entry for the exam first.");
    changes.status = "open";
  }
  const updated = (await ExamPaper.findOneAndUpdate({ _id: paper._id, org }, { $set: changes }, { new: true }).lean<LeanPaper>())!;
  const [item] = await paperItems(org, [updated]);
  const reopened = changes.status === "open" && paper.status === "submitted";
  await logActivity(req, { action: "update", entity: "examPaper", entityId: paper._id, summary: `${reopened ? "Reopened" : "Changed"} the ${item.subject.name} paper of ${item.section.label} in ${exam.name}`, before: paper, after: updated });
  ok(res, item);
});

// POST /exams/:id/status
export const setStatus = handle(async (req, res) => {
  const org = req.orgId;
  const exam = await findExam(org, req.params.id);
  const status = oneOf(req.body.status, EXAM_STATUSES, "Status");
  const move = async (from: IExam["status"], changes: Partial<IExam>) => Exam.findOneAndUpdate({ _id: exam._id, org, status: from }, changes, { new: true }).lean<LeanExam>();

  if (status === "published") {
    if (exam.status === "draft") fail(409, "Open marks entry first.");
    const open = await ExamPaper.find({ org, exam: exam._id, status: "open" }).lean<LeanPaper[]>();
    if (open.length) {
      const items = await paperItems(org, open);
      const named = items.slice(0, 8).map((p) => `${p.subject.name} ${p.section.label}`).join(", ");
      fail(409, `Marks are still open for: ${named}${items.length > 8 ? ` and ${items.length - 8} more` : ""}.`);
    }
    const students = await buildReportCards(org, exam);
    if (await ExamPaper.exists({ org, exam: exam._id, status: "open" })) fail(409, "A paper was reopened while publishing. Try again when its marks are in.");
    // Only the call that makes the change tells the families. Messages go out the first time only.
    const published = await move("marks_open", { status: "published", publishedAt: new Date() });
    if (published) {
      const refs = await studentRefs(org, students);
      alertFamilies(
        org,
        students.map((student) => ({
          student,
          title: exam.publishedAt ? "Result updated" : "Result published",
          body: `The ${exam.name} result of ${refs.get(String(student))?.name ?? "your child"} is ready.`,
          page: "results" as const,
          template: exam.publishedAt ? undefined : "result_published",
        })),
      );
      await logActivity(req, { action: "update", entity: "exam", entityId: exam._id, summary: `Published ${exam.name} for ${students.length} students`, before: { status: "marks_open" }, after: { status } });
    }
  } else if (status === "marks_open") {
    const opened = exam.status === "marks_open" ? null : await move(exam.status, { status });
    if (opened)
      await logActivity(req, {
        action: "update",
        entity: "exam",
        entityId: exam._id,
        summary: exam.status === "published" ? `Took back the results of ${exam.name} and reopened marks entry` : `Opened marks entry for ${exam.name}`,
        before: { status: exam.status },
        after: { status },
      });
  } else if (exam.status !== "draft") fail(409, "An exam cannot go back to draft.");
  ok(res, await examDetail(org, await findExam(org, exam._id)));
});

// GET /papers/upcoming
export const upcoming = handle(async (req, res) => ok(res, await upcomingPapers(req.orgId, await familyStudent(req, req.query.student))));

// ── Report cards ────────────────────────────────────────

/** Published cards this login may open. */
async function cardFilter(org: Id): Promise<FilterQuery<IReportCard>> {
  return { org, exam: { $in: await publishedExams(org) }, publishedAt: { $ne: null } };
}

export const listCards = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const [scope, filter] = await Promise.all([getScope(req), cardFilter(org)]);
  const { exam, section, student } = req.query;
  if (exam) filter.$and = [{ exam: objectId(exam, "Exam") }];
  if (section) filter.section = objectId(section, "Section");
  if (scope.kind === "FAMILY") filter.student = await familyStudent(req, student);
  else if (student) filter.student = await assertStudentInScope(req, student);
  else if (scope.kind === "TEACHER") {
    if (section && !hasId(scope.mySections, section)) fail(404, "Not found.");
    if (!section) filter.section = { $in: scope.mySections };
  }
  const [rows, total] = await Promise.all([ReportCard.find(filter, CARD_ROW).sort({ publishedAt: -1, section: 1, rollNo: 1, _id: 1 }).skip(skip).limit(limit).lean(), ReportCard.countDocuments(filter)]);
  list(res, await reportCardRows(org, rows), total, req);
});

export const getCard = handle(async (req, res) => {
  const org = req.orgId;
  const card = await ReportCard.findOne({ ...(await cardFilter(org)), _id: objectId(req.params.id) }).lean<LeanCard>();
  if (!card) return fail(404, "Not found.");
  await assertStudentInScope(req, card.student);
  ok(res, (await reportCardItems(org, [card]))[0]);
});

// GET /report-cards/print
export const printCards = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await getScope(req);
  const exam = objectId(req.query.exam, "Exam");
  const section = objectId(req.query.section, "Section");
  if (scope.kind === "FAMILY" || (scope.kind === "TEACHER" && !hasId(scope.classSections, section))) fail(404, "Not found.");
  const cards = await ReportCard.find({ $and: [await cardFilter(org), { exam }], section }).sort({ rollNo: 1, _id: 1 }).lean<LeanCard[]>();
  ok(res, await reportCardItems(org, cards));
});
