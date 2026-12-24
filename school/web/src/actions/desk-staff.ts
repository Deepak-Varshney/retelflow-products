"use server";

import { mutate } from "@/api/base";
import type { RequestStatus, StaffDay, StaffDayStatus } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function saveStaff(id: string | null, form: FormData) {
  const body: Record<string, unknown> = Object.fromEntries(["name", "phone", "email", "kind", "designation", "department", "joinedOn", "address", "qualification"].map((key) => [key, field(form, key)]));
  body.leaveAllowed = Object.fromEntries(["casual", "sick", "earned"].map((key) => [key, Number(field(form, key)) || 0]));
  return mutate<{ _id: string }>(id ? `/staff/${id}` : "/staff", id ? "PATCH" : "POST", body, ["/staff", ...(id ? [`/staff/${id}`] : [])]);
}

export async function endService(id: string, form: FormData) {
  return mutate(`/staff/${id}/leave-service`, "POST", { leftOn: field(form, "leftOn") }, ["/staff", `/staff/${id}`]);
}

export async function saveStaffDay(day: { date: string; version: number | null; rows: { staff: string; status: StaffDayStatus; inTime: string; note: string }[] }) {
  return mutate<StaffDay>("/staff-attendance", "PUT", day, ["/staff-attendance", "/substitutions", "/office", "/principal"]);
}

/** `staff` is set when the office records leave for someone else. */
export async function applyLeave(staff: string | null, form: FormData) {
  const body = { type: field(form, "type"), from: field(form, "from"), to: field(form, "to") || field(form, "from"), reason: field(form, "reason"), ...(staff ? { staff } : {}) };
  return mutate("/leaves/staff", "POST", body, ["/my-leave", "/approvals", ...(staff ? [`/staff/${staff}`] : [])]);
}

export async function cancelLeave(id: string) {
  return mutate(`/leaves/${id}/cancel`, "POST", undefined, ["/my-leave", "/substitutions"]);
}

export async function decideStaffLeave(id: string, status: Extract<RequestStatus, "approved" | "rejected">, note = "") {
  return mutate(`/leaves/staff/${id}/decide`, "POST", { status, note }, ["/approvals", "/substitutions", "/principal", "/staff-attendance"]);
}

export async function decideCorrection(id: string, status: Extract<RequestStatus, "approved" | "rejected">) {
  return mutate(`/attendance/corrections/${id}/decide`, "POST", { status }, ["/approvals", "/attendance", "/principal"]);
}
