"use server";

import { revalidatePath } from "next/cache";
import { api, mutate } from "@/api/base";
import { field, refuse, seg } from "@/components/desk/two/action-utils";
import type { PaymentMode, Receipt } from "@/lib/types";

export type PaymentInput = { student: string; amountPaise: number; mode: PaymentMode; reference: string; paidOn: string; idempotencyKey: string };
/** `unknown` means the reply was lost: the same input must be sent again, never a new one. */
export type CollectOutcome = { state: "done"; receipt: Receipt } | { state: "refused"; message: string } | { state: "unknown" };

// A sign-in or rate limit answer on a second try says nothing about the first one, so it counts as lost too.
const LOST_REPLY = /not responding|something went wrong|request failed|too many requests|sign in|signed|session|token/i;

export async function collectFee(input: PaymentInput): Promise<CollectOutcome> {
  const result = await api<Receipt>("/receipts", { method: "POST", body: input });
  revalidatePath("/fees/collect");
  if (!result.success) return LOST_REPLY.test(result.message) ? { state: "unknown" } : { state: "refused", message: result.message };
  if (result.data.status === "processing") return { state: "unknown" };
  if (result.data.status !== "posted") return { state: "refused", message: "This payment was not recorded. Check the balance and try again." };
  return { state: "done", receipt: result.data };
}

export async function cancelReceipt(id: string, form: FormData) {
  const reason = field(form, "reason");
  if (!reason) return refuse("Write a reason for cancelling.");
  const result = await mutate(`/receipts/${seg(id)}/cancel`, "POST", { reason }, ["/fees/receipts"]);
  return result.success ? { success: true, message: "Receipt cancelled. The amount is due again." } : result;
}

export async function confirmClaim(id: string) {
  return mutate(`/claims/${seg(id)}/decide`, "POST", { status: "confirmed" }, ["/fees/claims", "/accounts"]);
}

export async function rejectClaim(id: string, form: FormData) {
  const reason = field(form, "reason");
  if (!reason) return refuse("Write a reason. The family will see it.");
  return mutate(`/claims/${seg(id)}/decide`, "POST", { status: "rejected", reason }, ["/fees/claims", "/accounts"]);
}
