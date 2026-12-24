"use server";

import { mutate } from "@/api/base";
import type { AppointmentRow, QueueMove } from "@/lib/types";

const seg = encodeURIComponent;

export async function moveVisit(appointment: string, move: QueueMove, reason?: string) {
  return mutate<AppointmentRow>(`/appointments/${seg(appointment)}/move`, "POST", { move, ...(reason && { reason }) }, ["/doctor"]);
}

export async function callNext(doctor: string) {
  return mutate<AppointmentRow>(`/queue/${seg(doctor)}/next`, "POST", undefined, ["/doctor"]);
}
