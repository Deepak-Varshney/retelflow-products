"use client";

import { useState } from "react";
import { CircleCheck } from "lucide-react";
import { EmptyState } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { label } from "@/lib/format";
import type { AppointmentRow } from "@/lib/types";
import { VitalsSheet, type VitalsTarget } from "./vitals-sheet";

const targetOf = (v: AppointmentRow): VitalsTarget => ({ patient: v.patient, appointment: v._id, meta: `Token ${v.tokenLabel ?? "-"}, ${v.doctor.name}` });

/** Saving one patient's vitals moves straight to the next. */
export function VitalsQueue({ rows }: { rows: AppointmentRow[] }) {
  const [target, setTarget] = useState<VitalsTarget | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const left = rows.filter((v) => !done.includes(v._id));
  const after = left.filter((v) => v._id !== target?.appointment);
  const start = (v: AppointmentRow) => { setTarget(targetOf(v)); setOpen(true); };
  const saved = () => {
    if (target?.appointment) setDone([...done, target.appointment]);
    if (after[0]) setTarget(targetOf(after[0]));
    else setOpen(false);
  };
  return (
    <>
      {!left.length && <div className="rounded-xl border bg-card"><EmptyState icon={CircleCheck} title="Everyone waiting has vitals" text="New patients appear here when they check in." /></div>}
      <ul className="max-w-3xl divide-y overflow-hidden rounded-xl border bg-card empty:hidden">
        {left.map((v) => (
          <li key={v._id}>
            <div className="flex items-center gap-3 py-2.5 pr-3 pl-4">
              <span className="w-16 shrink-0 font-display text-lg font-bold tabular-nums">{v.tokenLabel}</span>
              <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{v.patient.name}</span><span className="block text-xs text-muted-foreground">{v.patient.age}, {label(v.patient.sex)}, {v.doctor.name}</span></span>
              {v.priority !== "normal" && <StatusBadge status={v.priority} />}
              <Button size="lg" className="h-12 px-4" onClick={() => start(v)} aria-label={`Take vitals for ${v.patient.name}`}>Vitals</Button>
            </div>
          </li>
        ))}
      </ul>
      <VitalsSheet target={target} open={open} onOpenChange={setOpen} onSaved={saved} submitLabel={after.length ? "Save and next patient" : "Save vitals"} />
    </>
  );
}
