"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelStays, getFeePreview } from "@/actions/stays";
import { FormField, ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import type { FeePreview, Id } from "@/lib/types";
import { Line } from "./bits";
import { guard, plural } from "./util";

type Kind = "cancel" | "no_show";

/** Shows what cancelling costs before anything happens. Works for one room or every room of a booking. */
export function CancelDialog({ stays, kind = "cancel", mayWaive, trigger }: { stays: Id[]; kind?: Kind; mayWaive: boolean; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const noShow = kind === "no_show";
  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen} trigger={trigger} title={noShow ? "Mark as no-show" : stays.length > 1 ? `Cancel ${stays.length} rooms` : "Cancel this room"} description={`${stays.length > 1 ? `The ${stays.length} rooms` : "The room"} will be free to sell again.`}>
      <CancelForm stays={stays} kind={kind} mayWaive={mayWaive} onDone={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}

function CancelForm({ stays, kind, mayWaive, onDone }: { stays: Id[]; kind: Kind; mayWaive: boolean; onDone: () => void }) {
  const [preview, setPreview] = useState<{ fees: FeePreview[]; error: string } | null>(null);
  const [waive, setWaive] = useState(false);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  const ids = stays.join(",");

  useEffect(() => {
    let current = true;
    void Promise.all(ids.split(",").map((id) => guard(() => getFeePreview(id, kind)))).then((all) => {
      if (!current) return;
      const failed = all.find((r) => !r.success);
      setPreview({ fees: all.flatMap((r) => (r.data ? [r.data] : [])), error: failed ? (failed.message ?? "The fee could not be worked out.") : "" });
    });
    return () => {
      current = false;
    };
  }, [ids, kind]);

  const sum = (key: "feeTaxablePaise" | "feeTaxPaise" | "feeTotalPaise" | "paidPaise" | "refundPaise") => (preview?.fees ?? []).reduce((n, f) => n + f[key], 0);
  const fee = waive ? 0 : sum("feeTotalPaise");
  const back = sum("refundPaise") + (waive ? sum("feeTotalPaise") : 0);
  const rules = [...new Set((preview?.fees ?? []).map((f) => f.rule))];

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    setError("");
    start(async () => {
      const result = await guard(() => cancelStays(stays, { kind, reason, ...(waive && { waiveFee: true }) }));
      if (!result.success) return setError(result.message ?? "It was not cancelled. Try again.");
      toast.success(kind === "no_show" ? "Marked as no-show" : stays.length > 1 ? "Rooms cancelled" : "Room cancelled");
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      <div className="min-h-28 rounded-xl bg-muted p-3.5" aria-live="polite">
        {!preview ? <p className="text-sm text-muted-foreground">Working out the fee</p> : preview.error ? <p className="text-sm text-destructive">{preview.error}</p> : (
          <>
            {rules.map((r) => <p key={r} className="mb-1.5 text-sm text-muted-foreground">{r}</p>)}
            <Line label="Fee with tax" value={money(fee)} />
            <Line label="Already paid" value={money(sum("paidPaise"))} />
            <Line strong label={back >= 0 ? "To give back" : "Still to collect"} value={money(Math.abs(back))} />
            {back > 0 && <p className="mt-1 text-xs text-muted-foreground">The refund is recorded separately on the bill.</p>}
          </>
        )}
      </div>
      {mayWaive && sum("feeTotalPaise") > 0 && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"><Checkbox checked={waive} onCheckedChange={(on) => setWaive(on === true)} />Do not charge the fee</label>}
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" required minLength={3} maxLength={200} placeholder={kind === "no_show" ? "Did not arrive, phone switched off" : "Change of plan"} autoComplete="off" className="h-9" /></FormField>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" variant="destructive" size="lg" disabled={saving || !preview || Boolean(preview.error)} className="h-11">{saving ? "Saving" : kind === "no_show" ? "Mark as no-show" : "Cancel booking"}</Button>
    </form>
  );
}
