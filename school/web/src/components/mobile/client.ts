"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Result } from "@/lib/base-types";

/** An idempotency key. `randomUUID` is missing when a phone opens the app over plain http. */
export const newKey = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));

const never = () => () => {};
/** False on the server and during hydration, true after. Lets a component start from what the phone has stored. */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

export function useMedia(query: string) {
  const subscribe = useCallback(
    (change: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", change);
      return () => list.removeEventListener("change", change);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

export function readStore<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** Storage can be full or blocked. The screen keeps working from memory then. */
export function writeStore(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const LOST = "No connection. Your work is kept on this phone.";

/** True when we cannot know whether the server applied the change, so the same request must be repeated. */
export const isUnsure = (result: Result) => !result.success && (result.message === LOST || /not responding|went wrong|^Request failed \(5/i.test(result.message ?? ""));

/** Runs a server action and turns a lost or very slow connection into a normal failed result. */
export function attempt<T>(run: () => Promise<Result<T>>, seconds = 20): Promise<Result<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ success: false, message: LOST }), seconds * 1000);
    run()
      .catch((): Result<T> => ({ success: false, message: LOST }))
      .then((result) => {
        clearTimeout(timer);
        resolve(result);
      });
  });
}

export type SaveState = "idle" | "waiting" | "saving" | "saved" | "failed";

/**
 * Collects changed rows and sends them a moment after the last change. Rows stay in `store` on the
 * phone until the server has them, and go out again when the connection returns.
 */
export function useAutosave<T>(send: (rows: T[]) => Promise<Result>, { store, delay = 1000 }: { store: string; delay?: number }) {
  const pending = useRef(new Map<string, T>());
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(send);
  const [state, setState] = useState<SaveState>("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    latest.current = send;
  });

  const persist = useCallback(() => writeStore(store, pending.current.size ? Object.fromEntries(pending.current) : null), [store]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (!pending.current.size) {
      setState((now) => (now === "waiting" ? "idle" : now));
      return Promise.resolve(true);
    }
    const run = async () => {
      while (pending.current.size) {
        const batch = new Map(pending.current);
        setState("saving");
        const result = await attempt(() => latest.current([...batch.values()]));
        if (!result.success) {
          setMessage(result.message ?? "Not saved. Try again.");
          setState("failed");
          return false;
        }
        // Keep a row that changed again while this batch was on its way.
        for (const [id, value] of batch) if (pending.current.get(id) === value) pending.current.delete(id);
        persist();
      }
      setState("saved");
      return true;
    };
    running.current = run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [persist]);

  const queue = useCallback(
    (id: string, value: T) => {
      pending.current.set(id, value);
      persist();
      setState("waiting");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [persist, flush, delay],
  );

  const drop = useCallback(
    (id: string) => {
      pending.current.delete(id);
      persist();
    },
    [persist],
  );

  useEffect(() => {
    // Rows left on this phone by an earlier visit.
    const left = readStore<Record<string, T>>(store);
    if (left) {
      for (const [id, value] of Object.entries(left)) if (!pending.current.has(id)) pending.current.set(id, value);
      timer.current = setTimeout(flush, 300);
    }
    const hidden = () => document.visibilityState === "hidden" && void flush();
    const online = () => void flush();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("online", online);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("online", online);
      void flush();
    };
  }, [store, flush]);

  return { queue, drop, flush, state, message };
}
