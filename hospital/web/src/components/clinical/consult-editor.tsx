"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, History, Megaphone, PenLine, Repeat2, ShieldQuestion } from "lucide-react";
import { toast } from "sonner";
import { checkAllergies, saveConsult, signConsult, type ConsultFields } from "@/actions/consult";
import { callNext, moveVisit } from "@/actions/queue";
import { Panel } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addDays, date, todayIST } from "@/lib/format";
import type { AllergyWarning, ConsultScreen, QueueMove, RxItem, RxTemplate } from "@/lib/types";
import { cn } from "@/lib/utils";
import { safely, useAct } from "./act";
import { AllergySheet, ConditionsSheet, TagInput } from "./allergy-sheet";
import { AllergyReasonSheet, CHECK_LIMIT } from "./allergy-warnings";
import { SaveStatus, useAutosave } from "./autosave";
import { PastVisits, TemplatePicker, type TemplateContent } from "./consult-panels";
import { ActionBar, Notice, PatientPin } from "./frame";
import { LabCard } from "./lab-card";
import { missingIn, RxEditor } from "./rx-editor";
import { ClinicalSheet } from "./sheet";
import { CancelTests, TestOrder } from "./test-order";
import { VitalsSheet } from "./vitals-sheet";
import { Readings, takenBy } from "./vitals-view";

const SECTIONS = ["History", "Findings", "Diagnosis", "Medicines", "Tests", "Follow-up"] as const;
type Section = (typeof SECTIONS)[number];
const FOLLOW_UPS = [{ label: "3 days", days: 3 }, { label: "1 week", days: 7 }, { label: "2 weeks", days: 14 }, { label: "1 month", days: 30 }];
const NOT_SENT = "Not signed. The latest text has not reached the server yet. Check your connection and try again.";
const area = "min-h-20 bg-card px-3 py-2.5 leading-relaxed";

/** Medicines already on the list stay as they are; only new names are added. */
const addItems = (now: RxItem[], more: RxItem[]) => [...now, ...more.filter((m) => !now.some((n) => n.name.toLowerCase() === m.name.toLowerCase() && n.strength === m.strength))];

export function ConsultEditor({ screen, templates, onLeaving }: { screen: ConsultScreen; templates: RxTemplate[]; onLeaving: (leaving: boolean) => void }) {
  const { appointment, consultation: first, vitals, labOrders, past } = screen;
  const router = useRouter();
  const path = `/doctor/consult/${appointment._id}`;
  const [patient, setPatient] = useState(screen.patient);
  const { fields, edit, flush, state, error: saveError, discard, currentVersion } = useAutosave<ConsultFields>(
    { complaint: first.complaint, history: first.history, examination: first.examination, diagnoses: first.diagnoses, items: first.items, advice: first.advice, followUpOn: first.followUpOn, privateNote: first.privateNote },
    first.version,
    (version, next) => saveConsult(first._id, version, next),
  );

  const [sheet, setSheet] = useState<"allergy" | "conditions" | "vitals" | "past" | null>(null);
  const [askedToSign, setAskedToSign] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [callAfter, setCallAfter] = useState(true);
  const [signing, setSigning] = useState(false);
  const [problem, setProblem] = useState("");
  const { pending: moving, error: moveError, act } = useAct();

  // The live check. The server checks again when signing, whatever this shows.
  const [check, setCheck] = useState<{ of: string; warnings: AllergyWarning[]; failed: boolean }>({ of: "", warnings: [], failed: false });
  const listed = patient.allergyStatus === "listed";
  const medicines = useMemo(() => fields.items.map(({ medicine, name }) => ({ medicine, name })), [fields.items]);
  const checkKey = JSON.stringify([patient.allergies, medicines]);
  useEffect(() => {
    if (!listed || !medicines.length) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await safely(() => checkAllergies(patient._id, medicines));
      if (current) setCheck({ of: checkKey, warnings: result.data?.warnings ?? [], failed: !result.success });
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [listed, medicines, checkKey, patient._id]);
  const warnings = listed && medicines.length ? check.warnings.filter((w) => medicines.some((m) => w.item.toLowerCase().includes(m.name.toLowerCase()) || m.name.toLowerCase().includes(w.item.toLowerCase()))) : [];

  // Which section is in view, for the chips.
  const [section, setSection] = useState<Section>("History");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setSection(e.target.id as Section)), { rootMargin: "-30% 0px -60% 0px" });
    root.current?.querySelectorAll("section[id]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  const go = (name: Section) => document.getElementById(name)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const counts: Partial<Record<Section, number>> = { Diagnosis: fields.diagnoses.length, Medicines: fields.items.length, Tests: labOrders.length };

  const doctorId = first.doctor._id;
  const lastRx = past.find((c) => c.doctor._id === doctorId && c.items.length > 0);
  const busy = signing || moving;
  // A visit left over from an earlier day can be signed without calling the patient again.
  const earlier = appointment.date < todayIST();
  const open = (earlier ? ["in_consult", "on_hold", "waiting", "skipped"] : ["in_consult", "on_hold"]).includes(appointment.status);

  const copyItems = (items: RxItem[]) => {
    edit({ items: addItems(fields.items, items) });
    setSheet(null);
    toast("Medicines added. Check each one before signing.");
  };
  const applyTemplate = (t: TemplateContent) =>
    edit({
      items: addItems(fields.items, t.items),
      diagnoses: [...fields.diagnoses, ...t.diagnoses.filter((d) => !fields.diagnoses.includes(d))],
      advice: [fields.advice, t.advice].filter((x) => x.trim()).join("\n"),
    });

  const stop = (message: string, at?: Section) => {
    setProblem(message);
    if (at) go(at);
  };

  const sign = async (next: boolean, confirmed = false) => {
    if (busy) return;
    setProblem("");
    setCallAfter(next);
    if (patient.allergyStatus === "not_asked") {
      setAskedToSign(true);
      return setSheet("allergy");
    }
    if (!fields.complaint.trim() && !fields.diagnoses.length) return stop("Write a complaint or a diagnosis before signing.", "Diagnosis");
    const gap = fields.items.find((i) => missingIn(i).length);
    if (gap) return stop(`${gap.name || "A medicine"} needs ${missingIn(gap).join(" and ")} before signing.`, "Medicines");
    // Every signature with a warning goes through the reason sheet, even when an earlier list had one.
    if (warnings.length && !confirmed) return setReasonOpen(true);

    setSigning(true);
    if (!(await flush())) {
      setSigning(false);
      return stop(NOT_SENT);
    }
    if (next) onLeaving(true);
    const result = await safely(() => signConsult(first._id, appointment._id, currentVersion(), confirmed ? reason.trim() : undefined));
    if (!result.success) {
      onLeaving(false);
      const message = result.message ?? "Not signed. Try again.";
      if (/allergy warning/i.test(message)) {
        const again = await safely(() => checkAllergies(patient._id, medicines));
        setCheck({ of: checkKey, warnings: again.data?.warnings ?? [], failed: !again.success });
        setReasonOpen(true);
      } else if (/about allergies/i.test(message)) setSheet("allergy");
      setSigning(false);
      return stop(message);
    }
    setReasonOpen(false);
    toast.success(`Signed for ${patient.name}, ${result.data?.rxNo ?? ""}`);
    if (next) {
      const called = await safely(() => callNext(doctorId));
      if (called.success) toast(`Calling ${called.data?.tokenLabel ?? called.data?.patient.name}`);
      else if (/no one is waiting/i.test(called.message ?? "")) toast("No one else is waiting.");
      else toast.error(`Signed, but the next patient was not called. ${called.message}`);
      router.push("/doctor");
    }
    setSigning(false);
  };

  const move = async (to: QueueMove, leave: boolean) => {
    setProblem("");
    if (!(await flush())) return stop("The latest text has not reached the server yet. Check your connection and try again.");
    act(() => moveVisit(appointment._id, to), () => (leave ? router.push("/doctor") : router.refresh()));
  };

  const heading = (name: Section, extra?: React.ReactNode) => <div className="mb-2.5 flex min-h-9 items-center justify-between gap-3"><h2 className="text-lg font-bold">{name}</h2>{extra}</div>;
  const alert = (problem === NOT_SENT && state === "saved" ? "" : problem) || moveError;
  const vitalsBlock = (
    <>
      {vitals ? <><Readings vitals={vitals} /><p className="mt-2 text-xs text-muted-foreground">Taken {takenBy(vitals)}{vitals.note && `. ${vitals.note}`}</p></> : <p className="text-sm text-muted-foreground">No vitals for this visit yet.</p>}
      <Button type="button" variant="outline" size="lg" className="mt-3" onClick={() => setSheet("vitals")}>{vitals ? "Take again" : "Take vitals"}</Button>
    </>
  );

  return (
    <div ref={root}>
      <PatientPin patient={patient} back={{ href: "/doctor", label: "Back to queue" }} meta={[appointment.tokenLabel && `Token ${appointment.tokenLabel}`, appointment.isFollowUp && "follow-up"].filter(Boolean).join(", ") || undefined}>
        <nav aria-label="Sections" className="no-scrollbar -mx-4 mt-2 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          {SECTIONS.map((name) => (
            <button key={name} type="button" onClick={() => go(name)} aria-current={section === name || undefined} className={cn("press min-h-10 shrink-0 cursor-pointer rounded-lg px-3 text-sm text-muted-foreground", section === name && "bg-raised font-semibold text-brand")}>
              {name}{counts[name] ? <span className="ml-1.5 tabular-nums">{counts[name]}</span> : null}
            </button>
          ))}
        </nav>
      </PatientPin>

      <div className="grid gap-8 pb-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-9 [&>section]:scroll-mt-44">
          <section id="History">
            {heading("History", past.length > 0 && <Button type="button" variant="ghost" size="lg" className="text-brand lg:hidden" onClick={() => setSheet("past")}><History />Past visits, {past.length}</Button>)}
            <div className="mb-4 rounded-xl border bg-card p-4 lg:hidden">{vitalsBlock}</div>
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <Button type="button" variant="outline" size="lg" className="max-w-full whitespace-normal" onClick={() => setSheet("conditions")}>{patient.conditions.length ? `Conditions: ${patient.conditions.join(", ")}` : "Add long-term conditions"}</Button>
              <Button type="button" variant="outline" size="lg" onClick={() => setSheet("allergy")}>{patient.allergyStatus === "not_asked" ? "Ask about allergies" : "Change allergies"}</Button>
            </div>
            {appointment.reason && <p className="mb-3 text-sm text-muted-foreground">Said at the desk: {appointment.reason}</p>}
            <div className="grid gap-4">
              <Field id="complaint" label="Complaint"><Textarea id="complaint" value={fields.complaint} maxLength={2000} onChange={(e) => edit({ complaint: e.target.value })} className={area} /></Field>
              <Field id="history" label="History"><Textarea id="history" value={fields.history} maxLength={4000} onChange={(e) => edit({ history: e.target.value })} className={area} /></Field>
            </div>
          </section>

          <section id="Findings">
            {heading("Findings")}
            <Textarea aria-label="Findings on examination" value={fields.examination} maxLength={4000} onChange={(e) => edit({ examination: e.target.value })} className={area} />
          </section>

          <section id="Diagnosis">
            {heading("Diagnosis")}
            <TagInput id="diagnosis" values={fields.diagnoses} onChange={(diagnoses) => edit({ diagnoses })} placeholder="Type a diagnosis" />
          </section>

          <section id="Medicines">
            {heading("Medicines")}
            {patient.allergyStatus === "not_asked" && (
              <Notice icon={<ShieldQuestion />} className="mb-3 items-center">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">Allergies have not been asked.</span><Button type="button" variant="outline" size="lg" onClick={() => setSheet("allergy")}>Ask now</Button></div>
              </Notice>
            )}
            <RxEditor
              items={fields.items}
              onChange={(items) => edit({ items })}
              warnings={warnings}
              actions={
                <>
                  <TemplatePicker templates={templates} current={{ diagnoses: fields.diagnoses, items: fields.items, advice: fields.advice }} onApply={applyTemplate} />
                  {lastRx && <Button type="button" variant="outline" size="lg" onClick={() => copyItems(lastRx.items)}><Repeat2 />Repeat last, {date(lastRx.date)}</Button>}
                </>
              }
            />
            {listed && fields.items.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{check.failed ? "The allergy check did not run. It runs again when you sign." : check.of === checkKey ? CHECK_LIMIT : "Checking recorded allergies"}</p>}
          </section>

          <section id="Tests">
            {heading("Tests")}
            <div className="grid gap-3">
              {labOrders.map((o) => <LabCard key={o._id} order={o} startOpen={o.hasCritical} actions={o.status === "ordered" && <CancelTests order={o} path={path} />} />)}
              <div><TestOrder patient={patient} appointment={appointment._id} doctor={doctorId} /></div>
            </div>
          </section>

          <section id="Follow-up">
            {heading("Follow-up")}
            <div className="grid gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" aria-label="Follow-up date" min={addDays(todayIST(), 1)} value={fields.followUpOn ?? ""} onChange={(e) => edit({ followUpOn: e.target.value || null })} className="h-11 w-44 bg-card" />
                {FOLLOW_UPS.map((f) => {
                  const day = addDays(todayIST(), f.days);
                  return <button key={f.days} type="button" aria-pressed={fields.followUpOn === day} onClick={() => edit({ followUpOn: fields.followUpOn === day ? null : day })} className={cn("press min-h-11 cursor-pointer rounded-lg border border-input bg-card px-3 text-sm lg:min-h-9", fields.followUpOn === day && "border-primary bg-primary font-medium text-primary-foreground")}>{f.label}</button>;
                })}
              </div>
              <Field id="advice" label="Advice for the patient, printed"><Textarea id="advice" value={fields.advice} maxLength={2000} onChange={(e) => edit({ advice: e.target.value })} className={area} /></Field>
              <Field id="private" label="Private note, never printed"><Textarea id="private" value={fields.privateNote} maxLength={2000} onChange={(e) => edit({ privateNote: e.target.value })} className={area} /></Field>
              {open && !earlier && <Button type="button" variant="ghost" size="lg" disabled={busy} className="justify-self-start text-brand" onClick={() => sign(false)}><PenLine />Sign and stay on this patient</Button>}
            </div>
          </section>
        </div>

        <aside className="hidden space-y-4 lg:block">
          <Panel title="Vitals">{vitalsBlock}</Panel>
          <Panel title="Past visits"><PastVisits past={past} onCopy={copyItems} /></Panel>
        </aside>
      </div>

      <ActionBar className="lg:flex lg:items-center lg:gap-4">
        {alert && <p role="alert" className="mb-2 rounded-lg bg-warning-soft px-3 py-2 text-sm font-medium text-warning lg:mb-0 lg:flex-1">{alert}</p>}
        <SaveStatus state={state} error={saveError} retry={flush} discard={discard} className="mb-1.5 lg:mb-0 lg:flex-1" />
        <div className="flex gap-2 lg:w-auto">
          {!earlier && appointment.status === "in_consult" && <Button type="button" variant="outline" size="lg" className="h-12 px-4" disabled={busy} onClick={() => move("hold", true)}><CalendarClock />Hold</Button>}
          {!earlier && appointment.status === "on_hold" && <Button type="button" variant="outline" size="lg" className="h-12 px-4" disabled={busy} onClick={() => move("resume", true)}>Back to queue</Button>}
          {open && <Button type="button" size="lg" className="h-12 flex-1 text-base lg:px-6" disabled={busy} onClick={() => sign(!earlier)}><PenLine />{signing ? "Signing" : earlier ? "Sign" : "Sign and call next"}</Button>}
          {!open && appointment.status === "waiting" && <Button type="button" size="lg" className="h-12 flex-1 text-base lg:px-6" disabled={busy} onClick={() => move("call", false)}><Megaphone />Call this patient in</Button>}
          {!open && appointment.status === "skipped" && <Button type="button" size="lg" className="h-12 flex-1 text-base lg:px-6" disabled={busy} onClick={() => move("recall", false)}>Back to queue</Button>}
          {!open && !["waiting", "skipped"].includes(appointment.status) && <p className="py-3 text-sm text-muted-foreground">{appointment.status === "booked" ? "This patient has not checked in yet, so the note cannot be signed." : "This visit is closed, so the note cannot be signed."}</p>}
        </div>
      </ActionBar>

      <AllergySheet patient={patient} path={path} open={sheet === "allergy"} onOpenChange={(o) => { setSheet(o ? "allergy" : null); if (!o) setAskedToSign(false); }} onSaved={setPatient} reason={askedToSign ? "Allergies must be asked before you sign. Save the answer, then sign." : undefined} />
      <ConditionsSheet patient={patient} conditions={patient.conditions} path={path} open={sheet === "conditions"} onOpenChange={(o) => setSheet(o ? "conditions" : null)} onSaved={setPatient} />
      <VitalsSheet target={{ patient, appointment: appointment._id }} open={sheet === "vitals"} onOpenChange={(o) => setSheet(o ? "vitals" : null)} />
      <ClinicalSheet open={sheet === "past"} onOpenChange={(o) => setSheet(o ? "past" : null)} title="Past visits" patient={patient}><PastVisits past={past} onCopy={copyItems} /></ClinicalSheet>
      <AllergyReasonSheet patient={patient} warnings={warnings.length ? warnings : check.warnings} open={reasonOpen} onOpenChange={setReasonOpen} reason={reason} onReason={setReason} pending={signing} error={problem} submitLabel={callAfter ? "Sign and call next" : "Sign"} onSubmit={() => sign(callAfter, true)} />
    </div>
  );
}

const Field = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) => <div className="grid gap-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label>{children}</div>;
