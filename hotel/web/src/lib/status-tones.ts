import type { Tone } from "@/components/kit/layout";

const tones = (tone: Tone, ...keys: string[]) => Object.fromEntries(keys.map((key) => [key, tone]));

/** The colour each status value uses everywhere. Unlisted values are neutral. Pass LABELS[status] as the badge text. */
export const STATUS_TONES: Record<string, Tone> = {
  ...tones("success", "active", "sent", "clean", "inspected", "vacant_ready", "in_house", "done", "delivered", "ready", "issued", "confirmed"),
  ...tones("warning", "dirty", "vacant_dirty", "occupied_dirty", "placed", "open", "waiting", "no_show", "arrival_due"),
  ...tones("info", "cleaning", "doing", "preparing", "in_progress", "accepted", "occupied_ready", "booked"),
  ...tones("danger", "failed", "urgent", "void", "cancelled", "overdue"),
};
