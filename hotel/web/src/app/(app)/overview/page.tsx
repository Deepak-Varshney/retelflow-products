import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleCheck, MoonStar } from "lucide-react";
import { apiData } from "@/api/base";
import { Line, LinkButton, Notice } from "@/components/desk/one/bits";
import { plural } from "@/components/desk/one/util";
import { Avatar, ChartBars, EmptyState, LiveRefresh, PageHeader, Panel } from "@/components/kit";
import { CountUp, Reveal } from "@/components/motion";
import { can } from "@/lib/can";
import { dateTime, money, shortDate, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { ManagerHome } from "@/lib/types";

export const metadata: Metadata = { title: "Overview" };

const empty = (): ManagerHome => ({ businessDate: todayIST(), auditDue: false, rooms: { total: 0, occupied: 0, ready: 0, dirty: 0, cleaning: 0, blocked: 0 }, attention: [], today: { arrivals: 0, arrived: 0, departures: 0, departed: 0, collectedPaise: 0 }, week: [], team: [], recent: [] });

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div>
      <Line label={label} value={total ? `${done} of ${total}` : "None today"} />
      <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${total ? Math.min(100, (done / total) * 100) : 0}%` }} /></div>
    </div>
  );
}

export default async function OverviewPage() {
  const me = await requireAccess("reports");
  const home = await apiData<ManagerHome>("/home/manager", empty());
  const { rooms, today } = home;
  const states = [
    { label: "Occupied", n: rooms.occupied, colour: "bg-occupied" },
    { label: "Ready", n: rooms.ready, colour: "bg-ready" },
    { label: "Cleaning", n: rooms.cleaning, colour: "bg-cleaning" },
    { label: "Dirty", n: rooms.dirty, colour: "bg-dirty" },
    { label: "Blocked", n: rooms.blocked, colour: "bg-blocked" },
  ];
  const sum = states.reduce((n, s) => n + s.n, 0) || 1;
  const weekRevenue = home.week.reduce((n, d) => n + d.revenuePaise, 0);

  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title="Overview" description={weekdayDate(home.businessDate)}>
        <LinkButton href="/calendar" variant="outline">Calendar</LinkButton>
        {can(me, "reservations", "create") && <LinkButton href="/reservations/new">New booking</LinkButton>}
      </PageHeader>
      <Reveal className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="grid gap-4">
          {home.auditDue && can(me, "audit") && <div data-reveal><Notice icon={MoonStar} href="/night-audit">Night audit for {shortDate(home.businessDate)} has not been run.</Notice></div>}
          <div data-reveal>
            <Panel title="Needs attention" flush>
              {home.attention.length ? (
                <ul className="divide-y border-t">
                  {home.attention.map((a) => (
                    <li key={a.key}>
                      <Link href={a.href} className="flex min-h-13 items-center gap-3.5 px-4 py-2 text-sm transition-colors hover:bg-muted lg:px-5">
                        <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-brand-soft px-2 font-semibold text-brand tabular-nums">{a.count}</span>
                        <span className="min-w-0 flex-1">{a.text}</span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={CircleCheck} title="All clear" text="Nothing needs you right now." />}
            </Panel>
          </div>
          <div data-reveal>
            <Panel title="Rooms sold, by day" action={<span className="text-sm text-muted-foreground">Room revenue <span className="font-semibold text-foreground tabular-nums">{money(weekRevenue)}</span></span>}>
              {home.week.length ? (
                <ChartBars stacked data={home.week.map((d) => ({ label: shortDate(d.date), sold: d.sold, free: Math.max(0, d.available - d.sold) }))} series={[{ key: "sold", label: "Sold", color: "var(--occupied)" }, { key: "free", label: "Free", color: "var(--border)" }]} />
              ) : <p className="py-10 text-center text-sm text-muted-foreground">The chart starts after the first night.</p>}
            </Panel>
          </div>
        </div>
        <div className="grid gap-4">
          <div data-reveal>
            <Panel title="Today">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-display text-3xl font-semibold tabular-nums"><CountUp value={rooms.occupied} /><span className="text-lg font-normal text-muted-foreground"> of {rooms.total} rooms occupied</span></p>
              </div>
              <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full bg-secondary">{states.map((s) => s.n > 0 && <span key={s.label} className={s.colour} style={{ width: `${(s.n / sum) * 100}%` }} />)}</div>
              <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{states.map((s) => <li key={s.label} className="flex items-center gap-1.5"><span className={`size-2 rounded-full ${s.colour}`} />{s.label}<span className="font-semibold text-foreground tabular-nums">{s.n}</span></li>)}</ul>
              <div className="mt-4 grid gap-3 border-t pt-3">
                <Progress label="Arrivals checked in" done={today.arrived} total={today.arrivals} />
                <Progress label="Departures checked out" done={today.departed} total={today.departures} />
                <Line label="Collected today" value={<CountUp value={today.collectedPaise} format="money" />} strong />
              </div>
            </Panel>
          </div>
          <div data-reveal>
            <Panel title="Team">
              {home.team.length ? (
                <ul className="grid gap-3">{home.team.map((t) => <li key={`${t.name}${t.roleName}`} className="flex items-center gap-3 text-sm"><Avatar name={t.name} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{t.name}</span><span className="text-xs text-muted-foreground">{t.roleName}</span></span><span className="shrink-0 text-xs text-muted-foreground">{t.text}</span></li>)}</ul>
              ) : <p className="text-sm text-muted-foreground">No work has been recorded yet today.</p>}
            </Panel>
          </div>
          <div data-reveal>
            <Panel title="Recent activity" action={can(me, "activity") && <Link href="/activity" className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline lg:min-h-0">Open all</Link>}>
              {home.recent.length ? (
                <ol className="grid gap-3 text-sm">{home.recent.map((r, i) => <li key={i}><p>{r.text}</p><p className="text-xs text-muted-foreground">{[r.by, dateTime(r.at)].filter(Boolean).join(", ")}</p></li>)}</ol>
              ) : <p className="text-sm text-muted-foreground">{plural(0, "change")} so far.</p>}
            </Panel>
          </div>
        </div>
      </Reveal>
    </>
  );
}
