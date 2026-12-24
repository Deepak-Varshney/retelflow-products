import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import { can } from "../middleware/auth";
import Exam, { type IExam } from "../models/exam.model";
import ExamPaper, { PAPER_STATUSES, type IExamPaper } from "../models/examPaper.model";
import Mark, { MARK_STATES, type IMark } from "../models/mark.model";
import ReportCard, { SKILL_LEVELS } from "../models/reportCard.model";
import Section from "../models/section.model";
import Subject from "../models/subject.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import { takes } from "../services/academics.service";
import { isEntered, paperItems, teacherPapers, type LeanPaper } from "../services/exams.service";
import { getInstitution } from "../services/institution.service";
import { roster, sectionRefs, studentRefs } from "../services/refs.service";
import { getScope, hasId } from "../services/scope.service";
import { rowsOf } from "../utils/fields";
import { fail, handle, objectId, ok, oneOf, text } from "../utils/http";
import { logActivity } from "../utils/log";

type Id = Types.ObjectId;

// GET /marks/papers
export const listPapers = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await getScope(req);
  if (scope.kind === "FAMILY") return ok(res, []);
  const examFilter: FilterQuery<IExam> = { org };
  if (req.query.exam) examFilter._id = objectId(req.query.exam, "Exam");
  else examFilter.status = "marks_open";
  if (scope.kind === "TEACHER") examFilter.status = { $ne: "draft", ...(!req.query.exam && { $eq: "marks_open" as const }) };
  const status = req.query.status ? oneOf(req.query.status, PAPER_STATUSES, "Status") : undefined;
  const exams = (await Exam.distinct("_id", examFilter)) as unknown as Id[];
  const papers = scope.kind === "TEACHER" ? await teacherPapers(org, scope.staff._id, exams, status) : await ExamPaper.find({ org, exam: { $in: exams }, ...(status && { status }) }).lean<LeanPaper[]>();
  const items = await paperItems(org, papers);
  ok(res, items.sort((a, b) => a.section.label.localeCompare(b.section.label, "en", { numeric: true }) || a.subject.name.localeCompare(b.subject.name)));
});

/** The paper, if this login may work on it: organisation-wide logins, or the teacher assigned to that subject and section. */
async function reachablePaper(req: Request): Promise<LeanPaper> {
  const org = req.orgId;
  const scope = await getScope(req);
  const paper = await ExamPaper.findOne({ _id: objectId(req.params.id, "Paper"), org }).lean<LeanPaper>();
  const allowed =
    paper && (scope.kind === "ORG" || (scope.kind === "TEACHER" && (await TeachingAssignment.exists({ org, section: paper.section, subject: paper.subject, teacher: scope.staff._id }))));
  return allowed ? paper : fail(404, "Not found.");
}

async function paperStudents(org: Id, paper: LeanPaper) {
  const [subject, enrolments] = await Promise.all([Subject.findOne({ _id: paper.subject, org }, "elective").lean(), roster(org, [paper.section])]);
  const taking = enrolments.filter((e) => takes(e, subject));
  const refs = await studentRefs(org, taking.map((e) => e.student));
  return taking.map((e) => ({ _id: e.student, name: refs.get(String(e.student))?.name ?? "", rollNo: e.rollNo ?? null }));
}

async function markSheet(req: Request, paper: LeanPaper, students: Awaited<ReturnType<typeof paperStudents>>) {
  const org = req.orgId;
  const [[item], marks] = await Promise.all([paperItems(org, [paper]), Mark.find({ org, paper: paper._id }, "student state theory internal").lean()]);
  const byStudent = new Map(marks.map((m) => [String(m.student), m]));
  return {
    paper: item,
    canEdit: item.examStatus === "marks_open" && paper.status === "open" && can(req.user, "marks", "update"),
    rows: students.map((student) => {
      const mark = byStudent.get(String(student._id));
      return { student, state: mark?.state ?? null, theory: mark?.theory ?? null, internal: mark?.internal ?? null };
    }),
  };
}

export const getSheet = handle(async (req, res) => {
  const paper = await reachablePaper(req);
  ok(res, await markSheet(req, paper, await paperStudents(req.orgId, paper)));
});

function readMark(value: unknown, max: number, name: string): number | null {
  if (value === null || value === undefined || value === "") return null;
  const mark = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(mark) || mark < 0 || !Number.isInteger(mark * 2)) return fail(400, `Marks for ${name} must be 0 or more, in steps of 0.5.`);
  return mark > max ? fail(400, `Marks for ${name} are above the maximum of ${max}.`) : mark;
}

// PUT /marks/papers/:id
export const saveSheet = handle(async (req, res) => {
  const org = req.orgId;
  const paper = await reachablePaper(req);
  const exam = await Exam.findOne({ _id: paper.exam, org }, "name status").lean();
  if (exam?.status !== "marks_open") return fail(409, "Marks entry is not open for this exam.");
  if (paper.status !== "open") fail(409, "This paper has been submitted. Ask the office to reopen it.");
  const students = await paperStudents(org, paper);
  const nameOf = new Map(students.map((s) => [String(s._id), s.name]));

  const rows = rowsOf(req.body.rows ?? [], "Marks", 300).map((r) => {
    const student = objectId(r.student, "Student");
    const name = nameOf.get(String(student)) ?? fail(400, "One of these students does not take this paper.");
    const state = r.state ? oneOf(r.state, MARK_STATES, "Mark") : null;
    const theory = state === "scored" ? readMark(r.theory, paper.maxTheory, name) : null;
    const internal = state === "scored" && paper.maxInternal ? readMark(r.internal, paper.maxInternal, name) : null;
    // Clearing both boxes takes the mark back to "not entered".
    return { student, name, state: state === "scored" && theory === null && internal === null ? null : state, theory, internal };
  });

  const before = new Map((await Mark.find({ org, paper: paper._id, student: { $in: rows.map((r) => r.student) } }).lean()).map((m) => [String(m.student), m]));
  const short = (m?: Pick<IMark, "theory" | "internal"> & { state: IMark["state"] | null }) => (m?.state ? { state: m.state, theory: m.theory, internal: m.internal } : null);
  const changed = rows.filter((r) => JSON.stringify(short(r)) !== JSON.stringify(short(before.get(String(r.student)))));
  if (changed.length) {
    // Ask again just before writing: the paper may have been submitted since this request began.
    if (!(await ExamPaper.exists({ _id: paper._id, org, status: "open" }))) fail(409, "This paper has been submitted. Ask the office to reopen it.");
    await Mark.bulkWrite(
      changed.map(({ student, state, theory, internal }) => {
        const filter = { org, paper: paper._id, student };
        return state ? { updateOne: { filter, update: { $set: { state, theory, internal, enteredBy: req.user._id } }, upsert: true } } : { deleteOne: { filter } };
      }),
      { ordered: false },
    );
    await logActivity(req, {
      action: "update",
      entity: "marks",
      entityId: paper._id,
      summary: `Entered marks for ${changed.length} ${changed.length === 1 ? "student" : "students"} in ${exam.name}`,
      before: changed.map((r) => ({ student: r.name, mark: short(before.get(String(r.student))) })),
      after: changed.map((r) => ({ student: r.name, mark: short(r) })),
    });
  }

  if (req.body.submit === true) {
    const marks = await Mark.find({ org, paper: paper._id }, "student state theory internal").lean();
    const entered = new Set(marks.filter((m) => isEntered(m, paper.maxInternal)).map((m) => String(m.student)));
    const missing = students.filter((s) => !entered.has(String(s._id))).length;
    if (missing) fail(409, `${missing} ${missing === 1 ? "student has" : "students have"} no marks yet.`);
    const { modifiedCount } = await ExamPaper.updateOne({ _id: paper._id, org, status: "open" }, { status: "submitted" });
    if (modifiedCount) await logActivity(req, { action: "update", entity: "examPaper", entityId: paper._id, summary: `Submitted the marks of a paper in ${exam.name}`, before: { status: "open" }, after: { status: "submitted" } });
  }
  const latest = (await ExamPaper.findOne({ _id: paper._id, org }).lean<IExamPaper & { _id: Id }>())!;
  ok(res, await markSheet(req, latest, students));
});

// ── Remarks and skills ──────────────────────────────────

async function remarkTarget(req: Request, examId: unknown, sectionId: unknown) {
  const org = req.orgId;
  const scope = await getScope(req);
  const section = objectId(sectionId, "Section");
  if (scope.kind === "FAMILY" || (scope.kind === "TEACHER" && !hasId(scope.classSections, section))) fail(404, "Not found.");
  const [exam, exists] = await Promise.all([Exam.findOne({ _id: objectId(examId, "Exam"), org, sections: section }, "name status").lean(), Section.exists({ _id: section, org })]);
  return exam && exists ? { exam, section } : fail(404, "Not found.");
}

async function remarkSheet(req: Request, exam: { _id: Id; name: string; status: IExam["status"] }, section: Id) {
  const org = req.orgId;
  const [institution, labels, enrolments, cards] = await Promise.all([
    getInstitution(org),
    sectionRefs(org, [section]),
    roster(org, [section]),
    ReportCard.find({ org, exam: exam._id, section }, "student remark skills").lean(),
  ]);
  const refs = await studentRefs(org, enrolments.map((e) => e.student));
  const byStudent = new Map(cards.map((c) => [String(c.student), c]));
  return {
    exam: { _id: exam._id, name: exam.name },
    section: labels.get(String(section))!,
    canEdit: exam.status === "marks_open" && can(req.user, "marks", "update"),
    rows: enrolments.map((e) => {
      const card = byStudent.get(String(e.student));
      const levels = new Map(card?.skills.map((s) => [s.name, s.level]));
      return {
        student: { _id: e.student, name: refs.get(String(e.student))?.name ?? "", rollNo: e.rollNo ?? null },
        remark: card?.remark ?? "",
        skills: institution.skills.map((name) => ({ name, level: levels.get(name) ?? null })),
      };
    }),
  };
}

export const getRemarks = handle(async (req, res) => {
  const { exam, section } = await remarkTarget(req, req.query.exam, req.query.section);
  ok(res, await remarkSheet(req, exam, section));
});

export const saveRemarks = handle(async (req, res) => {
  const org = req.orgId;
  const { exam, section } = await remarkTarget(req, req.body.exam, req.body.section);
  if (exam.status !== "marks_open") fail(409, "Remarks can be changed only while marks entry is open.");
  const [institution, enrolments] = await Promise.all([getInstitution(org), roster(org, [section])]);
  const inClass = enrolments.map((e) => e.student);
  const rows = rowsOf(req.body.rows, "Remarks", 300).map((r) => {
    const student = objectId(r.student, "Student");
    if (!hasId(inClass, student)) fail(400, "One of these students is not in this section.");
    const given = r.skills === undefined ? null : rowsOf(r.skills, "Skills", 20);
    const skills = given && institution.skills.map((name) => {
      const level = given.find((s) => s.name === name)?.level;
      return { name, level: level ? oneOf(level, SKILL_LEVELS, "Skill level") : null };
    });
    return { student, changes: { section, ...("remark" in r && { remark: text(r.remark, 600) }), ...(skills && { skills }) } };
  });
  if (rows.length) {
    await ReportCard.bulkWrite(rows.map(({ student, changes }) => ({ updateOne: { filter: { org, exam: exam._id, student }, update: { $set: changes }, upsert: true } })), { ordered: false });
    await logActivity(req, { action: "update", entity: "reportCard", entityId: exam._id, summary: `Wrote remarks for ${rows.length} ${rows.length === 1 ? "student" : "students"} in ${exam.name}` });
  }
  ok(res, await remarkSheet(req, exam, section));
});
