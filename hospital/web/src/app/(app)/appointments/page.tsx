import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { apiData } from "@/api/base";
import { AppointmentActions, BookAppointment } from "@/components/desk/one/booking";
import { doctorOptions } from "@/components/desk/one/doctor-choice";
import { EMPTY, load } from "@/components/desk/one/load";
import { clock, patientMeta, phoneText } from "@/components/desk/one/text";
import { DataList, DateFilter, EmptyState, FilterSelect, LiveRefresh, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, label, money, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { APPOINTMENT_STATUSES, type AppointmentRow, type Doctor, type PatientDesk } from "@/lib/types";

export const metadata: Metadata = { title: "Appointments" };

function DayStep({ params, to, title, children }: { params: Params; to: string; title: string; children: React.ReactNode }) {
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]) && !["page", "patient"].includes(e[0])));
  query.set("date", to);
  return <Link href={`/appointments?${query}`} aria-label={title} className="press grid size-11 place-items-center rounded-lg border bg-card hover:bg-muted lg:size-9">{children}</Link>;
}

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("appointments");
  const params = await searchParams;
  const today = todayIST();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") ? params.date! : today;
  const create = can(me, "appointments", "create");
  const [visits, doctors, chosen] = await Promise.all([
    load<Paged<AppointmentRow>>("/appointments", { from: day, to: day, doctor: params.doctor, status: params.status, q: params.q, page: params.page, limit: 50 }),
    apiData<Paged<Doctor>>("/doctors", { ...EMPTY }, { active: true, limit: 100 }),
    params.patient && create ? apiData<PatientDesk | null>(`/patients/${params.patient}`, null) : null,
  ]);
  const options = doctorOptions(doctors.items, today);
  const actions = (visit: AppointmentRow) => <AppointmentActions visit={visit} doctors={options} today={today} date={day} can={{ update: create && can(me, "appointments", "update"), bill: can(me, "bills", "create") }} />;
  const when = (v: AppointmentRow) => (v.slot ? clock(v.slot) : "Walk-in");

  return (
    <>
      <LiveRefresh seconds={30} />
      <PageHeader title="Appointments" description={`${day === today ? "Today, " : ""}${weekdayDate(day)}. ${visits.total === 1 ? "1 visit" : `${visits.total} visits`}.`}>
        {create && <BookAppointment key={chosen?.patient._id ?? "open"} doctors={options} today={today} date={day} patient={chosen?.patient} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="flex gap-1">
          <DayStep params={params} to={addDays(day, -1)} title="Previous day"><ChevronLeft className="size-4" /></DayStep>
          <DateFilter fallback={today} label="Day" />
          <DayStep params={params} to={addDays(day, 1)} title="Next day"><ChevronRight className="size-4" /></DayStep>
        </div>
        <SearchInput name="q" placeholder="Name, phone or UHID" />
        <FilterSelect name="doctor" label="All doctors" options={doctors.items.map((d) => ({ value: d._id, label: d.name }))} />
        <FilterSelect name="status" label="Any status" options={APPOINTMENT_STATUSES.map((s) => ({ value: s, label: label(s) }))} />
      </div>
      <DataList
        rows={visits.items}
        empty={<EmptyState icon={CalendarDays} title="No visits here" text={params.q || params.doctor || params.status ? "Change the filters to see more." : "Booked visits and walk-ins for this day will be listed here."} />}
        columns={[
          { key: "time", label: "Time", render: when, className: "tabular-nums" },
          { key: "token", label: "Token", render: (v) => <span className="font-display font-semibold">{v.tokenLabel ?? "-"}</span> },
          { key: "patient", label: "Patient", render: (v) => <><Link href={`/patients/${v.patient._id}`} className="font-medium hover:underline">{v.patient.name}</Link><span className="block text-xs text-muted-foreground">{patientMeta(v.patient)}</span></> },
          { key: "phone", label: "Phone", render: (v) => phoneText(v.patient.phone), className: "tabular-nums" },
          { key: "doctor", label: "Doctor", render: (v) => v.doctor.name },
          { key: "fee", label: "Fee", align: "right", render: (v) => (v.feePaise ? <>{money(v.feePaise)}<span className="block text-xs text-muted-foreground">{v.feePaid ? "Paid" : v.isFollowUp ? "Follow-up" : ""}</span></> : "Free") },
          { key: "status", label: "Status", render: (v) => <span className="flex gap-1"><StatusBadge status={v.status} />{v.priority !== "normal" && <StatusBadge status={v.priority} tone={v.priority === "emergency" ? "warning" : "info"} />}</span> },
          { key: "actions", label: "", align: "right", render: (v) => <span className="flex justify-end">{actions(v)}</span> },
        ]}
        card={(v) => (
          <div className="flex items-center gap-3">
            <div className="w-16 shrink-0 text-sm font-semibold tabular-nums">{v.tokenLabel ?? when(v)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{v.patient.name}</p>
              <p className="truncate text-xs text-muted-foreground">{v.doctor.name}{v.tokenLabel && v.slot ? `, ${clock(v.slot)}` : ""}</p>
              <StatusBadge status={v.status} className="mt-1 h-5" />
            </div>
            {actions(v)}
          </div>
        )}
      />
      <Pager {...visits} />
    </>
  );
}
