import type { Metadata } from "next";
import { apiData } from "@/api/base";
import { DuesTable } from "@/components/desk/two/dues-table";
import { loadSetup, sectionOptions } from "@/components/desk/two/filters";
import { FilterSelect, PageHeader, Pager, SearchInput, Segmented } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { DueRow } from "@/lib/types";

export const metadata: Metadata = { title: "Dues" };

export default async function DuesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("payments");
  const { q, section, overdue, page } = await searchParams;
  const [dues, setup] = await Promise.all([
    apiData<Paged<DueRow>>("/fees/dues", { items: [], total: 0, page: 1, limit: 50 }, { q, section, overdue, page, limit: 50 }),
    loadSetup(),
  ]);
  return (
    <>
      <PageHeader title="Dues" description={`${dues.total.toLocaleString("en-IN")} ${dues.total === 1 ? "student owes" : "students owe"} fees. Highest balance first. A family gets at most one reminder a day.`} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented name="overdue" options={[{ value: "0", label: "All dues" }, { value: "1", label: "Overdue" }]} />
        <SearchInput name="q" placeholder="Search student" />
        <FilterSelect name="section" label="All classes" options={sectionOptions(setup)} />
      </div>
      <DuesTable key={page ?? "1"} rows={dues.items} today={todayIST()} canRemind={can(me, "payments", "create")} canCollect={can(me, "payments", "create")} />
      <Pager {...dues} />
    </>
  );
}
