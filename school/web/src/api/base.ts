import "server-only";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Result } from "@/lib/base-types";
import { API_URL, getToken } from "@/lib/session";

export type ApiResult<T> = { success: true; data: T; message?: string } | { success: false; message: string };
export type Query = Record<string, string | number | boolean | undefined | null>;

/** The visitor's address and browser, so the API does not log the Next.js server's. */
export async function forwardedHeaders(): Promise<Record<string, string>> {
  const h = await headers();
  const out: Record<string, string> = {};
  const ip = h.get("x-forwarded-for") ?? h.get("x-real-ip");
  const agent = h.get("user-agent");
  if (ip) out["x-forwarded-for"] = ip;
  if (agent) out["user-agent"] = agent;
  return out;
}

export async function api<T>(path: string, { method = "GET", body, query }: { method?: string; body?: unknown; query?: Query } = {}): Promise<ApiResult<T>> {
  const token = await getToken();
  const entries = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== "");
  const qs = entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : "";
  try {
    const res = await fetch(`${API_URL}${path}${qs}`, {
      method,
      headers: { ...(await forwardedHeaders()), "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) return { success: false, message: json.message ?? `Request failed (${res.status})` };
    return { success: true, data: json.data as T, message: json.message };
  } catch {
    return { success: false, message: "The server is not responding. Try again in a moment." };
  }
}

/** For pages: the data, or the fallback when the call fails. */
export async function apiData<T>(path: string, fallback: T, query?: Query): Promise<T> {
  const result = await api<T>(path, { query });
  if (!result.success) console.error(`GET ${path}: ${result.message}`);
  return result.success ? result.data : fallback;
}

/** For server actions: sends the change, then refreshes the given paths. */
export async function mutate<T = unknown>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown, revalidate: string[] = []): Promise<Result<T>> {
  const result = await api<T>(path, { method, body });
  if (result.success) for (const target of revalidate) revalidatePath(target);
  return result;
}
