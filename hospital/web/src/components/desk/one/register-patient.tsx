"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { BedDouble, CalendarPlus, UserRound } from "lucide-react";
import { createPatient, savePatient } from "@/actions/patients";
import { Wristband } from "@/components/clinical/wristband";
import { FormDialog, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Patient, PatientBand } from "@/lib/types";
import { Notice } from "./controls";
import type { DoctorOption } from "./doctor-choice";
import { settled, useKeyed } from "./keyed";
import { DifferentPerson, DuplicateList, PatientFields, readPatient, useDuplicates } from "./patient-fields";
import { WalkInDesk } from "./walk-in-desk";

type Can = { token: boolean; admit: boolean; bill: boolean };

/** The full registration form, then the choice of a token, a booking or an admission. */
export function RegisterPatient({ doctors, today, notice, printTokens, can }: { doctors: DoctorOption[]; today: string; notice: string; printTokens: boolean; can: Can }) {
  const router = useRouter();
  const [saved, setSaved] = useState<PatientBand>();
  const [error, setError] = useState("");
  const [pending, begin] = useTransition();
  const { matches, checked, onInput } = useDuplicates();
  const send = useKeyed();
  const different = useRef(false);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const confirmed = different.current;
    different.current = false;
    setError("");
    begin(async () => {
      const result = await send((key) => createPatient(readPatient(form), confirmed, key));
      if (!result.success || !result.data) return setError(result.message ?? "Could not save the patient. Try again.");
      setSaved(result.data);
      window.scrollTo({ top: 0 });
    });
  };

  if (saved)
    return (
      <div className="mx-auto grid max-w-2xl gap-4">
        <Wristband patient={saved} />
        {can.token && <Panel title="Give a token for today"><WalkInDesk patient={saved} doctors={doctors} today={today} printTokens={printTokens} canBill={can.bill} /></Panel>}
        <div className="grid gap-2 sm:grid-cols-3">
          {can.admit && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/admissions/new?patient=${saved._id}`} />}><BedDouble />Admit</Button>}
          {can.token && <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/appointments?patient=${saved._id}`} />}><CalendarPlus />Book for later</Button>}
          <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/patients/${saved._id}`} />}><UserRound />Open record</Button>
        </div>
        <Button variant="ghost" size="lg" onClick={() => setSaved(undefined)}>Register another patient</Button>
      </div>
    );

  return (
    <form onSubmit={submit} onInput={onInput} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel>
        <div className="grid gap-4"><PatientFields more /></div>
      </Panel>
      <div className="grid gap-4 lg:sticky lg:top-20">
        <DuplicateList matches={matches} onUse={(p) => (can.token ? setSaved(p) : router.push(`/patients/${p._id}`))} />
        {!matches.length && <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground" aria-live="polite">{checked ? "No existing record matches so far." : "Existing records that match will show here as you type the phone number or the name and age."}</p>}
        {notice && <details className="rounded-xl border bg-card px-4 py-3 text-sm"><summary className="cursor-pointer font-medium">Privacy notice to read out</summary><p className="mt-2 whitespace-pre-line text-muted-foreground">{notice}</p></details>}
        {error && (
          <Notice>
            <p>{error}</p>
            {/similar patient/i.test(error) && <DifferentPerson flagRef={different} disabled={pending} />}
          </Notice>
        )}
        <Button type="submit" size="lg" disabled={pending} className="w-full">{pending ? "Saving" : "Save patient"}</Button>
      </div>
    </form>
  );
}

/** An age counts from the day it was told, so an untouched age is not sent again as if told today. */
function editedPatient(patient: Patient, form: FormData) {
  const input = readPatient(form);
  if (!input.dob && input.ageYears === patient.ageYears) delete input.ageYears;
  return input;
}

export function EditPatient({ patient, trigger }: { patient: Patient; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} wide title="Edit details" description={`${patient.uhid}. The UHID never changes.`} action={(form) => settled(savePatient(patient._id, editedPatient(patient, form)))}>
      <PatientFields patient={patient} more />
    </FormDialog>
  );
}
