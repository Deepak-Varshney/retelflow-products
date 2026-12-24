import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, children }: { title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:mb-6">
      <div className="min-w-0">
        <h1 className="text-[1.4rem] leading-tight font-semibold lg:text-[1.65rem]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** A titled surface. Pass `flush` when the content brings its own padding, such as a list or table. */
export function Panel({ title, action, children, className, flush }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground", className)}>
      {(title || action) && (
        <header className="flex min-h-12 items-center justify-between gap-3 px-4 pt-3 lg:px-5">
          <h2 className="text-[0.95rem] font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={flush ? "pt-2" : "p-4 lg:p-5"}>{children}</div>
    </section>
  );
}

export type Tone = "default" | "brand" | "success" | "warning" | "danger" | "info";
const STAT_TONE: Record<Tone, string> = {
  default: "text-muted-foreground",
  brand: "text-brand",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-info",
};

export function Stat({ label, value, hint, icon: Icon, tone = "default", className }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: LucideIcon; tone?: Tone; className?: string }) {
  return (
    <div className={cn("min-w-0 rounded-xl border bg-card p-4", className)}>
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span className="truncate">{label}</span>
        {Icon && <Icon className={cn("size-4 shrink-0", STAT_TONE[tone])} />}
      </div>
      <div className="mt-1.5 truncate font-display text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className={cn("mt-0.5 truncate text-xs", STAT_TONE[tone])}>{hint}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, children }: { icon?: LucideIcon; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {Icon && <Icon className="mb-3 size-6 text-muted-foreground" />}
      <p className="font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

/** A label above its value. Use inside a grid for details. */
export function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm break-words">{children || "-"}</dd>
    </div>
  );
}

/** A labelled form control. The control needs the same `id` as `name`. */
export function FormField({ label, name, hint, children, className }: { label: string; name: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={name} className="text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
