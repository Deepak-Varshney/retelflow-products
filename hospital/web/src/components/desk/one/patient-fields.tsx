"use client";

import { useEffect, useState } from "react";
import type { PatientInput } from "@/actions/patients";
import { findDuplicates } from "@/actions/patients";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { todayIST } from "@/lib/format";
import { BLOOD_GROUPS, type BloodGroup, type DuplicateMatch, type Patient, type PatientBand, type Sex } from "@/lib/types";
import { Pills } from "./controls";
import { field, patientMeta, phoneText } from "./text";

const SEX_OPTIONS = [{ value: "male", label: "Male" }, { value: "female", label: "Female" }, { value: "other", label: "Other" }] as const;

export function readPatient(form: FormData): PatientInput {
  const dob = field(form, "dob");
  const age = field(form, "ageYears");
  return {
    name: field(form, "name"),
    sex: field(form, "sex") as Sex,
    phone: field(form, "phone"),
    ...(dob ? { dob } : { ageYears: Number(age) }),
    altPhone: field(form, "altPhone"),
    guardianName: field(form, "guardianName"),
    address: field(form, "address"),
    city: field(form, "city"),
    pincode: field(form, "pincode"),
    bloodGroup: (field(form, "bloodGroup") || null) as BloodGroup | null,
    messageConsent: form.get("messageConsent") === "on",
    ...(form.get("noticeGiven") === "on" ? { noticeGiven: true } : {}),
  };
}

/** Phone comes first: it is what finds an existing patient fastest. `more` adds the address and other details. */
export function PatientFields({ patient, start, more }: { patient?: Patient; start?: { name?: string; phone?: string }; more?: boolean }) {
  const [age, setAge] = useState(patient?.dob ? "" : (patient?.ageYears?.toString() ?? ""));
  const [dob, setDob] = useState(patient?.dob ?? "");
  return (
    <>
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <FormField label="Phone" name="phone"><Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="off" required minLength={10} maxLength={20} defaultValue={patient ? phoneText(patient.phone) : start?.phone} className="h-9" /></FormField>
        <FormField label="Full name" name="name"><Input id="name" name="name" autoComplete="off" autoCapitalize="words" required minLength={2} maxLength={80} defaultValue={patient?.name ?? start?.name} className="h-9" /></FormField>
        <FormField label="Age in years" name="ageYears"><Input id="ageYears" name="ageYears" type="number" inputMode="numeric" min={1} max={125} step={1} required={!dob} value={age} onChange={(e) => { setAge(e.target.value); setDob(""); }} className="h-9" /></FormField>
        <FormField label="or date of birth" name="dob" hint="Use this for a child under 1 year."><Input id="dob" name="dob" type="date" max={todayIST()} required={!age} value={dob} onChange={(e) => { setDob(e.target.value); setAge(""); }} className="h-9" /></FormField>
      </div>
      <Pills name="sex" label="Sex" required options={SEX_OPTIONS} defaultValue={patient?.sex} />
      {more && (
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
          <FormField label="Guardian or relative" name="guardianName"><Input id="guardianName" name="guardianName" autoComplete="off" maxLength={80} defaultValue={patient?.guardianName} className="h-9" /></FormField>
          <FormField label="Second phone" name="altPhone"><Input id="altPhone" name="altPhone" type="tel" autoComplete="off" maxLength={20} defaultValue={patient ? phoneText(patient.altPhone) : ""} className="h-9" /></FormField>
          <FormField label="Address" name="address" className="sm:col-span-2"><Input id="address" name="address" autoComplete="off" maxLength={200} defaultValue={patient?.address} className="h-9" /></FormField>
          <FormField label="City" name="city"><Input id="city" name="city" autoComplete="off" maxLength={60} defaultValue={patient?.city} className="h-9" /></FormField>
          <FormField label="PIN code" name="pincode"><Input id="pincode" name="pincode" inputMode="numeric" autoComplete="off" pattern="[1-9][0-9]{5}" title="6 digits" defaultValue={patient?.pincode} className="h-9" /></FormField>
          <FormField label="Blood group" name="bloodGroup">
            <NativeSelect id="bloodGroup" name="bloodGroup" defaultValue={patient?.bloodGroup ?? ""} className="w-full [&>select]:h-9">
              <NativeSelectOption value="">Not known</NativeSelectOption>
              {BLOOD_GROUPS.map((g) => <NativeSelectOption key={g} value={g}>{g}</NativeSelectOption>)}
            </NativeSelect>
          </FormField>
        </div>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm lg:min-h-8">
        <Checkbox name="messageConsent" defaultChecked={patient?.messageConsent} />
        <span>Agrees to get the token link and visit reminders by message</span>
      </label>
      {!patient?.noticeGivenAt && (
        <label className="-mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm lg:min-h-8">
          <Checkbox name="noticeGiven" />
          <span>Privacy notice was explained</span>
        </label>
      )}
    </>
  );
}

type Probe = { name: string; phone: string; dob: string; ageYears: string };

/** Looks for existing patients while the form is typed. Put `onInput` on the form. */
export function useDuplicates(start?: { name?: string; phone?: string }) {
  const [probe, setProbe] = useState<Probe>({ name: start?.name ?? "", phone: start?.phone ?? "", dob: "", ageYears: "" });
  const [found, setFound] = useState<{ key: string; matches: DuplicateMatch[] }>({ key: "", matches: [] });
  const phone = probe.phone.replace(/\D/g, "").slice(-10);
  const ready = phone.length === 10 || (probe.name.length >= 3 && Boolean(probe.dob || probe.ageYears));
  const key = ready ? JSON.stringify({ ...probe, phone: phone.length === 10 ? phone : "" }) : "";

  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(async () => {
      const matches = await findDuplicates(JSON.parse(key)).catch(() => []);
      if (current) setFound({ key, matches });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]);

  const onInput = (event: React.FormEvent<HTMLFormElement>) => {
    const form = new FormData(event.currentTarget);
    setProbe({ name: field(form, "name"), phone: field(form, "phone"), dob: field(form, "dob"), ageYears: field(form, "ageYears") });
  };
  // The last matches stay while the next lookup runs, so the list does not blink.
  return { matches: key ? found.matches : [], checked: Boolean(key) && found.key === key, onInput };
}

export function DuplicateList({ matches, onUse }: { matches: DuplicateMatch[]; onUse: (patient: PatientBand) => void }) {
  if (!matches.length) return null;
  return (
    <section aria-label="Possible matches" aria-live="polite" className="overflow-hidden rounded-lg border border-warning/40 bg-warning-soft">
      <h3 className="px-3 pt-2.5 pb-1 text-sm font-medium tracking-normal">{matches.length === 1 ? "This may be the same person" : `${matches.length} patients look similar`}</h3>
      <ul className="divide-y divide-warning/25">
        {matches.map(({ patient, reason }) => (
          <li key={patient._id} className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{patient.name}</p>
              <p className="text-xs text-muted-foreground">{patientMeta(patient)}, {phoneText(patient.phone)}</p>
              <p className="text-xs">{reason}</p>
            </div>
            <Button variant="outline" onClick={() => onUse(patient)}>Use this record</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Not a submit button: Enter in the form must never answer this question. */
export function DifferentPerson({ flagRef, disabled }: { flagRef: React.RefObject<boolean>; disabled: boolean }) {
  const confirm = (event: React.MouseEvent<HTMLElement>) => {
    flagRef.current = true;
    event.currentTarget.closest("form")?.requestSubmit();
  };
  return <Button variant="outline" disabled={disabled} onClick={confirm} className="mt-2">This is a different person, register</Button>;
}
