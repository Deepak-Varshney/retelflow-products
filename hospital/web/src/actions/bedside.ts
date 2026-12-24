"use server";

import { api, mutate } from "@/api/base";
import type { Paged, Result } from "@/lib/base-types";
import type { Admission, Charge, DischargeSummary, Dose, DoseStatus, LabOrder, MedicationOrder, ProgressNote, Route, Service, Vitals, WardBoard, WardType } from "@/lib/types";

const seg = encodeURIComponent;
const bedside = (admission: string) => [`/bedside/${admission}`, "/nurse"];

export type VitalValues = Partial<Record<"tempF" | "pulse" | "respRate" | "bpSys" | "bpDia" | "spo2" | "sugarMgDl" | "weightKg" | "heightCm" | "painScore", number>>;
export type OrderFields = { medicine: string | null; name: string; dose: string; route: Route; times: string[]; asNeeded: boolean; startOn: string; endOn: string | null; instructions: string };
export type DischargeFields = Pick<DischargeSummary, "dischargeType" | "finalDiagnosis" | "presentingHistory" | "hospitalCourse" | "procedures" | "investigations" | "conditionAtDischarge" | "items" | "advice" | "followUpOn">;
export type FreeBed = { _id: string; label: string; ward: string; type: WardType };

export async function saveVitals(body: VitalValues & { requestKey: string; patient: string; appointment?: string; admission?: string; note: string }) {
  const paths = body.admission ? bedside(body.admission) : ["/nurse", "/nurse/vitals", ...(body.appointment ? [`/doctor/consult/${body.appointment}`] : [])];
  return mutate<Vitals>("/vitals", "POST", body, [...paths, `/chart/${body.patient}`]);
}

export async function voidVitals(id: string, path: string, reason: string) {
  return mutate<Vitals>(`/vitals/${seg(id)}/void`, "POST", { reason }, [path]);
}

export async function recordDose(order: string, admission: string, body: { requestKey: string; date: string; time?: string; status: DoseStatus; givenAt: string; note: string }) {
  return mutate<Dose>(`/medication-orders/${seg(order)}/doses`, "POST", body, bedside(admission));
}

export async function voidDose(dose: string, admission: string, reason: string) {
  return mutate<Dose>(`/doses/${seg(dose)}/void`, "POST", { reason }, bedside(admission));
}

export async function addNote(admission: string, requestKey: string, text: string) {
  return mutate<ProgressNote>(`/admissions/${seg(admission)}/notes`, "POST", { requestKey, text }, bedside(admission));
}

export async function addNoteAddendum(note: string, admission: string, text: string) {
  return mutate<ProgressNote>(`/notes/${seg(note)}/addenda`, "POST", { text }, bedside(admission));
}

export async function orderMedicine(admission: string, requestKey: string, fields: OrderFields, reason?: string) {
  return mutate<MedicationOrder>(`/admissions/${seg(admission)}/medication-orders`, "POST", { ...fields, requestKey, ...(reason && { allergyAck: { reason } }) }, bedside(admission));
}

export async function stopMedicine(order: string, admission: string, reason: string) {
  return mutate<MedicationOrder>(`/medication-orders/${seg(order)}/stop`, "POST", { reason }, bedside(admission));
}

export async function collectSample(order: string, admission: string) {
  return mutate<LabOrder>(`/lab-orders/${seg(order)}/collect`, "POST", undefined, bedside(admission));
}

export async function searchServices(q: string): Promise<Result<Paged<Service>>> {
  return api<Paged<Service>>("/services", { query: { q, active: true, limit: 20 } });
}

export async function addCharge(body: { requestKey: string; patient: string; admission: string; service: string; qty: number }) {
  return mutate<Charge>("/charges", "POST", body, bedside(body.admission));
}

export async function freeBeds(): Promise<Result<FreeBed[]>> {
  const board = await api<WardBoard>("/beds/board");
  if (!board.success) return board;
  return { success: true, data: board.data.wards.flatMap((w) => w.beds.filter((b) => b.status === "free").map((b) => ({ _id: b._id, label: b.label, ward: w.name, type: w.type }))) };
}

export async function transferBed(admission: string, bed: string, reason: string) {
  return mutate<Admission>(`/admissions/${seg(admission)}/transfer`, "POST", { bed, reason }, [...bedside(admission), "/doctor/rounds"]);
}

/** Autosave. It refreshes nothing, so typing is never replaced. */
export async function saveDischarge(admission: string, version: number, fields: DischargeFields) {
  return mutate<DischargeSummary>(`/admissions/${seg(admission)}/discharge`, "PATCH", { ...fields, version });
}

export async function signDischarge(admission: string, version: number, reason?: string) {
  return mutate<DischargeSummary>(`/admissions/${seg(admission)}/discharge/sign`, "POST", { version, ...(reason && { allergyAck: { reason } }) }, [`/bedside/${admission}/discharge`, ...bedside(admission)]);
}

export async function addDischargeAddendum(admission: string, text: string) {
  return mutate<DischargeSummary>(`/admissions/${seg(admission)}/discharge/addenda`, "POST", { text }, [`/bedside/${admission}/discharge`]);
}
