"use server";

import { api, apiData, mutate } from "@/api/base";
import type { Paged, Result } from "@/lib/base-types";
import type { AdmissionRow, Batch, Medicine, MedicationOrder, MedicineDetail, PatientRow, PaymentMode, Purchase, Sale, Supplier } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const none = { items: [], total: 0, page: 1, limit: 12 };
const STOCK_PAGES = ["/pharmacy", "/pharmacy/stock", "/pharmacy/reports"];

export type SaleInput = {
  requestKey: string;
  patient?: string;
  customerName: string;
  customerPhone: string;
  prescriberName: string;
  prescriberAddress: string;
  consultation?: string;
  admission?: string;
  lines: { medicine: string; units: number; batch?: string; discountPaise: number }[];
  payment?: { mode: PaymentMode; amountPaise: number; reference: string };
};

/** No clear answer from the server: the sale may or may not be saved, so the same key has to be sent again. */
const isUnsure = (message = "") => message.startsWith("The server is not responding") || message.startsWith("Request failed") || message.startsWith("Something went wrong");

export async function createSale(input: SaleInput): Promise<Result<Sale> & { unsure?: boolean }> {
  const result = await mutate<Sale>("/sales", "POST", input, [...STOCK_PAGES, "/pharmacy/sales"]);
  return result.success ? result : { ...result, unsure: isUnsure(result.message) };
}

export async function searchStock(query: string): Promise<Medicine[]> {
  return (await apiData<Paged<Medicine>>("/medicines", none, { q: query, active: true, limit: 12 })).items;
}

export async function loadStock(id: string): Promise<MedicineDetail | null> {
  return apiData<MedicineDetail | null>(`/medicines/${id}`, null);
}

export async function searchSalePatients(query: string): Promise<PatientRow[]> {
  return (await apiData<Paged<PatientRow>>("/patients", none, { q: query, limit: 12 })).items;
}

export async function searchInpatients(query: string): Promise<AdmissionRow[]> {
  const rows = await apiData<Paged<AdmissionRow>>("/admissions", none, { q: query, status: "admitted", limit: 12 });
  return rows.items;
}

export async function loadWardOrders(admission: string): Promise<MedicationOrder[]> {
  return apiData<MedicationOrder[]>(`/admissions/${admission}/medication-orders`, []);
}

export async function returnSale(id: string, input: { requestKey: string; lines: { line: string; units: number; restock: boolean }[]; reason: string }) {
  return mutate<Sale>(`/sales/${id}/return`, "POST", input, [...STOCK_PAGES, "/pharmacy/sales", `/pharmacy/sales/${id}`]);
}

export async function saveMedicine(id: string | null, form: FormData): Promise<Result<Medicine>> {
  const unitsPerPack = Number(field(form, "unitsPerPack"));
  const reorderUnits = Number(field(form, "reorderUnits") || 0);
  if (!Number.isInteger(unitsPerPack) || unitsPerPack < 1) return { success: false, message: "Units in a pack must be a whole number of 1 or more" };
  if (!Number.isInteger(reorderUnits) || reorderUnits < 0) return { success: false, message: "The reorder level must be a whole number" };
  const keys = ["name", "generic", "strength", "form", "manufacturer", "hsn", "schedule", "unit", "rack"];
  const body = {
    ...Object.fromEntries(keys.map((key) => [key, field(form, key)])),
    taxRate: Number(field(form, "taxRate")),
    unitsPerPack,
    reorderUnits,
    allergyGroups: field(form, "allergyGroups").split(",").map((word) => word.trim().toLowerCase()).filter(Boolean),
    active: field(form, "active") !== "false",
  };
  return mutate<Medicine>(id ? `/medicines/${id}` : "/medicines", id ? "PATCH" : "POST", body, [...STOCK_PAGES, ...(id ? [`/pharmacy/stock/${id}`] : [])]);
}

export async function adjustBatch(batch: string, medicine: string, form: FormData): Promise<Result<Batch>> {
  const count = Number(field(form, "units"));
  if (!Number.isInteger(count) || count < 1) return { success: false, message: "Enter how many units, as a whole number" };
  const change = field(form, "change");
  return mutate<Batch>(
    `/batches/${batch}/adjust`,
    "POST",
    { requestKey: field(form, "requestKey"), units: change === "add" ? count : -count, kind: change === "expired" ? "expired" : "adjust", reason: field(form, "reason") },
    [...STOCK_PAGES, `/pharmacy/stock/${medicine}`],
  );
}

export async function saveSupplier(id: string | null, form: FormData): Promise<Result<Supplier>> {
  const keys = ["name", "phone", "gstin", "drugLicenceNo", "address"];
  const body = { ...Object.fromEntries(keys.map((key) => [key, field(form, key)])), active: field(form, "active") !== "false" };
  return mutate<Supplier>(id ? `/suppliers/${id}` : "/suppliers", id ? "PATCH" : "POST", body, ["/pharmacy/purchases", "/pharmacy/purchases/new"]);
}

export type PurchaseInput = {
  requestKey: string;
  supplier: string;
  invoiceNo: string;
  invoiceOn: string;
  lines: { medicine: string; batchNo: string; expiry: string; packs: number; freePacks: number; packCostPaise: number; packMrpPaise: number; taxRate: number }[];
};

export async function createPurchase(input: PurchaseInput) {
  return mutate<Purchase>("/purchases", "POST", input, [...STOCK_PAGES, "/pharmacy/purchases"]);
}

/** The lines of one purchase, loaded when its row is opened. */
export async function loadPurchase(id: string): Promise<Result<Purchase>> {
  return api<Purchase>(`/purchases/${id}`);
}
