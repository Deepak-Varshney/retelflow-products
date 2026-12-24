"use client";

import { useState } from "react";
import Link from "next/link";
import { BedDouble, Printer } from "lucide-react";
import { olderEntries } from "@/actions/chart";
import { EmptyState, Panel } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { date, dateTime } from "@/lib/format";
import type { PatientChart, TimelineEntry } from "@/lib/types";
import { useAct } from "./act";
import { Addenda } from "./addenda";
import { AllergySheet, ConditionsSheet } from "./allergy-sheet";
import { PatientPin } from "./frame";
import { LabCard } from "./lab-card";
import { RxList } from "./rx-editor";
import { Chips } from "./sheet";
import { Readings, takenBy, VitalLines } from "./vitals-view";

const PAGE = 50;
const TYPES = [{ value: "all", label: "Everything" }, { value: "consultation", label: "Visits" }, { value: "admission", label: "Stays" }, { value: "lab", label: "Tests" }, { value: "vitals", label: "Vitals" }] as const;
type Filter = (typeof TYPES)[number]["value"];
const idOf = (e: TimelineEntry) => (e.type === "consultation" ? e.consultation._id : e.type === "admission" ? e.admission._id : e.type === "lab" ? e.order._id : e.vitals._id);

export function ChartView({ chart, editable }: { chart: PatientChart; editable: boolean }) {
  const { patient, activeAdmission, latestVitals, vitalsTrend } = chart;
  const path = `/chart/${patient._id}`;
  const [sheet, setSheet] = useState<"allergy" | "conditions" | null>(null);
  const [older, setOlder] = useState<TimelineEntry[]>([]);
  const [more, setMore] = useState(chart.timeline.length >= PAGE);
  const [filter, setFilter] = useState<Filter>("all");
  const { pending, error, act } = useAct();
  const seen = new Set(chart.timeline.map(idOf));
  const entries = [...chart.timeline, ...older.filter((e) => !seen.has(idOf(e)))];
  const shown = entries.filter((e) => filter === "all" || e.type === filter);
  const loadOlder = () =>
    act(() => olderEntries(patient._id, entries[entries.length - 1].at), (next) => {
      setOlder([...older, ...next.timeline]);
      setMore(next.timeline.length >= PAGE);
    });

  return (
    <>
      <PatientPin patient={patient} back={{ href: "/chart", label: "Back to search" }} />
      {activeAdmission && (
        <Link href={`/bedside/${activeAdmission._id}`} className="press mb-4 flex min-h-14 items-center gap-3 rounded-xl bg-raised px-4 py-3">
          <BedDouble className="size-5 shrink-0 text-brand" />
          <span className="min-w-0 flex-1"><span className="block font-semibold">Admitted, {activeAdmission.ward.name}, bed {activeAdmission.bed.label}</span><span className="block text-sm text-muted-foreground">Day {activeAdmission.dayCount}, {activeAdmission.doctor.name}</span></span>
          <span className="text-sm font-semibold text-brand">Bedside</span>
        </Link>
      )}
      <div className="grid gap-5 pb-2 lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Panel title="Allergies" action={editable && <Button variant="ghost" size="lg" onClick={() => setSheet("allergy")}>{patient.allergyStatus === "not_asked" ? "Ask now" : "Change"}</Button>}>
            {patient.allergyStatus === "listed" ? (
              <ul className="space-y-2">{patient.allergies.map((a) => <li key={a.substance}><span className="font-semibold text-destructive">{a.substance}</span>{a.reaction && `, ${a.reaction}`}{a.severity !== "unknown" && <span className="text-muted-foreground">, {a.severity}</span>}</li>)}</ul>
            ) : <p className="text-sm">{patient.allergyStatus === "none_known" ? "No known allergies" : "Not asked yet. Medicines cannot be signed until someone asks."}</p>}
          </Panel>
          <Panel title="Long-term conditions" action={editable && <Button variant="ghost" size="lg" onClick={() => setSheet("conditions")}>Change</Button>}>
            <p className="text-sm">{patient.conditions.join(", ") || "None recorded"}</p>
          </Panel>
          <Panel title="Vitals">
            {latestVitals ? <><Readings vitals={latestVitals} /><p className="mt-1.5 mb-5 text-xs text-muted-foreground">Taken {takenBy(latestVitals)}</p><div className="[&_ul]:sm:grid-cols-2 lg:[&_ul]:grid-cols-1"><VitalLines vitals={vitalsTrend} /></div></> : <p className="text-sm text-muted-foreground">None recorded yet.</p>}
          </Panel>
        </div>
        <section className="min-w-0">
          <h2 className="mb-3 text-lg font-bold">Timeline</h2>
          <Chips label="Show" value={filter} options={TYPES} onChange={setFilter} className="no-scrollbar mb-4 -mx-4 flex-nowrap overflow-x-auto px-4 [&>button]:shrink-0 lg:mx-0 lg:px-0" />
          {!shown.length && <EmptyState title="Nothing here yet" />}
          <ol className="space-y-3">{shown.map((e) => <li key={`${e.type}${idOf(e)}`}><Entry entry={e} /></li>)}</ol>
          {error && <p role="alert" className="mt-3 text-sm font-medium text-warning">{error}</p>}
          {more && <Button variant="outline" size="lg" className="mt-4 w-full" disabled={pending} onClick={loadOlder}>{pending ? "Loading" : "Load older entries"}</Button>}
        </section>
      </div>
      <AllergySheet patient={patient} path={path} open={sheet === "allergy"} onOpenChange={(o) => setSheet(o ? "allergy" : null)} />
      <ConditionsSheet patient={patient} conditions={patient.conditions} path={path} open={sheet === "conditions"} onOpenChange={(o) => setSheet(o ? "conditions" : null)} />
    </>
  );
}

function Entry({ entry }: { entry: TimelineEntry }) {
  if (entry.type === "lab") return <LabCard order={entry.order} />;
  if (entry.type === "vitals") {
    const { vitals } = entry;
    return <article className="rounded-xl border bg-card px-4 py-3"><p className="mb-2 text-xs text-muted-foreground">Vitals, {dateTime(vitals.at)}, {vitals.by.name}</p>{vitals.voided ? <p className="text-sm text-muted-foreground">Taken back by {vitals.voided.by.name}: {vitals.voided.reason}</p> : <Readings vitals={vitals} />}{vitals.note && <p className="mt-2 text-sm">{vitals.note}</p>}</article>;
  }
  if (entry.type === "admission") {
    const { admission: a, discharge } = entry;
    return (
      <article className="rounded-xl border bg-card px-4 py-3">
        <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">Admitted {date(a.admittedAt)}{a.dischargedAt && ` to ${date(a.dischargedAt)}`}</p><p className="text-sm text-muted-foreground">{a.ipdNo}, {a.ward.name}, {a.doctor.name}</p></div><StatusBadge status={a.status} /></div>
        {a.reason && <p className="mt-2 text-sm">{a.reason}</p>}
        {discharge && <div className="mt-2 space-y-2 border-t pt-2 text-sm"><p className="font-semibold">{discharge.finalDiagnosis}</p><p className="whitespace-pre-line">{discharge.hospitalCourse}</p></div>}
        <div className="mt-2 flex flex-wrap gap-2"><Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/bedside/${a._id}`} />}>Open stay</Button>{discharge && <Button variant="ghost" size="lg" nativeButton={false} render={<a href={`/print/discharge/${a._id}`} target="_blank" rel="noreferrer" />}><Printer />Summary</Button>}</div>
      </article>
    );
  }
  const c = entry.consultation;
  return (
    <article className="rounded-xl border bg-card px-4 py-3">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold break-words">{c.diagnoses.join(", ") || c.complaint}</p><p className="text-xs text-muted-foreground">Visit, {date(c.date)}, {c.doctor.name}, {c.rxNo}</p></div><Button variant="ghost" size="icon-lg" aria-label="Print prescription" nativeButton={false} render={<a href={`/print/prescription/${c._id}`} target="_blank" rel="noreferrer" />}><Printer /></Button></div>
      {c.diagnoses.length > 0 && c.complaint && <p className="mt-1.5 text-sm">{c.complaint}</p>}
      {c.examination && <p className="mt-1.5 text-sm whitespace-pre-line text-muted-foreground">{c.examination}</p>}
      {c.items.length > 0 && <div className="mt-3 rounded-lg bg-raised p-3"><RxList items={c.items} /></div>}
      {c.addenda.length > 0 && <div className="mt-3"><Addenda addenda={c.addenda} bare /></div>}
    </article>
  );
}
