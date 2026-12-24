import { AlertTriangle, ArrowDown, ArrowUp, OctagonAlert } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";
import type { Tone } from "@/components/kit/layout";
import { cn } from "@/lib/utils";
import type { LabOrder, LabOrderStatus, LabResult, ResultFlag } from "@/lib/types";

export const FLAG_TEXT: Record<ResultFlag, string> = { low: "Low", normal: "In range", high: "High", critical_low: "Critical low", critical_high: "Critical high" };
export const isCritical = (flag: ResultFlag | null) => flag === "critical_low" || flag === "critical_high";
export const isOut = (flag: ResultFlag | null) => Boolean(flag) && flag !== "normal";

/** The flag in words. Red is only for critical values. */
export function Flag({ flag }: { flag: ResultFlag | null }) {
  if (!flag) return null;
  if (flag === "normal") return <span className="text-xs text-muted-foreground">In range</span>;
  const Icon = isCritical(flag) ? OctagonAlert : flag === "low" ? ArrowDown : ArrowUp;
  return <span className={cn("inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap", isCritical(flag) ? "text-destructive" : "text-warning")}><Icon className="size-3.5" />{FLAG_TEXT[flag]}</span>;
}

export const rangeText = (r: Pick<LabResult, "low" | "high" | "rangeText">) =>
  r.rangeText || (r.low !== null && r.high !== null ? `${r.low} to ${r.high}` : r.low !== null ? `${r.low} or more` : r.high !== null ? `Up to ${r.high}` : "");

const STATUS: Record<LabOrderStatus, { text: string; tone: Tone }> = {
  ordered: { text: "Sample to collect", tone: "info" },
  collected: { text: "Sample collected", tone: "brand" },
  resulted: { text: "Waiting to verify", tone: "warning" },
  verified: { text: "Verified", tone: "success" },
  cancelled: { text: "Cancelled", tone: "default" },
};
export const labStatusText = (status: LabOrderStatus) => STATUS[status].text;
export const LabStatus = ({ status }: { status: LabOrderStatus }) => <StatusBadge status={status} tone={STATUS[status].tone}>{STATUS[status].text}</StatusBadge>;
export const Urgent = ({ order }: { order: Pick<LabOrder, "priority"> }) => (order.priority === "urgent" ? <StatusBadge status="urgent" tone="warning">Urgent</StatusBadge> : null);

export const testNames = (order: LabOrder) => order.tests.map((t) => t.name).join(", ");
export const sampleTypes = (order: LabOrder) => [...new Set(order.tests.map((t) => t.sampleType).filter(Boolean))].join(", ");

/** Urgent first, then the oldest. */
export const byNeed = (a: LabOrder, b: LabOrder) => Number(b.priority === "urgent") - Number(a.priority === "urgent") || a.orderedAt.localeCompare(b.orderedAt);

/** Values outside the range, critical ones first, each written out. */
export function OutOfRange({ order }: { order: LabOrder }) {
  const out = order.tests.flatMap((t) => t.results.filter((r) => isOut(r.flag)).map((r) => ({ ...r, id: `${t.test}-${r.key}` }))).sort((a, b) => Number(isCritical(b.flag)) - Number(isCritical(a.flag)));
  if (!out.length) return <p className="text-xs text-muted-foreground">All numbers in range</p>;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {out.slice(0, 6).map((r) => <li key={r.id} className="flex items-center gap-1.5">{r.name} <span className="font-semibold tabular-nums">{r.value}</span> <span className="text-xs text-muted-foreground">{r.unit}</span><Flag flag={r.flag} /></li>)}
      {out.length > 6 && <li className="text-xs text-muted-foreground">and {out.length - 6} more</li>}
    </ul>
  );
}

export function CriticalNote({ children }: { children: React.ReactNode }) {
  return <p role="status" className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/8 px-4 py-3 text-sm font-medium text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{children}</span></p>;
}
