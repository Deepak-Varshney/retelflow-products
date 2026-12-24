"use server";

import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { EnquiryStage } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const paths = (id?: string) => ["/enquiries", "/office", "/principal", ...(id ? [`/enquiries/${id}`] : [])];

export async function saveEnquiry(id: string | null, form: FormData) {
  const body: Record<string, unknown> = Object.fromEntries(["studentName", "guardianName", "phone", "email", "source", "address", "previousSchool"].map((key) => [key, field(form, key)]));
  for (const key of ["dob", "gender", "level", "followUpOn", "assignedTo"]) body[key] = field(form, key) || null;
  return mutate(id ? `/enquiries/${id}` : "/enquiries", id ? "PATCH" : "POST", body, paths(id ?? undefined));
}

export async function setEnquiryStage(id: string, stage: EnquiryStage, lostReason?: string) {
  return mutate(`/enquiries/${id}`, "PATCH", { stage, ...(lostReason ? { lostReason } : {}) }, paths(id));
}

export async function setFollowUp(id: string, followUpOn: string | null) {
  return mutate(`/enquiries/${id}`, "PATCH", { followUpOn }, paths(id));
}

/** Saves what was said and, when chosen, the day of the next call. */
export async function addEnquiryNote(id: string, form: FormData): Promise<Result> {
  const text = field(form, "text");
  if (!text) return { success: false, message: "Write a short note first." };
  const note = await mutate(`/enquiries/${id}/notes`, "POST", { text }, paths(id));
  if (!note.success || !form.has("followUpOn")) return note;
  const next = await mutate(`/enquiries/${id}`, "PATCH", { followUpOn: field(form, "followUpOn") || null }, paths(id));
  return next.success ? next : { success: true, message: "The note is saved, but the follow-up date is not. Set the date again." };
}

export async function deleteEnquiry(id: string) {
  return mutate(`/enquiries/${id}`, "DELETE", undefined, ["/enquiries", "/office"]);
}

export async function sendPublicEnquiry(slug: string, form: FormData): Promise<Result<{ number: string }>> {
  if (!form.get("consent")) return { success: false, message: "Tick the box to let the school contact you." };
  const keys = ["studentName", "guardianName", "phone", "email", "level", "previousSchool", "message", "website"];
  return api<{ number: string }>(`/public/enquiry/${encodeURIComponent(slug)}`, { method: "POST", body: { ...Object.fromEntries(keys.map((key) => [key, field(form, key)])), consent: true } });
}
