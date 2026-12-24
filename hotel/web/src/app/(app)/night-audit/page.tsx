import type { Metadata } from "next";
import { MoonStar } from "lucide-react";
import { api, apiData } from "@/api/base";
import { percent } from "@/components/desk/two/helpers";
import { NightAuditRun } from "@/components/desk/two/night-audit-run";
import { DataList, EmptyState, PageHeader, Pager, StatusBadge } from "@/components/kit";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, money, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { NightAudit, NightAuditPreview } from "@/lib/types";

export const metadata: Metadata = { title: "Night audit" };

export default async function NightAuditPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("audit");
  const { page } = await searchParams;
  const [preview, history] = await Promise.all([api<NightAuditPreview>("/night-audit"), apiData<Paged<NightAudit>>("/night-audit/history", { items: [], total: 0, page: 1, limit: 25 }, { page })]);
  if (!preview.success) throw new Error(preview.message);
  const who = (a: NightAudit) => (a.auto ? "Automatic" : (a.by?.name ?? "-"));
  return (
    <>
      <PageHeader title="Night audit" description={`Closes ${weekdayDate(preview.data.businessDate)}, adds the room nights and starts ${weekdayDate(preview.data.nextDate)}.`} />
      <NightAuditRun key={preview.data.businessDate} preview={preview.data} canRun={can(me, "audit", "create")} />
      <h2 className="mt-8 mb-3 text-lg font-semibold">Closed days</h2>
      <DataList
        rows={history.items}
        empty={<EmptyState icon={MoonStar} title="No closed days yet" text="The first one shows here after tonight's audit." />}
        columns={[
          { key: "day", label: "Day", render: (a) => <span className="font-medium">{date(a.businessDate)}</span> },
          { key: "by", label: "Closed by", render: (a) => a.status === "running" ? <StatusBadge status="running" tone="info" /> : <>{who(a)}<span className="block text-xs text-muted-foreground">{dateTime(a.finishedAt)}</span></> },
          { key: "sold", label: "Rooms sold", align: "right", render: (a) => (a.snapshot ? `${a.snapshot.sold} (${percent(a.snapshot.occupancyBps)})` : "-") },
          { key: "posted", label: "Nights added", align: "right", render: (a) => a.posted },
          { key: "noShows", label: "No-shows", align: "right", render: (a) => a.noShows },
          { key: "revenue", label: "Room income", align: "right", render: (a) => (a.snapshot ? money(a.snapshot.roomRevenuePaise) : "-") },
          { key: "collected", label: "Collected", align: "right", render: (a) => (a.snapshot ? money(a.snapshot.collectedPaise) : "-") },
        ]}
        card={(a) => (
          <div className="flex justify-between gap-3 text-sm">
            <div><p className="font-medium">{date(a.businessDate)}</p><p className="text-xs text-muted-foreground">{who(a)}, {dateTime(a.finishedAt)}</p></div>
            {a.snapshot && <div className="text-right"><p className="font-semibold tabular-nums">{money(a.snapshot.roomRevenuePaise)}</p><p className="text-xs text-muted-foreground">{a.snapshot.sold} sold, {percent(a.snapshot.occupancyBps)}</p></div>}
          </div>
        )}
      />
      <Pager {...history} />
    </>
  );
}
