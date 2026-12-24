"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { Result } from "@/lib/base-types";
import { cn } from "@/lib/utils";
import type { Choice } from "./fields";

/** A key for one save, so a retry is not saved twice. Works without https as well. */
export function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A select kept in the URL that always has a value. `clear` drops other parameters with it. */
export function UrlSelect({ name, label, value, options, clear = [], className }: { name: string; label: string; value: string; options: Choice[]; clear?: string[]; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const change = (next: string) => {
    const query = new URLSearchParams(params);
    query.set(name, next);
    for (const key of clear) query.delete(key);
    start(() => router.replace(`${pathname}?${query}`, { scroll: false }));
  };
  return (
    <NativeSelect aria-label={label} value={value} disabled={pending} onChange={(e) => change(e.target.value)} className={cn("[&>select]:h-9 [&>select]:bg-card", className)}>
      {!options.some((o) => o.value === value) && <NativeSelectOption value={value}>{label}</NativeSelectOption>}
      {options.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
    </NativeSelect>
  );
}

/** A form that sits on the page. Save wakes up after the first change. */
export function InlineForm({ action, children, submitLabel = "Save", successMessage = "Saved", disabled, className, resetOnSuccess, alwaysOn }: { action: (form: FormData) => Promise<Result>; children: React.ReactNode; submitLabel?: string; successMessage?: string; disabled?: boolean; className?: string; resetOnSuccess?: boolean; alwaysOn?: boolean }) {
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const node = event.currentTarget;
    const form = new FormData(node);
    setError("");
    start(async () => {
      const result = await action(form);
      if (!result.success) return setError(result.message ?? "Could not save. Try again.");
      toast.success(successMessage);
      setChanged(false);
      if (resetOnSuccess) node.reset();
    });
  };
  return (
    <form onSubmit={submit} onChange={() => setChanged(true)} onClick={(e) => (e.target as HTMLElement).closest("[data-changes]") && setChanged(true)}>
      <fieldset disabled={disabled || pending} className={cn("grid gap-4", className)}>{children}</fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {!disabled && <Button type="submit" size="lg" disabled={pending || (!changed && !alwaysOn)} className="mt-4 min-w-24">{pending ? "Saving" : submitLabel}</Button>}
    </form>
  );
}

/** A button that asks for a reason or note before it acts. */
export function ReasonButton({ action, label, title, text, field = "Reason", required = true, variant = "outline", size, confirmLabel, successMessage = "Done" }: { action: (reason: string) => Promise<Result>; label: React.ReactNode; title: string; text?: string; field?: string; required?: boolean; variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"]; confirmLabel: string; successMessage?: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <ResponsiveDialog trigger={<Button variant={variant} size={size}>{label}</Button>} title={title} description={text} open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <form
        className="grid gap-3 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          start(async () => {
            const result = await action(reason);
            if (!result.success) return setError(result.message ?? "That did not work. Try again.");
            toast.success(successMessage);
            setOpen(false);
          });
        }}
      >
        <label htmlFor="reason" className="text-sm font-medium">{field}{!required && <span className="font-normal text-muted-foreground"> (optional)</span>}</label>
        <Textarea id="reason" name="reason" required={required} maxLength={300} rows={3} autoFocus />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" disabled={pending} variant={variant === "destructive" ? "destructive" : "default"} className="sm:ml-auto">{pending ? "Saving" : confirmLabel}</Button>
      </form>
    </ResponsiveDialog>
  );
}
