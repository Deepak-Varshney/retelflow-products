import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheckBig, Plus, UserRound } from "lucide-react";
import { apiData } from "@/api/base";
import { EmptyState, LiveRefresh, PageHeader, Pager, SearchInput, Segmented, StatusBadge } from "@/components/kit";
import { Age, RoomPlate } from "@/components/mobile/bits";
import { TICKET_ICONS } from "@/components/mobile/helpers";
import { load } from "@/components/mobile/load";
import { ReportProblem } from "@/components/mobile/report-problem";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import { LABELS, type HkMine, type Room, type Ticket } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Repairs" };

const WEIGHT = { urgent: 0, normal: 1, low: 2 };

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("maintenance");
  const params = await searchParams;
  const seesAll = can(me, "rooms");
  const query = { search: params.search, mine: params.mine === "1" ? true : undefined };
  const done = params.status === "repaired" || params.status === "closed";
  const [lists, rooms] = await Promise.all([
    done
      ? load<Paged<Ticket>>("/maintenance", { ...query, status: params.status, page: params.page }).then((p) => [p])
      : Promise.all(["open", "in_progress", "waiting"].map((status) => load<Paged<Ticket>>("/maintenance", { ...query, status, limit: 100 }))),
    !can(me, "maintenance", "create") ? [] : seesAll ? apiData<Room[]>("/rooms", [], { active: true }) : can(me, "housekeeping") ? apiData<HkMine | null>("/housekeeping/mine", null).then((m) => m?.rooms ?? []) : [],
  ]);
  const tickets = done ? lists[0].items : lists.flatMap((p) => p.items).sort((a, b) => WEIGHT[a.priority] - WEIGHT[b.priority] || a.createdAt.localeCompare(b.createdAt));
  const urgent = done ? 0 : tickets.filter((t) => t.priority === "urgent").length;

  return (
    <>
      <LiveRefresh seconds={45} />
      <PageHeader title="Repairs" description={urgent ? `${urgent} urgent, ${tickets.length} to do` : undefined}>
        {can(me, "maintenance", "create") && <ReportProblem rooms={rooms.map((r) => ({ _id: r._id, number: r.number }))} trigger={<Button size="lg"><Plus />Report a problem</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <Segmented name="status" options={[{ value: "todo", label: "To do" }, { value: "repaired", label: "Repaired" }, { value: "closed", label: "Closed" }]} className="max-w-full" />
        {seesAll && <Segmented name="mine" options={[{ value: "0", label: "All" }, { value: "1", label: "Mine" }]} />}
        <SearchInput placeholder="Search room or problem" />
      </div>
      {tickets.length ? (
        <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((t) => {
            const Icon = TICKET_ICONS[t.category];
            const hot = t.priority === "urgent" && !done;
            return (
              <li key={t._id}>
                <Link href={`/maintenance/${t._id}`} className={cn("press flex h-full gap-3 rounded-xl border bg-card p-3.5", hot && "border-destructive/50 bg-destructive/6")}>
                  <span className={cn("grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground", hot && "bg-destructive/12 text-destructive")}><Icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2"><span className="line-clamp-2 leading-snug font-medium">{t.title}</span>{t.room ? <RoomPlate>{t.room.number}</RoomPlate> : <span className="shrink-0 text-sm text-muted-foreground">{t.area}</span>}</span>
                    <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
                      {hot && <StatusBadge status="urgent">Urgent</StatusBadge>}
                      <StatusBadge status={t.status}>{LABELS[t.status]}</StatusBadge>
                      <span className="flex items-center gap-1"><UserRound className="size-3.5" />{t.assignee?.name.split(" ")[0] ?? "Nobody"}</span>
                      <Age at={t.repairedAt ?? t.createdAt} />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-xl border bg-card"><EmptyState icon={CircleCheckBig} title={params.search ? "Nothing matches" : done ? "Nothing here yet" : "Everything is working"} text={params.search ? "Try a room number or another word." : done ? undefined : "New problems from staff and guests will show here."} /></div>
      )}
      {done && <Pager {...lists[0]} />}
    </>
  );
}
