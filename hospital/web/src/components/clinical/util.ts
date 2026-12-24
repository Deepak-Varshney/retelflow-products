import type { LabOrder, ResultFlag, Route, Vitals } from "@/lib/types";

/** A UUID for one attempt at saving. `randomUUID` is missing on plain http, such as a phone on the ward's own network. */
export function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** "14:05" to "2:05 pm". */
export function clock(time: string | null): string {
  if (!time) return "When needed";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Hours and minutes in India for an ISO moment, "HH:mm". */
export const clockIST = (at: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
export const dayIST = (at: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(at));
/** An IST day and clock time as a moment. */
export const momentIST = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);

export const ROUTE_LABELS: Record<Route, string> = {
  oral: "By mouth", iv: "IV", im: "IM", sc: "SC", topical: "On skin", inhaled: "Inhaled", eye: "Eye", ear: "Ear", nasal: "Nose", rectal: "Rectal", other: "Other",
};

export type VitalKey = "tempF" | "pulse" | "bpSys" | "bpDia" | "spo2" | "respRate" | "sugarMgDl" | "weightKg" | "heightCm" | "painScore";
/** `min` and `max` only catch typing mistakes. They are not clinical limits. */
export const VITAL_FIELDS: { key: VitalKey; label: string; short: string; unit: string; decimals: number; min: number; max: number }[] = [
  { key: "tempF", label: "Temperature", short: "Temp", unit: "°F", decimals: 1, min: 75, max: 115 },
  { key: "pulse", label: "Pulse", short: "Pulse", unit: "/min", decimals: 0, min: 10, max: 300 },
  { key: "spo2", label: "SpO2", short: "SpO2", unit: "%", decimals: 0, min: 20, max: 100 },
  { key: "bpSys", label: "BP upper", short: "BP upper", unit: "mmHg", decimals: 0, min: 30, max: 300 },
  { key: "bpDia", label: "BP lower", short: "BP lower", unit: "mmHg", decimals: 0, min: 10, max: 200 },
  { key: "respRate", label: "Breathing rate", short: "Breaths", unit: "/min", decimals: 0, min: 2, max: 120 },
  { key: "sugarMgDl", label: "Blood sugar", short: "Sugar", unit: "mg/dL", decimals: 0, min: 5, max: 1500 },
  { key: "weightKg", label: "Weight", short: "Weight", unit: "kg", decimals: 1, min: 0.3, max: 400 },
  { key: "heightCm", label: "Height", short: "Height", unit: "cm", decimals: 1, min: 20, max: 250 },
  { key: "painScore", label: "Pain score", short: "Pain", unit: "of 10", decimals: 0, min: 0, max: 10 },
];

/** The filled readings of one set, blood pressure joined, in the order staff read them. */
export function readings(v: Vitals): { label: string; value: string; unit: string }[] {
  const out: { label: string; value: string; unit: string }[] = [];
  for (const f of VITAL_FIELDS) {
    if (f.key === "bpDia") continue;
    if (f.key === "bpSys") {
      if (v.bpSys !== null || v.bpDia !== null) out.push({ label: "BP", value: `${v.bpSys ?? "-"}/${v.bpDia ?? "-"}`, unit: "mmHg" });
    } else if (v[f.key] !== null) out.push({ label: f.short, value: String(v[f.key]), unit: f.unit });
  }
  return out;
}

export const FLAG_LABELS: Record<ResultFlag, string> = { low: "Low", normal: "In range", high: "High", critical_low: "Critical low", critical_high: "Critical high" };
export const isCritical = (flag: ResultFlag | null) => flag === "critical_low" || flag === "critical_high";
export const testNames = (order: LabOrder) => order.tests.map((t) => t.name).join(", ");
/** Critical orders first, then the newest. */
export const byUrgency = (a: LabOrder, b: LabOrder) => Number(b.hasCritical) - Number(a.hasCritical) || (b.resultedAt ?? b.orderedAt).localeCompare(a.resultedAt ?? a.orderedAt);
