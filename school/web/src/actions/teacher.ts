"use server";

import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { AttendanceCorrection, AttendanceSaved, AttendanceSheet, AttendanceStatus, HomeworkDetail, HomeworkItem, HomeworkState, MarkSheet, MarkState, Notice, RemarkSheet, SkillLevel, StaffLeave, StudentLeave } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const seg = encodeURIComponent;

// ---------------------------------------------------------------- attendance

export type SheetSave = {
  section: string;
  date: string;
  period: number;
  subject?: string;
  version: number | null;
  clientKey: string;
  exceptions: { student: string; status: AttendanceStatus; note?: string }[];
};

export async function saveSheet(body: SheetSave): Promise<Result<AttendanceSaved>> {
  return mutate<AttendanceSaved>("/attendance/sheet", "PUT", body, ["/teacher"]);
}

/** The latest copy, for when someone else saved the same sheet first. */
export async function readSheet(section: string, date: string, period: number): Promise<Result<AttendanceSheet>> {
  return api<AttendanceSheet>("/attendance/sheet", { query: { section, date, period } });
}

export async function requestCorrection(sheet: { section: string; date: string; period: number; student: string }, form: FormData): Promise<Result> {
  const to = field(form, "to");
  if (!to) return { success: false, message: "Choose what the mark should be." };
  const result = await mutate<AttendanceCorrection>("/attendance/corrections", "POST", { ...sheet, to, reason: field(form, "reason") }, ["/teacher/attendance"]);
  return result.success ? { ...result, message: "Correction sent for approval" } : result;
}

// ---------------------------------------------------------------- homework

export async function createHomework(form: FormData): Promise<Result> {
  // Each choice is "section:subject". One request per subject; the key makes a repeat safe.
  const groups = new Map<string, string[]>();
  for (const pair of form.getAll("pairs")) {
    const [section, subject] = String(pair).split(":");
    groups.set(subject, [...(groups.get(subject) ?? []), section]);
  }
  if (!groups.size) return { success: false, message: "Choose at least one section." };
  const base = { title: field(form, "title"), details: field(form, "details"), link: field(form, "link"), dueOn: field(form, "dueOn") };
  for (const [subject, sections] of groups) {
    const result = await mutate<HomeworkItem[]>("/homework", "POST", { ...base, subject, sections, clientKey: `${field(form, "clientKey")}-${subject}` }, ["/teacher/homework"]);
    if (!result.success) return result;
  }
  return { success: true, message: "Homework sent" };
}

export async function updateHomework(id: string, form: FormData): Promise<Result> {
  return mutate<HomeworkItem>(`/homework/${seg(id)}`, "PATCH", { title: field(form, "title"), details: field(form, "details"), link: field(form, "link"), dueOn: field(form, "dueOn") }, ["/teacher/homework"]);
}

export async function deleteHomework(id: string): Promise<Result> {
  return mutate(`/homework/${seg(id)}`, "DELETE");
}

export async function saveHomeworkStatuses(id: string, rows: { student: string; status: HomeworkState }[]): Promise<Result> {
  return mutate<HomeworkDetail>(`/homework/${seg(id)}/statuses`, "PUT", { rows });
}

// ---------------------------------------------------------------- marks and remarks

export type MarkInput = { student: string; state: MarkState | null; theory: number | null; internal: number | null };

export async function saveMarks(paper: string, rows: MarkInput[]): Promise<Result> {
  return mutate<MarkSheet>(`/marks/papers/${seg(paper)}`, "PUT", { rows });
}

export async function submitMarks(paper: string): Promise<Result> {
  return mutate<MarkSheet>(`/marks/papers/${seg(paper)}`, "PUT", { rows: [], submit: true }, ["/teacher/marks"]);
}

export type RemarkInput = { student: string; remark: string; skills: { name: string; level: SkillLevel | null }[] };

export async function saveRemarks(exam: string, section: string, rows: RemarkInput[]): Promise<Result> {
  return mutate<RemarkSheet>("/marks/remarks", "PUT", { exam, section, rows });
}

// ---------------------------------------------------------------- leave

export async function decideStudentLeave(id: string, status: "approved" | "rejected", form?: FormData): Promise<Result> {
  return mutate<StudentLeave>(`/leaves/student/${seg(id)}/decide`, "POST", { status, note: form ? field(form, "note") : "" }, ["/teacher", "/teacher/leaves"]);
}

export async function applyForLeave(form: FormData): Promise<Result> {
  const from = field(form, "from");
  const to = field(form, "to") || from;
  if (to < from) return { success: false, message: "The last day is before the first day." };
  return mutate<StaffLeave>("/leaves/staff", "POST", { type: field(form, "type"), from, to, reason: field(form, "reason") }, ["/teacher/leaves"]);
}

export async function cancelMyLeave(id: string): Promise<Result> {
  return mutate(`/leaves/${seg(id)}/cancel`, "POST", undefined, ["/teacher/leaves"]);
}

// ---------------------------------------------------------------- notices

export async function sendNotice(form: FormData): Promise<Result> {
  const sections = form.getAll("sections").map(String);
  if (!sections.length) return { success: false, message: "Choose at least one section." };
  return mutate<Notice>(
    "/notices",
    "POST",
    { title: field(form, "title"), body: field(form, "body"), audience: "sections", sections, needsAck: form.get("needsAck") === "on", pinned: false, clientKey: field(form, "clientKey") },
    ["/teacher/notices"],
  );
}
