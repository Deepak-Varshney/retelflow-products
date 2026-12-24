"use client";

import { useState, useTransition } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/base-types";
import { cn } from "@/lib/utils";

/** A dropped connection makes the server action itself throw; report it like any other failure. */
const attempt = (run: () => Promise<Result>): Promise<Result> =>
  run().catch((error) => {
    // Next.js uses a thrown value for redirects, which must pass through.
    if (typeof error?.digest === "string" && error.digest.startsWith("NEXT_")) throw error;
    return { success: false, message: "No connection. Check your internet and try again." };
  });

/** Centred on desktop, a bottom sheet on phones. */
export function ResponsiveDialog({ trigger, title, description, open, onOpenChange, children, wide }: { trigger?: React.ReactElement; title: string; description?: string; open: boolean; onOpenChange: (open: boolean) => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogPrimitive.Trigger render={trigger} />}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <DialogPrimitive.Popup
          className={cn(
            "fixed z-50 flex flex-col bg-popover text-popover-foreground outline-none transition-[transform,opacity] duration-300 ease-arrive",
            "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl data-ending-style:translate-y-full data-starting-style:translate-y-full",
            "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[88dvh] sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:shadow-xl sm:duration-200 sm:data-ending-style:-translate-y-[47%] sm:data-ending-style:opacity-0 sm:data-starting-style:-translate-y-[47%] sm:data-starting-style:opacity-0",
            wide ? "sm:max-w-3xl" : "sm:max-w-lg",
          )}
        >
          <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
            <div>
              <DialogPrimitive.Title className="font-display text-lg leading-snug font-semibold">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close aria-label="Close" className="press -mt-1.5 -mr-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-muted">
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * A form in a dialog. `action` is a server action taking FormData. It stays open with the
 * typed values when the action fails, and closes when it succeeds.
 */
export function FormDialog({ trigger, title, description, action, submitLabel = "Save", successMessage = "Saved", children, wide }: { trigger: React.ReactElement; title: string; description?: string; action: (form: FormData) => Promise<Result>; submitLabel?: string; successMessage?: string; children: React.ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const form = new FormData(event.currentTarget);
    setError("");
    start(async () => {
      const result = await attempt(() => action(form));
      if (!result.success) return setError(result.message ?? "Could not save. Try again.");
      toast.success(result.message ?? successMessage);
      setOpen(false);
    });
  };

  return (
    <ResponsiveDialog trigger={trigger} title={title} description={description} open={open} wide={wide} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        <div className="border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" disabled={pending} className="w-full sm:ml-auto sm:flex sm:w-auto sm:min-w-28">{pending ? "Saving" : submitLabel}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

/** Asks first, then runs the action. */
export function ConfirmButton({ action, title, text, label, confirmLabel, variant = "outline", size, className, successMessage = "Done" }: { action: () => Promise<Result>; title: string; text?: string; label: React.ReactNode; confirmLabel?: string; variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"]; className?: string; successMessage?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const result = await attempt(action);
      if (result.success) toast.success(result.message ?? successMessage);
      else toast.error(result.message ?? "That did not work. Try again.");
      setOpen(false);
    });
  return (
    <ResponsiveDialog trigger={<Button variant={variant} size={size} className={className}>{label}</Button>} title={title} description={text} open={open} onOpenChange={setOpen}>
      <div className="flex gap-2 px-5 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:justify-end">
        <Button variant="outline" size="lg" className="flex-1 sm:flex-none" onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant={variant === "destructive" ? "destructive" : "default"} size="lg" className="flex-1 sm:flex-none" disabled={pending} onClick={run}>{confirmLabel ?? (typeof label === "string" ? label : "Confirm")}</Button>
      </div>
    </ResponsiveDialog>
  );
}

/** Runs an action on one tap and reports only a failure. */
export function ActionButton({ action, children, successMessage, ...props }: { action: () => Promise<Result>; successMessage?: string } & Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const [pending, start] = useTransition();
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      onClick={() =>
        start(async () => {
          const result = await attempt(action);
          if (!result.success) toast.error(result.message ?? "That did not work. Try again.");
          else if (successMessage) toast.success(successMessage);
        })
      }
    >
      {children}
    </Button>
  );
}
