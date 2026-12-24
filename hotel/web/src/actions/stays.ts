"use server";

import { revalidatePath } from "next/cache";
import { api, mutate } from "@/api/base";
import type { DepositInput } from "@/actions/reservations";
import type { Result } from "@/lib/base-types";
import type { Day, FeePreview, Folio, Id, IdType, MoveOption, PaymentKind, PaymentMethod, StayDetail, VisitPurpose } from "@/lib/types";

export type OccupantInput = {
  guest?: Id;
  name: string;
  phone?: string;
  email?: string;
  nationality: string;
  gender?: string;
  address?: string;
  identity?: { type: IdType; number: string; expiry?: Day; country?: string };
  foreign?: {
    passportNumber: string;
    visaNumber: string;
    visaType: string;
    oci: boolean;
    arrivedFrom: string;
    purpose: VisitPurpose;
    previousStay: string;
    contactPhone?: string;
    contactEmail?: string;
    remarks?: string;
  };
};
export type CheckInInput = { occupants: OccupantInput[]; room?: Id; addEarlyFee: boolean; allowDirty?: boolean; deposit?: DepositInput & { clientKey: string } };
export type PaymentInput = { clientKey: string; kind: PaymentKind; method: PaymentMethod; amountPaise: number; reference?: string; dueFrom?: string };
export type StayInput = Partial<{ adults: number; children: number; infants: number; extraBeds: number; eta: string; notes: string; roomLocked: boolean; ratePlan: Id }>;

const seen = (id: Id) => [`/stays/${id}`, `/stays/${id}/check-out`, "/front-desk", "/calendar"];

export async function updateStay(id: Id, body: StayInput) {
  return mutate<StayDetail>(`/stays/${id}`, "PATCH", body, seen(id));
}

export async function checkInStay(id: Id, body: CheckInInput) {
  return mutate<StayDetail>(`/stays/${id}/check-in`, "POST", body, seen(id));
}

export async function changeDates(id: Id, body: { checkIn?: Day; checkOut: Day }) {
  return mutate<StayDetail>(`/stays/${id}/dates`, "PATCH", body, seen(id));
}

export async function getMoveOptions(id: Id) {
  return api<MoveOption[]>(`/stays/${id}/move-options`);
}

export async function moveStay(id: Id, body: { room: Id; reprice: boolean; reason?: string }) {
  return mutate<StayDetail>(`/stays/${id}/move`, "PATCH", body, seen(id));
}

export async function changeRates(id: Id, body: { from: Day; to: Day; nightlyPaise: number; includesTax: boolean; reason: string }) {
  return mutate<StayDetail>(`/stays/${id}/rates`, "PATCH", body, seen(id));
}

export async function getFeePreview(id: Id, kind: "cancel" | "no_show") {
  return api<FeePreview>(`/stays/${id}/cancel-preview`, { query: { kind } });
}

/** One stay after another, so a group's last room closes the booking. Stops at the first refusal. */
export async function cancelStays(ids: Id[], body: { kind: "cancel" | "no_show"; reason: string; waiveFee?: boolean }): Promise<Result> {
  for (const id of ids) {
    const result = await mutate(`/stays/${id}/cancel`, "POST", body, [...seen(id), "/reservations"]);
    if (!result.success) return { success: false, message: result.message };
  }
  return { success: true };
}

export async function reinstateStay(id: Id) {
  return mutate<StayDetail>(`/stays/${id}/reinstate`, "POST", {}, seen(id));
}

export async function postStayNights(id: Id) {
  return mutate<StayDetail>(`/stays/${id}/post-nights`, "POST", {}, seen(id));
}

/** A refusal can still have posted nights and the late fee, so the page is read again either way. */
export async function checkOutStay(id: Id, body: { addLateFee: boolean; nextDestinations?: { guest: Id; text: string }[] }) {
  const result = await mutate<StayDetail>(`/stays/${id}/check-out`, "POST", body, seen(id));
  if (!result.success) revalidatePath(`/stays/${id}/check-out`);
  return result;
}

export async function shareGuestLink(id: Id, body: { reset?: boolean; send?: boolean }) {
  return mutate<StayDetail>(`/stays/${id}/guest-link`, "POST", body, seen(id));
}

export async function recordStayPayment(stay: Id, folio: Id, body: PaymentInput) {
  return mutate<Folio>(`/folios/${folio}/payments`, "POST", body, [...seen(stay), `/folios/${folio}`]);
}
