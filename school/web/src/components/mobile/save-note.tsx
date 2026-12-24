"use client";

import { Check, CloudOff, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SaveState } from "./client";

/** Says where the work is: on its way, saved, or still only on this phone. */
export function SaveNote({ state, message, onRetry, idle = "Saves as you go", className }: { state: SaveState; message: string; onRetry: () => void; idle?: string; className?: string }) {
  return (
    <span role="status" className={cn("flex min-w-0 items-center gap-1.5 text-[0.8125rem] leading-snug text-muted-foreground", state === "failed" && "text-destructive", className)}>
      {state === "failed" && <CloudOff className="size-4 shrink-0" />}
      {state === "saved" && <Check className="pop size-4 shrink-0 text-success" />}
      {(state === "saving" || state === "waiting") && <LoaderCircle className="size-4 shrink-0 animate-spin" />}
      <span className="min-w-0">
        {state === "idle" && idle}
        {(state === "saving" || state === "waiting") && "Saving"}
        {state === "saved" && "Saved"}
        {state === "failed" && message}
      </span>
      {state === "failed" && <button type="button" onClick={onRetry} className="press min-h-11 shrink-0 cursor-pointer px-2 font-semibold underline underline-offset-4">Try again</button>}
    </span>
  );
}
