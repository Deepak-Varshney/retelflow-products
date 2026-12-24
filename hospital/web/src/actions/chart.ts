"use server";

import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { Allergy, AllergyStatus, Patient, PatientChart } from "@/lib/types";

const seg = encodeURIComponent;

export async function requestAccess(patient: string, reason: string) {
  return mutate<{ expiresAt: string }>(`/patients/${seg(patient)}/access`, "POST", { reason }, [`/chart/${patient}`, "/chart"]);
}

/** `path` is the page the change was made on, so its band shows the new answer. */
export async function saveAllergies(patient: string, path: string, allergyStatus: AllergyStatus, allergies: Allergy[]) {
  return mutate<Patient>(`/patients/${seg(patient)}/allergies`, "PATCH", { allergyStatus, allergies }, [path]);
}

export async function saveConditions(patient: string, path: string, conditions: string[]) {
  return mutate<Patient>(`/patients/${seg(patient)}/conditions`, "PATCH", { conditions }, [path]);
}

export async function olderEntries(patient: string, before: string): Promise<Result<PatientChart>> {
  return api<PatientChart>(`/patients/${seg(patient)}/chart`, { query: { before } });
}
