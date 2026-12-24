"use server";

import { api, mutate } from "@/api/base";
import type { PickerOption } from "@/components/kit";
import type { Paged, Result } from "@/lib/base-types";
import type { GuestRequest, Id, RequestStatus, StayRow } from "@/lib/types";

const PATHS = ["/requests", "/front-desk"];

export async function updateRequest(id: Id, status: RequestStatus): Promise<Result<GuestRequest>> {
  return mutate<GuestRequest>(`/requests/${encodeURIComponent(id)}`, "PATCH", { status }, PATHS);
}

export async function logRequest(form: FormData): Promise<Result<GuestRequest>> {
  const stay = String(form.get("stay") ?? "");
  const category = String(form.get("category") ?? "");
  if (!stay) return { success: false, message: "Choose the guest or room." };
  if (!category) return { success: false, message: "Choose what they need." };
  return mutate<GuestRequest>("/requests", "POST", { stay, category, text: String(form.get("text") ?? "").trim() }, PATHS);
}

export async function searchInHouse(search: string): Promise<PickerOption[]> {
  const result = await api<Paged<StayRow>>("/stays", { query: { status: "in_house", search, limit: 10 } });
  if (!result.success) return [];
  return result.data.items.map((s) => ({ value: s._id, label: `${s.room.number}  ${s.guest.name}`, hint: s.type.name }));
}
