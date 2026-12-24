"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, mutate } from "@/api/base";
import type { Result } from "@/lib/base-types";
import { ACCESS_COOKIE, cookieOptions, REFRESH_COOKIE } from "@/lib/cookies";

type Tokens = { accessToken: string; accessExpiresIn: number; refreshToken: string; refreshExpiresIn: number };

export async function signIn(_prev: { error?: string } | undefined, form: FormData) {
  const result = await api<Tokens>("/auth/login", { method: "POST", body: { identifier: form.get("identifier"), password: form.get("password") } });
  if (!result.success) return { error: result.message };
  const jar = await cookies();
  // The cookie ends a minute before the token, so the proxy refreshes in time.
  jar.set(ACCESS_COOKIE, result.data.accessToken, cookieOptions(result.data.accessExpiresIn - 60));
  jar.set(REFRESH_COOKIE, result.data.refreshToken, cookieOptions(result.data.refreshExpiresIn));
  redirect("/");
}

export async function changePassword(form: FormData): Promise<Result> {
  if (form.get("next") !== form.get("confirm")) return { success: false, message: "The new passwords do not match" };
  return mutate("/auth/change-password", "POST", { current: form.get("current"), next: form.get("next") }, ["/account"]);
}
