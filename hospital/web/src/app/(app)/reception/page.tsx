import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { apiData } from "@/api/base";
import { doctorOptions } from "@/components/desk/one/doctor-choice";
import { FollowUps } from "@/components/desk/one/follow-ups";
import { EMPTY, load } from "@/components/desk/one/load";
import { QueueBoardView } from "@/components/desk/one/queue-board";
import { WalkInDesk } from "@/components/desk/one/walk-in-desk";
import { LiveRefresh, PageHeader, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { BedStatus, Doctor, ReceptionHome } from "@/lib/types";

export const metadata: Metadata = { title: "Reception" };

const BEDS: { status: BedStatus; label: string }[] = [
  { status: "free", label: "Free" },
  { status: "cleaning", label: "Cleaning" },
  { status: "occupied", label: "Occupied" },
  { status: "blocked", label: "Blocked" },
];

export default async function ReceptionPage() {
  const me = await requireAccess("appointments", "create");
  const today = todayIST();
  const [home, doctors, jar] = await Promise.all([load<ReceptionHome>("/home/reception"), apiData<Paged<Doctor>>("/doctors", { ...EMPTY }, { active: true, limit: 100 }), cookies()]);
  const bill = can(me, "bills", "create");

  return (
    <>
      <LiveRefresh seconds={15} />
      <PageHeader title="Reception" description={weekdayDate(today)}>
        <Button variant="outline" size="lg" nativeButton={false} render={<Link href="/appointments" />}><CalendarDays />Appointments</Button>
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <Panel title="Walk-in">
          <WalkInDesk doctors={doctorOptions(doctors.items, today, home.board)} today={today} printTokens={jar.get("print-tokens")?.value !== "no"} canBill={bill} />
        </Panel>
        <section aria-label="Queues" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <QueueBoardView queues={home.board.doctors} today={today} can={{ update: can(me, "appointments", "update"), bill }} />
        </section>
        <div className="grid min-w-0 gap-4 lg:col-start-1">
          {can(me, "beds") && (
            <Panel title="Beds" action={<Link href="/beds" className="inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline lg:min-h-0">Open board</Link>}>
              <dl className="grid grid-cols-4 gap-2 text-center">
                {BEDS.map((b) => (
                  <div key={b.status} className="flex flex-col-reverse">
                    <dt className="text-xs text-muted-foreground">{b.label}</dt>
                    <dd className="font-display text-xl font-semibold tabular-nums">{home.beds[b.status] ?? 0}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          )}
          {home.readyToDischarge.length > 0 && (
            <Panel title="Ready to discharge" flush>
              <ul className="divide-y">
                {home.readyToDischarge.map((a) => (
                  <li key={a._id}>
                    <Link href={`/admissions/${a._id}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-muted lg:px-5">
                      <span className="min-w-0 truncate font-medium">{a.patient.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{a.ward.name}, {a.bed.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Follow-ups due" flush={home.followUps.length > 0}>
            {home.followUps.length ? <FollowUps items={home.followUps} /> : <p className="text-sm text-muted-foreground">No follow-ups are due. Dates set by doctors appear here.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
