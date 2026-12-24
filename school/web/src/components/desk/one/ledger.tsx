import { cn } from "@/lib/utils";

/** The ruled page with its margin line. One per screen: the thing to deal with now. */
export function Ledger({ title, children, className }: { title?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card", className)}>
      {title && <h2 className="border-b border-(color:--rule) px-4 py-3 text-[0.95rem] font-semibold">{title}</h2>}
      <ul className="relative before:absolute before:inset-y-0 before:left-16 before:w-px before:bg-(--margin) sm:before:left-20">{children}</ul>
    </section>
  );
}

export function LedgerRow({ mark, title, text, action, children, highlight }: { mark: React.ReactNode; title: React.ReactNode; text?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode; highlight?: boolean }) {
  return (
    <li className={cn("flex min-h-14 border-b border-(color:--rule) last:border-b-0", highlight && "bg-(--marker)/12")}>
      <div className="w-16 shrink-0 pt-3 pr-3 text-right font-display text-lg leading-6 font-semibold tabular-nums sm:w-20">{mark}</div>
      <div className="min-w-0 flex-1 py-3 pr-3 pl-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-48">
            <p className="font-medium">{title}</p>
            {text && <p className="text-sm text-muted-foreground">{text}</p>}
          </div>
          {action && <div className="flex max-w-full shrink-0 flex-wrap gap-2">{action}</div>}
        </div>
        {children}
      </div>
    </li>
  );
}
