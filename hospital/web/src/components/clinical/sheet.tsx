"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Result } from "@/lib/base-types";
import type { PatientBand } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAct, useUnsaved } from "./act";
import { Wristband } from "./wristband";

/**
 * A clinical form in a bottom sheet: the patient on top, the fields scrolling, the error and the
 * main button always in view. It stays open until the server has confirmed.
 */
export function ClinicalSheet({ open, onOpenChange, title, description, patient, meta, error, pending, disabled, submitLabel, destructive, onSubmit, footer, wide, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; patient?: PatientBand; meta?: React.ReactNode; error?: string; pending?: boolean; disabled?: boolean;
  submitLabel?: string; destructive?: boolean; onSubmit?: () => void; footer?: React.ReactNode; wide?: boolean; children: React.ReactNode;
}) {
  return (
    <ResponsiveDialog title={title} description={description} open={open} onOpenChange={(next) => (next || !pending) && onOpenChange(next)} wide={wide}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); onSubmit?.(); }}>
        {patient && <div className="px-5 pb-3"><Wristband patient={patient} meta={meta} size="sm" /></div>}
        <div className="grid min-h-0 grid-cols-1 content-start gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
        {(submitLabel || footer || error) && (
          <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {error && <p role="alert" className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-sm font-medium text-warning">{error}</p>}
            {footer}
            {submitLabel && <Button type="submit" size="lg" variant={destructive ? "destructive" : "default"} disabled={pending || disabled} className="h-12 w-full text-base whitespace-normal">{pending ? "Saving" : submitLabel}</Button>}
          </div>
        )}
      </form>
    </ResponsiveDialog>
  );
}

/** Asks for the reason an action needs, such as stopping a medicine. */
export function ReasonSheet({ trigger, title, description, label = "Reason", submitLabel, patient, minLength = 3, destructive, run, onDone }: { trigger: (open: () => void) => React.ReactNode; title: string; description?: string; label?: string; submitLabel: string; patient?: PatientBand; minLength?: number; destructive?: boolean; run: (reason: string) => Promise<Result<unknown>>; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, setError, act } = useAct();
  useUnsaved(Boolean(reason.trim()));
  const submit = () => {
    if (reason.trim().length < minLength) return setError("Write a short reason.");
    act(() => run(reason.trim()), () => {
      setReason("");
      setOpen(false);
      if (onDone) onDone();
      else toast.success("Saved");
    });
  };
  return (
    <>
      {trigger(() => { setError(""); setOpen(true); })}
      <ClinicalSheet open={open} onOpenChange={setOpen} title={title} description={description} patient={patient} error={error} pending={pending} submitLabel={submitLabel} destructive={destructive} onSubmit={submit}>
        <FormField label={label} name="reason"><Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3} /></FormField>
      </ClinicalSheet>
    </>
  );
}

/** One choice from a few, as large chips. Nothing is chosen until the person taps. */
export function Chips<T extends string>({ label, value, options, onChange, className }: { label: string; value: T | ""; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cn("press min-h-11 cursor-pointer rounded-lg border border-input px-3.5 text-sm lg:min-h-9", o.value === value && "border-primary bg-primary font-medium text-primary-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const asOptions = <T extends string>(values: readonly T[]) => values.map((value) => ({ value, label: value }));
