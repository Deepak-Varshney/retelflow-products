import type { Result } from "@/lib/base-types";
import type { PaymentMethod } from "@/lib/types";

/** randomUUID needs https, and a tablet on the hotel Wi-Fi may use plain http. */
export function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return [...b].map((n) => n.toString(16).padStart(2, "0")).join("").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
}

/** Turns a dropped connection into a message, so the form stays open with its values and its key. */
export async function guard<T>(run: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await run();
  } catch {
    return { success: false, message: "The connection dropped. Try again. It will not be counted twice." };
  }
}

export const percent = (bps: number) => `${+(bps / 100).toFixed(2)}%`;

/** "7.5" to 750. Returns null when it is not a number. */
export const toBps = (value: FormDataEntryValue | string | null): number | null => (/^\d+(\.\d{1,2})?$/.test(String(value ?? "").trim()) ? Math.round(Number(value) * 100) : null);

export const rupees = (paise: number) => String(paise / 100);

export const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export const needsReference = (method: PaymentMethod) => method === "upi" || method === "card" || method === "bank" || method === "cheque";

export const REFERENCE_LABEL: Partial<Record<PaymentMethod, string>> = { upi: "UPI reference number", card: "Card slip number", bank: "Bank reference number", cheque: "Cheque number" };

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export const isDay = (value: string | undefined): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") && !Number.isNaN(Date.parse(value!));
export const nights = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

export const GSTIN_PATTERN = "[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][0-9A-Za-z][Zz][0-9A-Za-z]";

export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
  "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
