"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { changeAdmission, leaveHospital, transferAdmission } from "@/actions/admissions";
import { addCharge, cancelCharge } from "@/actions/billing";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money, todayIST } from "@/lib/format";
import type { Admission, Charge, Doctor, WardBoard } from "@/lib/types";
import { AttendantFields, DoctorSelect, readAttendant } from "./admission-form";
import { BedPicker } from "./bed-picker";
import { DeskDialog, ReasonField } from "./controls";
import { settled, useKeyed } from "./keyed";
import { ServicePicker } from "./patient-picker";
import { field } from "./text";

export function TransferBed({ admission, wards, trigger }: { admission: string; wards: WardBoard["wards"]; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} wide title="Move to another bed" description="The new rate applies from today. The old bed goes to cleaning." submitLabel="Move patient" successMessage="Patient moved" action={async (form) => (field(form, "bed") ? settled(transferAdmission(admission, field(form, "bed"), field(form, "reason"))) : { success: false, message: "Choose a free bed." })}>
      <BedPicker wards={wards} />
      <ReasonField label="Why is the patient moving?" />
    </FormDialog>
  );
}

export function EditStay({ admission, doctors, trigger }: { admission: Admission; doctors: Doctor[]; trigger: React.ReactElement }) {
  const main = { _id: admission.doctor._id, name: admission.doctor.name, department: "" };
  const list = doctors.some((d) => d._id === main._id) ? doctors : [main, ...doctors];
  const helpers = new Set(admission.coDoctors.map((d) => d._id));
  return (
    <FormDialog
      trigger={trigger}
      title="Doctors and attendant"
      action={(form) => {
        const doctor = field(form, "doctor");
        return settled(changeAdmission(admission._id, { doctor, coDoctors: list.map((d) => d._id).filter((id) => id !== doctor && form.get(`co-${id}`) === "on"), attendant: readAttendant(form) }));
      }}
    >
      <FormField label="Main doctor" name="doctor"><DoctorSelect doctors={list} defaultDoctor={main._id} /></FormField>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Also treating</legend>
        <div className="grid max-h-48 overflow-y-auto sm:grid-cols-2">
          {list.map((d) => <label key={d._id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm lg:min-h-9"><Checkbox name={`co-${d._id}`} defaultChecked={helpers.has(d._id)} />{d.name}</label>)}
        </div>
      </fieldset>
      <AttendantFields attendant={admission.attendant} />
    </FormDialog>
  );
}

export function AddCharge({ patient, admission, admittedOn, doctors, trigger }: { patient: string; admission?: string; admittedOn?: string; doctors: Doctor[]; trigger: React.ReactElement }) {
  const send = useKeyed();
  const today = todayIST();
  return (
    <FormDialog
      trigger={trigger}
      title="Add a charge"
      description="The price comes from the price list."
      submitLabel="Add charge"
      successMessage="Charge added"
      action={async (form) => {
        const service = field(form, "service");
        if (!service) return { success: false, message: "Pick a service from the list." };
        return send((key) => addCharge({ patient, admission, service, qty: Number(field(form, "qty")), doctor: field(form, "doctor") || undefined, date: field(form, "date") || undefined }, key));
      }}
    >
      <div className="grid gap-1.5"><label htmlFor="service" className="text-sm font-medium">Service</label><ServicePicker /></div>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Quantity" name="qty"><Input id="qty" name="qty" type="number" inputMode="numeric" min={1} max={999} step={1} required defaultValue={1} className="h-9" /></FormField>
        <FormField label="Day" name="date"><Input id="date" name="date" type="date" min={admittedOn} max={today} defaultValue={today} required className="h-9" /></FormField>
      </div>
      <FormField label="Doctor" name="doctor" hint="Optional. Used in the doctor's revenue report.">
        <NativeSelect id="doctor" name="doctor" defaultValue="" className="w-full [&>select]:h-9">
          <NativeSelectOption value="">No doctor</NativeSelectOption>
          {doctors.map((d) => <NativeSelectOption key={d._id} value={d._id}>{d.name}</NativeSelectOption>)}
        </NativeSelect>
      </FormField>
    </FormDialog>
  );
}

export function CancelCharge({ charge, page }: { charge: Charge; page: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon" aria-label={`Cancel ${charge.name}`} title="Cancel charge" onClick={() => setOpen(true)}><X /></Button>
      <DeskDialog open={open} onOpenChange={setOpen} title={`Cancel ${charge.name}?`} description={`${money(charge.totalPaise)} comes off the bill. The charge stays in the history as cancelled.`} action={(form) => cancelCharge(charge._id, field(form, "reason"), page)} submitLabel="Cancel charge" successMessage="Charge cancelled" destructive>
        <ReasonField />
      </DeskDialog>
    </>
  );
}

/** `duePaise` is null for a login that may not see bills. The server still asks for a reason when money is due. */
export function LeaveHospital({ admission, name, duePaise, trigger }: { admission: string; name: string; duePaise: number | null; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={`${name} is leaving`} description="This ends the stay and sends the bed for cleaning. Active medicine orders stop." submitLabel="Discharge and release bed" successMessage="Discharged. The bed is sent for cleaning" action={(form) => settled(leaveHospital(admission, field(form, "reason")))}>
      {duePaise === null && <FormField label="If a balance is unpaid, why?" name="reason"><Input id="reason" name="reason" maxLength={300} className="h-9" /></FormField>}
      {duePaise !== null && duePaise > 0 && <ReasonField label={`${money(duePaise)} is unpaid. Why is the patient leaving with a balance?`} />}
      {duePaise === 0 && <p className="text-sm">The bill is settled. Nothing is due.</p>}
    </FormDialog>
  );
}
