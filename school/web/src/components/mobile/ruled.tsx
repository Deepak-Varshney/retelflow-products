import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * A page from the exercise book: a red margin line, with times, roll numbers or dates to its left
 * and ruled content to its right. Use it for the one main list on a screen.
 */
export function RuledPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-xl border bg-card text-card-foreground", className)}>{children}</div>;
}

export function RuledRow({ mark, children, href, now, className }: { mark: React.ReactNode; children: React.ReactNode; href?: string; now?: boolean; className?: string }) {
  const body = (
    <>
      <span className={cn("flex w-14 shrink-0 items-center justify-end border-r border-margin pr-2 text-sm text-muted-foreground tabular-nums sm:w-16", now && "font-semibold text-foreground")}>{mark}</span>
      <span className="flex min-w-0 flex-1 items-center gap-3 border-b border-rule py-2.5 pr-3 pl-3.5 group-last/ruled:border-b-0 sm:pr-4">{children}</span>
    </>
  );
  const shape = cn("group/ruled flex min-h-14 w-full text-left", className);
  return href ? <Link href={href} className={cn(shape, "transition-colors duration-150 active:bg-muted lg:hover:bg-muted/50")}>{body}</Link> : <div className={shape}>{body}</div>;
}

/** A stroke of the highlighter behind the thing happening now. */
export function Marker({ children, className }: { children: React.ReactNode; className?: string }) {
  return <mark className={cn("-mx-1 rounded-[3px] bg-marker box-decoration-clone px-1 text-marker-foreground", className)}>{children}</mark>;
}

/** The ink tick, drawn over the margin line it sits on. */
export function InkTick({ draw, className }: { draw?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 48 40" fill="none" aria-hidden className={cn("h-9 w-11 text-primary", className)}>
      <path d="M6 22l11 12L43 5" pathLength={1} stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" className={draw ? "ink-draw" : undefined} />
    </svg>
  );
}

/** A plain titled list, for everything on a screen that is not its main list. */
export function Block({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex min-h-9 items-center justify-between gap-3 px-1">
        <h2 className="text-[1.05rem] font-semibold">{title}</h2>
        {action}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  );
}

export function BlockLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="press -mr-1 flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary lg:min-h-8 lg:hover:underline">{children}</Link>;
}

/** One row in a Block. */
export function Line({ href, children, className }: { href?: string; children: React.ReactNode; className?: string }) {
  const shape = cn("flex min-h-14 w-full items-center gap-3 border-b border-rule px-4 py-2.5 last:border-b-0", className);
  return href ? <Link href={href} className={cn(shape, "transition-colors duration-150 active:bg-muted lg:hover:bg-muted/50")}>{children}</Link> : <div className={shape}>{children}</div>;
}

/** Two lines of text that never push the rest of the row off screen. */
export function Two({ top, bottom, strong = true }: { top: React.ReactNode; bottom?: React.ReactNode; strong?: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={cn("block leading-snug break-words", strong && "font-medium")}>{top}</span>
      {bottom && <span className="mt-0.5 block text-[0.8125rem] leading-snug break-words text-muted-foreground">{bottom}</span>}
    </span>
  );
}
