"use client";

import { useEffect, useRef } from "react";
import { EASE_ARRIVE, gsap, prefersReducedMotion } from "@/lib/gsap";
import { cn } from "@/lib/utils";

/** A token that rolls into place when it changes, and never otherwise. */
export function TokenNumber({ value, className }: { value: string; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    if (el.current && !prefersReducedMotion()) gsap.from(el.current, { yPercent: 70, opacity: 0, duration: 0.45, ease: EASE_ARRIVE, clearProps: "transform,opacity" });
  }, [value]);
  return <span className={cn("block overflow-hidden font-display font-extrabold tracking-tight tabular-nums", className)}><span ref={el} className="block">{value}</span></span>;
}
