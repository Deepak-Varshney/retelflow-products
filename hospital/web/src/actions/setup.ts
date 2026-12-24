"use server";

import { saveSettings } from "@/actions/admin";
import { apiData, mutate } from "@/api/base";
import type { Paged, Result } from "@/lib/base-types";
import { toPaise } from "@/lib/format";
import type { AppointmentRow, Bed, Doctor, DoctorLeave, ScheduleBlock, Service, Ward } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const doctorPages = (id?: string) => ["/doctors", ...(id ? [`/doctors/${id}`] : []), "/reception", "/appointments"];
const WARD_PAGES = ["/wards", "/beds"];

export async function saveDoctor(id: string | null, form: FormData): Promise<Result<Doctor>> {
  const opdFeePaise = toPaise(form.get("opdFee"));
  const followUpFeePaise = toPaise(form.get("followUpFee"));
  if (opdFeePaise === null || followUpFeePaise === null) return { success: false, message: "Enter the fees in rupees, for example 500" };
  const keys = ["name", "qualification", "department", "regNo", "regCouncil", "room"];
  const body = {
    ...Object.fromEntries(keys.map((key) => [key, field(form, key)])),
    tokenCode: field(form, "tokenCode").toUpperCase(),
    opdFeePaise,
    followUpFeePaise,
    followUpDays: Number(field(form, "followUpDays")),
    slotMinutes: Number(field(form, "slotMinutes")),
    // Absent when the person editing cannot see logins, so the link stays as it is.
    ...(form.has("user") ? { user: field(form, "user") || null } : {}),
    ...(form.has("active") ? { active: field(form, "active") === "true" } : {}),
  };
  return mutate<Doctor>(id ? `/doctors/${id}` : "/doctors", id ? "PATCH" : "POST", body, doctorPages(id ?? undefined));
}

export async function saveSchedule(id: string, schedule: ScheduleBlock[]) {
  return mutate<Doctor>(`/doctors/${id}`, "PATCH", { schedule }, doctorPages(id));
}

/** `added` are the new days, so the desk is told how many booked patients to call. */
export async function saveLeaves(id: string, leaves: DoctorLeave[], added: string[]): Promise<Result<Doctor> & { toCall?: number }> {
  const result = await mutate<Doctor>(`/doctors/${id}/leaves`, "PUT", { leaves }, doctorPages(id));
  if (!result.success || !added.length) return result;
  const days = [...added].sort();
  const booked = await apiData<Paged<AppointmentRow>>("/appointments", { items: [], total: 0, page: 1, limit: 1 }, { doctor: id, from: days[0], to: days.at(-1), status: "booked", limit: 1 });
  return { ...result, toCall: booked.total };
}

export async function saveService(id: string | null, form: FormData): Promise<Result<Service>> {
  const pricePaise = toPaise(form.get("price"));
  if (pricePaise === null) return { success: false, message: "Enter the price in rupees, for example 250" };
  const body = { name: field(form, "name"), code: field(form, "code").toUpperCase(), group: field(form, "group"), pricePaise, taxRate: Number(field(form, "taxRate")), active: field(form, "active") !== "false" };
  return mutate<Service>(id ? `/services/${id}` : "/services", id ? "PATCH" : "POST", body, ["/services"]);
}

export async function saveWard(id: string | null, form: FormData): Promise<Result<Ward>> {
  const ratePaise = toPaise(form.get("rate"));
  if (ratePaise === null) return { success: false, message: "Enter the day rate in rupees, for example 1500" };
  const body = {
    name: field(form, "name"),
    type: field(form, "type"),
    floor: field(form, "floor"),
    ratePaise,
    active: field(form, "active") !== "false",
    // Absent when the person editing cannot see logins, so the nurses stay as they are.
    ...(form.has("nursesShown") ? { nurses: form.getAll("nurses").map(String) } : {}),
  };
  return mutate<Ward>(id ? `/wards/${id}` : "/wards", id ? "PATCH" : "POST", body, WARD_PAGES);
}

/** "1-8" becomes 1 to 8, with an optional prefix: "G1-G8". Commas separate the rest. */
function bedLabels(text: string): string[] {
  return [...new Set(
    text.split(",").map((part) => part.trim()).filter(Boolean).flatMap((part) => {
      const range = part.match(/^([A-Za-z-]*?)(\d+)\s*(?:-|to)\s*([A-Za-z-]*?)(\d+)$/);
      if (!range || (range[3] && range[3] !== range[1])) return [part];
      const [from, to] = [Number(range[2]), Number(range[4])];
      if (to < from || to - from > 60) return [part];
      return Array.from({ length: to - from + 1 }, (_, i) => `${range[1]}${String(from + i).padStart(range[2].length, "0")}`);
    }),
  )];
}

export async function addBeds(ward: string, form: FormData): Promise<Result<Bed[]>> {
  const labels = bedLabels(field(form, "labels"));
  if (!labels.length) return { success: false, message: "Enter at least one bed number" };
  if (labels.length > 50) return { success: false, message: "Add up to 50 beds at a time" };
  const result = await mutate<Bed[]>(`/wards/${ward}/beds`, "POST", { labels }, WARD_PAGES);
  return result.success ? { ...result, message: labels.length === 1 ? `Bed ${labels[0]} added` : `${labels.length} beds added` } : result;
}

export async function saveBed(id: string, form: FormData) {
  const body: Record<string, string> = { label: field(form, "label"), note: field(form, "note") };
  if (form.has("status")) body.status = field(form, "status");
  return mutate<Bed>(`/beds/${id}`, "PATCH", body, WARD_PAGES);
}

export async function deleteBed(id: string) {
  return mutate(`/beds/${id}`, "DELETE", undefined, WARD_PAGES);
}

export async function saveHospitalSettings(form: FormData) {
  const texts = ["registrationNo", "drugLicenceNo", "printHeader", "printFooter", "privacyNotice"];
  const numbers = ["lateGraceMinutes", "maxDiscountPct", "expiryAlertDays"];
  return saveSettings({
    ...Object.fromEntries(texts.map((key) => [key, field(form, key)])),
    ...Object.fromEntries(numbers.map((key) => [key, Number(field(form, key))])),
    labPayFirst: field(form, "labPayFirst") === "true",
    ipdMedicineTaxExempt: field(form, "ipdMedicineTaxExempt") === "true",
  });
}
