"use server";

import { mutate } from "@/api/base";
import { field, jsonRows, list, refuse, seg, ticked } from "@/components/desk/two/action-utils";
import type { ExamDetail, ExamStatus } from "@/lib/types";

const paths = (id: string) => ["/exams", `/exams/${id}`];

/** `mode` limits what is sent: sections and weights are fixed once marks entry opens. */
export async function saveExam(id: string | null, mode: "create" | "draft" | "open", form: FormData) {
  if (field(form, "endDate") < field(form, "startDate")) return refuse("The last day is before the first day.");
  const body: Record<string, unknown> = { name: field(form, "name"), startDate: field(form, "startDate"), endDate: field(form, "endDate") };
  if (mode !== "open") {
    const components = jsonRows(form, "components").filter((c) => c.exam).map((c) => ({ exam: String(c.exam), weight: Number(c.weight) || 0 }));
    const ownWeight = 100 - components.reduce((sum, c) => sum + c.weight, 0);
    if (components.some((c) => c.weight <= 0) || ownWeight <= 0) return refuse("Weights must add up to 100, and every exam needs a share.");
    if (new Set(components.map((c) => c.exam)).size < components.length) return refuse("The same earlier exam is listed twice.");
    const sections = list(form, "sections");
    if (!sections.length) return refuse("Choose at least one section.");
    Object.assign(body, { kind: field(form, "kind"), scale: field(form, "scale"), passSeparately: ticked(form, "passSeparately"), sections, components, ownWeight });
  }
  if (mode === "create") Object.assign(body, { defaultMaxTheory: Number(field(form, "defaultMaxTheory")) || 0, defaultMaxInternal: Number(field(form, "defaultMaxInternal")) || 0 });
  return mutate<ExamDetail>(id ? `/exams/${seg(id)}` : "/exams", id ? "PATCH" : "POST", body, id ? paths(id) : ["/exams"]);
}

export async function deleteExam(id: string) {
  return mutate(`/exams/${seg(id)}`, "DELETE");
}

export async function setExamStatus(id: string, status: ExamStatus) {
  return mutate(`/exams/${seg(id)}/status`, "POST", { status }, paths(id));
}

export async function addMissingPapers(id: string) {
  return mutate(`/exams/${seg(id)}/papers`, "POST", {}, paths(id));
}

/** Saves one paper, and copies only its date and times to the others ticked. */
export async function savePaper(exam: string, paper: string, form: FormData) {
  const slot = { date: field(form, "date") || null, startTime: field(form, "startTime"), endTime: field(form, "endTime") };
  if (slot.startTime && slot.endTime && slot.endTime <= slot.startTime) return refuse("The paper ends before it starts.");
  const url = (id: string) => `/exams/${seg(exam)}/papers/${seg(id)}`;
  const result = await mutate(url(paper), "PATCH", { ...slot, room: field(form, "room"), maxTheory: Number(field(form, "maxTheory")), maxInternal: Number(field(form, "maxInternal")) || 0 }, paths(exam));
  if (!result.success) return result;
  const copies = await Promise.all(list(form, "also").map((id) => mutate(url(id), "PATCH", slot, paths(exam))));
  const failed = copies.filter((c) => !c.success).length;
  return failed ? refuse(`This paper is saved, but ${failed} other ${failed === 1 ? "section was" : "sections were"} not updated. Save again.`) : result;
}

export async function reopenPaper(exam: string, paper: string) {
  return mutate(`/exams/${seg(exam)}/papers/${seg(paper)}`, "PATCH", { status: "open" }, paths(exam));
}
