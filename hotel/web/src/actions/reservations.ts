"use server";

import { api, mutate } from "@/api/base";
import type { PickerOption } from "@/components/kit";
import type { Paged } from "@/lib/base-types";
import type { Availability, BillingMode, Day, Guest, Id, PaymentMethod, Quote, ReservationDetail, Source } from "@/lib/types";

export type BookingLine = {
  type: Id;
  ratePlan: Id;
  room?: Id;
  rooms?: number;
  adults: number;
  children: number;
  infants: number;
  manualPaise?: number;
  manualIncludesTax?: boolean;
};
export type DepositInput = { amountPaise: number; method: PaymentMethod; reference?: string };
export type BookingInput = {
  clientKey: string;
  guest: { _id: Id } | { name: string; phone: string; email?: string; nationality?: string };
  checkIn: Day;
  checkOut: Day;
  lines: BookingLine[];
  source: Source;
  sourceRef?: string;
  groupName?: string;
  company?: string;
  billing?: BillingMode;
  eta?: string;
  notes?: string;
  deposit?: DepositInput;
};

const LISTS = ["/front-desk", "/calendar", "/reservations"];

export async function getAvailability(checkIn: Day, checkOut: Day) {
  return api<Availability>("/availability", { query: { checkIn, checkOut } });
}

export async function getQuote(checkIn: Day, checkOut: Day, lines: BookingLine[]) {
  return api<Quote>("/quote", { method: "POST", body: { checkIn, checkOut, lines } });
}

export async function createReservation(booking: BookingInput) {
  return mutate<ReservationDetail>("/reservations", "POST", booking, LISTS);
}

export async function addRooms(id: Id, body: { clientKey: string; checkIn: Day; checkOut: Day; lines: BookingLine[] }) {
  return mutate<ReservationDetail>(`/reservations/${id}/rooms`, "POST", body, [...LISTS, `/reservations/${id}`]);
}

export async function updateReservation(id: Id, form: FormData) {
  const body: Record<string, string> = {};
  for (const key of ["groupName", "company", "source", "sourceRef", "notes"]) body[key] = String(form.get(key) ?? "").trim();
  const guest = String(form.get("guest") ?? "");
  if (guest) body.guest = guest;
  return mutate(`/reservations/${id}`, "PATCH", body, [...LISTS, `/reservations/${id}`]);
}

export async function findGuests(search: string): Promise<PickerOption[]> {
  const result = await api<Paged<Guest>>("/guests", { query: { search, limit: 8 } });
  return result.success ? result.data.items.map((g) => ({ value: g._id, label: g.name, hint: g.phone })) : [];
}
