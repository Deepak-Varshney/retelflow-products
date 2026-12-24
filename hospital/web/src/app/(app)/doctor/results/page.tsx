import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import { apiData } from "@/api/base";
import { ClinicalRefresh } from "@/components/clinical/act";
import { ResultCard } from "@/components/clinical/result-card";
import { byUrgency } from "@/components/clinical/util";
import { EmptyState, PageHeader, Pager } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { requireAccess } from "@/lib/session";
import type { LabOrder } from "@/lib/types";

export const metadata: Metadata = { title: "Results" };

export default async function ResultsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAccess("lab-results");
  const data = await apiData<Paged<LabOrder>>("/lab-orders", { items: [], total: 0, page: 1, limit: 50 }, { unseen: true, limit: 50, page: (await searchParams).page });
  const orders = [...data.items].sort(byUrgency);
  return (
    <>
      <ClinicalRefresh />
      <PageHeader title="Results to see" description="Critical results first. A result stays here until you mark it as seen." />
      {!orders.length && <EmptyState icon={FlaskConical} title="You have seen every result" text="New results for tests you ordered appear here." />}
      <ul className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {orders.map((o) => <li key={o._id}><ResultCard order={o} /></li>)}
      </ul>
      <Pager {...data} />
    </>
  );
}
