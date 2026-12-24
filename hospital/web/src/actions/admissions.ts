"use server";

import { mutate } from "@/api/base";
import type { Admission, Bed, BedStatus } from "@/lib/types";

export type Attendant = { name: string; phone: string; relation: string };
export type AdmissionInput = {
  patient: string;
  doctor: string;
  coDoctors: string[];
  bed: string;
  appointment?: string;
  reason: string;
  provisionalDiagnosis: string;
  attendant: Attendant;
};

const views = (id: string) => [`/admissions/${id}`, "/admissions", "/beds", "/reception"];

export async function admitPatient(input: AdmissionInput, requestKey: string) {
  return mutate<Admission>("/admissions", "POST", { ...input, requestKey }, ["/admissions", "/beds", "/reception", `/patients/${input.patient}`]);
}

export async function changeAdmission(id: string, changes: { doctor?: string; coDoctors?: string[]; attendant?: Attendant }) {
  return mutate<Admission>(`/admissions/${id}`, "PATCH", changes, views(id));
}

export async function transferAdmission(id: string, bed: string, reason: string) {
  return mutate<Admission>(`/admissions/${id}/transfer`, "POST", { bed, reason }, views(id));
}

export async function leaveHospital(id: string, dueReason: string) {
  return mutate<Admission>(`/admissions/${id}/leave`, "POST", { dueReason: dueReason || undefined }, views(id));
}

export async function changeBed(id: string, changes: { status?: BedStatus; note?: string }) {
  return mutate<Bed>(`/beds/${id}`, "PATCH", changes, ["/beds", "/reception"]);
}
