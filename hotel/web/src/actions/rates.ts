"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { RatePlan, RateRule } from "@/lib/types";

const PATHS = ["/rates"];
const seg = encodeURIComponent;

/** One price for the chosen dates of each room type. `null` goes back to the normal price. */
export async function setRateCells(types: { _id: string; name: string }[], dates: string[], pricePaise: number | null): Promise<Result> {
  const saved: string[] = [];
  for (const type of types) {
    const result = await mutate("/rates/cells", "PUT", { type: type._id, dates, pricePaise }, PATHS);
    if (!result.success) return { success: false, message: saved.length ? `Saved for ${saved.join(", ")}. ${type.name} was not saved: ${result.message}` : result.message };
    saved.push(type.name);
  }
  return { success: true };
}

export async function saveRateRule(id: string | null, body: Omit<RateRule, "_id" | "roomTypes"> & { roomTypes: string[] }) {
  return mutate<RateRule>(id ? `/rate-rules/${seg(id)}` : "/rate-rules", id ? "PATCH" : "POST", body, PATHS);
}

export async function deleteRateRule(id: string) {
  return mutate(`/rate-rules/${seg(id)}`, "DELETE", undefined, PATHS);
}

export async function saveRatePlan(id: string | null, body: Omit<RatePlan, "_id">) {
  return mutate<RatePlan>(id ? `/rate-plans/${seg(id)}` : "/rate-plans", id ? "PATCH" : "POST", body, PATHS);
}
