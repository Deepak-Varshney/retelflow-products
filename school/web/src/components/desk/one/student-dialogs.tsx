"use client";

import { useState, useTransition } from "react";
import { Bus, Pencil, Users } from "lucide-react";
import { toast } from "sonner";
import { saveConsent, saveDocuments, saveEnrolment, saveGuardians, saveStudent, saveTransport, type GuardianInput } from "@/actions/desk-students";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { date, money } from "@/lib/format";
import { FEE_CATEGORIES, GENDERS, SOCIAL_CATEGORIES, type DocumentCheck, type Section, type StudentDetail, type Subject, type TransportRoute } from "@/lib/types";
import { BLOOD_GROUPS } from "./admission-form";
import { CheckField, ChoiceBoxes, choices, SelectField, TextField } from "./fields";
import { GuardianFields } from "./guardian-fields";

export function EditStudent({ student: s }: { student: StudentDetail }) {
  return (
    <FormDialog trigger={<Button variant="outline"><Pencil />Edit</Button>} wide title={`Edit ${s.name}`} action={saveStudent.bind(null, s._id)}>
      <div className="grid gap-4 sm:grid-cols-6">
        <TextField label="Full name" name="name" defaultValue={s.name} required maxLength={120} fieldClass="sm:col-span-4" />
        <TextField label="Date of birth" name="dob" type="date" defaultValue={s.dob} required fieldClass="sm:col-span-2" />
        <SelectField label="Gender" name="gender" options={choices(GENDERS)} defaultValue={s.gender} fieldClass="sm:col-span-2" />
        <TextField label="Admitted on" name="admittedOn" type="date" defaultValue={s.admittedOn} required fieldClass="sm:col-span-2" />
        <SelectField label="Blood group" name="bloodGroup" options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} placeholder="Not known" defaultValue={s.bloodGroup} fieldClass="sm:col-span-2" />
        <FormField label="Address" name="address" className="sm:col-span-3"><Textarea id="address" name="address" rows={2} maxLength={300} defaultValue={s.address} /></FormField>
        <FormField label="Medical note" name="medicalNote" className="sm:col-span-3"><Textarea id="medicalNote" name="medicalNote" rows={2} maxLength={300} defaultValue={s.medicalNote} /></FormField>
        <TextField label="Previous school" name="previousSchool" defaultValue={s.previousSchool} maxLength={160} fieldClass="sm:col-span-6" />
        {s.feeCategory !== undefined && <SelectField label="Fee category" name="feeCategory" options={choices(FEE_CATEGORIES)} defaultValue={s.feeCategory} hint="Changes later invoices only" fieldClass="sm:col-span-2" />}
        {s.socialCategory !== undefined && <SelectField label="Social category" name="socialCategory" options={choices(SOCIAL_CATEGORIES)} defaultValue={s.socialCategory} fieldClass="sm:col-span-2" />}
        {s.penNumber !== undefined && <TextField label="PEN" name="penNumber" defaultValue={s.penNumber} maxLength={20} fieldClass="sm:col-span-2" />}
      </div>
    </FormDialog>
  );
}

export function EditEnrolment({ student: s, sections, subjects, rollLabel }: { student: StudentDetail; sections: Section[]; subjects: Subject[]; rollLabel: string }) {
  const chosen = s.enrolments.find((e) => e.status === "active")?.electives.map((e) => e._id) ?? [];
  return (
    <FormDialog trigger={<Button variant="ghost" size="sm">Change</Button>} title="Section and roll number" description="To move to another class, use Promotion." action={saveEnrolment.bind(null, s._id)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Section" name="section" defaultValue={s.section?._id} options={sections.map((x) => ({ value: x._id, label: `${x.label}, ${x.strength} of ${x.capacity}` }))} />
        <TextField label={rollLabel} name="rollNo" type="number" min={1} max={999} defaultValue={s.rollNo ?? ""} />
      </div>
      {subjects.length > 0 && <fieldset><legend className="text-sm font-medium">Electives</legend>{subjects.map((e) => <CheckField key={e._id} label={e.name} name="electives" value={e._id} defaultChecked={chosen.includes(e._id)} />)}</fieldset>}
    </FormDialog>
  );
}

export function EditTransport({ student: s, routes }: { student: StudentDetail; routes: TransportRoute[] }) {
  const [pick, setPick] = useState(s.transport ? `${s.transport.route._id}:${s.transport.stop._id}` : "");
  const route = routes.find((r) => r._id === pick.split(":")[0]);
  const joining = route && route._id !== s.transport?.route._id;
  return (
    <FormDialog trigger={<Button variant="ghost" size="sm"><Bus />{s.transport ? "Change" : "Add"}</Button>} title="School bus" description="The stop's monthly fee is added to later invoices." action={saveTransport.bind(null, s._id)}>
      <FormField label="Stop" name="stop">
        <NativeSelect id="stop" name="stop" value={pick} onChange={(e) => setPick(e.target.value)} className="w-full [&>select]:h-9">
          <NativeSelectOption value="">Does not use the bus</NativeSelectOption>
          {routes.map((r) => <NativeSelectOptGroup key={r._id} label={`${r.name}, ${r.riders} of ${r.capacity} seats`}>{r.stops.map((stop) => <NativeSelectOption key={stop._id} value={`${r._id}:${stop._id}`}>{stop.name}, {stop.pickupTime}, {money(stop.monthlyFeePaise)} a month</NativeSelectOption>)}</NativeSelectOptGroup>)}
        </NativeSelect>
      </FormField>
      {joining && route.capacity > 0 && route.riders >= route.capacity && <p className="rounded-md bg-warning/12 px-3 py-2 text-sm text-warning">This bus is full, {route.riders} of {route.capacity}. You can still save.</p>}
    </FormDialog>
  );
}

export function EditGuardians({ student: s }: { student: StudentDetail }) {
  const [list, setList] = useState<GuardianInput[]>([]);
  const start = () => setList(s.guardians.map((g) => ({ guardian: g._id, name: g.name, phone: g.phone.slice(-10), email: g.email, occupation: g.occupation, relation: g.relation, isPrimary: g.isPrimary })));
  return (
    <FormDialog trigger={<Button variant="outline" onClick={start}><Users />Edit family</Button>} wide title="Family" description="Changes here reach every child who shares the same guardian." action={() => saveGuardians(s._id, list)}>
      <GuardianFields value={list} onChange={setList} findSiblings exclude={s._id} />
    </FormDialog>
  );
}

export function DocumentList({ id, documents, today, editable }: { id: string; documents: DocumentCheck[]; today: string; editable: boolean }) {
  const [pending, start] = useTransition();
  const toggle = (name: string, received: boolean) => start(async () => {
    const result = await saveDocuments(id, documents.map((d) => (d.name === name ? { name, received, receivedOn: received ? today : null } : d)));
    if (!result.success) toast.error(result.message ?? "Could not save. Try again.");
  });
  return (
    <ul className="divide-y divide-(--rule)">
      {documents.map((d) => (
        <li key={d.name}>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
            <Checkbox checked={d.received} disabled={!editable || pending} onCheckedChange={(on) => toggle(d.name, Boolean(on))} />
            <span className="flex-1 text-sm">{d.name}</span>
            <span className="text-xs text-muted-foreground">{d.received ? (d.receivedOn ? date(d.receivedOn) : "Received") : "Missing"}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export function RecordConsent({ student: s, kind, title }: { student: StudentDetail; kind: "dataConsent" | "apaarConsent"; title: string }) {
  const now = s[kind];
  return (
    <FormDialog trigger={<Button variant="outline">{now === "not_asked" ? "Record answer" : "Change answer"}</Button>} title={title} description="Record what the family told you. Refusing never affects admission, attendance or results." action={saveConsent.bind(null, s._id, kind)}>
      <ChoiceBoxes legend="Their answer" name="answer" required defaultValue={now === "not_asked" ? undefined : now} options={[{ value: "given", label: "Allow" }, { value: "refused", label: "Do not allow" }]} />
      {kind === "apaarConsent" && s.apaarId && <p className="text-sm text-muted-foreground">If they do not allow it, the saved APAAR ID is removed.</p>}
      <SelectField label="Who answered" name="by" required placeholder="Choose the guardian" options={s.guardians.map((g) => ({ value: g.name, label: g.name }))} />
    </FormDialog>
  );
}
