import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronRight, CircleCheck } from "lucide-react";
import { LiveRefresh, Panel } from "@/components/kit";
import { load } from "@/components/mobile/load";
import { KeyRack, NextNights } from "@/components/mobile/owner/key-rack";
import { TrendChart } from "@/components/mobile/owner/trend-chart";
import { CountUp, Reveal } from "@/components/motion";
import { money, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type OwnerHome } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Today" };

const METHOD_COLOURS: Record<string, string> = { cash: "bg-chart-3", upi: "bg-chart-1", card: "bg-chart-4", bank: "bg-chart-2", cheque: "bg-chart-5", credit: "bg-muted-foreground/50" };

function MonthBars({ now, before }: { now: number; before: number }) {
  const most = Math.max(now, before, 1);
  const change = before > 0 ? Math.round(((now - before) / before) * 100) : null;
  const up = (change ?? 0) >= 0;
  return (
    <Panel
      title="This month"
      action={change !== null && <span className={cn("flex items-center gap-1 text-sm font-medium tabular-nums", up ? "text-success" : "text-destructive")}>{up ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}{Math.abs(change)}% {up ? "up" : "down"}</span>}
    >
      <dl className="grid gap-3.5">
        {[{ label: "So far", value: now, bar: "bg-primary" }, { label: "Same days last month", value: before, bar: "bg-brass" }].map((row) => (
          <div key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm"><dt className="text-muted-foreground">{row.label}</dt><dd className="font-semibold tabular-nums">{money(row.value)}</dd></div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", row.bar)} style={{ width: `${(Math.max(row.value, 0) / most) * 100}%` }} /></div>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export default async function OwnerPage() {
  const me = await requireAccess("reports");
  const home = await load<OwnerHome>("/home/owner");
  const collected = home.collected.filter((c) => c.amountPaise > 0).sort((a, b) => b.amountPaise - a.amountPaise);
  const collectedSum = collected.reduce((sum, c) => sum + c.amountPaise, 0) || 1;

  return (
    <Reveal className="grid gap-4 lg:grid-cols-12">
      <LiveRefresh seconds={60} />

      <section className="overflow-hidden rounded-2xl border bg-card lg:col-span-7">
        <div className="p-4 sm:p-5">
          <p className="text-sm text-muted-foreground">{weekdayDate(home.businessDate)}, {me.org.name}</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h1 className="text-[1.7rem] leading-[1.1] font-semibold sm:text-4xl">{home.sold} of {home.available} rooms sold</h1>
            <p className="text-2xl font-semibold sm:text-3xl"><CountUp value={home.occupancyBps / 100} format="percent" /><span className="sr-only"> occupancy</span></p>
          </div>
          <KeyRack sold={home.sold} available={home.available} className="mt-4" />
        </div>
        <dl className="grid grid-cols-3 divide-x border-t bg-muted/60">
          {[["Room income", home.todayRevenuePaise], ["Average rate", home.adrPaise], ["Per available room", home.revparPaise]].map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-col justify-between gap-1 px-3 py-3 sm:px-5">
              <dt className="text-xs leading-tight text-muted-foreground">{label}</dt>
              <dd className="text-[1.05rem] font-semibold tabular-nums sm:text-xl">{money(Math.round(Number(value) / 100) * 100)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Panel title="Things to watch" className="lg:col-span-5" flush={home.watch.length > 0}>
        {home.watch.length ? (
          <ul className="divide-y border-t">
            {home.watch.map((w) => (
              <li key={w.key}>
                <Link href={w.href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 active:bg-muted lg:px-5">
                  <span className="size-2 shrink-0 rounded-full bg-warning" />
                  <span className="min-w-0 flex-1 text-sm">{w.text}</span>
                  {w.amountPaise !== null && <span className="text-sm font-semibold tabular-nums">{money(w.amountPaise)}</span>}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><CircleCheck className="size-5 shrink-0 text-success" />Nothing needs you right now. The hotel is running well.</p>
        )}
      </Panel>

      <Panel title="Money in today" className="lg:col-span-4">
        <p className="text-3xl leading-none font-semibold"><CountUp value={home.collectedPaise} format="money" /></p>
        {collected.length > 0 ? (
          <>
            <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {collected.map((c) => <span key={c.method} className={METHOD_COLOURS[c.method]} style={{ width: `${(c.amountPaise / collectedSum) * 100}%` }} />)}
            </div>
            <ul className="mt-3 grid gap-2 text-sm">
              {collected.map((c) => (
                <li key={c.method} className="flex items-center gap-2"><span className={cn("size-2.5 rounded-sm", METHOD_COLOURS[c.method])} />{LABELS[c.method]}<span className="ml-auto font-medium tabular-nums">{money(c.amountPaise)}</span></li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No payment recorded yet today.</p>
        )}
        <Link href="/reports?tab=receivables" className="press -mx-1 mt-4 flex min-h-11 items-center justify-between gap-3 rounded-lg bg-brass-soft px-3 text-sm">
          <span>Still to collect</span><span className="font-semibold tabular-nums">{money(home.outstandingPaise)}</span>
        </Link>
      </Panel>

      <div className="lg:col-span-4"><MonthBars now={home.monthRevenuePaise} before={home.lastMonthSameDaysPaise} /></div>
      <Panel title="Next 7 nights" className="lg:col-span-4"><NextNights nights={home.next7} /></Panel>
      <div className="min-w-0 lg:col-span-12"><TrendChart trend={home.trend} /></div>
    </Reveal>
  );
}
