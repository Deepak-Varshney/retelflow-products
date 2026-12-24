"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import { toPaise } from "@/lib/format";
import type { HomeworkItem, PaymentClaim, StudentDetail, StudentLeave } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const seg = encodeURIComponent;

/** Used by every notice list, the teacher's included. */
export async function readNotice(id: string, acknowledge = false): Promise<Result> {
  return mutate(`/notices/${seg(id)}/read`, "POST", acknowledge ? { acknowledge: true } : {});
}

export async function setHomeworkDone(id: string, student: string, done: boolean): Promise<Result> {
  return mutate<HomeworkItem>(`/homework/${seg(id)}/mine`, "PUT", { student, done }, ["/student", "/parent"]);
}

export async function applyForChildLeave(student: string, form: FormData): Promise<Result> {
  const from = field(form, "from");
  const to = field(form, "to") || from;
  if (to < from) return { success: false, message: "The last day is before the first day." };
  return mutate<StudentLeave>("/leaves/student", "POST", { student, from, to, reason: field(form, "reason") }, ["/parent/attendance"]);
}

export async function cancelChildLeave(id: string): Promise<Result> {
  return mutate(`/leaves/${seg(id)}/cancel`, "POST", undefined, ["/parent/attendance"]);
}

export async function sendClaim(student: string, form: FormData): Promise<Result> {
  const amountPaise = toPaise(form.get("amount"));
  if (!amountPaise) return { success: false, message: "Enter the amount you paid." };
  const utr = field(form, "utr").replace(/\s/g, "");
  if (!utr) return { success: false, message: "Enter the UTR from your UPI app." };
  return mutate<PaymentClaim>("/claims", "POST", { student, amountPaise, utr, paidOn: field(form, "paidOn") }, ["/parent/fees", "/student/fees", "/parent"]);
}

export async function saveConsent(student: string, consent: { dataConsent?: "given" | "refused"; apaarConsent?: "given" | "refused" }): Promise<Result> {
  return mutate<StudentDetail>(`/students/${seg(student)}/consent`, "PUT", consent, ["/parent/child"]);
}
