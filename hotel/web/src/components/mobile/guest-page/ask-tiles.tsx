"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { askHotel } from "@/actions/guest-page";
import { ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LABELS, REQUEST_CATEGORIES, type RequestCategory } from "@/lib/types";
import { REQUEST_ICONS } from "../helpers";

const HINT: Record<RequestCategory, string> = {
  towels: "How many?", water: "How many bottles?", cleaning: "When suits you?", laundry: "Anything we should know?", repair: "What is not working?",
  wake_up: "What time?", luggage: "How many bags?", late_check_out: "Until what time?", other: "What do you need?",
};
/** These make no sense without an answer. */
const NEEDS_TEXT: RequestCategory[] = ["wake_up", "late_check_out", "repair", "other"];

export function AskTiles({ token }: { token: string }) {
  const [asked, setAsked] = useState<RequestCategory>("towels");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const timed = asked === "wake_up" || asked === "late_check_out";
  const Icon = REQUEST_ICONS[asked];

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {REQUEST_CATEGORIES.map((c) => {
          const TileIcon = REQUEST_ICONS[c];
          return (
            <button key={c} type="button" onClick={() => { setAsked(c); setError(""); setOpen(true); }} className="press flex min-h-[5.25rem] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl bg-brass-soft p-2 text-center text-[0.8rem] leading-tight font-medium">
              <TileIcon className="size-6 text-brass-text" />{LABELS[c]}
            </button>
          );
        })}
      </div>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title={LABELS[asked]}>
        <form
          className="grid gap-4 px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          onSubmit={(e) => {
            e.preventDefault();
            const text = String(new FormData(e.currentTarget).get("text") ?? "");
            setError("");
            start(async () => {
              const result = await askHotel(token, asked, text).catch(() => ({ success: false, message: "No connection. Try again, or call the front desk." }));
              if (!result.success) return setError(result.message ?? "Could not send. Try again.");
              setOpen(false);
              toast.success("Sent. The team has been told.");
            });
          }}
        >
          <label className="grid gap-1.5 text-sm font-medium">
            <span className="flex items-center gap-2"><Icon className="size-4 text-brass-text" />{HINT[asked]}{!NEEDS_TEXT.includes(asked) && <span className="font-normal text-muted-foreground">(optional)</span>}</span>
            <Input key={asked} name="text" type={timed ? "time" : "text"} required={NEEDS_TEXT.includes(asked)} maxLength={300} className="h-12" />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending} className="h-[3.25rem] w-full rounded-xl text-base">{pending ? "Sending" : "Send"}</Button>
        </form>
      </ResponsiveDialog>
    </>
  );
}
