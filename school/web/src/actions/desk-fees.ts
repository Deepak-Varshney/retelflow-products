"use server";

import { mutate } from "@/api/base";
import { field, jsonRows, list, paiseOrZero, refuse, seg, ticked, whole } from "@/components/desk/two/action-utils";
import { toPaise } from "@/lib/format";
import type { GenerateResult, ReminderResult } from "@/lib/types";

const PATHS = ["/fees/structures"];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export async function saveHead(id: string | null, form: FormData) {
  const body = { name: field(form, "name"), rteExempt: ticked(form, "rteExempt"), active: id ? ticked(form, "active") : true };
  return mutate(id ? `/fees/heads/${seg(id)}` : "/fees/heads", id ? "PATCH" : "POST", body, PATHS);
}

export async function deleteHead(id: string) {
  return mutate(`/fees/heads/${seg(id)}`, "DELETE", undefined, PATHS);
}

export async function saveStructure(id: string | null, form: FormData) {
  const levels = list(form, "levels");
  if (!levels.length) return refuse("Choose at least one class.");
  const installments = [];
  for (const row of jsonRows(form, "installments")) {
    const name = String(row.name ?? "").trim();
    const dueDate = String(row.dueDate ?? "");
    if (!name || !dueDate) return refuse("Every installment needs a name and a due date.");
    const lines = [];
    for (const [head, value] of Object.entries((row.amounts ?? {}) as Record<string, unknown>)) {
      const amountPaise = paiseOrZero(value);
      if (amountPaise === null) return refuse(`Check the amounts in ${name}.`);
      if (amountPaise > 0) lines.push({ head, amountPaise });
    }
    const transportMonths = whole(row.transportMonths);
    if (!lines.length && !transportMonths) return refuse(`${name} has no amounts.`);
    installments.push({ ...(row._id ? { _id: String(row._id) } : {}), name, dueDate, transportMonths, lines });
  }
  if (!installments.length) return refuse("Add at least one installment.");
  const body = { name: field(form, "name"), levels, installments, ...(id ? {} : { year: field(form, "year") }) };
  return mutate(id ? `/fees/structures/${seg(id)}` : "/fees/structures", id ? "PATCH" : "POST", body, PATHS);
}

export async function deleteStructure(id: string) {
  return mutate(`/fees/structures/${seg(id)}`, "DELETE", undefined, PATHS);
}

export async function generateInvoices(id: string, installment: string) {
  const result = await mutate<GenerateResult>(`/fees/structures/${seg(id)}/generate`, "POST", { installment }, [...PATHS, "/fees/invoices"]);
  if (!result.success || !result.data) return result;
  const { created, alreadyBilled, skipped } = result.data;
  return { success: true, message: [plural(created, "invoice made", "invoices made"), alreadyBilled && `${alreadyBilled} already billed`, skipped && `${skipped} had nothing to pay`].filter(Boolean).join(", ") };
}

export async function addConcession(form: FormData) {
  const kind = field(form, "kind");
  const percent = Number(field(form, "percent"));
  const amountPaise = toPaise(form.get("amount"));
  if (!field(form, "student")) return refuse("Choose a student.");
  if (kind === "percent" && !(percent > 0 && percent <= 100)) return refuse("Enter a percentage from 1 to 100.");
  if (kind === "amount" && !amountPaise) return refuse("Enter an amount.");
  const body = { student: field(form, "student"), head: field(form, "head") || null, kind, percent: kind === "percent" ? percent : 0, amountPaise: kind === "amount" ? amountPaise : 0, reason: field(form, "reason") };
  return mutate("/fees/concessions", "POST", body, PATHS);
}

export async function setConcessionActive(id: string, active: boolean) {
  return mutate(`/fees/concessions/${seg(id)}`, "PATCH", { active }, PATHS);
}

export async function createInvoice(form: FormData) {
  if (!field(form, "student")) return refuse("Choose a student.");
  const lines = [];
  for (const row of jsonRows(form, "lines")) {
    const amountPaise = toPaise(String(row.amount ?? ""));
    if (!row.head && !String(row.amount ?? "").trim()) continue;
    if (!row.head || !amountPaise) return refuse("Every line needs a fee head and an amount.");
    lines.push({ head: String(row.head), amountPaise });
  }
  if (!lines.length) return refuse("Add at least one line.");
  return mutate("/fees/invoices", "POST", { student: field(form, "student"), title: field(form, "title"), dueDate: field(form, "dueDate"), lines, idempotencyKey: field(form, "idempotencyKey") }, ["/fees/invoices"]);
}

export async function cancelInvoice(id: string, form: FormData) {
  const reason = field(form, "reason");
  if (!reason) return refuse("Write a reason for cancelling.");
  return mutate(`/fees/invoices/${seg(id)}/cancel`, "POST", { reason }, ["/fees/invoices"]);
}

export async function waiveLateFee(id: string, form: FormData) {
  const amountPaise = toPaise(form.get("amount"));
  if (!amountPaise) return refuse("Enter an amount.");
  if (!field(form, "reason")) return refuse("Write a reason for the waiver.");
  return mutate(`/fees/invoices/${seg(id)}/waive`, "POST", { amountPaise, reason: field(form, "reason") }, ["/fees/invoices"]);
}

export async function sendReminders(students: string[]) {
  const result = await mutate<ReminderResult>("/fees/reminders", "POST", { students: students.slice(0, 200) }, ["/fees/dues"]);
  if (!result.success || !result.data) return result;
  const { sent, alreadyToday, noContact } = result.data;
  return { success: true, message: [plural(sent, "reminder recorded", "reminders recorded"), alreadyToday && `${alreadyToday} already reminded today`, noContact && `${noContact} without a contact`].filter(Boolean).join(", ") };
}
