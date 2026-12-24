"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { bookAppointment, changeAppointment, slotDay } from "@/actions/appointments";
import { FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addDays, weekdayDate } from "@/lib/format";
import type { AppointmentPriority, AppointmentRow, PatientBand, Slot, SlotDay } from "@/lib/types";
import { DeskDialog, Notice, Pills } from "./controls";
import type { DoctorOption } from "./doctor-choice";
import { settled, useKeyed } from "./keyed";
import { PatientPicker } from "./patient-picker";
import { type QueueCan, VisitActions } from "./queue-board";
import { clock, field } from "./text";

const PARTS: [string, (hour: number) => boolean][] = [["Morning", (h) => h < 12], ["Afternoon", (h) => h >= 12 && h < 16], ["Evening", (h) => h >= 16]];

function SlotGrid({ slots, current }: { slots: Slot[]; current?: string | null }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1.5 text-sm font-medium">Time</legend>
      {PARTS.map(([title, fits]) => {
        const rows = slots.filter((s) => fits(Number(s.time.slice(0, 2))));
        if (!rows.length) return null;
        return (
          <div key={title}>
            <p className="mb-1.5 text-xs text-muted-foreground">{title}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5">
              {rows.map((s) => (
                <label key={s.time} className="press relative grid h-11 cursor-pointer place-items-center rounded-lg border border-input text-sm tabular-nums hover:bg-muted has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-disabled:cursor-not-allowed has-disabled:border-transparent has-disabled:bg-muted has-disabled:text-muted-foreground has-disabled:line-through has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:h-9">
                  <input type="radio" name="slot" value={s.time} required disabled={!s.available || s.past || s.time === current} className="absolute inset-0 cursor-pointer opacity-0" />
                  {clock(s.time)}
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

/** Doctor, day and a live list of free times. */
function SlotFields({ doctors, today, startDate, visit }: { doctors: DoctorOption[]; today: string; startDate: string; visit?: AppointmentRow }) {
  const [doctor, setDoctor] = useState(visit?.doctor._id ?? (doctors.length === 1 ? doctors[0]._id : ""));
  const [date, setDate] = useState(startDate < today ? today : startDate);
  const [loaded, setLoaded] = useState<{ key: string; day?: SlotDay; error?: string }>({ key: "" });
  const key = doctor && date ? `${doctor}|${date}` : "";

  useEffect(() => {
    if (!key) return;
    let current = true;
    const [id, on] = key.split("|");
    void settled(slotDay(id, on)).then((result) => {
      if (current) setLoaded({ key, day: result.data, error: result.success ? undefined : (result.message ?? "Could not load the times.") });
    });
    return () => {
      current = false;
    };
  }, [key]);

  const state = loaded.key === key ? loaded : null;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Doctor" name="doctor">
          <NativeSelect id="doctor" name="doctor" required value={doctor} onChange={(e) => setDoctor(e.target.value)} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Choose a doctor</NativeSelectOption>
            {doctors.map((d) => <NativeSelectOption key={d._id} value={d._id}>{d.department ? `${d.name}, ${d.department}` : d.name}</NativeSelectOption>)}
          </NativeSelect>
        </FormField>
        <FormField label="Day" name="date"><Input id="date" name="date" type="date" required min={today} max={addDays(today, 60)} value={date} onChange={(e) => setDate(e.target.value)} className="h-9" /></FormField>
      </div>
      {!key && <p className="text-sm text-muted-foreground">Choose a doctor and a day to see the free times.</p>}
      {key && !state && <p className="text-sm text-muted-foreground" role="status">Loading free times</p>}
      {state?.error && <Notice>{state.error}</Notice>}
      {state?.day?.onLeave && <Notice>{state.day.doctor.name} is on leave on {weekdayDate(date)}{state.day.leaveReason ? ` (${state.day.leaveReason})` : ""}.</Notice>}
      {state?.day && !state.day.onLeave && !state.day.slots.some((s) => s.available && !s.past) && <Notice>No free times on {weekdayDate(date)}. Try another day.</Notice>}
      {state?.day && !state.day.onLeave && state.day.slots.some((s) => s.available && !s.past) && <SlotGrid slots={state.day.slots} current={visit && visit.doctor._id === doctor && visit.date === date ? visit.slot : null} />}
    </>
  );
}

const NO_TIME = { success: false, message: "Choose a free time first." };
const PRIORITIES = [{ value: "normal", label: "Normal" }, { value: "senior", label: "Senior" }, { value: "emergency", label: "Emergency" }] as const;

type Shared = { doctors: DoctorOption[]; today: string; date: string };

/** With `patient` the sheet opens at once, for links such as /appointments?patient=. */
export function BookAppointment({ doctors, today, date, patient }: Shared & { patient?: PatientBand }) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(patient));
  const send = useKeyed();
  const change = (next: boolean) => {
    setOpen(next);
    if (!next && patient) router.replace(`/appointments?date=${date}`, { scroll: false });
  };
  const book = async (form: FormData) => {
    if (!field(form, "slot")) return NO_TIME;
    return send<AppointmentRow>((key) =>
      bookAppointment({ patient: field(form, "patient"), doctor: field(form, "doctor"), date: field(form, "date"), slot: field(form, "slot"), walkIn: false, priority: field(form, "priority") as AppointmentPriority, reason: field(form, "visitReason") }, key),
    );
  };
  return (
    <>
      <Button size="lg" onClick={() => setOpen(true)}><CalendarPlus />Book appointment</Button>
      <DeskDialog open={open} onOpenChange={change} wide title="Book an appointment" action={book} submitLabel="Book" successMessage="Appointment booked">
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="patient" className="font-medium">Patient</label>
            <Link href="/patients/new" className="text-brand hover:underline">Register a new patient</Link>
          </div>
          <PatientPicker defaultPatient={patient} />
        </div>
        <SlotFields doctors={doctors} today={today} startDate={date} />
        <Pills name="priority" label="Priority" options={PRIORITIES} defaultValue="normal" />
        <FormField label="Reason for visit" name="visitReason" hint="Optional"><Input id="visitReason" name="visitReason" maxLength={200} autoComplete="off" className="h-9" /></FormField>
      </DeskDialog>
    </>
  );
}

export function AppointmentActions({ visit, can, ...shared }: Shared & { visit: AppointmentRow; can: QueueCan }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <VisitActions visit={visit} today={shared.today} can={can} onMoveSlot={() => setOpen(true)} />
      <DeskDialog open={open} onOpenChange={setOpen} wide title={`Move ${visit.patient.name}`} description={`Now ${weekdayDate(visit.date)}${visit.slot ? `, ${clock(visit.slot)}` : ""} with ${visit.doctor.name}. The old time is kept until the new one is confirmed.`} action={async (form) => !field(form, "slot") ? NO_TIME : changeAppointment(visit._id, { doctor: field(form, "doctor"), date: field(form, "date"), slot: field(form, "slot") })} submitLabel="Move" successMessage="Appointment moved">
        <SlotFields {...shared} startDate={visit.date} visit={visit} />
      </DeskDialog>
    </>
  );
}
