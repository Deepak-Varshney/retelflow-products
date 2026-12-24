"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { BedDouble, BrushCleaning, CircleCheck, Lock, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { changeBed } from "@/actions/admissions";
import { Wristband } from "@/components/clinical/wristband";
import { Detail, EmptyState, ResponsiveDialog, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { date, label, money } from "@/lib/format";
import type { Bed, BedStatus, WardBoard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Notice } from "./controls";
import { settled } from "./keyed";
import { patientMeta } from "./text";

/** Each state has its own word, icon and surface, so it reads without colour. */
const LOOK: Record<BedStatus, { label: string; icon: LucideIcon; cell: string; tint: string }> = {
  free: { label: "Free", icon: CircleCheck, cell: "border-success/50 bg-card", tint: "text-success" },
  occupied: { label: "Occupied", icon: BedDouble, cell: "border-transparent bg-brand-soft", tint: "text-brand" },
  cleaning: { label: "Cleaning", icon: BrushCleaning, cell: "border-dashed border-warning/60 bg-warning-soft", tint: "text-warning" },
  blocked: { label: "Blocked", icon: Lock, cell: "border-dashed bg-muted", tint: "text-muted-foreground" },
};
const ORDER: BedStatus[] = ["free", "cleaning", "occupied", "blocked"];

export type BoardCan = { update: boolean; admit: boolean; stays: boolean; bedside: boolean };
type Ward = WardBoard["wards"][number];

function BedSheet({ bed, ward, can, onClose }: { bed: Bed; ward: Ward; can: BoardCan; onClose: () => void }) {
  const [note, setNote] = useState(bed.note);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const { occupant } = bed;

  const save = (changes: { status?: BedStatus; note?: string }, done: string) =>
    start(async () => {
      setError("");
      const result = await settled(changeBed(bed._id, changes));
      if (!result.success) return setError(result.message ?? "Could not change the bed. Try again.");
      toast.success(`${bed.label} ${done}`);
      onClose();
    });
  const wide = "w-full justify-center";

  return (
    <div className="grid grid-cols-1 gap-4 overflow-y-auto px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {occupant && (
        <>
          <Wristband patient={occupant.patient} />
          <dl className="grid grid-cols-2 gap-4">
            <Detail label="Doctor">{occupant.doctor.name}</Detail>
            <Detail label="Admitted">{date(occupant.admittedAt)}</Detail>
            <Detail label="Admission">{occupant.ipdNo}</Detail>
            <Detail label="State"><StatusBadge status={occupant.status} /></Detail>
          </dl>
          <div className="grid gap-2 sm:grid-cols-2">
            {can.bedside && <Button size="lg" className={wide} nativeButton={false} render={<Link href={`/bedside/${occupant.admission}`} />}>Open bedside chart</Button>}
            {can.stays && <Button size="lg" variant={can.bedside ? "outline" : "default"} className={wide} nativeButton={false} render={<Link href={`/admissions/${occupant.admission}`} />}>Open the stay</Button>}
          </div>
        </>
      )}
      {!occupant && <p className="text-sm text-muted-foreground">{ward.ratePaise ? `${money(ward.ratePaise)} a day. ` : ""}{bed.note}</p>}
      {error && <Notice>{error}</Notice>}
      {bed.status === "free" && can.admit && <Button size="lg" className={wide} nativeButton={false} render={<Link href={`/admissions/new?bed=${bed._id}`} />}>Admit a patient here</Button>}
      {bed.status === "cleaning" && can.update && <Button size="lg" className={wide} disabled={pending} onClick={() => save({ status: "free" }, "is ready")}>Cleaned, mark as free</Button>}
      {bed.status === "blocked" && can.update && <Button size="lg" className={wide} disabled={pending} onClick={() => save({ status: "free", note: "" }, "is free again")}>Open this bed again</Button>}
      {bed.status === "free" && can.update && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({ status: "blocked", note: note.trim() }, "is blocked");
          }}
          className="grid gap-1.5"
        >
          <label htmlFor="note" className="text-sm font-medium">Take this bed out of use</label>
          <div className="flex gap-2">
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} required maxLength={120} placeholder="Why, for example oxygen point repair" className="h-9" />
            <Button type="submit" variant="outline" size="lg" disabled={pending}>Block</Button>
          </div>
        </form>
      )}
      {bed.status === "occupied" && !occupant && can.update && can.stays && (
        <Button variant="outline" size="lg" className={wide} disabled={pending} onClick={() => save({ status: "cleaning" }, "is being cleaned")}>No patient is here, send for cleaning</Button>
      )}
    </div>
  );
}

function BedCell({ bed, dim, onOpen }: { bed: Bed; dim: boolean; onOpen: () => void }) {
  const look = LOOK[bed.status];
  const patient = bed.occupant?.patient;
  return (
    <button type="button" onClick={onOpen} className={cn("press grid min-h-16 cursor-pointer content-center gap-0.5 rounded-lg border px-2.5 py-1.5 text-left hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none", look.cell, dim && "opacity-30")}>
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-display text-sm font-semibold">{bed.label}</span>
        <look.icon className={cn("size-4 shrink-0", look.tint)} aria-hidden />
      </span>
      <span className={cn("truncate text-xs", patient ? "text-foreground" : look.tint)}>{patient?.name ?? look.label}</span>
      {(patient || bed.note) && <span className="truncate text-xs text-muted-foreground">{bed.occupant?.status === "discharge_ready" ? "Ready to go" : patient ? patientMeta({ ...patient, uhid: "" }) : bed.note}</span>}
    </button>
  );
}

/** Wards are rows, so a whole hospital fits one laptop screen. On a phone the ward strip jumps down the page. */
export function BedBoard({ board, can }: { board: WardBoard; can: BoardCan }) {
  const [only, setOnly] = useState<BedStatus | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const wards = board.wards.filter((w) => w.active || w.beds.length);
  const ward = wards.find((w) => w.beds.some((b) => b._id === openId));
  const bed = ward?.beds.find((b) => b._id === openId);

  if (!wards.length) return <div className="rounded-xl border bg-card"><EmptyState icon={BedDouble} title="No wards yet" text="An admin can add wards and beds under Wards." /></div>;
  return (
    <>
      <div className="mb-3 grid grid-cols-4 gap-2 sm:flex" role="group" aria-label="Highlight beds by state">
        {ORDER.map((status) => {
          const look = LOOK[status];
          return (
            <button key={status} type="button" aria-pressed={only === status} onClick={() => setOnly(only === status ? null : status)} className={cn("press flex min-h-14 cursor-pointer flex-col items-start justify-center rounded-lg border bg-card px-3 text-left sm:min-h-11 sm:flex-row sm:items-center sm:gap-2", only === status && "border-primary bg-brand-soft")}>
              <look.icon className={cn("hidden size-4 sm:block", look.tint)} aria-hidden />
              <span className="font-display text-lg leading-tight font-semibold tabular-nums">{board.counts[status] ?? 0}</span>
              <span className="text-xs text-muted-foreground sm:text-sm">{look.label}</span>
            </button>
          );
        })}
      </div>
      <nav aria-label="Wards" className="no-scrollbar sticky top-14 z-10 -mx-4 mb-3 flex gap-2 overflow-x-auto border-b bg-background px-4 py-2 lg:hidden">
        {wards.map((w) => (
          <a key={w._id} href={`#ward-${w._id}`} className="press flex h-11 shrink-0 items-center gap-2 rounded-lg border bg-card px-3.5 text-sm">
            {w.name}<span className="text-xs text-muted-foreground tabular-nums">{w.beds.filter((b) => b.status === "free").length} free</span>
          </a>
        ))}
      </nav>
      <div className="overflow-hidden lg:rounded-xl lg:border lg:bg-card">
        {wards.map((w) => (
          <section key={w._id} id={`ward-${w._id}`} className="scroll-mt-32 pb-6 lg:grid lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-4 lg:border-b lg:p-3 lg:last:border-b-0">
            <header className="mb-2 flex items-baseline justify-between gap-2 lg:mb-0 lg:block lg:pt-1 lg:pl-1">
              <h2 className="text-[0.95rem] font-semibold">{w.name}</h2>
              <p className="text-xs text-muted-foreground">{[label(w.type), w.floor].filter(Boolean).join(", ")}</p>
              <p className="hidden text-xs text-muted-foreground lg:block">{w.beds.filter((b) => b.status === "free").length} of {w.beds.length} free</p>
            </header>
            {w.beds.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))]">
                {w.beds.map((b) => <BedCell key={b._id} bed={b} dim={only !== null && only !== b.status} onOpen={() => setOpenId(b._id)} />)}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground lg:self-center">No beds in this ward yet.</p>
            )}
          </section>
        ))}
      </div>
      <ResponsiveDialog title={bed && ward ? `${ward.name}, ${bed.label}` : "Bed"} description={bed && LOOK[bed.status].label} open={Boolean(bed)} onOpenChange={(next) => !next && setOpenId(null)}>
        {bed && ward && <BedSheet key={`${bed._id}-${bed.status}`} bed={bed} ward={ward} can={can} onClose={() => setOpenId(null)} />}
      </ResponsiveDialog>
    </>
  );
}
