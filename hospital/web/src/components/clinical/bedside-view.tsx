"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, FileText, HeartPulse } from "lucide-react";
import { toast } from "sonner";
import { addNoteAddendum, collectSample, stopMedicine, voidDose, voidVitals } from "@/actions/bedside";
import { ConfirmButton } from "@/components/kit/form-dialog";
import { EmptyState, Panel } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Segmented } from "@/components/kit/url-controls";
import { Button } from "@/components/ui/button";
import { addDays, date as showDate, dateTime, label, time, weekdayDate } from "@/lib/format";
import type { BedsideChart, DoseSlot, MedicationOrder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { safely } from "./act";
import { Addenda, AddendumSheet } from "./addenda";
import { AllergySheet } from "./allergy-sheet";
import { ChargeSheet, NoteSheet, TransferSheet } from "./bedside-sheets";
import { DoseSheet, slotId } from "./dose-sheet";
import { ActionBar, PatientPin } from "./frame";
import { LabCard } from "./lab-card";
import { OrderMedicine } from "./order-sheet";
import { ReasonSheet } from "./sheet";
import { CancelTests, TestOrder } from "./test-order";
import { clock, dayIST, ROUTE_LABELS } from "./util";
import { VitalsSheet } from "./vitals-sheet";
import { Readings, takenBy, VitalLines } from "./vitals-view";


export type BedsideTab = "now" | "medicines" | "vitals" | "notes" | "tests";
/** What this person may do here. The server checks each one again. */
export type BedsideCan = { me: string; doses: boolean; vitals: boolean; notes: boolean; charge: boolean; order: boolean; stop: boolean; tests: boolean; collect: boolean; transfer: boolean; discharge: boolean; allergies: boolean };

const orderLine = (o: MedicationOrder) => `${o.dose}, ${ROUTE_LABELS[o.route].toLowerCase()}`;

export function BedsideView({ chart, tab, date, today, may, back }: { chart: BedsideChart; tab: BedsideTab; date: string; today: string; may: BedsideCan; back: { href: string; label: string } }) {
  const { admission, patient, latestVitals, vitals, orders, slots, notes, labOrders, discharge } = chart;
  const router = useRouter();
  const pathname = usePathname();
  const here = `/bedside/${admission._id}`;
  const [slot, setSlot] = useState<DoseSlot | null>(null);
  const [doseOpen, setDoseOpen] = useState(false);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [allergyOpen, setAllergyOpen] = useState(false);
  const left = admission.status === "discharged";
  const act = { doses: may.doses && !left, vitals: may.vitals && !left, notes: may.notes && !left, charge: may.charge && !left && !admission.finalBill, order: may.order && !left, stop: may.stop && !left, tests: may.tests && !left, transfer: may.transfer && !left };
  const give = (s: DoseSlot) => { setSlot(s); setDoseOpen(true); };

  const toGive = slots.filter((s) => s.state === "overdue" || s.state === "due").sort((a, b) => Number(b.state === "overdue") - Number(a.state === "overdue") || (a.time ?? "").localeCompare(b.time ?? ""));
  const later = slots.filter((s) => s.state === "upcoming" && s.time);
  const whenNeeded = slots.filter((s) => !s.time && !s.dose);
  const openTests = labOrders.filter((o) => o.status !== "cancelled");
  const critical = openTests.filter((o) => o.hasCritical && !o.seenAt);

  return (
    <>
      <PatientPin patient={patient} back={back} meta={<span className="font-semibold">{admission.ward.name}, bed {admission.bed.label}, day {admission.dayCount}</span>}>
        <Segmented name="tab" className="mt-2" options={[{ value: "now", label: "Now" }, { value: "medicines", label: "Medicines" }, { value: "vitals", label: "Vitals" }, { value: "notes", label: "Notes" }, { value: "tests", label: openTests.length ? `Tests, ${openTests.length}` : "Tests" }]} />
      </PatientPin>

      <div key={tab} className="row-in max-w-5xl pb-16 lg:pb-0">
        {tab === "now" && (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <div className="space-y-5">
              {critical.map((o) => <LabCard key={o._id} order={o} startOpen />)}
              <Panel title="To give now" flush>
                {!toGive.length && <EmptyState icon={CircleCheck} title="No doses due right now" text={later[0] ? `Next: ${later[0].order.name} at ${clock(later[0].time)}` : undefined} />}
                <ul className="divide-y">{toGive.map((s) => <SlotRow key={slotId(s)} slot={s} onGive={act.doses ? give : undefined} big />)}</ul>
              </Panel>
              {whenNeeded.length > 0 && <Panel title="When needed" flush><ul className="divide-y">{whenNeeded.map((s) => <SlotRow key={slotId(s)} slot={s} onGive={act.doses ? give : undefined} />)}</ul></Panel>}
              {later.length > 0 && <Panel title="Later today" flush><ul className="divide-y">{later.map((s) => <SlotRow key={slotId(s)} slot={s} onGive={act.doses ? give : undefined} quiet />)}</ul></Panel>}
            </div>
            <div className="space-y-5">
              <Panel title="Latest vitals">{latestVitals ? <><Readings vitals={latestVitals} /><p className="mt-2 text-xs text-muted-foreground">{takenBy(latestVitals)}</p></> : <p className="text-sm text-muted-foreground">None recorded in this stay.</p>}</Panel>
              <Panel title="Latest note">{notes[0] ? <NoteBody note={notes[0]} /> : <p className="text-sm text-muted-foreground">No notes in the last 72 hours.</p>}</Panel>
              <Panel title="This stay">
                <dl className="space-y-2.5 text-sm">
                  {[["Doctor", [admission.doctor.name, ...admission.coDoctors.map((d) => d.name)].join(", ")], ["Reason", admission.reason], ["Provisional diagnosis", admission.provisionalDiagnosis], ["Conditions", patient.conditions.join(", ")], ["Attendant", [admission.attendant.name, admission.attendant.relation, admission.attendant.phone].filter(Boolean).join(", ")], ["Admitted", `${dateTime(admission.admittedAt)}, ${admission.ipdNo}`]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  {(may.discharge || discharge) && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`${here}/discharge`} />}><FileText />{discharge?.status === "signed" ? "Discharge summary, signed" : discharge ? "Discharge summary, draft" : "Start discharge summary"}</Button>}
                  {act.transfer && <TransferSheet patient={patient} admission={admission._id} />}
                  {may.allergies && <Button variant="outline" size="lg" onClick={() => setAllergyOpen(true)}>{patient.allergyStatus === "not_asked" ? "Ask about allergies" : "Change allergies"}</Button>}
                  <Button variant="ghost" size="lg" nativeButton={false} render={<Link href={`/chart/${patient._id}`} />}>Full chart</Button>
                </div>
              </Panel>
            </div>
          </div>
        )}

        {tab === "medicines" && (
          <>
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border bg-card p-1">
              {[-1, 1].map((by) => {
                const day = addDays(date, by);
                const button = <Button key={by} variant="ghost" size="icon-lg" aria-label={by < 0 ? "Day before" : "Day after"} disabled={day > today || day < dayIST(admission.admittedAt)} onClick={() => router.replace(`${pathname}?tab=medicines${day === today ? "" : `&date=${day}`}`, { scroll: false })}>{by < 0 ? <ChevronLeft /> : <ChevronRight />}</Button>;
                return by < 0 ? [button, <span key="day" className="font-semibold">{date === today ? "Today, " : ""}{weekdayDate(date)}</span>] : button;
              })}
            </div>
            {!orders.length && <EmptyState title="No medicines ordered" text={act.order ? "Use Medicine at the bottom to write the first order." : "The doctor's orders appear here."} />}
            <ul className="grid items-start gap-3 lg:grid-cols-2">
              {orders.map((o) => {
                const own = slots.filter((s) => s.order._id === o._id);
                const stopped = o.status === "stopped";
                if (stopped && !own.length && date !== today) return null;
                return (
                  <li key={o._id} className={cn("overflow-hidden rounded-xl border bg-card", stopped && "border-dashed")}>
                    <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2">
                      <div className="min-w-0"><p className={cn("font-semibold break-words", stopped && "text-muted-foreground")}>{o.name}</p><p className="text-sm">{orderLine(o)}, {o.asNeeded ? "when needed" : o.times.map(clock).join(", ")}</p>{o.instructions && <p className="text-sm text-muted-foreground">{o.instructions}</p>}<p className="mt-0.5 text-xs text-muted-foreground">{o.orderedBy.name}, from {showDate(o.startOn)}{o.endOn && ` to ${showDate(o.endOn)}`}</p>{o.stopped && <p className="mt-1 text-sm font-medium text-warning">Stopped {dateTime(o.stopped.at)} by {o.stopped.by.name}: {o.stopped.reason}</p>}</div>
                      {stopped ? <StatusBadge status="stopped" /> : act.stop && <ReasonSheet trigger={(open) => <Button variant="destructive" size="lg" onClick={open}>Stop</Button>} title={`Stop ${o.name}?`} description="Doses already recorded stay. To change a dose, stop it and order again." patient={patient} submitLabel="Stop medicine" destructive run={stopMedicine.bind(null, o._id, admission._id)} onDone={() => toast.success(`${o.name} stopped`)} />}
                    </div>
                    {own.length > 0 && (
                      <ul className="divide-y border-t">
                        {own.map((s) => <SlotRow key={`${slotId(s)}${s.dose?._id ?? ""}`} slot={s} nameless onGive={act.doses ? give : undefined} undo={s.dose && may.doses && !left && s.dose.by._id === may.me ? <ReasonSheet trigger={(open) => <Button variant="ghost" size="lg" onClick={open}>Take back</Button>} title="Take back this record?" description="The dose becomes due again. The first record is kept in the log." patient={patient} submitLabel="Take back" destructive run={voidDose.bind(null, s.dose._id, admission._id)} /> : undefined} />)}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {tab === "vitals" && (
          <div className="space-y-5">
            <Panel title="Last 72 hours"><VitalLines vitals={vitals} /></Panel>
            {!vitals.length && <EmptyState icon={HeartPulse} title="No vitals in the last 72 hours" />}
            <ul className="space-y-3">
              {vitals.map((v) => (
                <li key={v._id} className="rounded-xl border bg-card px-4 py-3">
                  <div className="mb-1.5 flex min-h-9 items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{takenBy(v)}</p>{!v.voided && act.vitals && (v.by._id === may.me || may.order) && <ReasonSheet trigger={(open) => <Button variant="ghost" size="lg" onClick={open}>Take back</Button>} title="Take back these readings?" patient={patient} submitLabel="Take back" destructive run={voidVitals.bind(null, v._id, here)} />}</div>
                  {v.voided ? <p className="text-sm text-muted-foreground">Taken back by {v.voided.by.name}: {v.voided.reason}</p> : <Readings vitals={v} />}
                  {v.note && <p className="mt-2 text-sm">{v.note}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === "notes" && (
          <>
            {!notes.length && <EmptyState title="No notes in the last 72 hours" />}
            <ul className="max-w-3xl space-y-3">{notes.map((n) => <li key={n._id} className="rounded-xl border bg-card px-4 py-3"><NoteBody note={n} />{act.notes && <AddendumSheet small patient={patient} run={addNoteAddendum.bind(null, n._id, admission._id)} className="mt-1 -ml-2" />}</li>)}</ul>
          </>
        )}

        {tab === "tests" && (
          <>
            {!labOrders.length && <EmptyState title="No tests ordered in this stay" />}
            <ul className="grid items-start gap-3 lg:grid-cols-2">
              {labOrders.map((o) => (
                <li key={o._id}>
                  <LabCard order={o} startOpen={o.hasCritical} actions={o.status === "ordered" && !left && <>{may.collect && <ConfirmButton size="lg" label="Sample taken" title={`Sample taken from ${patient.name}?`} text={`${o.tests.map((t) => `${t.name} (${t.sampleType})`).join(", ")}. Check the band first.`} confirmLabel="Yes, sample taken" action={() => safely(() => collectSample(o._id, admission._id))} />}{may.tests && <CancelTests order={o} path={here} />}</>} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {(act.vitals || act.notes || act.order || act.tests || act.charge) && (
        <ActionBar>
          {/* The same buttons on every tab, so a half-written note or order stays when the tab changes. */}
          <div className="grid auto-cols-fr grid-flow-col gap-2 [&_button]:h-14 [&_button]:min-w-0 [&_button]:flex-col [&_button]:gap-1 [&_button]:px-1 sm:[&_button]:h-12 sm:[&_button]:flex-row sm:[&_button]:gap-2">
            {act.order && <OrderMedicine patient={patient} admission={admission._id} onAskAllergies={() => setAllergyOpen(true)} />}
            {act.tests && <TestOrder patient={patient} admission={admission._id} label="Tests" />}
            {act.vitals && <Button size="lg" variant={act.order ? "outline" : "default"} onClick={() => setVitalsOpen(true)}><HeartPulse />Vitals</Button>}
            {act.notes && <NoteSheet patient={patient} admission={admission._id} />}
            {act.charge && !act.order && <ChargeSheet patient={patient} admission={admission._id} />}
          </div>
        </ActionBar>
      )}

      <DoseSheet target={slot && { slot, admission }} open={doseOpen} onOpenChange={setDoseOpen} />
      <VitalsSheet target={{ patient, admission: admission._id, meta: `${admission.ward.name}, bed ${admission.bed.label}` }} open={vitalsOpen} onOpenChange={setVitalsOpen} />
      <AllergySheet patient={patient} path={here} open={allergyOpen} onOpenChange={setAllergyOpen} reason={patient.allergyStatus === "not_asked" ? "Allergies must be asked before a medicine is ordered." : undefined} />
    </>
  );
}

function SlotRow({ slot, onGive, undo, big, quiet, nameless }: { slot: DoseSlot; onGive?: (slot: DoseSlot) => void; undo?: React.ReactNode; big?: boolean; quiet?: boolean; nameless?: boolean }) {
  const { order, dose, state } = slot;
  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-2.5 lg:px-5">
      <div className="min-w-0 flex-1">
        {!nameless && <><p className="leading-snug font-semibold break-words">{order.name}</p><p className="text-sm">{orderLine(order)}</p>{order.instructions && <p className="text-sm text-muted-foreground">{order.instructions}</p>}</>}
        <p className={cn("text-sm text-muted-foreground", nameless && "font-medium text-foreground", state === "overdue" && "font-semibold text-destructive")}>{clock(slot.time)}{state === "overdue" && ", overdue"}{state === "due" && ", due now"}</p>
        {dose && <p className="text-xs text-muted-foreground">{time(dose.givenAt)}, {dose.by.name}{dose.note && `. ${dose.note}`}</p>}
      </div>
      {dose && <StatusBadge status={dose.status}>{label(dose.status)}</StatusBadge>}
      {undo}
      {!dose && onGive && <Button variant={big || state !== "upcoming" ? "default" : "outline"} size="lg" className={cn("min-w-18", big ? "h-14 rounded-xl px-5 text-base font-semibold" : "h-11", quiet && "text-muted-foreground")} onClick={() => onGive(slot)}>{state === "upcoming" && slot.time ? "Record" : "Give"}</Button>}
    </li>
  );
}

function NoteBody({ note }: { note: BedsideChart["notes"][number] }) {
  return (
    <>
      <p className="text-xs text-muted-foreground">{note.by.name}, {note.kind === "doctor" ? "doctor" : "nurse"}, {dateTime(note.at)}</p>
      <p className="mt-1 leading-relaxed break-words whitespace-pre-line">{note.text}</p>
      {note.addenda.length > 0 && <div className="mt-3"><Addenda addenda={note.addenda} bare /></div>}
    </>
  );
}
