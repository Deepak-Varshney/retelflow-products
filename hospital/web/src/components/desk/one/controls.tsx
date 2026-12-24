"use client";

import { useEffect, useState, useTransition } from "react";
import { CircleAlert, Printer } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Result } from "@/lib/base-types";
import { cn } from "@/lib/utils";
import { settled } from "./keyed";
import { printPath } from "./print-path";

/** One choice out of a few, as native radios, so arrow keys and forms work. */
export function Pills<T extends string>({ name, label, options, value, onChange, defaultValue, required, className }: { name: string; label: string; options: readonly { value: T; label: string }[]; value?: T; onChange?: (value: T) => void; defaultValue?: T; required?: boolean; className?: string }) {
  return (
    <fieldset className={cn("grid gap-1.5", className)}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.value} className="press relative flex h-11 cursor-pointer items-center rounded-lg border border-input px-3.5 text-sm select-none hover:bg-muted has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:h-9 lg:px-3">
            <input type="radio" name={name} value={o.value} required={required} className="absolute inset-0 cursor-pointer opacity-0" {...(onChange ? { checked: value === o.value, onChange: () => onChange(o.value) } : { defaultChecked: defaultValue === o.value })} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A problem the person has to deal with. Red is kept for clinical danger, so this is amber. */
export function Notice({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="alert" className={cn("flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-sm", className)}>
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function PrintPageButton({ path, label = "Print", variant = "outline", size = "lg", className, iconOnly }: { path: string; label?: string; variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"]; className?: string; iconOnly?: boolean }) {
  return (
    <Button variant={variant} size={iconOnly ? "icon" : size} className={className} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} onClick={() => printPath(path)}>
      <Printer />
      {!iconOnly && label}
    </Button>
  );
}

/** A form in a dialog that is opened from outside, such as a menu. Stays open with the typed values when saving fails. */
export function DeskDialog<T>({ open, onOpenChange, title, description, action, onDone, submitLabel, successMessage, destructive, wide, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; action: (form: FormData) => Promise<Result<T>>; onDone?: (data: T) => void; submitLabel: string; successMessage?: string; destructive?: boolean; wide?: boolean; children?: React.ReactNode }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const form = new FormData(event.currentTarget);
    setError("");
    start(async () => {
      const result = await settled(action(form));
      if (!result.success) return setError(result.message ?? "Could not save. Try again.");
      if (successMessage) toast.success(successMessage);
      onOpenChange(false);
      onDone?.(result.data as T);
    });
  };
  return (
    <ResponsiveDialog title={title} description={description} open={open} wide={wide} onOpenChange={(next) => { onOpenChange(next); setError(""); }}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        {children && <div className="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-5 pt-1 pb-5">{children}</div>}
        <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {error && <Notice className="mb-3">{error}</Notice>}
          <Button type="submit" size="lg" variant={destructive ? "destructive" : "default"} disabled={pending} className="w-full sm:ml-auto sm:flex sm:w-auto sm:min-w-28">{pending ? "Saving" : submitLabel}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

/** For cancelling and other steps that need a written reason. The field is named "reason". */
export function ReasonField({ label = "Reason", placeholder }: { label?: string; placeholder?: string }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor="reason" className="text-sm font-medium">{label}</label>
      <Textarea id="reason" name="reason" required minLength={3} maxLength={300} placeholder={placeholder} />
    </div>
  );
}

/** Focuses a field when "/" is pressed outside any other field. */
export function useSlashFocus(id: string) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || target.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const el = document.getElementById(id);
      if (!el) return;
      event.preventDefault();
      el.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [id]);
}
