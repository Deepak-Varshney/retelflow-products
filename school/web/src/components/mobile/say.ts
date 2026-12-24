import { addDays, label, shortDate } from "@/lib/format";
import { LABELS } from "@/lib/types";

/** The words shown for an enum value. */
export const say = (value: string) => LABELS[value] ?? label(value);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const percentText = (value: number | null | undefined) => (value === null || value === undefined ? "-" : `${Number(value.toFixed(1))}%`);

/** 1 is Monday, 7 is Sunday. */
export const weekdayOf = (day: string) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

export const toMinutes = (clock: string) => {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + (m || 0);
};

export const nowMinutes = () => toMinutes(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()));

/** "13:05" to "1:05 pm". `bare` leaves the am or pm out, for narrow columns. */
export function clock(value: string, bare = false) {
  if (!value) return "";
  const total = toMinutes(value);
  const text = `${Math.floor(total / 60) % 12 || 12}:${String(total % 60).padStart(2, "0")}`;
  return bare ? text : `${text} ${total < 720 ? "am" : "pm"}`;
}

export const dayName = (day: string) => new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
export const longDay = (day: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

const daysApart = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** "Today", "Tomorrow", "Yesterday", a weekday within the week, or the date. */
export function nearDay(day: string, today: string) {
  const apart = daysApart(today, day);
  if (apart === 0) return "Today";
  if (apart === 1) return "Tomorrow";
  if (apart === -1) return "Yesterday";
  return apart > 1 && apart < 7 ? dayName(day) : longDay(day);
}

export const dueText = (day: string, today: string) => {
  const apart = daysApart(today, day);
  if (apart < -1) return `Due ${longDay(day)}`;
  return `Due ${nearDay(day, today).replace(/^(To|Yes)/, (w) => w.toLowerCase())}`;
};

export const rollText = (rollNo: number | null) => (rollNo === null ? "" : String(rollNo));

export const leaveDays = (from: string, to: string) => (from === to ? shortDate(from) : `${shortDate(from)} to ${shortDate(to)}`);

/** The next days the institution is open, starting tomorrow. */
export function nextWorkingDays(today: string, workingDays: number[], count = 3): string[] {
  const days: string[] = [];
  for (let i = 1; i <= 14 && days.length < count; i++) {
    const day = addDays(today, i);
    if (!workingDays.length || workingDays.includes(weekdayOf(day))) days.push(day);
  }
  return days;
}

/** What an attendance figure means for the family, in one line. */
export function attendanceAdvice(percent: number | null, minimum: number, attended: number, total: number, unit: "day" | "lesson" = "day") {
  if (percent === null || !total) return "Attendance shows here once it is first marked.";
  if (minimum <= 0) return "";
  if (percent >= minimum) {
    const spare = Math.floor((attended * 100) / minimum - total);
    return spare > 0 ? `Above the ${minimum}% minimum, with room to miss ${plural(spare, `more ${unit}`)}.` : `Just at the ${minimum}% minimum. Every ${unit} counts now.`;
  }
  if (minimum >= 100) return `Below the ${minimum}% minimum.`;
  const needed = Math.ceil((minimum * total - 100 * attended) / (100 - minimum));
  return `Below the ${minimum}% minimum. ${plural(needed, unit)} in a row will bring it back.`;
}
