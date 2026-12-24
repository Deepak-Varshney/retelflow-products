import type { Types } from "mongoose";
import Book from "../models/book.model";
import type { IBookIssue } from "../models/bookIssue.model";
import Staff from "../models/staff.model";
import { daysBetween, today } from "../utils/time";
import { getInstitution } from "./institution.service";
import { studentRefs, uniq } from "./refs.service";

type Id = Types.ObjectId;
export type LeanIssue = IBookIssue & { _id: Id };

export const daysLate = (issue: Pick<IBookIssue, "dueOn" | "returnedOn">, day = today()) => Math.max(0, daysBetween(issue.dueOn, issue.returnedOn ?? day));

export async function issueItems(org: Id, issues: LeanIssue[]) {
  if (!issues.length) return [];
  const [institution, books, students, staff] = await Promise.all([
    getInstitution(org),
    Book.find({ org, _id: { $in: uniq(issues.map((i) => i.book)) } }, "title author").lean(),
    studentRefs(org, issues.map((i) => i.student)),
    Staff.find({ org, _id: { $in: uniq(issues.map((i) => i.staff)) } }, "name designation").lean(),
  ]);
  const bookById = new Map(books.map((b) => [String(b._id), b]));
  const staffById = new Map(staff.map((s) => [String(s._id), s]));
  return issues.map((i) => {
    const book = bookById.get(String(i.book));
    const student = students.get(String(i.student));
    const member = staffById.get(String(i.staff));
    const late = daysLate(i);
    return {
      _id: i._id,
      book: { _id: i.book, title: book?.title ?? "", author: book?.author ?? "" },
      borrower: { kind: i.borrowerKind, _id: i.borrowerId, name: student?.name ?? member?.name ?? "", detail: student ? (student.section?.label ?? student.admissionNo) : (member?.designation ?? "") },
      issuedOn: i.issuedOn,
      dueOn: i.dueOn,
      returnedOn: i.returnedOn,
      status: i.status,
      daysLate: late,
      // Runs up while the book is out, fixed once it is back.
      finePaise: i.status === "issued" ? late * institution.libraryFinePerDayPaise : i.finePaise,
      finePaid: i.finePaid,
    };
  });
}
