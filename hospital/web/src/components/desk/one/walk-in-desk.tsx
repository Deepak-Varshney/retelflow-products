"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft } from "lucide-react";
import { bookAppointment } from "@/actions/appointments";
import { createPatient } from "@/actions/patients";
import { Wristband } from "@/components/clinical/wristband";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import type { AppointmentPriority, AppointmentRow, PatientBand } from "@/lib/types";
import { Notice, Pills, PrintPageButton, useSlashFocus } from "./controls";
import { DoctorChoice, type DoctorOption } from "./doctor-choice";
import { FindPatient, type StartWith } from "./find-patient";
import { useKeyed } from "./keyed";
import { DifferentPerson, DuplicateList, PatientFields, readPatient, useDuplicates } from "./patient-fields";
import { printTokenNow } from "./print-path";
import { field } from "./text";

const PRIORITIES = [{ value: "normal", label: "Normal" }, { value: "senior", label: "Senior" }, { value: "emergency", label: "Emergency" }] as const;

type Step = { at: "find" } | { at: "new"; start: StartWith } | { at: "old"; patient: PatientBand } | { at: "done"; visit: AppointmentRow };
type Common = { doctors: DoctorOption[]; today: string };

/** Registers when needed and gives the token, in one form and one press of Enter. */
function VisitForm({ patient, start, doctors, today, defaultDoctor, onDone, onUse, onBack }: Common & { patient?: PatientBand; start?: StartWith; defaultDoctor?: string; onDone: (visit: AppointmentRow) => void; onUse: (patient: PatientBand) => void; onBack?: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const different = useRef(false);
  const [created, setCreated] = useState<PatientBand>();
  const [error, setError] = useState("");
  const [pending, begin] = useTransition();
  const { matches, onInput } = useDuplicates(start);
  const sendPatient = useKeyed();
  const sendVisit = useKeyed();
  const person = patient ?? created;
  const similar = /similar patient/i.test(error);

  // Start where the first answer is missing. With nothing missing, Enter gives the token.
  useEffect(() => {
    const next = form.current?.querySelector<HTMLElement>("input:invalid") ?? form.current?.querySelector<HTMLElement>("[type=submit]");
    next?.focus();
  }, [person]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const data = new FormData(event.currentTarget);
    const confirmed = different.current;
    different.current = false;
    setError("");
    begin(async () => {
      let who = person;
      if (!who) {
        const saved = await sendPatient((key) => createPatient(readPatient(data), confirmed, key));
        if (!saved.success || !saved.data) return setError(saved.message ?? "Could not save the patient. Try again.");
        who = saved.data;
        setCreated(who);
      }
      const id = who._id;
      const visit = await sendVisit((key) => bookAppointment({ patient: id, doctor: field(data, "doctor"), date: today, walkIn: true, priority: field(data, "priority") as AppointmentPriority, reason: field(data, "visitReason") }, key));
      if (!visit.success || !visit.data) return setError(visit.message ?? "Could not give a token. Try again.");
      onDone(visit.data);
    });
  };

  return (
    <form ref={form} onSubmit={submit} onInput={person ? undefined : onInput} className="grid grid-cols-1 gap-4">
      {person ? <Wristband patient={person} size="sm" /> : <PatientFields start={start} />}
      {!person && <DuplicateList matches={matches} onUse={onUse} />}
      <DoctorChoice doctors={doctors} defaultDoctor={defaultDoctor} />
      <Pills name="priority" label="Priority" options={PRIORITIES} defaultValue="normal" />
      <FormField label="Reason for visit" name="visitReason" hint="Optional. In the patient's own words."><Input id="visitReason" name="visitReason" autoComplete="off" maxLength={200} className="h-9" /></FormField>
      {error && (
        <Notice>
          {created && !patient && <p className="font-medium">The patient is registered. Only the token is missing.</p>}
          <p>{error}</p>
          {similar && <DifferentPerson flagRef={different} disabled={pending} />}
        </Notice>
      )}
      <div className="flex gap-2">
        {onBack && <Button variant="outline" size="lg" onClick={onBack} aria-label="Back to search"><ArrowLeft /></Button>}
        <Button type="submit" size="lg" disabled={pending || !doctors.length} className="flex-1">{pending ? "Saving" : person ? "Give token" : "Register and give token"}</Button>
      </div>
    </form>
  );
}

function TokenGiven({ visit, onNext, canBill }: { visit: AppointmentRow; onNext?: () => void; canBill?: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div role="status" className="animate-in rounded-xl bg-brand-soft px-4 py-5 text-center text-brand duration-300 fade-in-0 slide-in-from-bottom-2">
        <p className="text-sm">Token</p>
        <p className="font-display text-5xl leading-tight font-semibold tabular-nums">{visit.tokenLabel ?? "-"}</p>
        <p className="mt-1 text-sm text-foreground">{visit.patient.name}, {visit.doctor.name}</p>
      </div>
      {visit.feePaise > 0 && !visit.feePaid && (
        <p className="flex items-center justify-between gap-3 text-sm">
          <span>Fee to collect <span className="font-semibold tabular-nums">{money(visit.feePaise)}</span></span>
          {canBill && <Link href={`/billing/new?patient=${visit.patient._id}`} className="inline-flex min-h-11 items-center font-medium text-brand hover:underline lg:min-h-0">Take payment</Link>}
        </p>
      )}
      <div className="flex gap-2">
        <PrintPageButton path={`/print/token/${visit._id}`} label="Print token" className="flex-1" />
        {onNext && <Button autoFocus size="lg" className="flex-1" onClick={onNext}>Next patient</Button>}
      </div>
    </div>
  );
}

/**
 * The reception counter: find or register, choose the doctor, print. Every step works from the keyboard.
 * With `patient` it only gives that patient a token.
 */
export function WalkInDesk({ doctors, today, patient, printTokens = true, canBill }: Common & { patient?: PatientBand; printTokens?: boolean; canBill?: boolean }) {
  const [step, setStep] = useState<Step>(patient ? { at: "old", patient } : { at: "find" });
  const [lastDoctor, setLastDoctor] = useState<string>();
  const [print, setPrint] = useState(printTokens);
  const [served, setServed] = useState(0);
  useSlashFocus("find-patient");

  const done = (visit: AppointmentRow) => {
    setLastDoctor(visit.doctor._id);
    setStep({ at: "done", visit });
    printTokenNow(visit._id);
  };
  const next = () => {
    setServed((n) => n + 1);
    setStep({ at: "find" });
  };
  const use = (chosen: PatientBand) => setStep({ at: "old", patient: chosen });
  const shared = { doctors, today, defaultDoctor: lastDoctor, onDone: done, onUse: use, onBack: patient ? undefined : () => setStep({ at: "find" }) };

  return (
    <div className="grid grid-cols-1 gap-4">
      {step.at === "find" && <FindPatient onPick={use} onNew={(start) => setStep({ at: "new", start })} focus={served > 0} />}
      {step.at === "new" && <VisitForm key="new" start={step.start} {...shared} />}
      {step.at === "old" && <VisitForm key={step.patient._id} patient={step.patient} {...shared} />}
      {step.at === "done" && <TokenGiven visit={step.visit} canBill={canBill} onNext={patient ? undefined : next} />}
      <label className="hidden min-h-8 cursor-pointer items-center gap-2.5 text-xs text-muted-foreground lg:flex">
        <Checkbox
          checked={print}
          onCheckedChange={(on) => {
            setPrint(on);
            document.cookie = `print-tokens=${on ? "yes" : "no"};path=/;max-age=31536000;samesite=lax`;
          }}
        />
        Print each token as it is given
      </label>
    </div>
  );
}
