import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, CalendarPlus, DoorOpen, Globe, MoonStar } from "lucide-react";
import { apiData } from "@/api/base";
import { LinkButton, Notice } from "@/components/desk/one/bits";
import { KeyRack } from "@/components/desk/one/key-rack";
import { StickyBar } from "@/components/desk/one/parts";
import { ArrivalList, DepartureList, InHouseSearch } from "@/components/desk/one/stay-lists";
import { age, plural } from "@/components/desk/one/util";
import { EmptyState, LiveRefresh, PageHeader, Panel } from "@/components/kit";
import { Reveal } from "@/components/motion";
import { can } from "@/lib/can";
import { shortDate, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type FrontDeskHome, type Room } from "@/lib/types";

export const metadata: Metadata = { title: "Front desk" };

const empty = (): FrontDeskHome => ({ businessDate: todayIST(), auditDue: false, rooms: { total: 0, occupied: 0, ready: 0, dirty: 0, cleaning: 0, blocked: 0 }, arrivals: [], departures: [], inHouse: [], requests: [], foreignPending: 0 });
const more = "inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline";

export default async function FrontDeskPage() {
  const me = await requireAccess("stays", "create");
  const [home, rooms] = await Promise.all([apiData<FrontDeskHome>("/home/front-desk", empty()), can(me, "rooms") ? apiData<Room[]>("/rooms", [], { active: true }) : ([] as Room[])]);
  const canBook = can(me, "reservations", "create");
  const waiting = home.arrivals.filter((s) => s.status === "booked").length;
  const leaving = home.departures.filter((s) => s.status === "in_house").length;

  const actions = (size: string) => (
    <>
      <LinkButton href="/reservations/new?walkin=1" variant="outline" size="lg" className={size}><DoorOpen />Walk-in</LinkButton>
      <LinkButton href="/reservations/new" size="lg" className={size}><CalendarPlus />New booking</LinkButton>
    </>
  );

  return (
    <div>
      <LiveRefresh seconds={30} />
      <PageHeader title={weekdayDate(home.businessDate)} description={`${plural(waiting, "arrival")} to check in, ${plural(leaving, "departure")} to check out`}>
        {canBook && <div className="hidden gap-2 lg:flex">{actions("px-4")}</div>}
      </PageHeader>
      <Reveal className="grid grid-cols-1 gap-4">
        {(home.auditDue || home.foreignPending > 0) && (
          <div data-reveal className="grid min-w-0 gap-2 lg:grid-cols-2">
            {home.auditDue && can(me, "audit") && <Notice icon={MoonStar} href="/night-audit">Night audit for {shortDate(home.businessDate)} has not been run.</Notice>}
            {home.foreignPending > 0 && can(me, "identity") && <Notice icon={Globe} tone="danger" href="/foreign-guests">{plural(home.foreignPending, "foreign guest report")} to file within 24 hours.</Notice>}
          </div>
        )}
        <div data-reveal className="min-w-0">
          {rooms.length ? (
            <KeyRack rooms={rooms} counts={home.rooms} inHouse={home.inHouse} arrivals={home.arrivals} businessDate={home.businessDate} canBook={canBook} canCheckIn={can(me, "stays", "create")} canSeeBoard={can(me, "housekeeping")} />
          ) : (
            <Panel><EmptyState icon={BedDouble} title="No rooms on the rack" text="Rooms appear here once they are added under Rooms." /></Panel>
          )}
        </div>
        <div data-reveal className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel title={`Arrivals (${waiting})`} flush><ArrivalList stays={home.arrivals} canCheckIn={can(me, "stays", "create")} /></Panel>
          <Panel title={`Departures (${leaving})`} flush><DepartureList stays={home.departures} canCheckOut={can(me, "stays", "update")} /></Panel>
          <div className="grid gap-4 md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1">
            <Panel title={`In house (${home.inHouse.length})`} flush><InHouseSearch stays={home.inHouse} /></Panel>
            {can(me, "requests") && (
              <Panel title={`Guest requests (${home.requests.length})`} flush action={<Link href="/requests" className={more}>Open all</Link>}>
                {home.requests.length ? (
                  <ul className="divide-y">
                    {home.requests.slice(0, 6).map((r) => (
                      <li key={r._id}>
                        <Link href="/requests" className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm transition-colors hover:bg-muted">
                          <span className="font-semibold tabular-nums">{r.roomNumber}</span>
                          <span className="min-w-0 flex-1 truncate">{LABELS[r.category]}{r.text && <span className="text-muted-foreground">, {r.text}</span>}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{r.status === "accepted" ? "Accepted" : age(r.createdAt)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-4 pt-1 pb-5 text-sm text-muted-foreground">Nothing is waiting.</p>}
              </Panel>
            )}
          </div>
        </div>
      </Reveal>
      {canBook && <StickyBar className="lg:hidden"><div className="grid grid-cols-2 gap-2">{actions("h-12")}</div></StickyBar>}
    </div>
  );
}
