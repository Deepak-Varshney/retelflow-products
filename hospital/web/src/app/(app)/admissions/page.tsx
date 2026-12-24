import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble } from "lucide-react";
import { apiData } from "@/api/base";
import { EMPTY, load } from "@/components/desk/one/load";
import { patientMeta } from "@/components/desk/one/text";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, Segmented, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { AdmissionRow, Doctor, Ward } from "@/lib/types";

export const metadata: Metadata = { title: "Admissions" };

const TABS = [{ value: "admitted", label: "In the hospital" }, { value: "discharge_ready", label: "Ready to go" }, { value: "discharged", label: "Discharged" }];

export default async function AdmissionsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("admissions");
  const params = await searchParams;
  const status = TABS.some((t) => t.value === params.status) ? params.status : "admitted";
  const [rows, wards, doctors] = await Promise.all([
    load<Paged<AdmissionRow>>("/admissions", { status, ward: params.ward, doctor: params.doctor, q: params.q, from: status === "discharged" ? params.from : undefined, to: status === "discharged" ? params.to : undefined, page: params.page }),
    can(me, "beds") ? apiData<Ward[]>("/wards", []) : [],
    can(me, "doctors") ? apiData<Paged<Doctor>>("/doctors", { ...EMPTY }, { limit: 100 }) : { items: [] as Doctor[] },
  ]);
  const place = (a: AdmissionRow) => `${a.ward.name}, ${a.bed.label}`;
  const days = (a: AdmissionRow) => (a.dayCount === 1 ? "1 day" : `${a.dayCount} days`);
  return (
    <>
      <PageHeader title="Admissions" description="Inpatients by stage. Open a stay for its bill, bed and discharge steps.">
        {can(me, "admissions", "create") && <Button size="lg" nativeButton={false} render={<Link href="/admissions/new" />}><BedDouble />Admit a patient</Button>}
      </PageHeader>
      <Segmented name="status" options={TABS} className="mb-3" />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Name, UHID or IPD number" />
        {wards.length > 0 && <FilterSelect name="ward" label="All wards" options={wards.map((w) => ({ value: w._id, label: w.name }))} />}
        {doctors.items.length > 0 && <FilterSelect name="doctor" label="All doctors" options={doctors.items.map((d) => ({ value: d._id, label: d.name }))} />}
      </div>
      <DataList
        rows={rows.items}
        href={(a) => `/admissions/${a._id}`}
        empty={<EmptyState icon={BedDouble} title={status === "discharge_ready" ? "No one is waiting to go home" : "No admissions here"} text={status === "discharge_ready" ? "A stay moves here when the doctor signs the discharge summary." : "Change the filters to see more."} />}
        columns={[
          { key: "patient", label: "Patient", render: (a) => <>{a.patient.name}<span className="block text-xs font-normal text-muted-foreground">{patientMeta(a.patient)}</span></> },
          { key: "ipd", label: "IPD number", render: (a) => a.ipdNo, className: "tabular-nums" },
          { key: "bed", label: "Ward and bed", render: place },
          { key: "doctor", label: "Doctor", render: (a) => a.doctor.name },
          { key: "in", label: "Admitted", render: (a) => date(a.admittedAt) },
          { key: "out", label: status === "discharged" ? "Left" : "Stay", render: (a) => (a.dischargedAt ? `${date(a.dischargedAt)}, ${days(a)}` : days(a)) },
          { key: "status", label: "", align: "right", render: (a) => <StatusBadge status={a.status} /> },
        ]}
        card={(a) => (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.patient.name}</p>
              <p className="truncate text-xs text-muted-foreground">{place(a)}, {days(a)}</p>
              <p className="truncate text-xs text-muted-foreground">{a.ipdNo}, {a.doctor.name}</p>
            </div>
            <StatusBadge status={a.status} />
          </div>
        )}
      />
      <Pager {...rows} />
    </>
  );
}
