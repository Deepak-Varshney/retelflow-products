"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import { toPaise } from "@/lib/format";
import type { GradeBand, Institution, Period, PromotionAction, PromotionResult } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const number = (form: FormData, name: string) => Number(field(form, name)) || 0;
const PAGE = ["/setup/academics"];

export async function saveInstitution(changes: Partial<Omit<Institution, "_id">>) {
  return mutate("/institution", "PATCH", changes, ["/setup/institution", "/"]);
}

const TEXT_KEYS = ["name", "board", "affiliationNo", "udiseCode", "address", "phone", "email", "principalName", "attendanceLockTime", "upiId", "upiPayeeName", "receiptFooter"] as const;

export async function saveInstitutionForm(form: FormData): Promise<Result> {
  const changes: Partial<Omit<Institution, "_id">> = {};
  for (const key of TEXT_KEYS) if (form.has(key)) changes[key] = field(form, key);
  if (form.has("type")) changes.type = field(form, "type") as Institution["type"];
  if (form.has("attendanceMode")) changes.attendanceMode = field(form, "attendanceMode") as Institution["attendanceMode"];
  if (form.has("minAttendancePercent")) {
    changes.minAttendancePercent = number(form, "minAttendancePercent");
    changes.workingDays = form.getAll("workingDays").map(Number).sort((a, b) => a - b);
    if (!changes.workingDays.length) return { success: false, message: "Choose at least one working day." };
  }
  if (form.has("lateFeeKind")) {
    const amountPaise = toPaise(form.get("lateFeeAmount") || "0");
    const capPaise = toPaise(form.get("lateFeeCap") || "0");
    if (amountPaise === null || capPaise === null) return { success: false, message: "Enter the late fee as an amount, such as 20 or 500." };
    changes.lateFee = { kind: field(form, "lateFeeKind") as Institution["lateFee"]["kind"], amountPaise, graceDays: number(form, "graceDays"), capPaise };
  }
  if (form.has("libraryLoanDays")) {
    const fine = toPaise(form.get("libraryFine") || "0");
    if (fine === null) return { success: false, message: "Enter the library fine as an amount." };
    changes.libraryLoanDays = number(form, "libraryLoanDays");
    changes.libraryFinePerDayPaise = fine;
  }
  if (form.has("enquirySlug")) {
    changes.enquirySlug = field(form, "enquirySlug").toLowerCase();
    changes.enquiryOpen = form.has("enquiryOpen");
    if (changes.enquiryOpen && !changes.enquirySlug) return { success: false, message: "Choose a link name before opening the form." };
  }
  if (form.has("skills")) changes.skills = [...new Set(field(form, "skills").split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
  return saveInstitution(changes);
}

export async function savePeriods(periods: Period[]) {
  return mutate("/institution", "PATCH", { periods }, ["/setup/institution", "/timetable"]);
}

export async function saveYear(id: string | null, form: FormData) {
  return mutate(id ? `/academics/years/${id}` : "/academics/years", id ? "PATCH" : "POST", { name: field(form, "name"), startDate: field(form, "startDate"), endDate: field(form, "endDate") }, PAGE);
}

export async function activateYear(id: string) {
  return mutate(`/academics/years/${id}/activate`, "POST", undefined, ["/"]);
}

export async function copySections(year: string, form: FormData): Promise<Result> {
  const result = await mutate<{ created: number }>(`/academics/years/${year}/copy-sections`, "POST", { fromYear: field(form, "fromYear") }, PAGE);
  if (!result.success) return result;
  const created = result.data?.created ?? 0;
  return { success: true, message: created ? `${created} ${created === 1 ? "section" : "sections"} copied` : "Those sections were already there" };
}

export async function saveProgramme(id: string | null, form: FormData) {
  const body = { name: field(form, "name"), code: field(form, "code"), department: field(form, "department"), order: number(form, "order"), active: form.has("active") };
  return mutate(id ? `/academics/programmes/${id}` : "/academics/programmes", id ? "PATCH" : "POST", body, PAGE);
}

export async function saveLevel(id: string | null, form: FormData) {
  const body = { programme: field(form, "programme"), name: field(form, "name"), order: number(form, "order"), assessment: field(form, "assessment"), isFinal: form.has("isFinal"), repeatAllowed: form.has("repeatAllowed") };
  return mutate(id ? `/academics/levels/${id}` : "/academics/levels", id ? "PATCH" : "POST", body, PAGE);
}

export async function saveSection(id: string | null, form: FormData) {
  const body: Record<string, unknown> = { name: field(form, "name"), classTeacher: field(form, "classTeacher") || null, room: field(form, "room"), capacity: number(form, "capacity") };
  for (const key of ["year", "level", "status"]) if (field(form, key)) body[key] = field(form, key);
  return mutate(id ? `/academics/sections/${id}` : "/academics/sections", id ? "PATCH" : "POST", body, [...PAGE, "/timetable"]);
}

export async function saveSubject(id: string | null, form: FormData) {
  const body = { level: field(form, "level"), name: field(form, "name"), code: field(form, "code"), kind: field(form, "kind"), elective: form.has("elective"), credits: number(form, "credits"), order: number(form, "order"), active: form.has("active") };
  return mutate(id ? `/academics/subjects/${id}` : "/academics/subjects", id ? "PATCH" : "POST", body, PAGE);
}

export async function saveScale(id: string | null, scale: { name: string; passPercent: number; bands: GradeBand[]; isDefault: boolean }) {
  return mutate(id ? `/academics/scales/${id}` : "/academics/scales", id ? "PATCH" : "POST", scale, PAGE);
}

export async function deleteAcademic(kind: "programmes" | "levels" | "sections" | "subjects" | "scales", id: string) {
  return mutate(`/academics/${kind}/${id}`, "DELETE", undefined, PAGE);
}

export async function assignTeacher(section: string, subject: string, teacher: string | null) {
  return mutate("/academics/assignments", "PUT", { section, subject, teacher }, [...PAGE, "/timetable"]);
}

export async function promoteSection(body: { fromSection: string; on: string; rows: { student: string; action: PromotionAction; toSection?: string }[] }) {
  return mutate<PromotionResult>("/promotion", "POST", body, ["/setup/promotion", "/students", "/setup/academics"]);
}
