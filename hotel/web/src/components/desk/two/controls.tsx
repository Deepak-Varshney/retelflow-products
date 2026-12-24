"use client";

import { useEffect, useRef, useState } from "react";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import type { Result } from "@/lib/base-types";
import { LABELS, type PaymentMethod } from "@/lib/types";
import { cn } from "@/lib/utils";
import { field, guard, needsReference, newKey, REFERENCE_LABEL } from "./helpers";

/** One key per change, kept through failed tries and a closed form until the change is known to be saved. */
export function useRepeatKey() {
  const key = useRef<string | null>(null);
  return { take: () => (key.current ??= newKey()), renew: () => void (key.current = null) };
}

/** Rupees typed by a person. Read it back with toPaise. */
export function AmountInput({ id = "amount", className, ...props }: React.ComponentProps<typeof Input> & { id?: string }) {
  return (
    <div className="relative">
      <span aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
      <Input id={id} name={id} inputMode="decimal" autoComplete="off" pattern="[0-9,]+(\.[0-9]{1,2})?" title="An amount such as 1250 or 1250.50" {...props} className={cn("h-9 pl-7 tabular-nums", className)} />
    </div>
  );
}

/** Large one-tap choices that submit like radio buttons. */
export function ChoiceTiles({ name, options, value, onChange, className }: { name: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <div role="radiogroup" className={cn("grid grid-cols-3 gap-2", className)}>
      {options.map((o) => (
        <label key={o.value} className="press flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-sm has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

const SHORT: Partial<Record<PaymentMethod, string>> = { bank: "Bank", credit: "Pay later" };

export function MethodFields({ methods, defaultMethod = "cash" }: { methods: readonly PaymentMethod[]; defaultMethod?: PaymentMethod }) {
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod);
  return (
    <>
      <ChoiceTiles name="method" value={method} onChange={(v) => setMethod(v as PaymentMethod)} options={methods.map((m) => ({ value: m, label: SHORT[m] ?? LABELS[m] }))} />
      {needsReference(method) && (
        <FormField label={REFERENCE_LABEL[method] ?? "Reference"} name="reference"><Input id="reference" name="reference" required maxLength={60} autoComplete="off" className="h-9" /></FormField>
      )}
      {method === "credit" && (
        <FormField label="Who will pay" name="dueFrom" hint="A company, or the OTA that collected the money. It stays in receivables until you mark it cleared."><Input id="dueFrom" name="dueFrom" required maxLength={120} className="h-9" /></FormField>
      )}
    </>
  );
}

/** Asks for a reason before a change that stays in the record. */
export function ReasonDialog({ trigger, title, text, submitLabel, successMessage, action, placeholder, onDone }: { trigger: React.ReactElement; title: string; text?: string; submitLabel: string; successMessage: string; action: (reason: string) => Promise<Result>; placeholder?: string; onDone?: () => void }) {
  return (
    <FormDialog
      trigger={trigger}
      title={title}
      description={text}
      submitLabel={submitLabel}
      successMessage={successMessage}
      action={async (form) => {
        const result = await guard(() => action(field(form, "reason")));
        if (result.success) onDone?.();
        return result.success ? { success: true } : result;
      }}
    >
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" required minLength={3} maxLength={200} placeholder={placeholder} autoComplete="off" className="h-9" /></FormField>
    </FormDialog>
  );
}

/** The current time, refreshed on a timer. null on the first render so server and browser agree. */
export function useNow(seconds = 20) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, seconds * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [seconds]);
  return now;
}

/** The main button of a page: fixed above the dock on phones, hidden on desktop. */
export function PhoneBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("no-print fixed inset-x-3 bottom-[calc(5.35rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl border bg-card p-2.5 shadow-lg lg:hidden", className)}>{children}</div>;
}
