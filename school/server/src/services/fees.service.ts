import type { FilterQuery, Types } from "mongoose";
import Invoice, { type IInvoice, type InvoiceStatus } from "../models/invoice.model";
import type { IInstitution } from "../models/institution.model";
import PaymentClaim, { type IPaymentClaim } from "../models/paymentClaim.model";
import Receipt, { type IReceipt } from "../models/receipt.model";
import { addDays, daysBetween, today } from "../utils/time";
import { getInstitution } from "./institution.service";
import { primaryContacts } from "./people.service";
import { studentRefs, userNames } from "./refs.service";

type Id = Types.ObjectId;
export type LateFeeRule = IInstitution["lateFee"];
export type LeanInvoice = IInvoice & { _id: Id };
export type Billing = Pick<IInvoice, "netPaise" | "paidPaise" | "lateFeePaidPaise" | "lateFeeWaivedPaise" | "dueDate" | "state">;

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Late fee still owed on a date. Never stored, so a change of rule or date needs no job. */
export function lateFeeDue(invoice: Billing, rule: LateFeeRule, asOf: string): number {
  if (invoice.state !== "open" || invoice.paidPaise >= invoice.netPaise || rule.kind === "none") return 0;
  const daysLate = daysBetween(addDays(invoice.dueDate, rule.graceDays), asOf);
  if (daysLate <= 0) return 0;
  const charged = rule.kind === "flat" ? rule.amountPaise : rule.amountPaise * daysLate;
  const accrued = rule.capPaise > 0 ? Math.min(charged, rule.capPaise) : charged;
  return Math.max(0, accrued - invoice.lateFeeWaivedPaise - invoice.lateFeePaidPaise);
}

export const balanceOf = (invoice: Billing, rule: LateFeeRule, asOf: string) =>
  invoice.state === "open" ? Math.max(0, invoice.netPaise - invoice.paidPaise) + lateFeeDue(invoice, rule, asOf) : 0;

export function statusOf(invoice: Billing, day = today()): InvoiceStatus {
  if (invoice.state === "cancelled") return "cancelled";
  if (invoice.paidPaise >= invoice.netPaise) return "paid";
  if (invoice.dueDate < day) return "overdue";
  return invoice.paidPaise > 0 ? "partial" : "due";
}

/** The same conditions as statusOf, for a query. */
export function statusFilter(status: InvoiceStatus, day = today()): FilterQuery<IInvoice> {
  if (status === "cancelled") return { state: "cancelled" };
  if (status === "paid") return { state: "open", $expr: { $gte: ["$paidPaise", "$netPaise"] } };
  const owing = { state: "open" as const, $expr: { $lt: ["$paidPaise", "$netPaise"] } };
  if (status === "overdue") return { ...owing, dueDate: { $lt: day } };
  return { ...owing, dueDate: { $gte: day }, paidPaise: status === "partial" ? { $gt: 0 } : 0 };
}

const BILLING = "student section netPaise paidPaise lateFeePaidPaise lateFeeWaivedPaise dueDate state";

export const unpaidInvoices = (org: Id, filter: FilterQuery<IInvoice> = {}) =>
  Invoice.find({ ...filter, org, state: "open", $expr: { $lt: ["$paidPaise", "$netPaise"] } }, BILLING).lean<(Billing & Pick<IInvoice, "student" | "section"> & { _id: Id })[]>();

export interface Balance {
  balancePaise: number;
  overduePaise: number;
  oldestDueDate: string | null;
  /** Nearest due date that has not passed. */
  nextDueDate: string | null;
}
export const NO_BALANCE: Balance = { balancePaise: 0, overduePaise: 0, oldestDueDate: null, nextDueDate: null };

/** What each student owes. Students who owe nothing are not in the map. */
export async function balances(org: Id, studentIds?: Id[], asOf = today()): Promise<Map<string, Balance>> {
  const [institution, invoices] = await Promise.all([getInstitution(org), unpaidInvoices(org, studentIds ? { student: { $in: studentIds } } : {})]);
  const byStudent = new Map<string, Balance>();
  for (const invoice of invoices) {
    const key = String(invoice.student);
    const row = byStudent.get(key) ?? { ...NO_BALANCE };
    const amount = balanceOf(invoice, institution.lateFee, asOf);
    row.balancePaise += amount;
    if (invoice.dueDate < asOf) row.overduePaise += amount;
    else if (!row.nextDueDate || invoice.dueDate < row.nextDueDate) row.nextDueDate = invoice.dueDate;
    if (!row.oldestDueDate || invoice.dueDate < row.oldestDueDate) row.oldestDueDate = invoice.dueDate;
    byStudent.set(key, row);
  }
  return byStudent;
}

export async function invoiceItems(org: Id, invoices: LeanInvoice[], asOf = today()) {
  const [institution, students] = await Promise.all([getInstitution(org), studentRefs(org, invoices.map((i) => i.student))]);
  return invoices.map((i) => {
    const lateFeeDuePaise = lateFeeDue(i, institution.lateFee, asOf);
    return {
      _id: i._id,
      number: i.number,
      student: students.get(String(i.student))!,
      title: i.title,
      dueDate: i.dueDate,
      lines: i.lines.map(({ name, amountPaise, concessionPaise }) => ({ name, amountPaise, concessionPaise })),
      grossPaise: i.grossPaise,
      concessionPaise: i.concessionPaise,
      netPaise: i.netPaise,
      paidPaise: i.paidPaise,
      lateFeePaidPaise: i.lateFeePaidPaise,
      lateFeeDuePaise,
      lateFeeWaivedPaise: i.lateFeeWaivedPaise,
      balancePaise: balanceOf(i, institution.lateFee, asOf),
      status: statusOf(i, asOf),
    };
  });
}

export const RECEIPT_ROW = "number student amountPaise mode reference paidOn status collectedBy createdAt";
type ReceiptFields = Pick<IReceipt, "number" | "student" | "amountPaise" | "mode" | "reference" | "paidOn" | "status" | "collectedBy" | "createdAt"> & { _id: Id };

export async function receiptRows(org: Id, receipts: ReceiptFields[]) {
  const [students, users] = await Promise.all([studentRefs(org, receipts.map((r) => r.student)), userNames(org, receipts.map((r) => r.collectedBy))]);
  return receipts.map((r) => ({
    _id: r._id,
    number: r.number ?? "",
    student: students.get(String(r.student))!,
    amountPaise: r.amountPaise,
    mode: r.mode,
    reference: r.reference,
    paidOn: r.paidOn,
    status: r.status,
    collectedBy: users.get(String(r.collectedBy)) ?? "",
    createdAt: r.createdAt,
  }));
}

export async function receiptDetail(org: Id, receipt: IReceipt & { _id: Id }) {
  const [[row], institution, contacts, invoices] = await Promise.all([
    receiptRows(org, [receipt]),
    getInstitution(org),
    primaryContacts(org, [receipt.student]),
    Invoice.find({ org, _id: { $in: receipt.allocations.map((a) => a.invoice) } }, "number title").lean(),
  ]);
  const byId = new Map(invoices.map((i) => [String(i._id), i]));
  return {
    ...row,
    guardianName: contacts.get(String(receipt.student))?.name ?? "",
    allocations: receipt.allocations.map((a) => ({
      invoice: a.invoice,
      invoiceNumber: byId.get(String(a.invoice))?.number ?? "",
      title: byId.get(String(a.invoice))?.title ?? "",
      principalPaise: a.principalPaise,
      lateFeePaise: a.lateFeePaise,
    })),
    balanceAfterPaise: receipt.balanceAfterPaise,
    cancelReason: receipt.cancelReason,
    footer: institution.receiptFooter,
  };
}

export async function claimItems(org: Id, claims: (IPaymentClaim & { _id: Id })[]) {
  const [students, users] = await Promise.all([studentRefs(org, claims.map((c) => c.student)), userNames(org, claims.map((c) => c.submittedBy))]);
  return claims.map((c) => ({
    _id: c._id,
    student: students.get(String(c.student))!,
    amountPaise: c.amountPaise,
    utr: c.utr,
    paidOn: c.paidOn,
    status: c.status,
    submittedBy: users.get(String(c.submittedBy)) ?? "",
    rejectReason: c.rejectReason,
    receipt: c.receipt,
    createdAt: c.createdAt,
  }));
}

/** Everyone who owes money, highest balance first. */
export async function dueList(org: Id, { overdueOnly = false, students }: { overdueOnly?: boolean; students?: Id[] } = {}) {
  const rows = [...(await balances(org, students))].map(([student, b]) => ({ student, ...b })).filter((r) => (overdueOnly ? r.overduePaise > 0 : r.balancePaise > 0));
  return rows.sort((a, b) => b.balancePaise - a.balancePaise || a.student.localeCompare(b.student));
}

/** Money that has come in, by payment date. Only posted receipts count. */
export async function collected(org: Id, from: string, to: string) {
  const match = { $match: { org, status: "posted", paidOn: { $gte: from, $lte: to } } };
  const sums = { amountPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } };
  const [byMode, byDay] = await Promise.all([
    Receipt.aggregate<{ _id: IReceipt["mode"]; amountPaise: number; count: number }>([match, { $group: { _id: "$mode", ...sums } }, { $sort: { amountPaise: -1 } }]),
    Receipt.aggregate<{ _id: string; amountPaise: number; count: number }>([match, { $group: { _id: "$paidOn", ...sums } }, { $sort: { _id: 1 } }]),
  ]);
  return {
    totalPaise: byMode.reduce((sum, m) => sum + m.amountPaise, 0),
    count: byMode.reduce((sum, m) => sum + m.count, 0),
    byMode: byMode.map(({ _id, ...m }) => ({ mode: _id, ...m })),
    byDay: byDay.map(({ _id, ...d }) => ({ date: _id, ...d })),
  };
}

/** One point per day, with zero for the days without a payment. */
export async function collectionTrend(org: Id, days = 14) {
  const to = today();
  const from = addDays(to, 1 - days);
  const { byDay } = await collected(org, from, to);
  const amounts = new Map(byDay.map((d) => [d.date, d.amountPaise]));
  return Array.from({ length: days }, (_, i) => addDays(from, i)).map((date) => ({ date, amountPaise: amounts.get(date) ?? 0 }));
}

export const pendingClaims = (org: Id, filter: FilterQuery<IPaymentClaim> = {}) =>
  PaymentClaim.find({ ...filter, org, status: { $in: ["submitted", "confirming"] } }).sort({ createdAt: 1 });
