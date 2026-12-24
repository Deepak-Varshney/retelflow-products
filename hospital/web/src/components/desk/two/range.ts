import { addDays, todayIST } from "@/lib/format";
import type { Params } from "@/lib/base-types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The dates from the URL, or the last `days` days. Swapped dates are put right, and the API takes a year at most. */
export function readRange(params: Params, days: number) {
  const today = todayIST();
  const to = DAY.test(params.to ?? "") ? params.to! : today;
  const from = DAY.test(params.from ?? "") ? params.from! : addDays(to < today ? to : today, 1 - days);
  const [start, end] = from <= to ? [from, to] : [to, from];
  const earliest = addDays(end, -365);
  return { from: start < earliest ? earliest : start, to: end, today };
}
