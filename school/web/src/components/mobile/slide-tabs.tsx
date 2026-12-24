"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/utils";

export type Slide = { value: string; label: React.ReactNode; aria?: string; dot?: boolean };

/** Equal-width choices with a thumb that slides to the chosen one. */
export function SlideTabs({ options, value, onChange, label, className, disabled }: { options: Slide[]; value: string | null; onChange: (value: string) => void; label: string; className?: string; disabled?: boolean }) {
  const index = options.findIndex((o) => o.value === value);
  return (
    <div role="radiogroup" aria-label={label} className={cn("relative grid rounded-xl bg-muted p-1", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      <span
        aria-hidden
        className={cn("absolute inset-y-1 left-1 rounded-lg bg-card shadow-[0_1px_3px_rgb(20_33_61/0.18)] transition-[transform,opacity] duration-300 ease-spring dark:bg-accent", index < 0 && "opacity-0")}
        style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${Math.max(index, 0) * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.aria}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn("press relative flex min-h-11 min-w-0 cursor-pointer flex-col items-center justify-center rounded-lg px-1.5 py-1 text-sm leading-tight text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default lg:min-h-9", o.value === value && "font-semibold text-foreground")}
        >
          {o.label}
          {o.dot && <span aria-hidden className="absolute top-1 right-1/4 size-1.5 rounded-full bg-marker" />}
        </button>
      ))}
    </div>
  );
}

/** The same control for choices that live in the address. The thumb moves at once, the page follows. */
export function LinkTabs({ options, value, label, className, cookie }: { options: (Slide & { href: string })[]; value: string; label: string; className?: string; cookie?: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(value);
  return (
    <SlideTabs
      options={options}
      value={shown}
      label={label}
      className={className}
      onChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (!option || next === shown) return;
        if (cookie) document.cookie = `${cookie}=${encodeURIComponent(next)};path=/;max-age=31536000;samesite=lax`;
        start(() => {
          show(next);
          router.replace(option.href, { scroll: false });
        });
      }}
    />
  );
}
