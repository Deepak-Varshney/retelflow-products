"use client";

import { useState } from "react";
import { ChevronDown, Printer } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { dateTime } from "@/lib/format";
import type { LabOrder, LabResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FLAG_LABELS, isCritical, testNames } from "./util";

function ResultRow({ r }: { r: LabResult }) {
  const off = r.flag !== null && r.flag !== "normal";
  const range = r.rangeText || (r.low !== null || r.high !== null ? `${r.low ?? ""} to ${r.high ?? ""}` : "");
  return (
    <li className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0"><p className="text-sm">{r.name}</p>{range && <p className="text-xs text-muted-foreground tabular-nums">Range {range}</p>}</div>
      <div className="max-w-[55%] text-right">
        <p className={cn("font-display text-base leading-tight font-bold break-words tabular-nums", isCritical(r.flag) && "text-destructive")}>{r.value ?? "-"} <span className="font-sans text-xs font-normal text-muted-foreground">{r.value !== "Not done" && r.unit}</span></p>
        {off && r.flag && <p className={cn("text-xs font-semibold", isCritical(r.flag) ? "text-destructive" : "text-warning")}>{FLAG_LABELS[r.flag]}</p>}
      </div>
    </li>
  );
}

/** One lab order with its values. Results entered but not yet checked by the pathologist always say so. */
export function LabCard({ order, header, actions, startOpen = false, className }: { order: LabOrder; header?: React.ReactNode; actions?: React.ReactNode; startOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(startOpen);
  const ready = order.status === "resulted" || order.status === "verified";
  const results = ready && order.tests.some((t) => t.results.length > 0);
  return (
    <article className={cn("overflow-hidden rounded-xl border bg-card", order.hasCritical && "border-destructive", className)}>
      {header}
      <div className="px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold break-words">{testNames(order)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{order.orderNo}, {ready ? `result ${dateTime(order.resultedAt)}` : `ordered ${dateTime(order.orderedAt)}`}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {order.hasCritical && <StatusBadge status="critical_high">Critical</StatusBadge>}
            <StatusBadge status={order.status}>{order.status === "resulted" ? "Not verified" : order.revisions.length ? "Revised" : undefined}</StatusBadge>
            {order.priority === "urgent" && !ready && <StatusBadge status="urgent" />}
          </div>
        </div>
        {order.clinicalNote && <p className="mt-2 text-sm text-muted-foreground">Asked: {order.clinicalNote}</p>}
        {results && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-1 -mb-1 flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-brand">
            {open ? "Hide values" : order.hasAbnormal ? "See values, some out of range" : "See values"}<ChevronDown className={cn("size-4 transition-transform duration-200", open && "rotate-180")} />
          </button>
        )}
        {results && open && (
          <div className="row-in">
            {order.tests.map((t) => (
              <section key={t.test} className="border-t pt-2">
                {order.tests.length > 1 && <h4 className="font-sans text-xs text-muted-foreground">{t.name}</h4>}
                <ul className="divide-y">{t.results.map((r) => <ResultRow key={r.key} r={r} />)}</ul>
              </section>
            ))}
            {order.comment && <p className="border-t py-2 text-sm">{order.comment}</p>}
            {order.revisions.map((r) => <p key={r.at} className="text-xs text-muted-foreground">Revised {dateTime(r.at)} by {r.by.name}: {r.reason}</p>)}
          </div>
        )}
        {(actions || order.status === "verified") && (
          <div className="mt-2 flex flex-wrap gap-2">
            {actions}
            {order.status === "verified" && <Button variant="ghost" size="lg" nativeButton={false} render={<a href={`/print/lab/${order._id}`} target="_blank" rel="noreferrer" />}><Printer />Report</Button>}
          </div>
        )}
      </div>
    </article>
  );
}
