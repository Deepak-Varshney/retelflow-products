"use server";

import { mutate } from "@/api/base";
import type { TaxRule } from "@/lib/types";

export async function addTaxRule(body: Omit<TaxRule, "_id">) {
  return mutate<TaxRule>("/tax-rules", "POST", body, ["/settings"]);
}

export async function deleteTaxRule(id: string) {
  return mutate(`/tax-rules/${encodeURIComponent(id)}`, "DELETE", undefined, ["/settings"]);
}
