"use server";

import { mutate } from "@/api/base";
import type { Invoice } from "@/lib/types";

const seg = encodeURIComponent;

export async function issueInvoice(folio: string) {
  return mutate<Invoice>(`/folios/${seg(folio)}/invoice`, "POST", {}, ["/"]);
}

export async function creditNote(invoice: string, reason: string) {
  return mutate<Invoice>(`/invoices/${seg(invoice)}/credit-note`, "POST", { reason }, ["/"]);
}

export async function sendInvoice(invoice: string) {
  return mutate(`/invoices/${seg(invoice)}/send`, "POST", {});
}
