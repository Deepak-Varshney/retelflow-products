"use client";

import { useState } from "react";
import { verifyReport } from "@/actions/lab";
import { ConfirmButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { LabOrder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CriticalNote, Flag, isCritical, isOut, rangeText } from "./lab-bits";
import { ResultsGrid } from "./results-grid";

/** Entered results to read, with verify, correct and revise for those allowed. */
export function LabReport({ order, canEdit, canVerify }: { order: LabOrder; canEdit: boolean; canVerify: boolean }) {
  const [editing, setEditing] = useState(false);
  const verified = order.status === "verified";
  if (editing) return <ResultsGrid order={order} revise={verified} onClose={() => setEditing(false)} />;
  const critical = order.tests.flatMap((t) => t.results).filter((r) => isCritical(r.flag));
  return (
    <div className="grid gap-4">
      {critical.length > 0 && <CriticalNote>{critical.map((r) => `${r.name} ${r.value} ${r.unit}`.trim()).join(", ")}: outside the critical limits.{verified ? "" : " Not verified yet."}</CriticalNote>}
      <div className="overflow-hidden rounded-xl border bg-card">
        {order.tests.map((t) => (
          <section key={t.test} className="border-b last:border-b-0">
            <h3 className="px-4 pt-3 pb-1 text-sm font-semibold md:px-5">{t.name}</h3>
            <ul>
              {t.results.map((r) => (
                <li key={r.key} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-4 py-2 text-sm md:grid-cols-[minmax(0,1fr)_10rem_9rem_8rem] md:px-5", isCritical(r.flag) ? "bg-destructive/8" : isOut(r.flag) && "bg-warning/8")}>
                  <span>{r.name}</span>
                  <span className="text-right md:text-left"><span className={cn("tabular-nums", isOut(r.flag) ? "font-bold" : "font-medium")}>{r.value ?? "-"}</span> <span className="text-xs text-muted-foreground">{r.value !== "Not done" && r.unit}</span></span>
                  <span className="text-xs text-muted-foreground tabular-nums md:text-sm">{rangeText(r)}</span>
                  <span className="text-right md:text-left"><Flag flag={r.flag} /></span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {order.comment && <p className="border-t px-4 py-3 text-sm whitespace-pre-line md:px-5"><span className="font-medium">Comment:</span> {order.comment}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {!verified && canVerify && <ConfirmButton size="lg" variant="default" label="Verify report" title="Verify this report?" text={critical.length ? `It has ${critical.length} critical ${critical.length === 1 ? "value" : "values"}. The report becomes final and the doctor is told.` : "The report becomes final and the doctor is told."} successMessage="Report verified" action={() => verifyReport(order._id, order.version)} />}
        {!verified && canEdit && <Button size="lg" variant="outline" onClick={() => setEditing(true)}>Correct values</Button>}
        {verified && canVerify && <Button size="lg" variant="outline" onClick={() => setEditing(true)}>Revise report</Button>}
      </div>
    </div>
  );
}
