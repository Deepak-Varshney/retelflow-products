"use server";

import { mutate } from "@/api/base";
import { field, refuse } from "@/components/desk/two/action-utils";
import type { Certificate } from "@/lib/types";

export async function issueCertificate(form: FormData) {
  if (!field(form, "student")) return refuse("Choose a student.");
  const kind = field(form, "kind");
  const body: Record<string, string> = { student: field(form, "student"), kind, purpose: field(form, "purpose") };
  const extra = kind === "transfer" ? ["leftOn", "conduct", "reasonForLeaving", "overrideDues"] : kind === "character" ? ["conduct"] : [];
  for (const key of extra) if (field(form, key)) body[key] = field(form, key);
  return mutate<Certificate>("/certificates", "POST", body, ["/certificates"]);
}
