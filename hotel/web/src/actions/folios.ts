"use server";

import { mutate } from "@/api/base";
import type { BillTo, Folio, ManualChargeKind, StayDetail } from "@/lib/types";

const PATHS = ["/"];
const seg = encodeURIComponent;

export async function addFolio(stay: string, body: { label: string; billTo?: Partial<BillTo> }) {
  return mutate<Folio>(`/stays/${seg(stay)}/folios`, "POST", body, PATHS);
}

export async function saveFolio(folio: string, body: { label?: string; billTo?: BillTo }) {
  return mutate<Folio>(`/folios/${seg(folio)}`, "PATCH", body, PATHS);
}

export async function addCharge(folio: string, body: { clientKey: string; kind: ManualChargeKind; description: string; qty: number; unitPaise: number }) {
  return mutate<Folio>(`/folios/${seg(folio)}/charges`, "POST", body, PATHS);
}

export async function voidCharge(charge: string, reason: string) {
  return mutate<Folio>(`/charges/${seg(charge)}/void`, "POST", { reason }, PATHS);
}

export async function moveItems(folio: string, body: { chargeIds: string[]; paymentIds?: string[]; to: string }) {
  return mutate<Folio>(`/folios/${seg(folio)}/move`, "POST", body, PATHS);
}

export async function splitCharge(charge: string, body: { amountPaise: number; to: string }) {
  return mutate<Folio>(`/charges/${seg(charge)}/split`, "POST", body, PATHS);
}

/** `value` is basis points for percent, paise for amount. 0 removes the discount. */
export async function discountFolio(folio: string, body: { kind: "percent" | "amount"; value: number; scope: "room" | "all"; reason: string }) {
  return mutate<Folio>(`/folios/${seg(folio)}/discount`, "POST", body, PATHS);
}

export async function postNights(stay: string) {
  return mutate<StayDetail>(`/stays/${seg(stay)}/post-nights`, "POST", {}, PATHS);
}
