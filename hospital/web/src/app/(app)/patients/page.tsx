import type { Metadata } from "next";
import Link from "next/link";
import { UserPlus, UserRound } from "lucide-react";
import { load } from "@/components/desk/one/load";
import { patientMeta, phoneText } from "@/components/desk/one/text";
import { DataList, EmptyState, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { PatientRow } from "@/lib/types";

export const metadata: Metadata = { title: "Patients" };

export default async function PatientsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("patients");
  const params = await searchParams;
  const patients = await load<Paged<PatientRow>>("/patients", { q: params.q, page: params.page });
  const desk = can(me, "appointments", "create") || can(me, "bills");
  const add = can(me, "patients", "create") && <Button size="lg" nativeButton={false} render={<Link href="/patients/new" />}><UserPlus />Register patient</Button>;
  // Doctors and nurses open the chart instead, which asks for a reason when it has to.
  const href = desk ? (p: PatientRow) => `/patients/${p._id}` : can(me, "clinical") ? (p: PatientRow) => `/chart/${p._id}` : undefined;

  return (
    <>
      <PageHeader title="Patients" description="Everyone registered at this hospital.">{add}</PageHeader>
      <SearchInput name="q" placeholder="Phone, name or UHID" className="mb-4 sm:w-80" />
      <DataList
        rows={patients.items}
        href={href}
        empty={<EmptyState icon={UserRound} title={params.q ? "No patient matches" : "No patients yet"} text={params.q ? "Check the spelling, or search by phone number." : "Patients you register will be listed here."}>{add}</EmptyState>}
        columns={[
          { key: "name", label: "Patient", render: (p) => p.name },
          { key: "uhid", label: "UHID", render: (p) => p.uhid, className: "tabular-nums" },
          { key: "age", label: "Age and sex", render: (p) => patientMeta({ ...p, uhid: "" }) },
          { key: "phone", label: "Phone", render: (p) => phoneText(p.phone), className: "tabular-nums" },
          { key: "city", label: "City", render: (p) => p.city || "-" },
          { key: "last", label: "Last visit", render: (p) => date(p.lastVisitOn) },
          { key: "state", label: "", align: "right", render: (p) => p.admitted && <StatusBadge status="admitted" /> },
        ]}
        card={(p) => (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{p.name}</p>
              <p className="truncate text-xs text-muted-foreground">{patientMeta(p)}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{phoneText(p.phone)}</p>
            </div>
            {p.admitted && <StatusBadge status="admitted" />}
          </div>
        )}
      />
      <Pager {...patients} />
    </>
  );
}
