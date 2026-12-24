import type { FilterQuery, Types } from "mongoose";
import Book, { type IBook } from "../models/book.model";
import BookIssue, { BORROWER_KINDS, ISSUE_STATUSES, type IBookIssue } from "../models/bookIssue.model";
import Staff from "../models/staff.model";
import Student from "../models/student.model";
import { getInstitution, isDuplicate } from "../services/institution.service";
import { daysLate, issueItems, type LeanIssue } from "../services/library.service";
import { familyStudent, getScope } from "../services/scope.service";
import { required, whole } from "../utils/fields";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { addDays, today } from "../utils/time";

type Id = Types.ObjectId;

const bookItem = (b: IBook & { _id: Id }) => ({ _id: b._id, title: b.title, author: b.author, isbn: b.isbn, category: b.category, shelf: b.shelf, copies: b.copies, available: b.available, active: b.active });

export const listBooks = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const { q, category, available } = req.query;
  const filter: FilterQuery<IBook> = { org: req.orgId, active: true };
  if (text(q)) filter.$or = [{ title: rx(q) }, { author: rx(q) }, { isbn: rx(q) }];
  if (category) filter.category = text(category, 60);
  if (available === "1") filter.available = { $gt: 0 };
  const [rows, total] = await Promise.all([Book.find(filter).sort({ title: 1, _id: 1 }).skip(skip).limit(limit).lean(), Book.countDocuments(filter)]);
  list(res, rows.map(bookItem), total, req);
});

const BOOK_TEXT = [["author", 120], ["isbn", 20], ["category", 60], ["shelf", 20]] as const;

export const createBook = handle(async (req, res) => {
  const { body } = req;
  const copies = whole(body.copies, "Copies", { min: 1, fallback: 1 });
  const details = Object.fromEntries(BOOK_TEXT.map(([key, max]) => [key, text(body[key], max)]));
  const book = await Book.create({ org: req.orgId, title: required(body.title, "Title", 200), ...details, copies, available: copies });
  await logActivity(req, { action: "create", entity: "book", entityId: book._id, summary: `Added ${copies} ${copies === 1 ? "copy" : "copies"} of ${book.title}` });
  ok(res, bookItem(book.toObject()), 201);
});

export const updateBook = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const current = await Book.findOne({ _id: objectId(req.params.id), org }).lean();
  if (!current) return fail(404, "Not found.");
  const changes: Partial<IBook> = {};
  if ("title" in body) changes.title = required(body.title, "Title", 200);
  for (const [key, max] of BOOK_TEXT) if (key in body) changes[key] = text(body[key], max);
  if ("active" in body) changes.active = body.active === true;
  const copies = "copies" in body ? whole(body.copies, "Copies") : current.copies;
  const diff = copies - current.copies;
  // Copies on loan are not on the shelf, so only the ones in hand can be taken out.
  const updated = await Book.findOneAndUpdate(
    { _id: current._id, org, copies: current.copies, available: { $gte: Math.max(0, -diff) } },
    { $set: changes, $inc: { copies: diff, available: diff } },
    { new: true },
  ).lean();
  if (!updated) return fail(409, "Copies cannot be fewer than the ones issued.");
  await logActivity(req, { action: "update", entity: "book", entityId: updated._id, summary: `Changed ${updated.title}`, before: bookItem(current), after: bookItem(updated) });
  ok(res, bookItem(updated));
});

export const deleteBook = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  if (await BookIssue.exists({ org, book: _id, status: "issued" })) fail(409, "This is in use and cannot be deleted.");
  // A book with a lending history is hidden, so past records keep its title.
  const book = (await BookIssue.exists({ org, book: _id })) ? await Book.findOneAndUpdate({ _id, org }, { active: false }).lean() : await Book.findOneAndDelete({ _id, org }).lean();
  if (!book) return fail(404, "Not found.");
  await logActivity(req, { action: "delete", entity: "book", entityId: _id, summary: `Removed ${book.title} from the library`, before: bookItem(book) });
  ok(res, { ok: true });
});

export const listIssues = handle(async (req, res) => {
  const org = req.orgId;
  const { limit, skip } = page(req);
  const scope = await getScope(req);
  const filter: FilterQuery<IBookIssue> = { org };
  if (scope.kind === "FAMILY") filter.borrowerId = req.query.borrower || req.query.student ? await familyStudent(req, req.query.borrower || req.query.student) : { $in: scope.students };
  else if (scope.kind === "TEACHER") filter.borrowerId = scope.staff._id;
  else if (req.query.borrower) filter.borrowerId = objectId(req.query.borrower, "Borrower");
  if (req.query.status) filter.status = oneOf(req.query.status, ISSUE_STATUSES, "Status");
  if (req.query.overdue === "1") Object.assign(filter, { status: "issued", dueOn: { $lt: today() } });
  const [rows, total] = await Promise.all([BookIssue.find(filter).sort({ status: 1, dueOn: 1, _id: 1 }).skip(skip).limit(limit).lean<LeanIssue[]>(), BookIssue.countDocuments(filter)]);
  list(res, await issueItems(org, rows), total, req);
});

// POST /library/issues
export const issueBook = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const kind = oneOf(body.borrowerKind, BORROWER_KINDS, "Borrower");
  const borrowerId = objectId(body.borrower, "Borrower");
  const bookId = objectId(body.book, "Book");
  const key = { _id: borrowerId, org, status: "active" as const };
  const [borrower, institution] = await Promise.all([kind === "student" ? Student.findOne(key, "name").lean() : Staff.findOne(key, "name").lean(), getInstitution(org)]);
  if (!borrower) return fail(404, "Not found.");
  const dueOn = body.dueOn ? calendarDay(body.dueOn, "Due date") : addDays(today(), institution.libraryLoanDays);
  if (dueOn < today()) fail(400, "The due date cannot be in the past.");
  const already = `${borrower.name} already has this book.`;
  if (await BookIssue.exists({ org, book: bookId, borrowerId, status: "issued" })) fail(409, already);

  const book = await Book.findOneAndUpdate({ _id: bookId, org, active: true, available: { $gt: 0 } }, { $inc: { available: -1 } }).lean();
  if (!book) return fail((await Book.exists({ _id: bookId, org })) ? 409 : 404, (await Book.exists({ _id: bookId, org })) ? "No copy is available." : "Not found.");
  let issue: LeanIssue;
  try {
    issue = (await BookIssue.create({ org, book: bookId, borrowerKind: kind, borrowerId, student: kind === "student" ? borrowerId : null, staff: kind === "staff" ? borrowerId : null, issuedOn: today(), dueOn })).toObject() as LeanIssue;
  } catch (err) {
    await Book.updateOne({ _id: bookId, org }, { $inc: { available: 1 } });
    return isDuplicate(err) ? fail(409, already) : Promise.reject(err);
  }
  await logActivity(req, { action: "create", entity: "bookIssue", entityId: issue._id, summary: `Issued ${book.title} to ${borrower.name}, due ${dueOn}` });
  ok(res, (await issueItems(org, [issue]))[0], 201);
});

// POST /library/issues/:id/return
export const returnBook = handle(async (req, res) => {
  const org = req.orgId;
  const status = oneOf(req.body.status ?? "returned", ["returned", "lost"] as const, "Status");
  const _id = objectId(req.params.id);
  const [current, institution] = await Promise.all([BookIssue.findOne({ _id, org }).lean<LeanIssue>(), getInstitution(org)]);
  if (!current) return fail(404, "Not found.");
  const finePaise = daysLate({ dueOn: current.dueOn, returnedOn: today() }) * institution.libraryFinePerDayPaise;
  // Only the request that closes the issue moves the stock, so a double tap cannot add a copy twice.
  const closed = await BookIssue.findOneAndUpdate({ _id, org, status: "issued" }, { status, returnedOn: today(), finePaise, finePaid: finePaise > 0 && req.body.finePaid === true }, { new: true }).lean<LeanIssue>();
  if (closed) {
    const book = await Book.findOneAndUpdate({ _id: closed.book, org }, { $inc: status === "returned" ? { available: 1 } : { copies: -1 } }).lean();
    await logActivity(req, {
      action: "update",
      entity: "bookIssue",
      entityId: _id,
      summary: `${status === "returned" ? "Took back" : "Marked lost"}: ${book?.title ?? "a book"}`,
      before: { status: "issued" },
      after: { status, finePaise, finePaid: closed.finePaid },
    });
  } else if (current.status !== "issued" && req.body.finePaid === true && !current.finePaid && current.finePaise > 0) {
    await BookIssue.updateOne({ _id, org }, { finePaid: true });
    await logActivity(req, { action: "update", entity: "bookIssue", entityId: _id, summary: "Recorded a library fine as paid", before: { finePaid: false }, after: { finePaid: true } });
  }
  ok(res, (await issueItems(org, [(await BookIssue.findOne({ _id, org }).lean<LeanIssue>())!]))[0]);
});
