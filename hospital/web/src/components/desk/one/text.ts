import { addDays, toPaise } from "@/lib/format";
import type { PatientBand, Sex } from "@/lib/types";

const SEX: Record<Sex, string> = { male: "M", female: "F", other: "Other" };

/** "UH000123, 42 y, M" */
export const patientMeta = (p: Pick<PatientBand, "uhid" | "age" | "sex">) => [p.uhid, p.age, SEX[p.sex]].filter(Boolean).join(", ");

/** "+919000000001" as "90000 00001". Masked and foreign numbers stay as they are. */
export const phoneText = (value: string) => value.replace(/^\+91(\d{5})(\d{5})$/, "$1 $2");

export const clock = (slot: string) => {
  const [h, m] = slot.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

export const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** Reads a typed amount. Empty is 0, a mistake is null. */
export const amount = (value: string) => (value.trim() ? toPaise(value) : 0);

/** Paise as a person types them: "1250" or "1250.50". */
export const typed = (paise: number) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));

export const AMOUNT_HELP = "Enter an amount such as 500 or 1250.50.";

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim();
  const [size, name] = n < 1000 ? [100, "hundred"] : n < 100000 ? [1000, "thousand"] : n < 10000000 ? [100000, "lakh"] : [10000000, "crore"];
  return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim();
}

export function amountInWords(paise: number) {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return `Rupees ${words(rupees) || "zero"}${rest ? ` and ${words(rest)} paise` : ""} only`;
}

/** A date range the server accepts: in order, and at most 366 days. `days` is how far back it starts by default. */
export function dayRange(from: string | undefined, to: string | undefined, today: string, days = 0) {
  const isDay = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
  const end = isDay(to) ? to! : isDay(from) && from! > today ? from! : today;
  const earliest = addDays(end, -365);
  const start = isDay(from) ? from! : addDays(end, -days);
  return { from: start > end ? end : start < earliest ? earliest : start, to: end };
}
