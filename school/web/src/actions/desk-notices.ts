"use server";

import { mutate } from "@/api/base";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function saveNotice(id: string | null, form: FormData) {
  const audience = field(form, "audience");
  const sections = form.getAll("sections").map(String);
  if (audience === "sections" && !sections.length) return { success: false, message: "Choose at least one section." };
  const body = { title: field(form, "title"), body: field(form, "body"), needsAck: form.has("needsAck"), pinned: form.has("pinned") };
  if (id) return mutate(`/notices/${id}`, "PATCH", body, ["/notices"]);
  return mutate("/notices", "POST", { ...body, audience, sections: audience === "sections" ? sections : [], clientKey: field(form, "clientKey") }, ["/notices"]);
}

export async function deleteNotice(id: string) {
  return mutate(`/notices/${id}`, "DELETE", undefined, ["/notices"]);
}

export async function readNotice(id: string, acknowledge: boolean) {
  return mutate(`/notices/${id}/read`, "POST", acknowledge ? { acknowledge: true } : {}, ["/notices"]);
}

export async function saveEvent(id: string | null, form: FormData) {
  const from = field(form, "from");
  const to = field(form, "to") || from;
  if (to < from) return { success: false, message: "The last day is before the first day." };
  return mutate(id ? `/calendar/${id}` : "/calendar", id ? "PATCH" : "POST", { title: field(form, "title"), kind: field(form, "kind"), from, to, details: field(form, "details") }, ["/calendar"]);
}

export async function deleteEvent(id: string) {
  return mutate(`/calendar/${id}`, "DELETE", undefined, ["/calendar"]);
}
