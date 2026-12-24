"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, HeartPulse } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/kit/layout";
import { Segmented } from "@/components/kit/url-controls";
import { Button } from "@/components/ui/button";
import type { NurseHome } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DoseSheet, slotId, type DoseTarget } from "./dose-sheet";
import { RoundList } from "./round-list";
import { clock, ROUTE_LABELS } from "./util";
import { Wristband } from "./wristband";

/** The ward right now: medicines to give, patient by patient, overdue first. Then the round, then OPD vitals. */
export function NurseWard({ home: { wards, rounds, dueNow, vitalsWaiting } }: { home: NurseHome }) {
  const [target, setTarget] = useState<DoseTarget | null>(null);
  const [open, setOpen] = useState(false);
  const overdue = dueNow.filter((d) => d.state === "overdue").length;
  const order = [...dueNow].sort((a, b) => Number(b.state === "overdue") - Number(a.state === "overdue") || `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const patients = [...new Set(order.map((d) => d.admission._id))].map((id) => order.filter((d) => d.admission._id === id));

  return (
    <>
      <PageHeader
        title="Medicines due now"
        description={dueNow.length ? <>{overdue > 0 && <span className="font-semibold text-destructive">{overdue} overdue</span>}{overdue > 0 && dueNow.length > overdue && ", "}{dueNow.length > overdue && `${dueNow.length - overdue} due`} for {patients.length} {patients.length === 1 ? "patient" : "patients"}</> : undefined}
      />
      {wards.length > 1 && <Segmented name="ward" className="mb-4" options={[{ value: "", label: "Your wards" }, ...wards.map((w) => ({ value: w._id, label: w.name }))]} />}

      {!dueNow.length && <div className="mb-8 rounded-xl border bg-card"><EmptyState icon={CircleCheck} title="No doses due right now" text="A dose appears here an hour before its time." /></div>}
      <ul className="mb-9 grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {patients.map((doses) => {
          const { admission } = doses[0];
          return (
            <li key={admission._id} className="rounded-2xl border bg-card p-3">
              <Link href={`/bedside/${admission._id}`} className="press block">
                <span className="mb-2 flex items-baseline justify-between gap-3 px-1"><span className="font-display text-xl font-extrabold">{admission.bed.label}</span><span className="truncate text-sm text-muted-foreground">{admission.ward.name}</span></span>
                <Wristband patient={admission.patient} size="sm" />
              </Link>
              <ul className="mt-2 divide-y">
                {doses.map((d) => (
                  <li key={slotId(d)} className="row-in flex items-center gap-3 px-1 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug font-semibold break-words">{d.order.name}</p>
                      <p className="text-sm leading-snug">{d.order.dose}, {ROUTE_LABELS[d.order.route].toLowerCase()}</p>
                      <p className={cn("text-sm text-muted-foreground", d.state === "overdue" && "font-semibold text-destructive")}>{clock(d.time)}{d.state === "overdue" && ", overdue"}</p>
                    </div>
                    <Button size="lg" className="h-14 min-w-22 rounded-xl text-base font-semibold" onClick={() => { setTarget({ slot: d, admission }); setOpen(true); }}>Give</Button>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      {vitalsWaiting.length > 0 && (
        <Link href="/nurse/vitals" className="press mb-9 flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <HeartPulse className="size-5 shrink-0 text-brand" />
          <span className="min-w-0 flex-1"><span className="block font-semibold">{vitalsWaiting.length} OPD {vitalsWaiting.length === 1 ? "patient needs" : "patients need"} vitals</span><span className="block truncate text-sm text-muted-foreground">Next: {vitalsWaiting[0].tokenLabel}, {vitalsWaiting[0].patient.name}</span></span>
          <span className="text-sm font-semibold text-brand">Start</span>
        </Link>
      )}

      <h2 className="mb-4 text-lg font-bold">Your round, {rounds.length} {rounds.length === 1 ? "patient" : "patients"}</h2>
      {rounds.length ? <RoundList cards={rounds} /> : <p className="text-sm text-muted-foreground">No one is admitted in this ward.</p>}
      <DoseSheet target={target} open={open} onOpenChange={setOpen} />
    </>
  );
}
