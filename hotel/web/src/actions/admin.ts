"use server";

import { mutate } from "@/api/base";
import type { Permissions } from "@/lib/base-types";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function saveUser(id: string | null, form: FormData) {
  const body: Record<string, string> = { name: field(form, "name"), title: field(form, "title"), email: field(form, "email"), phone: field(form, "phone") };
  for (const key of ["role", "status", "password"]) if (field(form, key)) body[key] = field(form, key);
  return mutate(id ? `/users/${id}` : "/users", id ? "PATCH" : "POST", body, ["/users"]);
}

export async function createRole(form: FormData) {
  return mutate("/roles", "POST", { name: field(form, "name"), description: field(form, "description"), permissions: {} }, ["/roles"]);
}

export async function saveRolePermissions(id: string, permissions: Permissions) {
  return mutate(`/roles/${id}`, "PATCH", { permissions }, ["/roles"]);
}

export async function deleteRole(id: string) {
  return mutate(`/roles/${id}`, "DELETE", undefined, ["/roles"]);
}

export async function saveOrg(form: FormData) {
  const keys = ["name", "phone", "email", "address", "city", "state", "pincode", "gstin", "logoUrl"];
  return mutate("/org", "PATCH", Object.fromEntries(keys.map((key) => [key, field(form, key)])), ["/"]);
}

export async function saveSettings(settings: Record<string, unknown>) {
  return mutate("/org", "PATCH", { settings }, ["/"]);
}

export async function readNotifications(id?: string) {
  return mutate("/notifications/read", "POST", { id }, ["/"]);
}
