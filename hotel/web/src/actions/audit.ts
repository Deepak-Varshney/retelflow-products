"use server";

import { mutate } from "@/api/base";
import type { NightAudit } from "@/lib/types";

export async function runNightAudit(body: { businessDate: string; noShows: string[]; keep: string[] }) {
  return mutate<NightAudit>("/night-audit", "POST", body, ["/"]);
}
