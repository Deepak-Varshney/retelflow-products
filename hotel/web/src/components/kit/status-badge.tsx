import { label } from "@/lib/format";
import { STATUS_TONES } from "@/lib/status-tones";
import { cn } from "@/lib/utils";
import type { Tone } from "./layout";

const TONES: Record<Tone, string> = {
  default: "bg-muted text-muted-foreground",
  brand: "bg-brand-soft text-brand",
  success: "bg-success/12 text-success",
  warning: "bg-warning/14 text-warning",
  danger: "bg-destructive/12 text-destructive",
  info: "bg-info/12 text-info",
};

export function StatusBadge({ status, tone, children, className }: { status: string; tone?: Tone; children?: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-medium whitespace-nowrap", TONES[tone ?? STATUS_TONES[status] ?? "default"], className)}>
      {children ?? label(status)}
    </span>
  );
}
