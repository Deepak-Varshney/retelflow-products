"use server";

import { api, mutate } from "@/api/base";
import type { Paged, Result } from "@/lib/base-types";
import type { ConsentState, DocumentCheck, FeeCategory, Gender, GuardianRelation, LoginCreated, SocialCategory, StudentDetail, StudentRow } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const paths = (id: string) => [`/students/${id}`, "/students"];

export type GuardianInput = { guardian?: string; name: string; phone: string; email: string; occupation: string; relation: GuardianRelation; isPrimary: boolean };

export type StudentInput = {
  enquiry?: string;
  name: string;
  dob: string;
  gender: Gender;
  admittedOn: string;
  address: string;
  medicalNote: string;
  bloodGroup: string;
  previousSchool: string;
  socialCategory: SocialCategory;
  feeCategory: FeeCategory;
  penNumber: string;
  guardians: GuardianInput[];
  section: string;
  rollNo?: number;
  electives?: string[];
  dataConsent: ConsentState;
};

export async function admitStudent(input: StudentInput) {
  return mutate<StudentDetail>("/students", "POST", input, ["/students", "/enquiries", "/office", "/principal"]);
}

/** Children already on the register whose family uses this number. */
export async function familyByPhone(phone: string): Promise<{ guardian: string; children: { _id: string; name: string; section: string }[] } | null> {
  if (!/^\d{10}$/.test(phone)) return null;
  const result = await api<Paged<StudentRow>>("/students", { query: { q: phone, limit: 10 } });
  if (!result.success) return null;
  const rows = result.data.items.filter((s) => s.primaryGuardian?.phone.slice(-10) === phone);
  if (!rows.length) return null;
  return { guardian: rows[0].primaryGuardian!.name, children: rows.map((s) => ({ _id: s._id, name: s.name, section: s.section?.label ?? "" })) };
}

export async function saveStudent(id: string, form: FormData) {
  const keys = ["name", "dob", "gender", "admittedOn", "bloodGroup", "address", "medicalNote", "previousSchool", "socialCategory", "feeCategory", "penNumber"];
  return mutate(`/students/${id}`, "PATCH", Object.fromEntries(keys.filter((key) => form.has(key)).map((key) => [key, field(form, key)])), paths(id));
}

export async function saveGuardians(id: string, guardians: GuardianInput[]) {
  return mutate(`/students/${id}/guardians`, "PUT", guardians, paths(id));
}

export async function saveEnrolment(id: string, form: FormData) {
  const roll = field(form, "rollNo");
  return mutate(`/students/${id}/enrolment`, "PATCH", { section: field(form, "section"), rollNo: roll ? Number(roll) : undefined, electives: form.getAll("electives").map(String) }, paths(id));
}

export async function saveTransport(id: string, form: FormData) {
  const [route, stop] = field(form, "stop").split(":");
  return mutate(`/students/${id}/transport`, "PUT", route && stop ? { route, stop } : { route: null, stop: null }, [...paths(id), "/transport"]);
}

export async function saveDocuments(id: string, documents: DocumentCheck[]) {
  return mutate(`/students/${id}`, "PATCH", { documents }, [...paths(id), "/office"]);
}

export async function saveConsent(id: string, kind: "dataConsent" | "apaarConsent", form: FormData): Promise<Result> {
  const answer = field(form, "answer");
  if (answer !== "given" && answer !== "refused") return { success: false, message: "Choose the family's answer." };
  return mutate(`/students/${id}/consent`, "PUT", { [kind]: answer, by: field(form, "by") }, paths(id));
}

export async function saveApaarId(id: string, form: FormData) {
  return mutate(`/students/${id}`, "PATCH", { apaarId: field(form, "apaarId") }, paths(id));
}

export async function createLogin(kind: "students" | "guardians" | "staff", id: string, page: string, options: { reset?: boolean; roleKey?: string }): Promise<Result<LoginCreated>> {
  return mutate<LoginCreated>(`/${kind}/${id}/login`, "POST", { ...(options.reset ? { reset: true } : {}), ...(options.roleKey ? { roleKey: options.roleKey } : {}) }, [page]);
}
