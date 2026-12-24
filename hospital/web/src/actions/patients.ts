"use server";

import { api, mutate } from "@/api/base";
import type { Paged } from "@/lib/base-types";
import type { BloodGroup, DuplicateMatch, Patient, PatientRow, Sex } from "@/lib/types";

export type PatientInput = {
  name: string;
  sex: Sex;
  phone: string;
  dob?: string;
  ageYears?: number;
  altPhone: string;
  guardianName: string;
  address: string;
  city: string;
  pincode: string;
  bloodGroup: BloodGroup | null;
  messageConsent: boolean;
  noticeGiven?: boolean;
};

export async function searchPatients(q: string): Promise<PatientRow[]> {
  const result = await api<Paged<PatientRow>>("/patients", { query: { q, limit: 8 } });
  return result.success ? result.data.items : [];
}

export async function findDuplicates(query: { name: string; phone: string; dob: string; ageYears: string }): Promise<DuplicateMatch[]> {
  const result = await api<DuplicateMatch[]>("/patients/duplicates", { query });
  return result.success ? result.data : [];
}

export async function createPatient(input: PatientInput, confirmDuplicate: boolean, requestKey: string) {
  return mutate<Patient>("/patients", "POST", { ...input, confirmDuplicate, requestKey }, ["/patients"]);
}

export async function savePatient(id: string, input: PatientInput) {
  return mutate<Patient>(`/patients/${id}`, "PATCH", input, ["/patients", `/patients/${id}`]);
}
