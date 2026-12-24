import type { Metadata } from "next";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { getInstitution, load } from "@/components/desk/one/data";
import { DeleteEvent, EventForm } from "@/components/desk/one/event-form";
import { LinkButton, say } from "@/components/desk/one/fields";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { WEEKDAYS, type CalendarEvent, type EventKind } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendar" };

const LOOK: Record<EventKind, string> = { holiday: "bg-destructive/12 text-destructive", event: "bg-brand-soft text-brand", ptm: "bg-warning/14 text-warning", exam: "bg-info/12 text-info" };
const DOT: Record<EventKind, string> = { holiday: "bg-destructive", event: "bg-brand", ptm: "bg-warning", exam: "bg-info" };
const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("notices");
  const today = todayIST();
  const { month: asked } = await searchParams;
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7);
  const first = new Date(`${month}-01T00:00:00Z`);
  const shift = (n: number) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1)).toISOString().slice(0, 7);
  const last = addDays(`${shift(1)}-01`, -1);
  const start = addDays(`${month}-01`, -((first.getUTCDay() + 6) % 7));
  const days: string[] = [];
  for (let d = start; d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);
  const [events, institution] = await Promise.all([load<CalendarEvent[]>("/calendar", { from: days[0], to: days[days.length - 1] }), getInstitution()]);
  const listed = events.filter((e) => e.from <= last && e.to >= `${month}-01`);
  const create = can(me, "notices", "create");

  return (
    <>
      <PageHeader title={monthName.format(first)} description="Holidays, exams and events. Families see this too.">
        <div className="flex gap-1">
          <LinkButton href={`/calendar?month=${shift(-1)}`} variant="outline" size="icon-lg" aria-label="Previous month"><ChevronLeft /></LinkButton>
          <LinkButton href="/calendar" variant="outline" size="lg">Today</LinkButton>
          <LinkButton href={`/calendar?month=${shift(1)}`} variant="outline" size="icon-lg" aria-label="Next month"><ChevronRight /></LinkButton>
        </div>
        {create && <EventForm day={month === today.slice(0, 7) ? today : `${month}-01`} trigger={<Button size="lg"><Plus />Add</Button>} />}
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="grid grid-cols-7 border-b bg-muted/50 text-xs text-muted-foreground">{WEEKDAYS.map((d) => <span key={d.value} className="px-2 py-2 max-sm:text-center">{d.short}</span>)}</div>
          <div className="grid grid-cols-7">
            {days.map((day, i) => {
              const here = events.filter((e) => e.from <= day && e.to >= day);
              const off = !institution.workingDays.includes((i % 7) + 1) || here.some((e) => e.kind === "holiday");
              return (
                <div key={day} className={cn("min-h-14 min-w-0 border-(color:--rule) p-1 sm:min-h-24 sm:p-1.5 [&:not(:nth-child(7n))]:border-r", i < days.length - 7 && "border-b", off && "bg-muted/40", day.slice(0, 7) !== month && "opacity-45")}>
                  <span className={cn("grid size-7 place-items-center rounded-full text-sm tabular-nums max-sm:mx-auto", day === today && "bg-(--marker) font-semibold text-(--marker-foreground)")}>{Number(day.slice(8))}</span>
                  <span className="mt-1 flex justify-center gap-1 sm:hidden">{here.slice(0, 3).map((e) => <span key={e._id} className={cn("size-1.5 rounded-full", DOT[e.kind])} />)}</span>
                  <span className="mt-1 hidden gap-1 sm:grid">
                    {here.slice(0, 2).map((e) => <span key={e._id} title={e.title} className={cn("truncate rounded px-1.5 py-0.5 text-xs", LOOK[e.kind])}>{e.title}</span>)}
                    {here.length > 2 && <span className="px-1.5 text-xs text-muted-foreground">{here.length - 2} more</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <Panel title="This month" flush>
          {listed.length ? (
            <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
              {listed.map((e) => (
                <li key={e._id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="text-sm font-medium">{e.title}</p><p className="text-xs text-muted-foreground tabular-nums">{shortDate(e.from)}{e.to !== e.from && ` to ${shortDate(e.to)}`}</p></div>
                    <StatusBadge status={e.kind} className="shrink whitespace-normal">{e.kind === "ptm" ? "PTM" : say(e.kind)}</StatusBadge>
                  </div>
                  {e.details && <p className="mt-1 text-sm break-words text-muted-foreground">{e.details}</p>}
                  <div className="mt-2 flex gap-2 empty:hidden">
                    {can(me, "notices", "update") && <EventForm event={e} day={e.from} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
                    {can(me, "notices", "delete") && <DeleteEvent event={e} />}
                  </div>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={CalendarDays} title="Nothing this month" text={create ? "Add holidays early, so attendance is not asked for on those days." : undefined} />}
        </Panel>
      </div>
    </>
  );
}
