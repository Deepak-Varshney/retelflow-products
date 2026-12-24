import type { Metadata } from "next";
import { Search } from "lucide-react";
import { api } from "@/api/base";
import { PatientFinder } from "@/components/clinical/patient-finder";
import { EmptyState, PageHeader, Pager, SearchInput } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { PatientRow } from "@/lib/types";

export const metadata: Metadata = { title: "Charts" };

export default async function ChartSearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("clinical");
  const { q, page } = await searchParams;
  const short = Boolean(q && q.length < 3);
  const found = short ? null : await api<Paged<PatientRow>>("/patients", { query: { q, page } });
  return (
    <>
      <PageHeader title="Charts" description="Search every patient, or open one of yours below." />
      <SearchInput name="q" placeholder="Name, phone or UHID" className="mb-4 sm:w-full sm:max-w-lg [&_input]:h-12" />
      {short && <EmptyState icon={Search} title="Type at least 3 characters" />}
      {found && !found.success && <EmptyState icon={Search} title="Search did not work" text={found.message} />}
      {found?.success && !found.data.items.length && <EmptyState icon={Search} title={q ? "No patient matches" : "No patients to show yet"} text={q ? "Check the spelling, or search by phone or UHID." : "Patients you treat appear here. Search to find anyone else."} />}
      {found?.success && found.data.items.length > 0 && <><PatientFinder rows={found.data.items} /><Pager {...found.data} /></>}
    </>
  );
}
