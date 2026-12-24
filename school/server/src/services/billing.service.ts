import type { Types } from "mongoose";
import Concession, { type IConcession } from "../models/concession.model";
import Enrolment from "../models/enrolment.model";
import FeeHead from "../models/feeHead.model";
import type { IFeeStructure, IInstallment } from "../models/feeStructure.model";
import Invoice, { type IInvoice } from "../models/invoice.model";
import Section from "../models/section.model";
import Student from "../models/student.model";
import TransportRoute from "../models/transportRoute.model";
import { documentNumbers } from "./numbers.service";

type Id = Types.ObjectId;
export type InvoiceLine = IInvoice["lines"][number];

/** Percent concessions first, each rounded to a paisa, then fixed amounts. Transport has no head and is never reduced. */
export function applyConcessions(lines: InvoiceLine[], concessions: Pick<IConcession, "head" | "kind" | "percent" | "amountPaise">[]): InvoiceLine[] {
  const result = lines.map((l) => ({ ...l, concessionPaise: 0 }));
  const reducible = result.filter((l) => l.head);
  const matching = (head: Id | null) => (head ? reducible.filter((l) => String(l.head) === String(head)) : reducible);
  const reduce = (line: InvoiceLine, amount: number) => {
    const used = Math.min(amount, line.amountPaise - line.concessionPaise);
    line.concessionPaise += used;
    return used;
  };
  for (const c of concessions.filter((c) => c.kind === "percent")) for (const line of matching(c.head)) reduce(line, Math.round((line.amountPaise * c.percent) / 100));
  for (const c of concessions.filter((c) => c.kind === "amount")) {
    let left = c.amountPaise;
    for (const line of matching(c.head).sort((a, b) => b.amountPaise - a.amountPaise)) left -= reduce(line, left);
  }
  return result;
}

export const totals = (lines: InvoiceLine[]) => {
  const grossPaise = lines.reduce((sum, l) => sum + l.amountPaise, 0);
  const concessionPaise = lines.reduce((sum, l) => sum + l.concessionPaise, 0);
  return { grossPaise, concessionPaise, netPaise: grossPaise - concessionPaise };
};

/** Bills one installment to every active student it covers. The unique index makes a repeat harmless. Set `billed` before calling. */
export async function billInstallment(org: Id, structure: IFeeStructure & { _id: Id }, part: IInstallment) {
  const sections = await Section.distinct("_id", { org, year: structure.year, level: { $in: structure.levels }, status: "active" });
  const enrolments = await Enrolment.find({ org, section: { $in: sections }, year: structure.year, status: "active" }, "student section").lean();
  const ids = enrolments.map((e) => e.student);
  const installmentKey = String(part._id);
  const [students, heads, concessions, routes, billed] = await Promise.all([
    Student.find({ org, _id: { $in: ids }, status: "active" }, "feeCategory transport").lean(),
    FeeHead.find({ org, _id: { $in: part.lines.map((l) => l.head) } }, "name rteExempt").lean(),
    Concession.find({ org, year: structure.year, student: { $in: ids }, active: true }).lean(),
    part.transportMonths ? TransportRoute.find({ org }, "stops").lean() : [],
    Invoice.distinct("student", { org, student: { $in: ids }, installmentKey, state: "open" }),
  ]);
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const headById = new Map(heads.map((h) => [String(h._id), h]));
  const stopFee = new Map(routes.flatMap((r) => r.stops.map((s) => [String(s._id), s.monthlyFeePaise] as const)));
  const concessionsOf = new Map<string, IConcession[]>();
  for (const c of concessions) concessionsOf.set(String(c.student), [...(concessionsOf.get(String(c.student)) ?? []), c]);
  const done = new Set(billed.map(String));

  let alreadyBilled = 0;
  let skipped = 0;
  const drafts: Omit<IInvoice, "number">[] = [];
  for (const e of enrolments) {
    const student = studentById.get(String(e.student));
    if (!student) continue;
    if (done.has(String(e.student))) {
      alreadyBilled++;
      continue;
    }
    const lines: InvoiceLine[] = part.lines
      .filter((l) => !(student.feeCategory === "rte" && headById.get(String(l.head))?.rteExempt))
      .map((l) => ({ head: l.head, name: headById.get(String(l.head))?.name ?? "Fee", amountPaise: l.amountPaise, concessionPaise: 0 }));
    const transport = student.transport ? (stopFee.get(String(student.transport.stop)) ?? 0) * part.transportMonths : 0;
    if (transport > 0) lines.push({ head: null, name: "Transport", amountPaise: transport, concessionPaise: 0 });
    const reduced = applyConcessions(lines, concessionsOf.get(String(e.student)) ?? []);
    const sums = totals(reduced);
    if (sums.netPaise <= 0) {
      skipped++;
      continue;
    }
    drafts.push({
      org,
      student: e.student,
      year: structure.year,
      section: e.section,
      structure: structure._id,
      installmentKey,
      title: part.name,
      dueDate: part.dueDate,
      lines: reduced,
      ...sums,
      paidPaise: 0,
      lateFeePaidPaise: 0,
      lateFeeWaivedPaise: 0,
      receiptIds: [],
      state: "open",
    });
  }
  if (!drafts.length) return { created: 0, alreadyBilled, skipped };

  const numbers = await documentNumbers(org, "invoice", "INV", 5, drafts.length);
  let repeats = 0;
  try {
    await Invoice.insertMany(drafts.map((d, i) => ({ ...d, number: numbers[i] })), { ordered: false, throwOnValidationError: true });
  } catch (err) {
    // Two people billing at once: the index refuses the second copy, which counts as already billed.
    const errors = (err as { writeErrors?: { code?: number; err?: { code?: number } }[] }).writeErrors;
    if (!errors?.length || errors.some((e) => (e.code ?? e.err?.code) !== 11000)) throw err;
    repeats = errors.length;
  }
  return { created: drafts.length - repeats, alreadyBilled: alreadyBilled + repeats, skipped };
}
