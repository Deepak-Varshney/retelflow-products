"use server";

import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import type { AppointmentPriority, AppointmentRow, FollowUpDue, QueueMove, SlotDay } from "@/lib/types";

const VIEWS = ["/reception", "/appointments"];

export type VisitInput = {
  patient: string;
  doctor: string;
  date: string;
  slot?: string;
  walkIn: boolean;
  priority: AppointmentPriority;
  reason: string;
};

export async function bookAppointment(input: VisitInput, requestKey: string) {
  return mutate<AppointmentRow>("/appointments", "POST", { ...input, requestKey }, [...VIEWS, `/patients/${input.patient}`]);
}

export async function changeAppointment(id: string, changes: { date?: string; slot?: string; doctor?: string; priority?: AppointmentPriority; reason?: string }) {
  return mutate<AppointmentRow>(`/appointments/${id}`, "PATCH", changes, VIEWS);
}

export async function moveAppointment(id: string, move: QueueMove, reason?: string) {
  return mutate<AppointmentRow>(`/appointments/${id}/move`, "POST", { move, reason }, VIEWS);
}

export async function slotDay(doctor: string, date: string): Promise<Result<SlotDay>> {
  return api<SlotDay>(`/doctors/${doctor}/slots`, { query: { date } });
}

export async function remindFollowUp(consultation: string) {
  return mutate<FollowUpDue>(`/follow-ups/${consultation}/remind`, "POST", undefined, ["/reception"]);
}
