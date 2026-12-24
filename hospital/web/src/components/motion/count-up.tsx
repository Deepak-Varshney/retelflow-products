"use client";

import { useRef } from "react";
import { EASE_ARRIVE, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

const FORMATS = {
  number: (n: number) => Math.round(n).toLocaleString("en-IN"),
  money: (n: number) => `₹${Math.round(n / 100).toLocaleString("en-IN")}`,
  percent: (n: number) => `${Math.round(n)}%`,
};

/** Counts up once on arrival. The server renders the final value. `money` takes paise. */
export function CountUp({ value, format = "number" }: { value: number; format?: keyof typeof FORMATS }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el || !value || prefersReducedMotion()) return;
      const state = { n: value * 0.6 };
      gsap.to(state, { n: value, duration: 0.7, ease: EASE_ARRIVE, onUpdate: () => void (el.textContent = FORMATS[format](state.n)) });
    },
    { dependencies: [value, format] },
  );
  return <span ref={ref} className="tabular-nums">{FORMATS[format](value)}</span>;
}
