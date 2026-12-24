"use client";

// ── Reveal ────────────────────────────────────────────────────────────────────
// Plays a block in once, on mount: children marked `data-reveal` rise 10px and
// fade in, in order. The server renders the finished state; if this script
// never runs, or motion is reduced, everything is already in place.
//
//   <Reveal>
//     <header data-reveal>…</header>
//     <section data-reveal>…</section>
//   </Reveal>
//
// With no `data-reveal` descendants, the direct children are used instead.

import * as React from "react";
import { cn } from "@/lib/utils";
import { EASE_ARRIVE, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

export function Reveal({
  children,
  className,
  stagger = 0.06,
  delay = 0,
  y = 10,
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
  delay?: number;
  y?: number;
  as?: "div" | "section" | "ul" | "ol" | "main" | "article";
} & Omit<React.HTMLAttributes<HTMLElement>, "children" | "className">) {
  const ref = React.useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const root = ref.current;
      if (!root || prefersReducedMotion()) return;
      const marked = root.querySelectorAll<HTMLElement>("[data-reveal]");
      const targets = marked.length ? Array.from(marked) : Array.from(root.children);
      if (!targets.length) return;
      gsap.from(targets, {
        opacity: 0,
        y,
        duration: 0.7,
        ease: EASE_ARRIVE,
        stagger,
        delay,
        clearProps: "opacity,transform",
      });
    },
    { scope: ref }
  );

  return React.createElement(
    Tag,
    { ref, className: cn(className), ...rest },
    children
  );
}
