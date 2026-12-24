"use client";

import { useRouter } from "next/navigation";
import { saveDoctor } from "@/actions/setup";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Result } from "@/lib/base-types";
import type { Doctor } from "@/lib/types";

export type LoginOption = { _id: string; name: string; role: string };

const select = "w-full [&>select]:h-9";

/** `logins` is null when the person may not see logins; the link is then left alone. */
export function DoctorForm({ doctor, logins, trigger }: { doctor?: Doctor; logins: LoginOption[] | null; trigger: React.ReactElement }) {
  const router = useRouter();
  const save = async (form: FormData): Promise<Result> => {
    const result = await saveDoctor(doctor?._id ?? null, form);
    if (result.success && result.data && !doctor) router.push(`/doctors/${result.data._id}`);
    return result;
  };
  const linkedElsewhere = doctor?.user && !logins?.some((l) => l._id === doctor.user?._id) ? doctor.user : null;
  return (
    <FormDialog wide trigger={trigger} title={doctor ? doctor.name : "Add a doctor"} description={doctor ? undefined : "Days and hours come next, on the doctor's page."} action={save} submitLabel={doctor ? "Save" : "Add doctor"}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FormField label="Name" name="name"><Input id="name" name="name" defaultValue={doctor?.name} placeholder="Dr" maxLength={100} required className="h-9" /></FormField>
        <FormField label="Qualification" name="qualification"><Input id="qualification" name="qualification" defaultValue={doctor?.qualification} maxLength={150} className="h-9" /></FormField>
        <FormField label="Department" name="department"><Input id="department" name="department" defaultValue={doctor?.department} maxLength={100} required className="h-9" /></FormField>
        <FormField label="Registration number" name="regNo" hint="Printed on every prescription"><Input id="regNo" name="regNo" defaultValue={doctor?.regNo} maxLength={60} required className="h-9" /></FormField>
        <FormField label="Medical council" name="regCouncil"><Input id="regCouncil" name="regCouncil" defaultValue={doctor?.regCouncil} maxLength={100} required className="h-9" /></FormField>
        <FormField label="Token letters" name="tokenCode" hint="2 or 3 letters, so tokens read GM-12"><Input id="tokenCode" name="tokenCode" defaultValue={doctor?.tokenCode} pattern="[A-Za-z]{2,3}" title="2 or 3 letters" maxLength={3} required className="h-9 uppercase" /></FormField>
        <FormField label="Room" name="room"><Input id="room" name="room" defaultValue={doctor?.room} maxLength={40} className="h-9" /></FormField>
        <FormField label="OPD fee ₹" name="opdFee"><Input id="opdFee" name="opdFee" inputMode="decimal" defaultValue={doctor ? doctor.opdFeePaise / 100 : ""} required className="h-9" /></FormField>
        <FormField label="Follow-up fee ₹" name="followUpFee"><Input id="followUpFee" name="followUpFee" inputMode="decimal" defaultValue={doctor ? doctor.followUpFeePaise / 100 : 0} required className="h-9" /></FormField>
        <FormField label="Follow-up within, days" name="followUpDays"><Input id="followUpDays" name="followUpDays" type="number" min={0} max={90} defaultValue={doctor?.followUpDays ?? 7} required className="h-9" /></FormField>
        <FormField label="Minutes for one patient" name="slotMinutes"><Input id="slotMinutes" name="slotMinutes" type="number" min={5} max={60} defaultValue={doctor?.slotMinutes ?? 10} required className="h-9" /></FormField>
        {doctor && (
          <FormField label="Seeing patients" name="active">
            <NativeSelect id="active" name="active" defaultValue={String(doctor.active)} className={select}>
              <NativeSelectOption value="true">Yes</NativeSelectOption>
              <NativeSelectOption value="false">No, stop new bookings</NativeSelectOption>
            </NativeSelect>
          </FormField>
        )}
        {logins && (
          <FormField label="Login" name="user" hint="This login opens the doctor's own queue and patients" className="sm:col-span-2">
            <NativeSelect id="user" name="user" defaultValue={doctor?.user?._id ?? ""} className={select}>
              <NativeSelectOption value="">No login linked</NativeSelectOption>
              {linkedElsewhere && <NativeSelectOption value={linkedElsewhere._id}>{linkedElsewhere.name}</NativeSelectOption>}
              {logins.map((l) => <NativeSelectOption key={l._id} value={l._id}>{l.name}, {l.role}</NativeSelectOption>)}
            </NativeSelect>
          </FormField>
        )}
      </div>
    </FormDialog>
  );
}
