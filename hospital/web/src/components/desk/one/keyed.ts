"use client";

import { useCallback, useRef } from "react";
import type { Result } from "@/lib/base-types";

/** randomUUID is missing on plain http addresses, such as a hospital's local network. */
function newKey() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((n) => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Failures after which the server may still have saved the record. */
const UNSURE = /not responding|went wrong|connection dropped|^Request failed|^This record already exists/i;
const LOST = "The connection dropped before we heard back.";

/** Turns a lost connection into a normal failed result. */
export const settled = <T>(promise: Promise<Result<T>>): Promise<Result<T>> => promise.catch(() => ({ success: false, message: `${LOST} Check the record, then try again.` }));

/**
 * Sends one request with a key the server uses to refuse a second copy. The key stays the same until the server
 * gives a clear answer, so pressing the button again after a lost connection cannot save or charge twice.
 */
export function useKeyed() {
  const key = useRef("");
  const busy = useRef(false);
  return useCallback(async <T>(send: (requestKey: string) => Promise<Result<T>>): Promise<Result<T>> => {
    if (busy.current) return { success: false, message: "Still saving. Please wait." };
    busy.current = true;
    key.current ||= newKey();
    const result = await send(key.current).catch((): Result<T> => ({ success: false, message: LOST }));
    busy.current = false;
    if (!result.success && UNSURE.test(result.message ?? "")) return { ...result, message: `${result.message} You can press the button again safely. It will not be saved twice.` };
    key.current = "";
    return result;
  }, []);
}
