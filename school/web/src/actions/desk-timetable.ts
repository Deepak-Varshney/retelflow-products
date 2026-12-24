"use server";

import { api, mutate } from "@/api/base";
import type { Timetable, TimetableEntry } from "@/lib/types";

export async function saveLesson(lesson: { section: string; weekday: number; period: number; subject: string; teacher: string; room: string }) {
  return mutate<TimetableEntry>("/timetable/entry", "PUT", lesson, ["/timetable"]);
}

export async function clearLesson(id: string) {
  return mutate(`/timetable/entry/${id}`, "DELETE", undefined, ["/timetable"]);
}

/** The lessons a teacher or section already has, to mark cells that would clash. */
export async function weekOf(who: { teacher: string } | { section: string }): Promise<TimetableEntry[] | null> {
  const result = await api<Timetable>("/timetable", { query: who });
  return result.success ? result.data.entries : null;
}

export async function setCover(need: { date: string; section: string; period: number }, substitute: string | null) {
  return mutate("/substitutions", "PUT", { ...need, substitute }, ["/substitutions", "/office", "/principal"]);
}
