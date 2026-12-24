import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleCheck } from "lucide-react";
import { ChartArea, ChartBars, EmptyState, LiveRefresh, PageHeader, Panel, Stat } from "@/components/kit";
import { CountUp, Reveal } from "@/components/motion";
import { ChartFigures, FigureTable } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { BED_LOOK } from "@/components/desk/two/ward-text";
import { money, shortDate, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { BED_STATUSES, type AdminHome } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Hospital today" };

const BED_BAR = { occupied: "bg-primary", cleaning: "bg-warning", free: "bg-success", blocked: "bg-muted-foreground" } as const;

export default async function AdminPage() {
  await requireAccess("reports");
  const home = await load<AdminHome>("/home/admin");
  const { today, beds } = home;
  const attention = home.attention.filter((a) => a.count > 0);
  const bedTotal = BED_STATUSES.reduce((sum, s) => sum + beds[s], 0);
  return (
    <>
      <LiveRefresh seconds={30} />
      <PageHeader title="Hospital today" description={weekdayDate(todayIST())} />
      <Reveal className="grid gap-4">
        <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <section data-reveal className="overflow-hidden rounded-xl border bg-card">
            <h2 className="px-4 pt-4 pb-2 text-[0.95rem] font-semibold lg:px-5">Needs you today</h2>
            {!attention.length ? <EmptyState icon={CircleCheck} title="Nothing is waiting for you" text="Dues, stock, results and beds are all in order." /> : (
              <ul className="divide-y">
                {attention.map((a) => (
                  <li key={a.label}>
                    <Link href={a.href} className="flex min-h-14 items-center gap-4 px-4 py-2 transition-colors hover:bg-muted active:bg-muted lg:px-5">
                      <span className="min-w-10 font-display text-2xl font-semibold text-warning">{a.count.toLocaleString("en-IN")}</span>
                      <span className="flex-1 text-sm">{a.label}</span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="grid gap-3">
            <div data-reveal className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat className="col-span-2 sm:col-span-1" label="Collected today" value={<CountUp value={today.netCollectedPaise} format="money" />} hint="After refunds" />
              <Stat label="Still due" value={<CountUp value={today.duePaise} format="money" />} tone={today.duePaise > 0 ? "warning" : "default"} hint="On open bills" />
              <Stat label="OPD visits" value={<CountUp value={today.opd} />} />
              <Stat label="Admitted" value={<CountUp value={today.admitted} />} hint="Today" />
              <Stat label="Discharged" value={<CountUp value={today.discharged} />} hint="Today" />
              <Stat label="Free beds" value={<CountUp value={beds.free} />} tone={beds.free ? "success" : "warning"} hint={`of ${bedTotal}`} />
            </div>
            <section data-reveal className="rounded-xl border bg-card p-4">
              <div className="flex items-center justify-between gap-3 text-sm"><h2 className="text-[0.95rem] font-semibold">Beds</h2><Link href="/beds" className="inline-flex min-h-11 items-center text-brand hover:underline lg:min-h-0">Bed board</Link></div>
              <div aria-hidden className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full">
                {(["occupied", "cleaning", "free", "blocked"] as const).filter((s) => beds[s] > 0).map((s) => <span key={s} className={BED_BAR[s]} style={{ flexGrow: beds[s] }} />)}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {(["occupied", "cleaning", "free", "blocked"] as const).map((s) => <li key={s} className="flex items-center gap-2"><span aria-hidden className={cn("size-2.5 rounded-sm", BED_BAR[s])} />{BED_LOOK[s].text}<span className="font-semibold tabular-nums">{beds[s]}</span></li>)}
              </ul>
            </section>
          </div>
        </div>

        <div data-reveal>
          <Panel title="Doctors today" flush>
            <FigureTable
              head={["Doctor", "Waiting", "Seen", "Average wait"]}
              empty="No doctor has patients today."
              rows={home.doctorsToday.map((d) => [d.doctor.name, <span key="w" className={cn(d.waiting > 0 && "font-semibold")}>{d.waiting}</span>, d.done, d.averageWaitMinutes === null ? "-" : `${Math.round(d.averageWaitMinutes)} min`])}
            />
          </Panel>
        </div>

        <div data-reveal className="grid gap-4 xl:grid-cols-2">
          <Panel title="Collected each day">
            <ChartArea data={home.collectionTrend.map((d) => ({ label: shortDate(d.date), net: d.netPaise }))} series={[{ key: "net", label: "Collected" }]} format="money" />
            <ChartFigures head={["Day", "Collected"]} rows={home.collectionTrend.map((d) => [shortDate(d.date), money(d.netPaise)])} />
          </Panel>
          <Panel title="OPD visits each day">
            <ChartBars data={home.opdTrend.map((d) => ({ label: shortDate(d.date), visits: d.visits }))} series={[{ key: "visits", label: "Visits" }]} />
            <ChartFigures head={["Day", "Visits"]} rows={home.opdTrend.map((d) => [shortDate(d.date), d.visits])} />
          </Panel>
        </div>
      </Reveal>
    </>
  );
}
