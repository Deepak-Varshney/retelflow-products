"use server";

import { mutate } from "@/api/base";
import type { Folio, Payment, PaymentKind, PaymentMethod } from "@/lib/types";

const seg = encodeURIComponent;

export async function takePayment(folio: string, body: { clientKey: string; kind: PaymentKind; method: PaymentMethod; amountPaise: number; reference?: string; dueFrom?: string }) {
  return mutate<Folio>(`/folios/${seg(folio)}/payments`, "POST", body, ["/"]);
}

export async function voidPayment(payment: string, reason: string) {
  return mutate<Payment>(`/payments/${seg(payment)}/void`, "POST", { reason }, ["/"]);
}

export async function clearCredit(payment: string, body: { method: Exclude<PaymentMethod, "credit">; reference: string }) {
  return mutate<Payment>(`/payments/${seg(payment)}/clear`, "POST", body, ["/"]);
}
