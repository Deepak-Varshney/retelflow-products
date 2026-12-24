import type { Day } from "@/lib/types";

export { daysBetween, guard, isDay, needsReference, newKey, nights, REFERENCE_LABEL, rupees, weekdayOf } from "../two/helpers";

export const later = (a: Day, b: Day) => (a > b ? a : b);
export const earlier = (a: Day, b: Day) => (a < b ? a : b);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "14:05" now in the hotel. */
export const clockIST = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date());

export const people = (s: { adults: number; children: number; infants?: number }) =>
  [plural(s.adults, "adult"), s.children && plural(s.children, "child", "children"), s.infants && plural(s.infants, "infant")].filter(Boolean).join(", ");

export function age(at: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  return minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : plural(Math.floor(minutes / 1440), "day");
}
