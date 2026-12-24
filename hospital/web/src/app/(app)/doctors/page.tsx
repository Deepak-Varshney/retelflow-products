import type { Metadata } from "next";
import { Plus, Stethoscope } from "lucide-react";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { DoctorForm } from "@/components/desk/two/doctor-form";
import { todayHours } from "@/components/desk/two/hours";
import { load } from "@/components/desk/two/load";
import { loadLogins } from "@/components/desk/two/logins";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Doctor } from "@/lib/types";

export const metadata: Metadata = { title: "Doctors" };

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("doctors");
  const params = await searchParams;
  const create = can(me, "doctors", "create");
  const [doctors, logins] = await Promise.all([load<Paged<Doctor>>("/doctors", { q: params.q, active: params.active, page: params.page }), create ? loadLogins(me) : null]);
  const today = todayIST();
  const off = (d: Doctor) => !d.active && <StatusBadge status="inactive">Not seeing patients</StatusBadge>;
  const login = (d: Doctor) => d.user?.name ?? <span className="text-warning">No login</span>;
  return (
    <>
      <PageHeader title="Doctors" description="Hours, fees and leave. Slots and tokens follow what is set here.">
        {create && <DoctorForm logins={logins} trigger={<Button size="lg"><Plus />Add doctor</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Name, department or token letters" />
        <FilterSelect name="active" label="All doctors" options={[{ value: "true", label: "Seeing patients" }, { value: "false", label: "Not seeing patients" }]} />
      </div>
      <DataList
        rows={doctors.items}
        href={(d) => `/doctors/${d._id}`}
        empty={<EmptyState icon={Stethoscope} title="No doctors found" text="Add a doctor to start giving tokens." />}
        columns={[
          { key: "name", label: "Doctor", render: (d) => <>{d.name}<span className="block text-xs font-normal text-muted-foreground">{d.qualification}</span></> },
          { key: "dept", label: "Department", render: (d) => <span className="flex flex-wrap items-center gap-2">{d.department}{off(d)}</span> },
          { key: "token", label: "Token, room", render: (d) => <>{d.tokenCode}<span className="block text-xs text-muted-foreground">{d.room || "No room"}</span></> },
          { key: "today", label: "Today", render: (d) => todayHours(d, today) },
          { key: "login", label: "Login", render: login },
          { key: "fee", label: "OPD fee", align: "right", render: (d) => <span className="font-medium">{money(d.opdFeePaise)}</span> },
          { key: "follow", label: "Follow-up", align: "right", render: (d) => <>{money(d.followUpFeePaise)}<span className="block text-xs text-muted-foreground">within {d.followUpDays} days</span></> },
        ]}
        card={(d) => <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium">{d.name}</p><p className="text-xs text-muted-foreground">{[d.department, d.tokenCode, d.room].filter(Boolean).join(", ")}</p><p className="mt-1 text-sm">{todayHours(d, today)}</p>{off(d)}</div><span className="shrink-0 font-medium tabular-nums">{money(d.opdFeePaise)}</span></div>}
      />
      <Pager {...doctors} />
    </>
  );
}
