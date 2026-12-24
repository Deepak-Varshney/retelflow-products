"use server";

import { apiData, mutate } from "@/api/base";
import type { Paged, Result } from "@/lib/base-types";
import type { Doctor, LabOrder, LabParameter, LabPriority, LabTest, LabTestOption, PatientRow } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const none = { items: [], total: 0, page: 1, limit: 12 };
const pages = (id?: string) => ["/lab", "/lab/verify", "/lab/orders", ...(id ? [`/lab/orders/${id}`] : [])];

export type ResultInput = { test: string; key: string; value: string };

export async function searchLabTests(query: string): Promise<LabTestOption[]> {
  return apiData<LabTestOption[]>("/lab-tests/search", [], { q: query });
}

export async function searchLabPatients(query: string): Promise<PatientRow[]> {
  return (await apiData<Paged<PatientRow>>("/patients", none, { q: query, limit: 12 })).items;
}

export async function searchLabDoctors(query: string): Promise<Doctor[]> {
  return (await apiData<Paged<Doctor>>("/doctors", none, { q: query, active: true, limit: 12 })).items;
}

export async function createLabOrder(input: { requestKey: string; patient: string; doctor?: string; referredBy?: string; tests: string[]; priority: LabPriority; clinicalNote: string }) {
  return mutate<LabOrder>("/lab-orders", "POST", input, pages());
}

export async function collectSample(id: string): Promise<Result<LabOrder>> {
  const result = await mutate<LabOrder>(`/lab-orders/${id}/collect`, "POST", {}, pages(id));
  return result.success && result.data?.sampleNo ? { ...result, message: `Sample ${result.data.sampleNo}. Write this number on the tube.` } : result;
}

export async function cancelLabOrder(id: string, form: FormData) {
  return mutate<LabOrder>(`/lab-orders/${id}/cancel`, "POST", { reason: field(form, "reason") }, pages(id));
}

export async function saveResults(id: string, input: { version: number; results: ResultInput[]; comment: string; final: boolean }) {
  return mutate<LabOrder>(`/lab-orders/${id}/results`, "PATCH", input, pages(id));
}

export async function verifyReport(id: string, version: number) {
  return mutate<LabOrder>(`/lab-orders/${id}/verify`, "POST", { version }, pages(id));
}

export async function reviseReport(id: string, input: { version: number; results: ResultInput[]; comment: string; reason: string }) {
  return mutate<LabOrder>(`/lab-orders/${id}/revise`, "POST", input, pages(id));
}

export async function saveLabTest(id: string | null, input: Omit<LabTest, "_id" | "parameters"> & { parameters: LabParameter[] }) {
  return mutate<LabTest>(id ? `/lab-tests/${id}` : "/lab-tests", id ? "PATCH" : "POST", input, ["/lab/tests"]);
}
