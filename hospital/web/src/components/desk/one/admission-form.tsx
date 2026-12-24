"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { admitPatient } from "@/actions/admissions";
import { type MoneyInput, takePayment } from "@/actions/billing";
import { FormField, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { money } from "@/lib/format";
import type { Admission, Doctor, PatientBand, WardBoard } from "@/lib/types";
import { BedPicker } from "./bed-picker";
import { Notice } from "./controls";
import { useKeyed } from "./keyed";
import { MoneyFields, readMoney } from "./money-fields";
import { PatientPicker } from "./patient-picker";
import { amount, AMOUNT_HELP, field, phoneText } from "./text";

export function DoctorSelect({ doctors, defaultDoctor }: { doctors: Pick<Doctor, "_id" | "name" | "department">[]; defaultDoctor?: string }) {
  return (
    <NativeSelect id="doctor" name="doctor" required defaultValue={defaultDoctor ?? (doctors.length === 1 ? doctors[0]._id : "")} className="w-full [&>select]:h-9">
      <NativeSelectOption value="">Choose a doctor</NativeSelectOption>
      {doctors.map((d) => <NativeSelectOption key={d._id} value={d._id}>{d.department ? `${d.name}, ${d.department}` : d.name}</NativeSelectOption>)}
    </NativeSelect>
  );
}

export function AttendantFields({ attendant }: { attendant?: Admission["attendant"] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <FormField label="Attendant" name="attendantName"><Input id="attendantName" name="attendantName" autoComplete="off" maxLength={80} defaultValue={attendant?.name} className="h-9" /></FormField>
      <FormField label="Phone" name="attendantPhone"><Input id="attendantPhone" name="attendantPhone" type="tel" autoComplete="off" maxLength={20} defaultValue={attendant && phoneText(attendant.phone)} className="h-9" /></FormField>
      <FormField label="Relation" name="attendantRelation"><Input id="attendantRelation" name="attendantRelation" autoComplete="off" maxLength={40} placeholder="Son, wife, friend" defaultValue={attendant?.relation} className="h-9" /></FormField>
    </div>
  );
}

export const readAttendant = (form: FormData) => ({ name: field(form, "attendantName"), phone: field(form, "attendantPhone"), relation: field(form, "attendantRelation") });

type Start = { patient?: PatientBand; bed?: string; doctor?: string; appointment?: string };

/** Admits, then records the deposit. If only the deposit fails, the admission stays and the deposit can be tried again. */
export function AdmissionForm({ doctors, wards, start, clinical, canPay }: { doctors: Doctor[]; wards: WardBoard["wards"]; start: Start; clinical: boolean; canPay: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [half, setHalf] = useState<{ admission: Admission; money: MoneyInput; error: string }>();
  const [pending, begin] = useTransition();
  const sendAdmission = useKeyed();
  const sendDeposit = useKeyed();

  const deposit = async (admission: Admission, input: MoneyInput) => {
    const result = await sendDeposit((key) => takePayment({ admission: admission._id }, input, key));
    if (!result.success) return setHalf({ admission, money: input, error: result.message ?? "The deposit was not recorded." });
    router.push(`/admissions/${admission._id}`);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    const doctor = field(form, "doctor");
    if (amount(field(form, "amount")) === null) return setError(`Deposit: ${AMOUNT_HELP}`);
    const input = readMoney(form);
    if (!field(form, "patient")) return setError("Pick the patient from the list.");
    begin(async () => {
      const result = await sendAdmission((key) =>
        admitPatient(
          {
            patient: field(form, "patient"),
            doctor,
            coDoctors: [],
            bed: field(form, "bed"),
            appointment: start.appointment,
            reason: field(form, "reason"),
            provisionalDiagnosis: field(form, "provisionalDiagnosis"),
            attendant: readAttendant(form),
          },
          key,
        ),
      );
      if (!result.success || !result.data) return setError(result.message ?? "Could not admit the patient. Try again.");
      if (input.amountPaise > 0) await deposit(result.data, input);
      else router.push(`/admissions/${result.data._id}`);
    });
  };

  if (half)
    return (
      <Panel title={`${half.admission.ipdNo} is admitted`} className="mx-auto max-w-xl">
        <div className="grid gap-4">
          <p className="text-sm">{half.admission.patient.name} is in {half.admission.ward.name}, bed {half.admission.bed.label}. The deposit of {money(half.money.amountPaise)} is not confirmed yet.</p>
          <Notice>{half.error}</Notice>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button size="lg" disabled={pending} onClick={() => begin(() => deposit(half.admission, half.money))}>{pending ? "Saving" : "Record the deposit again"}</Button>
            <Button variant="outline" size="lg" nativeButton={false} render={<Link href={`/admissions/${half.admission._id}`} />}>Open the stay and check</Button>
          </div>
        </div>
      </Panel>
    );

  return (
    <form onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="grid min-w-0 gap-4">
        <Panel title="Patient and doctor">
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-sm"><label htmlFor="patient" className="font-medium">Patient</label><Link href="/patients/new" className="text-brand hover:underline">Register a new patient</Link></div>
              <PatientPicker defaultPatient={start.patient} />
            </div>
            <FormField label="Admitting doctor" name="doctor"><DoctorSelect doctors={doctors} defaultDoctor={start.doctor} /></FormField>
            <FormField label="Reason for admission" name="reason"><Textarea id="reason" name="reason" required maxLength={300} /></FormField>
            {clinical && <FormField label="Provisional diagnosis" name="provisionalDiagnosis"><Input id="provisionalDiagnosis" name="provisionalDiagnosis" maxLength={200} className="h-9" /></FormField>}
          </div>
        </Panel>
        <Panel title="Person with the patient"><AttendantFields /></Panel>
        {canPay && (
          <Panel title="Deposit">
            <div className="grid gap-4"><MoneyFields label="Amount received, if any" required={false} /></div>
          </Panel>
        )}
      </div>
      <div className="grid gap-4 lg:sticky lg:top-20">
        <Panel title="Free beds"><div className="lg:max-h-[55vh] lg:overflow-y-auto"><BedPicker wards={wards} defaultBed={start.bed} /></div></Panel>
        {error && <Notice>{error}</Notice>}
        <Button type="submit" size="lg" disabled={pending} className="h-11 w-full text-base">{pending ? "Saving" : "Admit patient"}</Button>
      </div>
    </form>
  );
}
