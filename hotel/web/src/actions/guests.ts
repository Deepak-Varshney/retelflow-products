"use server";

import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { Guest, GuestIdentity, Id } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const TEXT = ["name", "phone", "email", "nationality", "gender", "address", "city", "stateName", "company", "gstin", "preferences", "notes"];

export async function saveGuest(id: Id | null, form: FormData): Promise<Result<Guest>> {
  const body = { ...Object.fromEntries(TEXT.map((key) => [key, field(form, key)])), tags: form.getAll("tags").map(String) };
  return mutate<Guest>(id ? `/guests/${encodeURIComponent(id)}` : "/guests", id ? "PATCH" : "POST", body, ["/guests", ...(id ? [`/guests/${id}`] : [])]);
}

/** Every read of a full ID number is written to the activity log by the server. */
export async function readIdentity(id: Id): Promise<Result<GuestIdentity>> {
  return api<GuestIdentity>(`/guests/${encodeURIComponent(id)}/identity`);
}

export async function saveIdentity(id: Id, form: FormData): Promise<Result<Guest>> {
  return mutate<Guest>(`/guests/${encodeURIComponent(id)}/identity`, "PUT", {
    type: field(form, "type"),
    number: field(form, "number"),
    expiry: field(form, "expiry") || undefined,
    country: field(form, "country") || undefined,
  }, [`/guests/${id}`]);
}

export async function eraseIdentity(id: Id): Promise<Result<Guest>> {
  return mutate<Guest>(`/guests/${encodeURIComponent(id)}/identity`, "DELETE", undefined, [`/guests/${id}`]);
}
