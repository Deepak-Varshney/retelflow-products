"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { GuestPage, RequestCategory } from "@/lib/types";

const TOKEN = /^[\w-]{20,100}$/;

async function send(token: string, path: string, method: "POST" | "PATCH", body: unknown): Promise<Result<GuestPage>> {
  if (!TOKEN.test(token)) return { success: false, message: "This link is no longer active. Please call the hotel." };
  return mutate<GuestPage>(`/public/stay/${token}${path}`, method, body, [`/g/${token}`]);
}

export async function askHotel(token: string, category: RequestCategory, text: string): Promise<Result<GuestPage>> {
  return send(token, "/requests", "POST", { category, text: text.trim().slice(0, 300) });
}

export async function saveArrivalDetails(token: string, form: FormData): Promise<Result<GuestPage>> {
  const body: Record<string, string> = {};
  // Saved answers are never sent back to this page, so an empty field means "no change".
  for (const key of ["phone", "email", "address", "city", "nationality", "eta"]) {
    const value = String(form.get(key) ?? "").trim();
    if (value) body[key] = value;
  }
  if (!Object.keys(body).length) return { success: false, message: "Fill in at least one detail." };
  return send(token, "/details", "PATCH", body);
}

export async function placeGuestOrder(token: string, order: { clientKey: string; items: { menuItem: string; qty: number; note?: string }[]; note: string }): Promise<Result<GuestPage>> {
  return send(token, "/orders", "POST", { ...order, note: order.note.trim() || undefined });
}
