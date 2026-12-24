"use server";

import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { AllergyCheck, Consultation, LabOrder, LabPriority, LabTestOption, MedicineOption, RxItem, RxTemplate } from "@/lib/types";

const seg = encodeURIComponent;

export type ConsultFields = Pick<Consultation, "complaint" | "history" | "examination" | "diagnoses" | "items" | "advice" | "followUpOn" | "privateNote">;
export type TemplateFields = Pick<RxTemplate, "name" | "diagnoses" | "items" | "advice">;

/** Autosave. It refreshes nothing, so the doctor's typing is never replaced. */
export async function saveConsult(id: string, version: number, fields: ConsultFields) {
  return mutate<Consultation>(`/consultations/${seg(id)}`, "PATCH", { ...fields, version });
}

export async function signConsult(id: string, appointment: string, version: number, reason?: string) {
  return mutate<Consultation>(`/consultations/${seg(id)}/sign`, "POST", { version, ...(reason && { allergyAck: { reason } }) }, ["/doctor", `/doctor/consult/${appointment}`]);
}

export async function addConsultAddendum(id: string, appointment: string, text: string) {
  return mutate<Consultation>(`/consultations/${seg(id)}/addenda`, "POST", { text }, [`/doctor/consult/${appointment}`]);
}

export async function checkAllergies(patient: string, items: Pick<RxItem, "medicine" | "name">[]): Promise<Result<AllergyCheck>> {
  return api<AllergyCheck>("/allergy-check", { method: "POST", body: { patient, items: items.map(({ medicine, name }) => ({ ...(medicine && { medicine }), name })) } });
}

export async function searchMedicines(q: string): Promise<Result<MedicineOption[]>> {
  return api<MedicineOption[]>("/medicines/search", { query: { q } });
}

export async function searchTests(q: string): Promise<Result<LabTestOption[]>> {
  return api<LabTestOption[]>("/lab-tests/search", { query: { q } });
}

export async function orderTests(body: { requestKey: string; patient: string; doctor?: string; appointment?: string; admission?: string; tests: string[]; priority: LabPriority; clinicalNote: string }) {
  return mutate<LabOrder>("/lab-orders", "POST", body, [body.admission ? `/bedside/${body.admission}` : `/doctor/consult/${body.appointment}`]);
}

export async function cancelTests(order: string, path: string, reason: string) {
  return mutate<LabOrder>(`/lab-orders/${seg(order)}/cancel`, "POST", { reason }, [path]);
}

export async function markSeen(order: string) {
  return mutate<LabOrder>(`/lab-orders/${seg(order)}/seen`, "POST", undefined, ["/doctor", "/doctor/results"]);
}

export async function saveTemplate(id: string | null, fields: TemplateFields) {
  return mutate<RxTemplate>(id ? `/rx-templates/${seg(id)}` : "/rx-templates", id ? "PATCH" : "POST", fields, ["/doctor/templates"]);
}

export async function deleteTemplate(id: string) {
  return mutate(`/rx-templates/${seg(id)}`, "DELETE", undefined, ["/doctor/templates"]);
}
