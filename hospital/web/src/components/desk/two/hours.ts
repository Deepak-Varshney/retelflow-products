import type { Doctor, ScheduleBlock } from "@/lib/types";

/** Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

export const hours = (block: Pick<ScheduleBlock, "from" | "to">) => `${clock(block.from)} to ${clock(block.to)}`;

/** One line for the list: today's sessions, leave, or not in. */
export function todayHours(doctor: Doctor, today: string) {
  if (doctor.leaves.some((l) => l.date === today)) return "On leave today";
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  const blocks = doctor.schedule.filter((b) => b.day === day);
  return blocks.length ? blocks.map(hours).join(", ") : "Not in today";
}
