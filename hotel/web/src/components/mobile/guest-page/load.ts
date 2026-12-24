import "server-only";
import { cache } from "react";
import { api } from "@/api/base";
import type { GuestMenu, GuestPage } from "@/lib/types";

const GONE = { success: false as const, message: "This link is no longer active. Please call the hotel." };
const valid = (token: string) => /^[\w-]{20,100}$/.test(token);

export const guestPage = cache(async (token: string) => (valid(token) ? api<GuestPage>(`/public/stay/${token}`) : GONE));
export const guestMenu = cache(async (token: string) => (valid(token) ? api<GuestMenu>(`/public/stay/${token}/menu`) : GONE));
