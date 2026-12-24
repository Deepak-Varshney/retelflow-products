import type { Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import Enrolment from "../models/enrolment.model";
import Exam, { type IExam } from "../models/exam.model";
import ExamPaper, { type IExamPaper } from "../models/examPaper.model";
import GradingScale from "../models/gradingScale.model";
import Level from "../models/level.model";
import Mark, { type IMark } from "../models/mark.model";
import ReportCard, { type IReportCard, type IReportLine } from "../models/reportCard.model";
import Section from "../models/section.model";
import Student from "../models/student.model";
import Subject from "../models/subject.model";
import TeachingAssignment from "../models/teachingAssignment.model";
import { fail } from "../utils/http";
import { today } from "../utils/time";
import { takes } from "./academics.service";
import { studentPercents } from "./attendance.service";
import { gradeCard, gradePointAverage, gradeSubject, round2 } from "./grading.service";
import { getInstitution } from "./institution.service";
import { primaryContacts } from "./people.service";
import { roster, sectionRefs, staffRefs, studentRefs, uniq } from "./refs.service";

type Id = Types.ObjectId;
export type LeanExam = IExam & { _id: Id };
export type LeanPaper = IExamPaper & { _id: Id };
export type LeanCard = IReportCard & { _id: Id };

export const isEntered = (m: Pick<IMark, "state" | "theory" | "internal">, maxInternal: number) => m.state !== "scored" || (m.theory !== null && (maxInternal === 0 || m.internal !== null));

/** One paper per section and examinable subject. Classes assessed by descriptors get none. Repeating it adds only what is missing. */
export async function addPapers(org: Id, exam: Pick<LeanExam, "_id" | "sections">, maxTheory: number, maxInternal: number): Promise<number> {
  const sections = await Section.find({ org, _id: { $in: exam.sections } }, "level").lean();
  const levels = await Level.find({ org, _id: { $in: uniq(sections.map((s) => s.level)) }, assessment: "marks" }, "_id").lean();
  const subjects = await Subject.find({ org, level: { $in: levels.map((l) => l._id) }, kind: { $ne: "activity" }, active: true }, "level").lean();
  const papers = sections.flatMap((s) => subjects.filter((x) => x.level.equals(s.level)).map((x) => ({ exam: exam._id, section: s._id, subject: x._id })));
  if (!papers.length) return 0;
  const { upsertedCount } = await ExamPaper.bulkWrite(
    papers.map((key) => ({ updateOne: { filter: { org, ...key }, update: { $setOnInsert: { maxTheory, maxInternal, date: null, startTime: "", endTime: "", room: "", status: "open" as const } }, upsert: true } })),
    { ordered: false },
  );
  return upsertedCount;
}

export async function paperItems(org: Id, papers: LeanPaper[]) {
  if (!papers.length) return [];
  const sectionIds = uniq(papers.map((p) => p.section));
  const [exams, sections, subjects, assignments, students, marks] = await Promise.all([
    Exam.find({ org, _id: { $in: uniq(papers.map((p) => p.exam)) } }, "name status").lean(),
    sectionRefs(org, sectionIds),
    Subject.find({ org, _id: { $in: uniq(papers.map((p) => p.subject)) } }, "name elective order").lean(),
    TeachingAssignment.find({ org, section: { $in: sectionIds } }, "section subject teacher").lean(),
    roster(org, sectionIds),
    Mark.aggregate<{ _id: Id; any: number; full: number }>([
      { $match: { org, paper: { $in: papers.map((p) => p._id) } } },
      {
        $group: {
          _id: "$paper",
          any: { $sum: { $cond: [{ $or: [{ $ne: ["$state", "scored"] }, { $ne: ["$theory", null] }] }, 1, 0] } },
          full: { $sum: { $cond: [{ $or: [{ $ne: ["$state", "scored"] }, { $and: [{ $ne: ["$theory", null] }, { $ne: ["$internal", null] }] }] }, 1, 0] } },
        },
      },
    ]),
  ]);
  const examById = new Map(exams.map((e) => [String(e._id), e]));
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  const teacherOf = new Map(assignments.map((a) => [`${a.section}:${a.subject}`, a.teacher]));
  const teachers = await staffRefs(org, teacherOf.values());
  const counts = new Map(marks.map((m) => [String(m._id), m]));
  return papers.flatMap((p) => {
    const exam = examById.get(String(p.exam));
    const section = sections.get(String(p.section));
    const subject = subjectById.get(String(p.subject));
    if (!exam || !section || !subject) return [];
    const total = students.filter((e) => e.section.equals(p.section) && takes(e, subject)).length;
    const count = counts.get(String(p._id));
    return [
      {
        _id: p._id,
        exam: { _id: exam._id, name: exam.name },
        section,
        subject: { _id: subject._id, name: subject.name },
        date: p.date,
        startTime: p.startTime,
        endTime: p.endTime,
        room: p.room,
        maxTheory: p.maxTheory,
        maxInternal: p.maxInternal,
        status: p.status,
        teacher: teachers.get(String(teacherOf.get(`${p.section}:${p.subject}`))) ?? null,
        entered: Math.min(total, (p.maxInternal ? count?.full : count?.any) ?? 0),
        total,
        examStatus: exam.status,
      },
    ];
  });
}

/** Exam rows. When `sections` is given, only those sections and their papers are counted. */
export async function examRows(org: Id, exams: LeanExam[], sections?: Id[]) {
  const seen = sections && new Set(sections.map(String));
  const visible = (e: LeanExam) => (seen ? e.sections.filter((s) => seen.has(String(s))) : e.sections);
  const [years, labels, papers] = await Promise.all([
    AcademicYear.find({ org, _id: { $in: uniq(exams.map((e) => e.year)) } }, "name").lean(),
    sectionRefs(org, exams.flatMap(visible)),
    ExamPaper.aggregate<{ _id: Id; papers: number; submitted: number }>([
      { $match: { org, exam: { $in: exams.map((e) => e._id) }, ...(sections && { section: { $in: sections } }) } },
      { $group: { _id: "$exam", papers: { $sum: 1 }, submitted: { $sum: { $cond: [{ $eq: ["$status", "submitted"] }, 1, 0] } } } },
    ]),
  ]);
  const yearById = new Map(years.map((y) => [String(y._id), y.name]));
  const counts = new Map(papers.map((p) => [String(p._id), p]));
  return exams.map((e) => ({
    _id: e._id,
    name: e.name,
    kind: e.kind,
    year: { _id: e.year, name: yearById.get(String(e.year)) ?? "" },
    startDate: e.startDate,
    endDate: e.endDate,
    status: e.status,
    sections: visible(e).flatMap((s) => labels.get(String(s)) ?? []),
    papers: counts.get(String(e._id))?.papers ?? 0,
    papersSubmitted: counts.get(String(e._id))?.submitted ?? 0,
    publishedAt: e.status === "published" ? e.publishedAt : null,
  }));
}

export async function examDetail(org: Id, exam: LeanExam, sections?: Id[]) {
  const [[row], scale, others, papers] = await Promise.all([
    examRows(org, [exam], sections),
    GradingScale.findOne({ _id: exam.scale, org }).lean(),
    Exam.find({ org, _id: { $in: exam.components.map((c) => c.exam) } }, "name").lean(),
    ExamPaper.find({ org, exam: exam._id, ...(sections && { section: { $in: sections } }) }).lean<LeanPaper[]>(),
  ]);
  const names = new Map(others.map((o) => [String(o._id), o.name]));
  const items = await paperItems(org, papers);
  items.sort((a, b) => a.section.label.localeCompare(b.section.label, "en", { numeric: true }) || (a.date ?? "9").localeCompare(b.date ?? "9") || a.startTime.localeCompare(b.startTime) || a.subject.name.localeCompare(b.subject.name));
  return {
    ...row,
    scale: scale && { _id: scale._id, name: scale.name, passPercent: scale.passPercent, bands: scale.bands, isDefault: scale.isDefault },
    passSeparately: exam.passSeparately,
    components: exam.components.map((c) => ({ exam: { _id: c.exam, name: names.get(String(c.exam)) ?? "" }, weight: c.weight })),
    ownWeight: exam.ownWeight,
    items,
  };
}

/** Papers this teacher holds, by their assignments. */
export async function teacherPapers(org: Id, teacher: Id, exams: Id[], status?: IExamPaper["status"]): Promise<LeanPaper[]> {
  const assigned = await TeachingAssignment.find({ org, teacher }, "section subject").lean();
  if (!assigned.length || !exams.length) return [];
  return ExamPaper.find({ org, exam: { $in: exams }, ...(status && { status }), $or: assigned.map(({ section, subject }) => ({ section, subject })) }).lean<LeanPaper[]>();
}

/** Date sheet still to come for one student. */
export async function upcomingPapers(org: Id, student: Id) {
  const enrolment = await Enrolment.findOne({ org, student, status: "active" }, "section electives").lean();
  if (!enrolment) return [];
  const exams = await Exam.find({ org, status: "marks_open", sections: enrolment.section }, "_id").lean();
  const papers = await ExamPaper.find({ org, exam: { $in: exams.map((e) => e._id) }, section: enrolment.section, date: { $gte: today() } }).sort({ date: 1, startTime: 1 }).lean<LeanPaper[]>();
  const subjects = await Subject.find({ org, _id: { $in: papers.map((p) => p.subject) } }, "elective").lean();
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  return paperItems(org, papers.filter((p) => takes(enrolment, subjectById.get(String(p.subject)))));
}

// ── Results ─────────────────────────────────────────────

/** Works out and stores the card of every student in the exam. Nothing shows to families until the exam itself is published. */
export async function buildReportCards(org: Id, exam: LeanExam): Promise<Id[]> {
  const [scale, institution, year, sections, papers, students] = await Promise.all([
    GradingScale.findOne({ _id: exam.scale, org }).lean(),
    getInstitution(org),
    AcademicYear.findOne({ _id: exam.year, org }).lean(),
    Section.find({ org, _id: { $in: exam.sections } }, "level classTeacher").lean(),
    ExamPaper.find({ org, exam: exam._id }).lean<LeanPaper[]>(),
    roster(org, exam.sections),
  ]);
  if (!scale || !year) return fail(409, "This exam has no grading scale or academic year.");
  const studentIds = uniq(students.map((s) => s.student));
  const college = institution.type === "college";
  const upTo = exam.endDate < today() ? exam.endDate : today();
  const semesters = college && exam.kind === "semester_end" ? await Exam.distinct("_id", { org, kind: "semester_end", status: "published", _id: { $ne: exam._id }, endDate: { $lte: exam.endDate } }) : [];

  const [levels, subjects, marks, others, componentCards, earlierCards, people, contacts, teachers, attendance] = await Promise.all([
    Level.find({ org, _id: { $in: uniq(sections.map((s) => s.level)) } }, "assessment").lean(),
    Subject.find({ org, _id: { $in: uniq(papers.map((p) => p.subject)) } }, "name kind credits order elective").lean(),
    Mark.find({ org, paper: { $in: papers.map((p) => p._id) } }, "paper student state theory internal").lean(),
    Exam.find({ org, _id: { $in: exam.components.map((c) => c.exam) } }, "name status").lean(),
    ReportCard.find({ org, exam: { $in: exam.components.map((c) => c.exam) }, student: { $in: studentIds }, publishedAt: { $ne: null } }, "exam student lines.subjectId lines.percent").lean(),
    ReportCard.find({ org, exam: { $in: semesters }, student: { $in: studentIds }, publishedAt: { $ne: null } }, "student lines.credits lines.point lines.state").lean(),
    Student.find({ org, _id: { $in: studentIds } }, "dob").lean(),
    primaryContacts(org, studentIds),
    staffRefs(org, sections.map((s) => s.classTeacher)),
    studentPercents(org, studentIds, year.startDate, upTo),
  ]);
  const waiting = others.filter((o) => o.status !== "published");
  if (waiting.length) fail(409, `Publish these first: ${waiting.map((o) => o.name).join(", ")}.`);

  const assessmentOf = new Map(levels.map((l) => [String(l._id), l.assessment]));
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  const order = (p: LeanPaper) => subjectById.get(String(p.subject))?.order ?? 0;
  const examName = new Map(others.map((o) => [String(o._id), o.name]));
  const markOf = new Map(marks.map((m) => [`${m.paper}:${m.student}`, m]));
  const componentPercent = new Map(componentCards.flatMap((c) => c.lines.map((l) => [`${c.exam}:${c.student}:${l.subjectId}`, l.percent] as const)));
  const earlierLines = new Map<string, IReportLine[]>();
  for (const card of earlierCards) earlierLines.set(String(card.student), [...(earlierLines.get(String(card.student)) ?? []), ...card.lines]);
  const dobOf = new Map(people.map((p) => [String(p._id), p.dob]));
  const publishedAt = new Date();

  const cards = sections.flatMap((section) => {
    const assessment = assessmentOf.get(String(section.level)) ?? "marks";
    const sectionPapers = papers.filter((p) => p.section.equals(section._id)).sort((a, b) => order(a) - order(b));
    return students
      .filter((s) => s.section.equals(section._id))
      .map((s) => {
        const graded = sectionPapers.flatMap((paper) => {
          const subject = subjectById.get(String(paper.subject));
          if (!subject || !takes(s, subject)) return [];
          // A student who joined after the marks were submitted has none, and is left out of the subject.
          const mark = markOf.get(`${paper._id}:${s.student}`) ?? { state: "exempt" as const, theory: null, internal: null };
          const input = {
            state: mark.state,
            theory: mark.theory,
            internal: mark.internal,
            maxTheory: paper.maxTheory,
            maxInternal: paper.maxInternal,
            components: exam.components.map((c) => ({ exam: examName.get(String(c.exam)) ?? "", weight: c.weight, percent: componentPercent.get(`${c.exam}:${s.student}:${paper.subject}`) ?? null })),
            ownWeight: exam.ownWeight,
            passSeparately: exam.passSeparately,
          };
          return [{ subject, ...input, ...gradeSubject(input, scale) }];
        });
        const card = gradeCard(graded, scale);
        const lines: IReportLine[] = graded.map((g) => ({
          subjectId: g.subject._id,
          subject: g.subject.name,
          kind: g.subject.kind,
          credits: g.subject.credits,
          state: g.state,
          theory: g.theory,
          internal: g.internal,
          maxTheory: g.maxTheory,
          maxInternal: g.maxInternal,
          components: g.components,
          percent: g.percent === null ? null : round2(g.percent),
          grade: g.grade,
          point: g.point,
          passed: g.passed,
        }));
        const sgpa = college ? gradePointAverage(lines) : null;
        const cgpa = college && exam.kind === "semester_end" ? gradePointAverage([...(earlierLines.get(String(s.student)) ?? []), ...lines]) : null;
        const key = String(s.student);
        return {
          student: s.student,
          section: section._id,
          year: year.name,
          rollNo: s.rollNo ?? null,
          guardianName: contacts.get(key)?.name ?? "",
          dob: dobOf.get(key) ?? "",
          assessment,
          lines,
          obtained: card.obtained,
          max: card.max,
          percent: card.percent === null ? null : round2(card.percent),
          grade: card.grade,
          sgpa: sgpa === null ? null : round2(sgpa),
          cgpa: cgpa === null ? null : round2(cgpa),
          result: assessment === "descriptors" ? ("not_applicable" as const) : card.result,
          attendancePercent: attendance.get(key) ?? null,
          classTeacher: teachers.get(String(section.classTeacher))?.name ?? "",
          publishedAt,
        };
      });
  });
  if (cards.length)
    await ReportCard.bulkWrite(
      cards.map(({ student, ...card }) => ({ updateOne: { filter: { org, exam: exam._id, student }, update: { $set: card, $setOnInsert: { remark: "", skills: [] } }, upsert: true } })),
      { ordered: false },
    );
  return cards.map((c) => c.student);
}

/** Student as they were in the exam: the card's own section and roll number, not today's. */
async function cardStudents(org: Id, cards: Pick<LeanCard, "student" | "section" | "rollNo">[]) {
  const [students, sections] = await Promise.all([studentRefs(org, cards.map((c) => c.student)), sectionRefs(org, cards.map((c) => c.section))]);
  return (c: Pick<LeanCard, "student" | "section" | "rollNo">) => {
    const student = students.get(String(c.student));
    return { _id: c.student, name: student?.name ?? "", admissionNo: student?.admissionNo ?? "", rollNo: c.rollNo, section: sections.get(String(c.section)) ?? null };
  };
}

const examNames = async (org: Id, cards: Pick<LeanCard, "exam">[]) => {
  const exams = await Exam.find({ org, _id: { $in: uniq(cards.map((c) => c.exam)) } }, "name").lean();
  const names = new Map(exams.map((e) => [String(e._id), e.name]));
  return (id: Id) => ({ _id: id, name: names.get(String(id)) ?? "" });
};

export const CARD_ROW = "exam student section rollNo percent grade sgpa result publishedAt";

export async function reportCardRows(org: Id, cards: Pick<LeanCard, "_id" | "exam" | "student" | "section" | "rollNo" | "percent" | "grade" | "sgpa" | "result" | "publishedAt">[]) {
  const [studentOf, exam] = await Promise.all([cardStudents(org, cards), examNames(org, cards)]);
  return cards.map((c) => ({ _id: c._id, exam: exam(c.exam), student: studentOf(c), percent: c.percent, grade: c.grade, sgpa: c.sgpa, result: c.result, publishedAt: c.publishedAt }));
}

export async function reportCardItems(org: Id, cards: LeanCard[]) {
  const [studentOf, exam, institution] = await Promise.all([cardStudents(org, cards), examNames(org, cards), getInstitution(org)]);
  return cards.map((c) => ({
    _id: c._id,
    exam: exam(c.exam),
    year: c.year,
    student: studentOf(c),
    guardianName: c.guardianName,
    dob: c.dob,
    assessment: c.assessment,
    lines: c.lines.map(({ subjectId: _hidden, ...line }) => line),
    obtained: c.obtained,
    max: c.max,
    percent: c.percent,
    grade: c.grade,
    sgpa: c.sgpa,
    cgpa: c.cgpa,
    result: c.result,
    attendancePercent: c.attendancePercent,
    skills: c.skills.length ? c.skills.map(({ name, level }) => ({ name, level })) : c.assessment === "descriptors" ? institution.skills.map((name) => ({ name, level: null })) : [],
    remark: c.remark,
    classTeacher: c.classTeacher,
    publishedAt: c.publishedAt,
  }));
}

export const publishedExams = (org: Id): Promise<Id[]> => Exam.distinct("_id", { org, status: "published" }) as unknown as Promise<Id[]>;

/** Latest published result of each student. */
export async function latestCards(org: Id, students: Id[]) {
  const cards = await ReportCard.find({ org, student: { $in: students }, exam: { $in: await publishedExams(org) }, publishedAt: { $ne: null } }, CARD_ROW).sort({ publishedAt: 1, _id: 1 }).lean();
  return new Map(cards.map((c) => [String(c.student), c]));
}
