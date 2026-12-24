"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CloudOff } from "lucide-react";
import { ConfirmButton } from "@/components/kit/form-dialog";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/base-types";
import { cn } from "@/lib/utils";
import { safely, useUnsaved } from "./act";

export type SaveState = "saved" | "waiting" | "saving" | "failed" | "conflict";

/**
 * Keeps a draft on the server while it is typed. One save runs at a time, a failed one is tried
 * again, and `flush` resolves to true only when the server has the latest text. Nothing clinical is
 * stored on the device.
 */
export function useAutosave<F extends object>(initial: F, version: number, save: (version: number, fields: F) => Promise<Result<{ version: number }>>) {
  const [fields, setFields] = useState(initial);
  const [state, setState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const box = useRef({ latest: initial, saved: initial, version, running: null as Promise<boolean> | null, stopped: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saver = useRef(save);
  useEffect(() => { saver.current = save; });

  const flush = useCallback(async (): Promise<boolean> => {
    const b = box.current;
    clearTimeout(timer.current);
    while (b.running) await b.running;
    while (b.latest !== b.saved) {
      if (b.stopped) return false;
      const sending = b.latest;
      b.running = (async () => {
        setState("saving");
        const result = await safely(() => saver.current(b.version, sending));
        if (result.success && result.data) {
          b.version = result.data.version;
          b.saved = sending;
          setError("");
          setState(b.latest === sending ? "saved" : "waiting");
          return true;
        }
        const message = result.message ?? "Not saved.";
        b.stopped = /another device|is signed/i.test(message);
        setError(message);
        setState(b.stopped ? "conflict" : "failed");
        return false;
      })();
      const done = await b.running;
      b.running = null;
      if (!done) return false;
    }
    return true;
  }, []);

  const edit = useCallback((part: Partial<F>) => {
    const b = box.current;
    b.latest = { ...b.latest, ...part };
    setFields(b.latest);
    if (b.stopped) return;
    setState("waiting");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1000);
  }, [flush]);

  useEffect(() => {
    if (state !== "failed") return;
    const retry = setTimeout(flush, 8000);
    window.addEventListener("online", flush);
    return () => {
      clearTimeout(retry);
      window.removeEventListener("online", flush);
    };
  }, [state, flush]);

  // Leaving the screen or switching apps saves at once.
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      void flush();
    };
  }, [flush]);

  useUnsaved(state !== "saved");
  /** Lets go of the unsaved text, before loading the newer version. */
  const discard = () => {
    box.current.latest = box.current.saved;
    setState("saved");
  };
  const currentVersion = useCallback(() => box.current.version, []);
  return { fields, edit, flush, state, error, discard, currentVersion };
}

export function SaveStatus({ state, error, retry, discard, className }: { state: SaveState; error: string; retry: () => void; discard: () => void; className?: string }) {
  if (state === "failed" || state === "conflict")
    return (
      <div role="alert" className={cn("flex items-center gap-3 rounded-lg bg-warning-soft py-1 pr-1 pl-3 text-sm text-warning", className)}>
        <CloudOff className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 py-1 leading-snug">{error}</span>
        {state === "failed" ? (
          <Button type="button" variant="ghost" onClick={retry}>Try now</Button>
        ) : (
          <ConfirmButton
            variant="ghost"
            label="Load latest"
            title="Load the latest version?"
            text="Text typed here since the last save will be lost. Copy anything you need first."
            action={async () => { discard(); setTimeout(() => window.location.reload(), 50); return { success: true, message: "Loading" }; }}
          />
        )}
      </div>
    );
  return <p aria-live="polite" className={cn("text-xs text-muted-foreground", className)}>{state === "saved" ? "Draft saved" : "Saving draft"}</p>;
}
