"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { ForeignReport, Id } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const save = (id: Id, body: Record<string, unknown>) => mutate<ForeignReport>(`/foreign-reports/${encodeURIComponent(id)}`, "PATCH", body, ["/foreign-guests", "/front-desk"]);

export async function markArrivalFiled(id: Id, form: FormData): Promise<Result<ForeignReport>> {
  const arrivalReference = field(form, "arrivalReference");
  if (!arrivalReference) return { success: false, message: "Enter the reference number from the portal." };
  return save(id, { arrivalReference });
}

export async function markDepartureFiled(id: Id): Promise<Result<ForeignReport>> {
  return save(id, { departureFiled: true });
}

export async function saveForeignDetails(id: Id, form: FormData): Promise<Result<ForeignReport>> {
  const keys = ["visaNumber", "visaType", "arrivedFrom", "purpose", "previousStay", "nextDestination", "contactPhone", "contactEmail", "remarks"];
  return save(id, Object.fromEntries(keys.filter((key) => form.has(key)).map((key) => [key, field(form, key)])));
}
