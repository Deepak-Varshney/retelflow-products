"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy, MessageCircle, Phone, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { age, telHref, timeLeft, whatsappHref } from "./helpers";

/** A room number as a small brass plate, for places without a live room state. */
export function RoomPlate({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("brass inline-grid h-8 min-w-12 shrink-0 place-items-center rounded-md px-2 font-display text-lg leading-none font-bold shadow-[inset_0_0_0_1px_rgb(42_26_28/0.18)]", className)}>{children}</span>;
}

/** Stays above the phone's bottom bar while the page scrolls under it. */
export function StickyBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("glass sticky bottom-[calc(5.6rem+env(safe-area-inset-bottom))] z-20 mt-6 flex items-center gap-2 rounded-2xl border p-2 shadow-[0_8px_24px_-14px_rgb(0_0_0/0.4)] lg:bottom-6", className)}>
      {children}
    </div>
  );
}

export type Tile = { value: string; label: string; icon: LucideIcon };

/** Pick one from large tiles. Works as a radio group in a plain form. */
export function RadioTiles({ name, label, options, defaultValue, onChange }: { name: string; label: string; options: Tile[]; defaultValue?: string; onChange?: (value: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {options.map((o) => (
          <label key={o.value} className="press relative flex min-h-[4.5rem] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border bg-muted/60 p-2 text-center text-xs leading-tight has-checked:border-primary has-checked:bg-accent has-checked:font-medium has-checked:text-accent-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} required onChange={() => onChange?.(o.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            <o.icon className="size-5" aria-hidden />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const everyHalfMinute = (notify: () => void) => {
  const timer = setInterval(notify, 30000);
  return () => clearInterval(timer);
};

/** Time since, or time left. Keeps itself current. */
export function Age({ at, left, className }: { at: string; left?: boolean; className?: string }) {
  const text = useSyncExternalStore(everyHalfMinute, () => (left ? timeLeft(at) : age(at)), () => "");
  return <span className={cn("tabular-nums", className)}>{text || "\u00a0"}</span>;
}

/** Plain http pages have no clipboard API, so this falls back to a hidden field. */
async function copyText(value: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(value);
  const field = document.createElement("textarea");
  field.value = value;
  field.style.cssText = "position:fixed;opacity:0";
  document.body.append(field);
  field.select();
  const done = document.execCommand("copy");
  field.remove();
  if (!done) throw new Error("Copy failed");
}

export function CopyButton({ value, label, className, children }: { value: string; label: string; className?: string; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    copyText(value)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => toast.error("Could not copy. Press and hold the text instead."));
  return (
    <button type="button" onClick={copy} aria-label={copied ? "Copied" : label} className={cn("press grid h-11 min-w-11 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground", copied && "text-success", className)}>
      {children ? <span className="flex items-center gap-1.5">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : children}</span> : copied ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}

export function ContactButtons({ phone, name }: { phone: string; name: string }) {
  if (!phone) return null;
  return (
    <span className="flex shrink-0 gap-1.5">
      <Button variant="outline" size="icon-lg" nativeButton={false} render={<a href={telHref(phone)} aria-label={`Call ${name}`} />}><Phone /></Button>
      <Button variant="outline" size="icon-lg" nativeButton={false} render={<a href={whatsappHref(phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${name}`} />}><MessageCircle /></Button>
    </span>
  );
}

