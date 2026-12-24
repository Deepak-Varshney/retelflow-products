import type { Metadata } from "next";
import { ChartNoAxesColumn } from "lucide-react";
import { Admissions, Attendance, Collection, Dues, Records, Results } from "@/components/desk/two/reports";
import { EmptyState, PageHeader, Panel, Segmented } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("reports");
  const params = await searchParams;
  const tabs = [
    can(me, "attendance") && { value: "attendance", label: "Attendance" },
    can(me, "payments") && { value: "collection", label: "Collection" },
    can(me, "payments") && { value: "dues", label: "Dues" },
    can(me, "exams") && { value: "results", label: "Results" },
    can(me, "enquiries") && { value: "admissions", label: "Admissions" },
    can(me, "students", "update") && { value: "records", label: "Records" },
  ].filter((tab) => tab !== false);
  const tab = tabs.find((t) => t.value === params.tab)?.value ?? tabs[0]?.value;
  return (
    <>
      <PageHeader title="Reports" />
      {!tab && <Panel><EmptyState icon={ChartNoAxesColumn} title="No reports for your role" text="Ask the administrator to allow the records you need." /></Panel>}
      {tabs.length > 0 && <Segmented name="tab" options={tabs} className="mb-4" />}
      {tab === "attendance" && <Attendance params={params} />}
      {tab === "collection" && <Collection params={params} />}
      {tab === "dues" && <Dues />}
      {tab === "results" && <Results params={params} />}
      {tab === "admissions" && <Admissions params={params} />}
      {tab === "records" && <Records />}
    </>
  );
}
