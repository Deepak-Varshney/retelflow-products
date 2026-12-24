"use server";

import { mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import { LABELS, type Day, type Id, type Ticket, type TicketDetail, type TicketPriority, type TicketStatus } from "@/lib/types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const paths = (id?: Id) => ["/maintenance", "/housekeeping", "/housekeeping/board", "/rooms", ...(id ? [`/maintenance/${id}`] : [])];

export async function reportProblem(form: FormData): Promise<Result<Ticket>> {
  const room = field(form, "room");
  const area = field(form, "area");
  const category = field(form, "category");
  if (!room && !area) return { success: false, message: "Choose a room, or say where the problem is." };
  if (!category) return { success: false, message: "Choose what kind of problem it is." };
  const text = field(form, "title");
  return mutate<Ticket>("/maintenance", "POST", {
    room: room || undefined,
    area: room ? undefined : area,
    category,
    priority: form.get("urgent") ? "urgent" : "normal",
    title: (text || `${LABELS[category] ?? "Other"} problem`).slice(0, 120),
    detail: text.length > 120 ? text : undefined,
  }, paths());
}

export type TicketChange = { status?: TicketStatus; assignee?: Id | null; priority?: TicketPriority; note?: string; releaseBlock?: boolean };

export async function updateTicket(id: Id, change: TicketChange): Promise<Result<TicketDetail>> {
  return mutate<TicketDetail>(`/maintenance/${encodeURIComponent(id)}`, "PATCH", change, paths(id));
}

export async function addTicketNote(id: Id, form: FormData): Promise<Result<TicketDetail>> {
  const note = field(form, "note");
  if (!note) return { success: false, message: "Write a note first." };
  return updateTicket(id, { note });
}

export async function blockTicketRoom(ticket: Id, room: Id, reason: string, from: Day, to: Day): Promise<Result> {
  if (!from || !to || to <= from) return { success: false, message: "The room must open again after the first blocked night." };
  return mutate("/room-blocks", "POST", { room, from, to, reason, ticket }, paths(ticket));
}
