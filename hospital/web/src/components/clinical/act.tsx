"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { LiveRefresh } from "@/components/kit/live-refresh";
import type { Result } from "@/lib/base-types";

const NO_REPLY = "No reply from the server, so this may not be saved. Check your connection and try again.";

/** A server action throws when the phone is offline. Here that becomes a message the person can act on. */
export async function safely<T>(run: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return (await run()) ?? { success: false, message: NO_REPLY };
  } catch {
    return { success: false, message: NO_REPLY };
  }
}

/** Runs one save at a time and keeps the reason on screen when it fails. */
export function useAct() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  async function act<T>(run: () => Promise<Result<T>>, done?: (data: T, message?: string) => void): Promise<Result<T> | null> {
    if (busy.current) return null;
    busy.current = true;
    setPending(true);
    setError("");
    const result = await safely(run);
    busy.current = false;
    setPending(false);
    if (result.success) done?.(result.data as T, result.message);
    else setError(result.message ?? "That was not saved. Try again.");
    return result;
  }
  return { pending, error, setError, act };
}

/* ---------- Unsaved work ---------- */

let unsaved = 0;
const listeners = new Set<() => void>();
const changeUnsaved = (by: number) => {
  unsaved += by;
  listeners.forEach((tell) => tell());
};
function subscribe(tell: () => void) {
  listeners.add(tell);
  window.addEventListener("online", tell);
  window.addEventListener("offline", tell);
  return () => {
    listeners.delete(tell);
    window.removeEventListener("online", tell);
    window.removeEventListener("offline", tell);
  };
}

/** While `dirty`, closing the tab asks first and the page stops refreshing itself. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    changeUnsaved(1);
    window.addEventListener("beforeunload", ask);
    return () => {
      changeUnsaved(-1);
      window.removeEventListener("beforeunload", ask);
    };
  }, [dirty]);
}

/** LiveRefresh that waits while something is being typed or the phone is offline, when a refresh could lose the page. */
export function ClinicalRefresh({ seconds = 20 }: { seconds?: number }) {
  const state = useSyncExternalStore(subscribe, () => (!navigator.onLine ? "offline" : unsaved ? "typing" : "live"), () => "live");
  if (state === "live") return <LiveRefresh seconds={seconds} />;
  if (state === "typing") return null;
  return (
    <p role="status" className="mb-4 flex items-start gap-2.5 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
      <WifiOff className="mt-0.5 size-4 shrink-0" />
      No connection. This page may be out of date and nothing can be saved. Write on paper until it returns.
    </p>
  );
}
