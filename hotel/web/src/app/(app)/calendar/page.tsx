import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarX2, Check, ChevronLeft, ChevronRight, KeyRound, Plus } from "lucide-react";
import { api, apiData } from "@/api/base";
import { LinkButton } from "@/components/desk/one/bits";
import { DayView } from "@/components/desk/one/day-view";
import { TapeChart } from "@/components/desk/one/tape-chart";
import { isDay } from "@/components/desk/one/util";
import { DateFilter, EmptyState, FilterSelect, LiveRefresh, PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Calendar, HotelDay, HotelSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendar" };

const SIZES = [7, 14, 30];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("reservations");
  const params = await searchParams;
  if (params.date && !isDay(params.date)) redirect("/calendar");
  const { businessDate } = await apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false });
  const date = params.date ?? businessDate;
  const days = SIZES.includes(Number(params.days)) ? Number(params.days) : 14;
  // One day before the chosen one, so that day's departures are on the chart.
  const result = await api<Calendar>("/calendar", { query: { from: addDays(date, -1), days } });

  const link = (changes: Params) => {
    const next = new URLSearchParams(Object.entries({ date: params.date, days: params.days, type: params.type, ...changes }).filter((e): e is [string, string] => Boolean(e[1])));
    return next.size ? `/calendar?${next}` : "/calendar";
  };
  const arrow = "press grid size-11 place-items-center rounded-lg border bg-card hover:bg-muted lg:size-9";
  const canBook = can(me, "reservations", "create");
  const weekend = (me.org.settings as Partial<HotelSettings>).weekendDays ?? [5, 6];

  return (
    <>
      <LiveRefresh seconds={60} />
      <PageHeader title="Calendar">
        {canBook && <LinkButton href="/reservations/new" className="hidden md:inline-flex"><Plus />New booking</LinkButton>}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href={link({ date: addDays(date, -7) })} aria-label="One week back" className={arrow}><ChevronLeft className="size-4" /></Link>
        <Link href={link({ date: undefined })} className={cn(arrow, "w-auto px-3 text-sm lg:w-auto")}>Today</Link>
        <Link href={link({ date: addDays(date, 7) })} aria-label="One week forward" className={arrow}><ChevronRight className="size-4" /></Link>
        <DateFilter label="Go to date" fallback={businessDate} />
        {result.success && result.data.groups.length > 1 && <FilterSelect name="type" label="All room types" options={result.data.groups.map((g) => ({ value: g.type._id, label: g.type.name }))} />}
        <div className="hidden gap-1 rounded-lg bg-secondary p-1 md:ml-auto md:inline-flex">
          {SIZES.map((n) => <Link key={n} href={link({ days: n === 14 ? undefined : String(n) })} aria-current={n === days ? "page" : undefined} className={cn("press flex h-8 items-center rounded-md px-3 text-sm text-muted-foreground", n === days && "bg-card font-medium text-foreground shadow-xs")}>{n} days</Link>)}
        </div>
      </div>
      {!result.success || !result.data.groups.some((g) => g.rooms.length) ? (
        <div className="rounded-xl border bg-card">
          <EmptyState icon={CalendarX2} title={result.success ? "No rooms yet" : "The calendar could not load"} text={result.success ? "Add room types and rooms, and they will hang here." : result.message}>
            {result.success && can(me, "rooms", "create") && <LinkButton href="/rooms">Add rooms</LinkButton>}
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="hidden md:block">
            <TapeChart key={`${date}-${days}`} calendar={result.data} weekend={weekend} typeId={params.type ?? ""} canBook={canBook} canMove={can(me, "stays", "update")} />
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-brass bg-brass/25" />Booked</span>
              <span className="flex items-center gap-1.5"><span className="grid h-3.5 w-5 place-items-center rounded-sm border border-occupied bg-occupied/25"><KeyRound className="size-2.5" /></span>In house</span>
              <span className="flex items-center gap-1.5"><span className="grid h-3.5 w-5 place-items-center rounded-sm border bg-secondary"><Check className="size-2.5" /></span>Checked out</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border border-l-4 border-l-primary" />Money due</span>
              {can(me, "stays", "update") && <span className="ml-auto hidden lg:inline">Drag a stay to another room, or its end to change the date. Esc cancels.</span>}
            </div>
          </div>
          <div className="md:hidden"><DayView calendar={result.data} typeId={params.type ?? ""} canBook={canBook} /></div>
        </>
      )}
    </>
  );
}
