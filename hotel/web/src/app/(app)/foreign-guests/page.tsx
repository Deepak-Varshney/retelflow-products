import type { Metadata } from "next";
import { ExternalLink, Globe } from "lucide-react";
import { EmptyState, PageHeader, Pager, Segmented } from "@/components/kit";
import { ForeignCard } from "@/components/mobile/guests/foreign-card";
import { load } from "@/components/mobile/load";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { ForeignReport } from "@/lib/types";

export const metadata: Metadata = { title: "Foreign guests" };

const TABS = ["arrival", "departure", "filed"] as const;
const EMPTY = { arrival: "Every arrival is filed", departure: "Every departure is filed", filed: "Nothing filed yet" };

export default async function ForeignGuestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("identity");
  const params = await searchParams;
  const state = TABS.find((t) => t === params.state) ?? "arrival";
  const reports = await load<Paged<ForeignReport>>("/foreign-reports", { state, page: params.page });
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Foreign guests" description="File each arrival and departure on the government portal within 24 hours. Copy the details from here, then mark them filed.">
        <Button variant="outline" size="lg" nativeButton={false} render={<a href="https://indianfrro.gov.in" target="_blank" rel="noreferrer" />}><ExternalLink />Open the portal</Button>
      </PageHeader>
      <Segmented name="state" options={[{ value: "arrival", label: "Arrivals to file" }, { value: "departure", label: "Departures to file" }, { value: "filed", label: "Filed" }]} className="mb-4" />
      {reports.items.length ? (
        <ul className="grid gap-3">{reports.items.map((r) => <li key={r._id}><ForeignCard report={r} state={state} canUpdate={can(me, "identity", "update")} /></li>)}</ul>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={Globe} title={EMPTY[state]} text={state === "filed" ? undefined : "A foreign guest is added here when they check in."} /></div>
      )}
      <Pager {...reports} />
    </div>
  );
}
