import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Action, Me } from "./base-types";
import { can } from "./can";
import { ACCESS_COOKIE } from "./cookies";

export const API_URL = process.env.API_URL || "http://localhost:5103/api";

export const getToken = async () => (await cookies()).get(ACCESS_COOKIE)?.value;

/** The signed-in user, asked once per request. An unreachable API shows the error page and keeps the session. */
export const getMe = cache(async (): Promise<Me> => {
  const token = await getToken();
  if (!token) redirect("/logout");
  const res = await fetch(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => null);
  if (res && (res.status === 401 || res.status === 417)) redirect("/logout");
  if (!res?.ok) throw new Error("The server is not responding. Try again in a moment.");
  return (await res.json()).data;
});

/** Sends the visitor home when their role does not allow this page. */
export async function requireAccess(resource: string, action: Action = "read"): Promise<Me> {
  const me = await getMe();
  if (!can(me, resource, action)) redirect("/");
  return me;
}
