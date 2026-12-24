import {
  AirVent, AlarmClock, Armchair, Bath, BrickWall, BrushCleaning, CircleQuestionMark, Clock, Droplets, GlassWater, KeyRound, Luggage, MessageSquare, Plug, Tv, WashingMachine, Wrench,
  type LucideIcon,
} from "lucide-react";
import type { RequestCategory, TicketCategory } from "@/lib/types";

export const REQUEST_ICONS: Record<RequestCategory, LucideIcon> = {
  towels: Bath, water: GlassWater, cleaning: BrushCleaning, laundry: WashingMachine, repair: Wrench, wake_up: AlarmClock, luggage: Luggage, late_check_out: Clock, other: MessageSquare,
};

export const TICKET_ICONS: Record<TicketCategory, LucideIcon> = {
  electrical: Plug, plumbing: Droplets, ac: AirVent, tv_wifi: Tv, furniture: Armchair, lock: KeyRound, civil: BrickWall, other: CircleQuestionMark,
};

function span(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h${minutes % 60 && minutes < 360 ? ` ${minutes % 60} min` : ""}`;
  const days = Math.floor(minutes / 1440);
  return `${days} day${days === 1 ? "" : "s"}`;
}

export const minutesSince = (moment: string) => Math.max(0, Math.floor((Date.now() - new Date(moment).getTime()) / 60000));
export const age = (moment: string) => (minutesSince(moment) < 1 ? "just now" : span(minutesSince(moment)));

/** "5 h left" or "2 h late". */
export function timeLeft(moment: string) {
  const minutes = Math.round((new Date(moment).getTime() - Date.now()) / 60000);
  return minutes >= 0 ? `${span(minutes)} left` : `${span(-minutes)} late`;
}

export const people = (p: { adults: number; children: number; extraBeds?: number }) =>
  [`${p.adults} adult${p.adults === 1 ? "" : "s"}`, p.children > 0 && `${p.children} child${p.children === 1 ? "" : "ren"}`, p.extraBeds && `${p.extraBeds} extra bed${p.extraBeds === 1 ? "" : "s"}`].filter(Boolean).join(", ");

/** crypto.randomUUID is missing on plain http pages, such as a phone opening the hotel's local address. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const whatsappHref = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`;

const byNumber = new Intl.Collator("en", { numeric: true }).compare;

/** Rows in floor order, then room order. */
export function byFloor<T extends { floor: string; number: string }>(rooms: T[]) {
  const floors = [...new Set(rooms.map((r) => r.floor))].sort(byNumber);
  return floors.map((floor) => ({ floor, label: /^\d+$/.test(floor) ? `Floor ${floor}` : floor || "Other rooms", rooms: rooms.filter((r) => r.floor === floor).sort((a, b) => byNumber(a.number, b.number)) }));
}
