"use client";

import { useEffect, useState } from "react";

/**
 * Asks a small JSON address again and again while the page is visible. A dropped connection keeps the
 * last answer on screen and reports `stale`, which a page reload could not do.
 */
export function useLiveJson<T>(url: string, first: T, seconds: number) {
  const [live, setLive] = useState<{ data: T; stale: boolean; ended: string }>({ data: first, stale: false, ended: "" });
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        const answer = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) }).then((r) => r.json() as Promise<{ data?: T; ended?: string }>).catch(() => null);
        if (!current) return;
        setLive((now) => (answer?.data ? { data: answer.data, stale: false, ended: "" } : { ...now, stale: true, ended: answer?.ended ?? "" }));
      }
      timer = setTimeout(ask, seconds * 1000);
    };
    timer = setTimeout(ask, seconds * 1000);
    const back = () => document.visibilityState === "visible" && void ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      current = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [url, seconds]);
  return live;
}
