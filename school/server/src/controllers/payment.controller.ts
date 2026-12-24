import type { Request } from "express";
import type { FilterQuery, Types } from "mongoose";
import Enrolment from "../models/enrolment.model";
import FeeHead from "../models/feeHead.model";
import Invoice, { INVOICE_STATUSES, type IInvoice } from "../models/invoice.model";
import PaymentClaim, { CLAIM_STATUSES, type IPaymentClaim } from "../models/paymentClaim.model";
import Receipt, { PAYMENT_MODES, RECEIPT_STATUSES, type IReceipt } from "../models/receipt.model";
import Student from "../models/student.model";
import { totals } from "../services/billing.service";
import { alertFamilies } from "../services/families.service";
import { balanceOf, balances, claimItems, dueList, invoiceItems, lateFeeDue, pendingClaims, receiptDetail, receiptRows, RECEIPT_ROW, rupees, statusFilter, type LeanInvoice } from "../services/fees.service";
import { getInstitution, isDuplicate } from "../services/institution.service";
import { notify } from "../services/notify.service";
import { documentNumber } from "../services/numbers.service";
import { ownedId, ownedIds, requestKey } from "../services/owned.service";
import { primaryContacts, usersWith } from "../services/people.service";
import { cancelReceipt, collect, confirmClaim, rejectClaim, type LeanReceipt } from "../services/receipts.service";
import { findStudentIds, studentRefs } from "../services/refs.service";
import { familyStudent, getScope } from "../services/scope.service";
import { calendarDay, fail, handle, list, objectId, ok, oneOf, page, paise, rx, text } from "../utils/http";
import { logActivity } from "../utils/log";
import { addDays, daysBetween, today } from "../utils/time";

type Id = Types.ObjectId;

const reasonIn = (req: Request) => text(req.body.reason, 200) || fail(400, "Enter a reason");

/** Fees are for the office and the family. Teachers never see them, even through a custom role. */
async function feeScope(req: Request) {
  const scope = await getScope(req);
  return scope.kind === "TEACHER" ? fail(403, "You do not have access to this") : scope;
}

/** Students a list may show, or null for the whole organisation. */
async function listedStudents(req: Request): Promise<Id[] | null> {
  const scope = await feeScope(req);
  if (scope.kind === "FAMILY") return req.query.student ? [await familyStudent(req, req.query.student)] : scope.students;
  if (req.query.student) return [objectId(req.query.student, "Student")];
  return req.query.section ? Enrolment.distinct("student", { org: req.orgId, section: objectId(req.query.section, "Section"), status: "active" }) : null;
}

/** A payment date that is not in the future and not more than 30 days old. */
function recentDay(value: unknown) {
  const day = value ? calendarDay(value, "Payment date") : today();
  if (day > today()) fail(400, "The payment date cannot be in the future.");
  if (day < addDays(today(), -30)) fail(400, "The payment date cannot be more than 30 days ago.");
  return day;
}

const upiReference = (value: unknown) => text(value, 40).replace(/\s+/g, "").toUpperCase();

// ── Invoices ────────────────────────────────────────────

export const listInvoices = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const org = req.orgId;
  const students = await listedStudents(req);
  const filter: FilterQuery<IInvoice> = { org, ...(students && { student: { $in: students } }) };
  if (req.query.status) Object.assign(filter, statusFilter(oneOf(req.query.status, INVOICE_STATUSES, "Status")));
  if (text(req.query.q)) filter.$or = [{ number: rx(req.query.q) }, { student: { $in: await findStudentIds(org, req.query.q) } }];
  const [rows, total] = await Promise.all([Invoice.find(filter).sort({ dueDate: -1, _id: -1 }).skip(skip).limit(limit).lean<LeanInvoice[]>(), Invoice.countDocuments(filter)]);
  list(res, await invoiceItems(org, rows), total, req);
});

const oneInvoice = async (org: Id, invoice: LeanInvoice) => (await invoiceItems(org, [invoice]))[0];

// POST /fees/invoices: a one-off bill
export const createInvoice = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const installmentKey = `manual:${requestKey(body.idempotencyKey)}`;
  const title = text(body.title, 100) || fail(400, "Enter a title");
  const dueDate = calendarDay(body.dueDate, "Due date");
  const input = Array.isArray(body.lines) ? (body.lines as Record<string, unknown>[]).slice(0, 30) : [];
  const amounts = input.map((l) => ({ head: objectId(l?.head, "Fee head"), amountPaise: paise(l?.amountPaise, "Amount", { min: 1 }) }));
  if (!amounts.length) fail(400, "Add at least one amount");
  const student = await ownedId(Student, org, body.student, "Student");
  await ownedIds(FeeHead, org, amounts.map((l) => l.head), "fee head");

  const earlier = () => Invoice.findOne({ org, student, installmentKey }).lean<LeanInvoice>();
  const repeat = await earlier();
  if (repeat) return ok(res, await oneInvoice(org, repeat));

  const [enrolment, heads] = await Promise.all([Enrolment.findOne({ org, student }).sort({ from: -1, _id: -1 }).lean(), FeeHead.find({ org, _id: { $in: amounts.map((l) => l.head) } }, "name").lean()]);
  if (!enrolment) return fail(400, "This student is not in a class yet.");
  const names = new Map(heads.map((h) => [String(h._id), h.name]));
  const lines = amounts.map((l) => ({ ...l, name: names.get(String(l.head))!, concessionPaise: 0 }));
  let invoice: LeanInvoice;
  try {
    const number = await documentNumber(org, "invoice", "INV", 5);
    invoice = (await Invoice.create({ org, number, student, year: enrolment.year, section: enrolment.section, structure: null, installmentKey, title, dueDate, lines, ...totals(lines) })).toObject() as LeanInvoice;
  } catch (err) {
    const other = isDuplicate(err) ? await earlier() : null;
    if (!other) throw err;
    return ok(res, await oneInvoice(org, other));
  }
  const item = await oneInvoice(org, invoice);
  await logActivity(req, { action: "create", entity: "invoice", entityId: invoice._id, summary: `Billed ${item.student.name} ${rupees(invoice.netPaise)} for ${title} (${invoice.number})`, after: item });
  ok(res, item, 201);
});

export const cancelInvoice = handle(async (req, res) => {
  const org = req.orgId;
  const reason = reasonIn(req);
  const _id = objectId(req.params.id);
  const cancelled = await Invoice.findOneAndUpdate({ _id, org, state: "open", paidPaise: 0, lateFeePaidPaise: 0, receiptIds: { $size: 0 } }, { state: "cancelled" }, { new: true }).lean<LeanInvoice>();
  if (!cancelled) {
    const current = await Invoice.findOne({ _id, org }).lean<LeanInvoice>();
    if (!current) return fail(404, "Not found.");
    if (current.state === "open") return fail(409, "Cancel its receipts first.");
    return ok(res, await oneInvoice(org, current));
  }
  const item = await oneInvoice(org, cancelled);
  await logActivity(req, { action: "delete", entity: "invoice", entityId: _id, summary: `Cancelled invoice ${cancelled.number} of ${item.student.name}, ${rupees(cancelled.netPaise)}: ${reason}`, before: { state: "open" }, after: { state: "cancelled", reason } });
  ok(res, item);
});

export const waiveLateFee = handle(async (req, res) => {
  const org = req.orgId;
  const amount = paise(req.body.amountPaise, "Amount", { min: 1 });
  const reason = reasonIn(req);
  const _id = objectId(req.params.id);
  const [invoice, institution] = await Promise.all([Invoice.findOne({ _id, org }).lean<LeanInvoice>(), getInstitution(org)]);
  if (!invoice) return fail(404, "Not found.");
  const due = lateFeeDue(invoice, institution.lateFee, today());
  if (amount > due) return fail(400, due ? `The late fee due is ${rupees(due)}.` : "There is no late fee due on this invoice.");
  const { paidPaise, lateFeePaidPaise, lateFeeWaivedPaise } = invoice;
  const updated = await Invoice.findOneAndUpdate({ _id, org, state: "open", paidPaise, lateFeePaidPaise, lateFeeWaivedPaise }, { $inc: { lateFeeWaivedPaise: amount } }, { new: true }).lean<LeanInvoice>();
  if (!updated) return fail(409, "This invoice changed while you were saving. Check it and try again.");
  const item = await oneInvoice(org, updated);
  await logActivity(req, {
    action: "update",
    entity: "invoice",
    entityId: _id,
    summary: `Waived ${rupees(amount)} late fee on ${invoice.number} of ${item.student.name}: ${reason}`,
    before: { lateFeeWaivedPaise },
    after: { lateFeeWaivedPaise: updated.lateFeeWaivedPaise },
  });
  ok(res, item);
});

// ── Account, dues, reminders ────────────────────────────

// GET /fees/account/:student
export const account = handle(async (req, res) => {
  const org = req.orgId;
  const scope = await feeScope(req);
  const student = scope.kind === "FAMILY" ? await familyStudent(req, req.params.student) : await ownedId(Student, org, req.params.student, "Student");
  const asOf = req.query.asOf ? calendarDay(req.query.asOf) : today();
  const [institution, refs, contacts, invoices, receipts, claims] = await Promise.all([
    getInstitution(org),
    studentRefs(org, [student]),
    primaryContacts(org, [student]),
    Invoice.find({ org, student, ...(scope.kind === "FAMILY" && { state: "open" }) }).sort({ dueDate: 1, _id: 1 }).lean<LeanInvoice[]>(),
    Receipt.find({ org, student, status: { $in: ["posted", "cancelled"] } }, RECEIPT_ROW).sort({ paidOn: -1, _id: -1 }).lean(),
    pendingClaims(org, { student }).lean(),
  ]);
  const contact = contacts.get(String(student));
  const [invoiceList, receiptList, claimList] = await Promise.all([invoiceItems(org, invoices, asOf), receiptRows(org, receipts), claimItems(org, claims)]);
  const owed = (rows: LeanInvoice[]) => rows.reduce((sum, i) => sum + balanceOf(i, institution.lateFee, asOf), 0);
  ok(res, {
    student: refs.get(String(student)),
    guardian: contact ? { name: contact.name, phone: contact.phone } : null,
    invoices: invoiceList,
    receipts: receiptList,
    balancePaise: owed(invoices),
    overduePaise: owed(invoices.filter((i) => i.dueDate < asOf)),
    upi: institution.upiId ? { id: institution.upiId, payeeName: institution.upiPayeeName || institution.name } : null,
    pendingClaims: claimList,
  });
});

export async function dueRows(org: Id, rows: Awaited<ReturnType<typeof dueList>>) {
  const ids = rows.map((r) => objectId(r.student));
  const [students, contacts, reminders] = await Promise.all([studentRefs(org, ids), primaryContacts(org, ids), Student.find({ org, _id: { $in: ids } }, "lastFeeReminderOn").lean()]);
  const reminded = new Map(reminders.map((s) => [String(s._id), s.lastFeeReminderOn]));
  return rows.map((r) => {
    const contact = contacts.get(r.student);
    return {
      student: students.get(r.student)!,
      guardian: contact ? { name: contact.name, phone: contact.phone } : null,
      balancePaise: r.balancePaise,
      overduePaise: r.overduePaise,
      oldestDueDate: r.oldestDueDate!,
      daysOverdue: Math.max(0, daysBetween(r.oldestDueDate!, today())),
      lastReminderOn: reminded.get(r.student) ?? null,
    };
  });
}

// GET /fees/dues
export const dues = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const section = req.query.section ? objectId(req.query.section, "Section") : undefined;
  const students = section || text(req.query.q) ? await findStudentIds(req.orgId, req.query.q, section) : undefined;
  const rows = await dueList(req.orgId, { overdueOnly: req.query.overdue === "1", students });
  list(res, await dueRows(req.orgId, rows.slice(skip, skip + limit)), rows.length, req);
});

// POST /fees/reminders
export const sendReminders = handle(async (req, res) => {
  const org = req.orgId;
  const ids = await ownedIds(Student, org, req.body.students, "student");
  const [owed, contacts, refs] = await Promise.all([balances(org, ids), primaryContacts(org, ids), studentRefs(org, ids)]);
  const day = today();
  const result = { sent: 0, alreadyToday: 0, noContact: 0 };
  const owing = ids.filter((id) => (owed.get(String(id))?.balancePaise ?? 0) > 0);
  const reachable = owing.filter((id) => contacts.get(String(id))?.phone);
  result.noContact = owing.length - reachable.length;
  // Each student is claimed on its own, so two people pressing Send reach a family once.
  const claims = await Promise.all(reachable.map((_id) => Student.updateOne({ _id, org, lastFeeReminderOn: { $ne: day } }, { lastFeeReminderOn: day })));
  const chosen = reachable.filter((_, i) => claims[i].modifiedCount === 1);
  result.sent = chosen.length;
  result.alreadyToday = reachable.length - chosen.length;
  alertFamilies(
    org,
    chosen.map((student) => {
      const balance = owed.get(String(student))!;
      const overdue = balance.overduePaise ? `, of which ${rupees(balance.overduePaise)} is overdue` : "";
      return { student, title: "Fee reminder", body: `${rupees(balance.balancePaise)} is due for ${refs.get(String(student))?.name}${overdue}.`, page: "fees", template: "fee_reminder" };
    }),
  );
  await logActivity(req, { action: "create", entity: "feeReminder", summary: `Sent fee reminders to ${result.sent} families`, after: result });
  ok(res, result);
});

// ── Receipts ────────────────────────────────────────────

export const createReceipt = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const idempotencyKey = requestKey(body.idempotencyKey);
  const amountPaise = paise(body.amountPaise, "Amount", { min: 1 });
  const mode = oneOf(body.mode, PAYMENT_MODES, "Payment mode");
  const reference = mode === "upi" ? upiReference(body.reference) : text(body.reference, 60);
  if (mode !== "cash" && !reference) fail(400, "Enter the payment reference.");
  const student = await ownedId(Student, org, body.student, "Student");
  const invoices = Array.isArray(body.invoices) ? (body.invoices as unknown[]).slice(0, 100).map((i) => objectId(i, "Invoice")) : undefined;

  // The date limits wait until the key is known to be new, so a late retry still returns the saved receipt.
  const saved = await Receipt.exists({ org, idempotencyKey });
  const paidOn = saved ? today() : recentDay(body.paidOn);
  const receipt = await collect({ org, student, amountPaise, mode, reference, paidOn, invoices, idempotencyKey, collectedBy: req.user._id });
  const detail = await receiptDetail(org, receipt);
  if (!saved)
    await logActivity(req, {
      action: "create",
      entity: "receipt",
      entityId: receipt._id,
      summary: `Collected ${rupees(receipt.amountPaise)} from ${detail.student.name} by ${mode.replace("_", " ")} (${receipt.number})`,
      before: { balancePaise: receipt.balanceAfterPaise + receipt.amountPaise },
      after: { balancePaise: receipt.balanceAfterPaise, allocations: detail.allocations },
    });
  ok(res, detail, saved ? 200 : 201);
});

export const listReceipts = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const org = req.orgId;
  const scope = await feeScope(req);
  const students = await listedStudents(req);
  const filter: FilterQuery<IReceipt> = { org, status: { $in: ["posted", "cancelled"] }, ...(students && { student: { $in: students } }) };
  if (req.query.status) {
    const status = oneOf(req.query.status, RECEIPT_STATUSES, "Status");
    if (scope.kind === "ORG" || status === "posted" || status === "cancelled") filter.status = status;
  }
  if (req.query.mode) filter.mode = oneOf(req.query.mode, PAYMENT_MODES, "Payment mode");
  if (req.query.from || req.query.to)
    filter.paidOn = { ...(req.query.from && { $gte: calendarDay(req.query.from) }), ...(req.query.to && { $lte: calendarDay(req.query.to) }) };
  if (text(req.query.q)) filter.$or = [{ number: rx(req.query.q) }, { reference: rx(req.query.q) }, { student: { $in: await findStudentIds(org, req.query.q) } }];
  const [rows, total] = await Promise.all([Receipt.find(filter, RECEIPT_ROW).sort({ paidOn: -1, _id: -1 }).skip(skip).limit(limit).lean(), Receipt.countDocuments(filter)]);
  list(res, await receiptRows(org, rows), total, req);
});

export const getReceipt = handle(async (req, res) => {
  const scope = await feeScope(req);
  const family = scope.kind === "FAMILY" && { student: { $in: scope.students }, status: { $in: ["posted", "cancelled"] } };
  const receipt = await Receipt.findOne({ _id: objectId(req.params.id), org: req.orgId, ...family }).lean<LeanReceipt>();
  if (!receipt) return fail(404, "Not found.");
  ok(res, await receiptDetail(req.orgId, receipt));
});

export const cancel = handle(async (req, res) => {
  const reason = reasonIn(req);
  const { receipt, changed } = await cancelReceipt(req.orgId, objectId(req.params.id), reason, req.user._id);
  const detail = await receiptDetail(req.orgId, receipt);
  if (changed)
    await logActivity(req, { action: "delete", entity: "receipt", entityId: receipt._id, summary: `Cancelled receipt ${receipt.number} of ${detail.student.name}, ${rupees(receipt.amountPaise)}: ${reason}`, before: { status: "posted" }, after: { status: "cancelled", reason } });
  ok(res, detail);
});

// ── UPI claims ──────────────────────────────────────────

const oneClaim = async (org: Id, _id: Id) => (await claimItems(org, [(await PaymentClaim.findOne({ _id, org }).lean())!]))[0];

export const listClaims = handle(async (req, res) => {
  const { limit, skip } = page(req);
  const students = await listedStudents(req);
  const filter: FilterQuery<IPaymentClaim> = { org: req.orgId, ...(students && { student: { $in: students } }) };
  if (req.query.status) filter.status = oneOf(req.query.status, CLAIM_STATUSES, "Status");
  const [rows, total] = await Promise.all([PaymentClaim.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), PaymentClaim.countDocuments(filter)]);
  list(res, await claimItems(req.orgId, rows), total, req);
});

export const createClaim = handle(async (req, res) => {
  const { orgId: org, body } = req;
  const scope = await feeScope(req);
  const student = scope.kind === "FAMILY" ? await familyStudent(req, body.student) : await ownedId(Student, org, body.student, "Student");
  const amountPaise = paise(body.amountPaise, "Amount", { min: 1 });
  const utr = upiReference(body.utr);
  if (!/^[A-Z0-9]{8,35}$/.test(utr)) fail(400, "Enter the UTR shown in your UPI app, letters and digits only.");
  const paidOn = recentDay(body.paidOn);
  if (await Receipt.exists({ org, reference: utr, mode: "upi", status: "posted" })) fail(409, "This UTR has already been submitted.");
  const claim = await PaymentClaim.create({ org, student, amountPaise, utr, paidOn, submittedBy: req.user._id }).catch((err) => (isDuplicate(err) ? fail(409, "This UTR has already been submitted.") : Promise.reject(err)));
  const item = await oneClaim(org, claim._id);
  await Promise.all([
    logActivity(req, { action: "create", entity: "claim", entityId: claim._id, summary: `Reported a UPI payment of ${rupees(amountPaise)} for ${item.student.name}, UTR ${utr}`, after: item }),
    usersWith(org, "claims", "update").then((users) => notify({ org, users, title: "UPI payment to confirm", body: `${item.student.name}: ${rupees(amountPaise)}, UTR ${utr}`, href: "/fees/claims" })),
  ]);
  ok(res, item, 201);
});

export const decideClaim = handle(async (req, res) => {
  const org = req.orgId;
  const id = objectId(req.params.id);
  const status = oneOf(req.body.status, ["confirmed", "rejected"] as const, "Decision");
  const claim = await PaymentClaim.findOne({ _id: id, org }).lean();
  if (!claim) return fail(404, "Not found.");
  if (claim.status === status) return ok(res, await oneClaim(org, id));
  const reason = status === "rejected" ? reasonIn(req) : "";
  const done = status === "confirmed" ? await confirmClaim(org, id, req.user._id) : await rejectClaim(org, id, reason);
  const item = await oneClaim(org, id);
  if (!done) return item.status === status ? ok(res, item) : fail(409, "This claim has already been decided or is being confirmed. Reload to see the latest.");
  await Promise.all([
    logActivity(req, {
      action: "update",
      entity: "claim",
      entityId: id,
      summary: `${status === "confirmed" ? "Confirmed" : "Rejected"} the UPI payment of ${rupees(claim.amountPaise)} for ${item.student.name}, UTR ${claim.utr}${reason && `: ${reason}`}`,
      before: { status: claim.status },
      after: { status },
    }),
    status === "rejected" &&
      alertFamilies(org, [{ student: claim.student, title: "UPI payment not confirmed", body: `The accounts office could not confirm ${rupees(claim.amountPaise)}, UTR ${claim.utr}. ${reason}`, page: "fees" }]),
  ]);
  ok(res, item);
});
