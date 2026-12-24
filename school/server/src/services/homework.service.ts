import type { Types } from "mongoose";
import Enrolment from "../models/enrolment.model";
import type { IHomework } from "../models/homework.model";
import HomeworkStatus, { type IHomeworkStatus } from "../models/homeworkStatus.model";
import Student from "../models/student.model";
import Subject from "../models/subject.model";
import { rosters, takes } from "./academics.service";
import { sectionRefs, staffRefs, uniq } from "./refs.service";

type Id = Types.ObjectId;
export type LeanHomework = IHomework & { _id: Id };

/** Homework rows. With a student, each row also carries that student's own status. */
export async function homeworkItems(org: Id, docs: LeanHomework[], student?: Id) {
  if (!docs.length) return [];
  const ids = docs.map((d) => d._id);
  const sectionIds = uniq(docs.map((d) => d.section));
  const [sections, teachers, subjects, classes, tallies, mine] = await Promise.all([
    sectionRefs(org, sectionIds),
    staffRefs(org, docs.map((d) => d.teacher)),
    Subject.find({ org, _id: { $in: uniq(docs.map((d) => d.subject)) } }, "name elective").lean(),
    rosters(org, sectionIds),
    HomeworkStatus.aggregate<{ _id: { homework: Id; status: IHomeworkStatus["status"] }; count: number }>([
      { $match: { org, homework: { $in: ids } } },
      { $group: { _id: { homework: "$homework", status: "$status" }, count: { $sum: 1 } } },
    ]),
    student ? HomeworkStatus.find({ org, homework: { $in: ids }, student }, "homework status remark").lean() : [],
  ]);
  const subjectOf = new Map(subjects.map((s) => [String(s._id), s]));
  const tally = new Map(tallies.map((t) => [`${t._id.homework}|${t._id.status}`, t.count]));
  const mineOf = new Map(mine.map((m) => [String(m.homework), m]));
  return docs.flatMap((d) => {
    const section = sections.get(String(d.section));
    const subject = subjectOf.get(String(d.subject));
    const teacher = teachers.get(String(d.teacher));
    if (!section || !subject || !teacher) return [];
    const count = (status: string) => tally.get(`${d._id}|${status}`) ?? 0;
    const own = mineOf.get(String(d._id));
    return [
      {
        _id: d._id,
        section,
        subject: { _id: subject._id, name: subject.name },
        teacher,
        title: d.title,
        details: d.details,
        link: d.link,
        assignedOn: d.assignedOn,
        dueOn: d.dueOn,
        counts: { done: count("done"), checked: count("checked"), incomplete: count("incomplete"), total: (classes.get(String(d.section)) ?? []).filter((r) => takes(r, subject)).length },
        ...(student ? { mine: { status: own?.status ?? ("pending" as const), remark: own?.remark ?? "" } } : {}),
      },
    ];
  });
}

/** The class list for one piece of homework, in roll number order. */
export async function homeworkStudents(org: Id, homework: Pick<LeanHomework, "section" | "subject">) {
  const [classes, subject] = await Promise.all([rosters(org, [homework.section]), Subject.findOne({ _id: homework.subject, org }, "elective").lean()]);
  return (classes.get(String(homework.section)) ?? []).filter((r) => takes(r, subject));
}

export async function homeworkDetail(org: Id, homework: LeanHomework) {
  const [[item], roster, statuses] = await Promise.all([homeworkItems(org, [homework]), homeworkStudents(org, homework), HomeworkStatus.find({ org, homework: homework._id }, "student status remark").lean()]);
  const names = new Map((await Student.find({ org, _id: { $in: roster.map((r) => r.student) } }, "name").lean()).map((s) => [String(s._id), s.name]));
  const statusOf = new Map(statuses.map((s) => [String(s.student), s]));
  return {
    ...item,
    students: roster.map((r) => {
      const row = statusOf.get(String(r.student));
      return { _id: r.student, name: names.get(String(r.student)) ?? "", rollNo: r.rollNo, status: row?.status ?? "pending", remark: row?.remark ?? "" };
    }),
  };
}

/** Which homework reaches a student: their section, minus electives they did not choose. */
export async function studentHomeworkFilter(org: Id, student: Id) {
  const enrolment = await Enrolment.findOne({ org, student, status: "active" }, "section electives").lean();
  if (!enrolment) return null;
  const others = await Subject.distinct("_id", { org, elective: true, _id: { $nin: enrolment.electives } });
  return { section: enrolment.section, subject: { $nin: others } };
}
