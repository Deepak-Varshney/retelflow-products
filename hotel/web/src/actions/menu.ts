"use server";

import { mutate } from "@/api/base";
import type { MenuItem } from "@/lib/types";

const seg = encodeURIComponent;

export async function saveMenuItem(id: string | null, body: Partial<Omit<MenuItem, "_id">>) {
  return mutate<MenuItem>(id ? `/menu/${seg(id)}` : "/menu", id ? "PATCH" : "POST", body, ["/menu", "/orders"]);
}

export async function removeMenuItem(id: string) {
  return mutate(`/menu/${seg(id)}`, "DELETE", undefined, ["/menu", "/orders"]);
}
