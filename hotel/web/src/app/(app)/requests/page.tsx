import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { LiveRefresh, PageHeader, Pager, Segmented } from "@/components/kit";
import { load } from "@/components/mobile/load";
import { LogRequest } from "@/components/mobile/log-request";
import { RequestList } from "@/components/mobile/request-list";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import { type GuestRequest } from "@/lib/types";

export const metadata: Metadata = { title: "Requests" };

const ask = (query: Record<string, string | number | undefined>) => load<Paged<GuestRequest>>("/requests", query);

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("requests");
  const params = await searchParams;
  const done = params.status === "done";
  const lists = await (done ? ask({ status: "done", page: params.page }).then((p) => [p]) : Promise.all([ask({ status: "open", limit: 100 }), ask({ status: "accepted", limit: 100 })]));
  const items = done ? lists[0].items : lists.flatMap((p) => [...p.items].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));

  return (
    <div className="mx-auto max-w-5xl">
      <LiveRefresh seconds={20} />
      <PageHeader title="Guest requests">
        {can(me, "requests", "create") && can(me, "stays") && <LogRequest trigger={<Button size="lg"><Plus />Log a request</Button>} />}
      </PageHeader>
      <Segmented name="status" options={[{ value: "open", label: "To do" }, { value: "done", label: "Done" }]} className="mb-4" />
      <RequestList items={items} done={done} canUpdate={can(me, "requests", "update")} canCancel={can(me, "requests", "delete")} />
      {done && <Pager {...lists[0]} />}
    </div>
  );
}
