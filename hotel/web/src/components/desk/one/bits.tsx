import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A link that looks like a button. */
export function LinkButton({ href, children, ...props }: { href: string } & Omit<React.ComponentProps<typeof Button>, "render" | "nativeButton">) {
  return <Button nativeButton={false} render={<Link href={href} />} {...props}>{children}</Button>;
}

const NOTICE = { warning: "border-warning/40 bg-warning/10", danger: "border-destructive/40 bg-destructive/10", info: "border-info/35 bg-info/10" };
const NOTICE_ICON = { warning: "text-warning", danger: "text-destructive", info: "text-info" };

/** One line that needs attention. With `href` the whole line opens it. */
export function Notice({ tone = "warning", icon: Icon, children, href, className }: { tone?: keyof typeof NOTICE; icon: LucideIcon; children: React.ReactNode; href?: string; className?: string }) {
  const look = cn("flex min-h-11 items-center gap-3 rounded-xl border px-3.5 py-2 text-sm", NOTICE[tone], className);
  const body = <><Icon className={cn("size-4 shrink-0", NOTICE_ICON[tone])} /><div className="min-w-0 flex-1">{children}</div></>;
  return href ? <Link href={href} className={cn(look, "press")}>{body}<ArrowRight className="size-4 shrink-0" /></Link> : <div className={look}>{body}</div>;
}

export function Line({ label, value, strong, muted }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-1 text-sm", strong && "font-semibold", muted && "text-muted-foreground")}>
      <span className="min-w-0">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}
