"use server";

import { api, mutate } from "@/api/base";
import type { Paged } from "@/lib/base-types";
import type { Bill, Charge, Payment, PaymentMode, Service } from "@/lib/types";

/** Money goes against a bill, or against an admission as a deposit. */
export type MoneyTarget = { bill: string } | { admission: string };
export type MoneyInput = { mode: PaymentMode; amountPaise: number; reference: string };
export type BillInput = {
  patient: string;
  charges: string[];
  services: { service: string; qty: number }[];
  discountPaise: number;
  discountReason: string;
  payment?: MoneyInput;
};

const views = (target: MoneyTarget) => ["/billing", "/bills", "/payments", "bill" in target ? `/bills/${target.bill}` : `/admissions/${target.admission}`];

export async function searchServices(q: string): Promise<Service[]> {
  const result = await api<Paged<Service>>("/services", { query: { q, active: true, limit: 12 } });
  return result.success ? result.data.items : [];
}

export async function addCharge(input: { patient: string; admission?: string; service: string; qty: number; doctor?: string; date?: string }, requestKey: string) {
  return mutate<Charge>("/charges", "POST", { ...input, requestKey }, [`/patients/${input.patient}`, ...(input.admission ? [`/admissions/${input.admission}`] : [])]);
}

export async function cancelCharge(id: string, reason: string, page: string) {
  return mutate<Charge>(`/charges/${id}/cancel`, "POST", { reason }, [page]);
}

export async function createBill(input: BillInput, requestKey: string) {
  return mutate<Bill>("/bills", "POST", { ...input, requestKey }, ["/billing", "/bills", `/patients/${input.patient}`]);
}

export async function makeFinalBill(admission: string, discountPaise: number, discountReason: string, requestKey: string) {
  return mutate<Bill>(`/admissions/${admission}/final-bill`, "POST", { discountPaise, discountReason, requestKey }, ["/billing", "/bills", `/admissions/${admission}`]);
}

export async function creditBill(id: string, lines: { line: string; qty: number }[], reason: string, requestKey: string) {
  return mutate<Bill>(`/bills/${id}/credit`, "POST", { lines, reason, requestKey }, ["/bills", `/bills/${id}`]);
}

export async function cancelBill(id: string, reason: string) {
  return mutate<Bill>(`/bills/${id}/cancel`, "POST", { reason }, ["/bills", `/bills/${id}`, "/billing"]);
}

export async function takePayment(target: MoneyTarget, money: MoneyInput, requestKey: string) {
  return mutate<Payment>("/payments", "POST", { ...target, ...money, requestKey }, views(target));
}

export async function giveRefund(target: MoneyTarget, money: MoneyInput, reason: string, requestKey: string) {
  return mutate<Payment>("/refunds", "POST", { ...target, ...money, reason, requestKey }, views(target));
}
