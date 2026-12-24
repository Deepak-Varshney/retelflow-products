import type { Metadata } from "next";
import Link from "next/link";
import { api, apiData } from "@/api/base";
import { CsvButton } from "@/components/desk/two/csv-button";
import { DataBars } from "@/components/desk/two/data-bars";
import { ClearCredit } from "@/components/desk/two/folio-forms";
import { daysBetween, isDay, percent } from "@/components/desk/two/helpers";
import { Figure, Figures, ReportTable } from "@/components/desk/two/report-parts";
import { ChartArea, ChartBars, DateFilter, Letterhead, PageHeader, Panel, PrintButton, Segmented, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, date, money, shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type CollectionsReport, type HotelDay, type OccupancyReport, type ReceivablesReport, type TaxReport } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

const TABS = [
  { value: "occupancy", label: "Occupancy" },
  { value: "collections", label: "Collections" },
  { value: "tax", label: "Tax" },
  { value: "receivables", label: "Receivables" },
];
const rs = (paise: number) => paise / 100;
const pct = (bps: number) => +(bps / 100).toFixed(1);

async function load<T>(path: string, query?: { from: string; to: string }): Promise<T> {
  const result = await api<T>(path, { query });
  if (!result.success) throw new Error(result.message);
  return result.data;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("reports");
  const params = await searchParams;
  const day = await apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false });
  const today = day.businessDate;
  const tab = TABS.find((t) => t.value === params.tab) ?? TABS[0];
  let to = isDay(params.to) ? params.to : today;
  let from = isDay(params.from) ? params.from : params.to ? `${to.slice(0, 7)}-01` : `${today.slice(0, 7)}-01`;
  if (from > to) [from, to] = [to, from];
  const tooLong = daysBetween(from, to) >= 366;
  if (tooLong) from = addDays(to, -365);
  const ranged = tab.value !== "receivables";
  const lastMonthEnd = addDays(`${today.slice(0, 7)}-01`, -1);
  const presets = [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { label: "Last month", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
  ];
  const range = { from, to };

  return (
    <>
      <PageHeader title="Reports" />
      <div className="mb-3"><Segmented name="tab" options={TABS} /></div>
      {ranged && (
        <div className="no-print mb-4 flex flex-wrap items-center gap-2">
          <DateFilter name="from" label="From" fallback={from} />
          <span className="text-sm text-muted-foreground">to</span>
          <DateFilter name="to" label="To" fallback={to} />
          <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:px-0">
            {presets.map((p) => <Link key={p.label} href={`/reports?tab=${tab.value}&from=${p.from}&to=${p.to}`} scroll={false} aria-current={p.from === from && p.to === to ? "true" : undefined} className={cn("press flex h-11 shrink-0 items-center rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted lg:h-9", p.from === from && p.to === to && "bg-brand-soft font-medium text-brand")}>{p.label}</Link>)}
          </div>
          {tooLong && <p className="w-full text-sm text-warning">A report covers up to 366 days, so it starts on {date(from)}.</p>}
        </div>
      )}
      <div className="hidden print:block"><Letterhead org={me.org} title={`${tab.label} report`}><p>{ranged ? `${date(from)} to ${date(to)}` : `As on ${date(today)}`}</p></Letterhead></div>
      {tab.value === "occupancy" && <Occupancy {...range} />}
      {tab.value === "collections" && <Collections {...range} />}
      {tab.value === "tax" && <Tax {...range} />}
      {tab.value === "receivables" && <Receivables today={today} clear={can(me, "payments", "update")} />}
    </>
  );
}

type Range = { from: string; to: string };
const Tools = ({ children }: { children: React.ReactNode }) => <div className="no-print flex gap-2">{children}<PrintButton /></div>;

async function Occupancy({ from, to }: Range) {
  const r = await load<OccupancyReport>("/reports/occupancy", { from, to });
  const t = r.totals;
  const head = ["Date", "Rooms", "Blocked", "Sold", "Occupancy %", "Average rate", "RevPAR", "Room income", "Meals", "Food", "Other", "Arrivals", "Departures", "No-shows", "Cancelled"];
  return (
    <div className="grid gap-4">
      <Figures>
        <Figure main label="Occupancy" value={percent(t.occupancyBps)} hint={`${t.sold} of ${t.available} room nights`} />
        <Figure label="Average room rate" value={money(t.adrPaise)} hint="Per room sold" />
        <Figure label="RevPAR" value={money(t.revparPaise)} hint="Per room available" />
        <Figure label="Room income" value={money(t.roomRevenuePaise)} hint="Before tax, without meals" />
        <Figure label="Food and other" value={money(t.mealRevenuePaise + t.foodRevenuePaise + t.otherRevenuePaise)} />
      </Figures>
      {r.days.length > 1 && (
        <div className="grid gap-4 lg:grid-cols-2 print:hidden">
          <Panel title="Occupancy by day"><ChartArea format="percent" data={r.days.map((d) => ({ label: shortDate(d.date), value: pct(d.occupancyBps) }))} series={[{ key: "value", label: "Occupancy" }]} /></Panel>
          <Panel title="Room income by day"><ChartBars format="money" data={r.days.map((d) => ({ label: shortDate(d.date), value: d.roomRevenuePaise }))} series={[{ key: "value", label: "Room income" }]} /></Panel>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By room type">{r.byType.length ? <DataBars rows={r.byType.map((b) => ({ key: b.type._id, label: b.type.name, value: b.revenuePaise, text: money(b.revenuePaise), hint: `${b.nights} of ${b.available} nights` }))} /> : <p className="text-sm text-muted-foreground">Nothing sold in these dates.</p>}</Panel>
        <Panel title="By booking source">{r.bySource.length ? <DataBars rows={[...r.bySource].sort((a, b) => b.revenuePaise - a.revenuePaise).map((b) => ({ key: b.source, label: LABELS[b.source], value: b.revenuePaise, text: money(b.revenuePaise), hint: `${b.nights} nights` }))} /> : <p className="text-sm text-muted-foreground">Nothing sold in these dates.</p>}</Panel>
      </div>
      <Panel flush title="Day by day" action={<Tools><CsvButton name={`occupancy-${from}-to-${to}`} head={head} rows={r.days.map((d) => [d.date, d.total, d.blocked, d.sold, pct(d.occupancyBps), rs(d.adrPaise), rs(d.revparPaise), rs(d.roomRevenuePaise), rs(d.mealRevenuePaise), rs(d.foodRevenuePaise), rs(d.otherRevenuePaise), d.arrivals, d.departures, d.noShows, d.cancellations])} /></Tools>}>
        <ReportTable
          columns={[{ label: "Date" }, { label: "Sold", right: true }, { label: "Available", right: true }, { label: "Occupancy", right: true }, { label: "Average rate", right: true }, { label: "RevPAR", right: true }, { label: "Room income", right: true }, { label: "Food and other", right: true }]}
          rows={r.days.map((d) => ({ key: d.date, cells: [date(d.date), d.sold, d.available, percent(d.occupancyBps), money(d.adrPaise), money(d.revparPaise), money(d.roomRevenuePaise), money(d.mealRevenuePaise + d.foodRevenuePaise + d.otherRevenuePaise)] }))}
          total={["Total", t.sold, t.available, percent(t.occupancyBps), money(t.adrPaise), money(t.revparPaise), money(t.roomRevenuePaise), money(t.mealRevenuePaise + t.foodRevenuePaise + t.otherRevenuePaise)]}
        />
      </Panel>
    </div>
  );
}

async function Collections({ from, to }: Range) {
  const r = await load<CollectionsReport>("/reports/collections", { from, to });
  const inPaise = r.byMethod.reduce((sum, m) => sum + m.inPaise, 0);
  const outPaise = r.byMethod.reduce((sum, m) => sum + m.outPaise, 0);
  return (
    <div className="grid gap-4">
      <Figures>
        <Figure main label="Net collected" value={money(r.netPaise)} />
        <Figure label="Received" value={money(inPaise)} />
        <Figure label="Returned to guests" value={money(outPaise)} />
        <Figure label="Given as pay later" value={money(r.creditGivenPaise)} hint="Not in the net figure" />
      </Figures>
      {r.days.length > 1 && <Panel title="Net collected by day" className="print:hidden"><ChartBars format="money" data={r.days.map((d) => ({ label: shortDate(d.date), value: d.inPaise - d.outPaise }))} series={[{ key: "value", label: "Net collected" }]} /></Panel>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel flush title="By method" action={<Tools><CsvButton name={`collections-${from}-to-${to}`} head={["Method", "Entries", "Received", "Returned", "Net"]} rows={r.byMethod.map((m) => [LABELS[m.method], m.count, rs(m.inPaise), rs(m.outPaise), rs(m.netPaise)])} /></Tools>}>
          <ReportTable columns={[{ label: "Method" }, { label: "Entries", right: true }, { label: "Received", right: true }, { label: "Returned", right: true }, { label: "Net", right: true }]} rows={r.byMethod.map((m) => ({ key: m.method, href: `/payments?method=${m.method}&from=${from}&to=${to}`, cells: [LABELS[m.method], m.count, money(m.inPaise), money(m.outPaise), money(m.netPaise)] }))} total={["Total", r.byMethod.reduce((sum, m) => sum + m.count, 0), money(inPaise), money(outPaise), money(r.netPaise)]} />
        </Panel>
        <Panel flush title="By staff member">
          <p className="px-4 pb-3 text-sm text-muted-foreground lg:px-5">Cash to hand over is what each person should have in the drawer.</p>
          <ReportTable columns={[{ label: "Name" }, { label: "Received", right: true }, { label: "Returned", right: true }, { label: "Cash to hand over", right: true }]} rows={r.byUser.map((u) => ({ key: u.user._id, cells: [u.user.name, money(u.inPaise), money(u.outPaise), <b key="cash">{money(u.cashNetPaise)}</b>] }))} />
        </Panel>
      </div>
      <Panel flush title="Day by day" action={<div className="no-print"><CsvButton name={`collections-by-day-${from}-to-${to}`} head={["Date", "Received", "Returned", "Net"]} rows={r.days.map((d) => [d.date, rs(d.inPaise), rs(d.outPaise), rs(d.inPaise - d.outPaise)])} /></div>}>
        <ReportTable columns={[{ label: "Date" }, { label: "Received", right: true }, { label: "Returned", right: true }, { label: "Net", right: true }]} rows={r.days.map((d) => ({ key: d.date, href: `/payments?from=${d.date}&to=${d.date}`, cells: [date(d.date), money(d.inPaise), money(d.outPaise), money(d.inPaise - d.outPaise)] }))} />
      </Panel>
    </div>
  );
}

async function Tax({ from, to }: Range) {
  const r = await load<TaxReport>("/reports/tax", { from, to });
  const t = r.totals;
  return (
    <div className="grid gap-4">
      <Figures>
        <Figure main label="GST on invoices" value={money(t.cgstPaise + t.sgstPaise)} hint={`CGST ${money(t.cgstPaise)}, SGST ${money(t.sgstPaise)}`} />
        <Figure label="Taxable value" value={money(t.taxablePaise)} />
        <Figure label="Credit notes" value={money(t.creditNotesPaise)} hint="Already taken off" />
        <Figure label="Highest room value a night" value={money(r.highestRoomValuePaise)} hint="Ask your accountant about restaurant GST if it is above ₹7,500" />
      </Figures>
      <Panel flush title="By SAC and rate" action={<Tools><CsvButton name={`gst-summary-${from}-to-${to}`} head={["SAC", "Type", "GST %", "Taxable", "CGST", "SGST", "Total"]} rows={r.rows.map((x) => [x.sac, LABELS[x.code], x.rateBps / 100, rs(x.taxablePaise), rs(x.cgstPaise), rs(x.sgstPaise), rs(x.totalPaise)])} /></Tools>}>
        <ReportTable columns={[{ label: "SAC" }, { label: "Type" }, { label: "GST", right: true }, { label: "Taxable", right: true }, { label: "CGST", right: true }, { label: "SGST", right: true }, { label: "Total", right: true }]} rows={r.rows.map((x) => ({ key: `${x.sac}-${x.code}-${x.rateBps}`, cells: [x.sac || "-", LABELS[x.code], percent(x.rateBps), money(x.taxablePaise), money(x.cgstPaise), money(x.sgstPaise), money(x.totalPaise)] }))} total={["Total", "", "", money(t.taxablePaise), money(t.cgstPaise), money(t.sgstPaise), money(t.totalPaise)]} />
      </Panel>
      <Panel flush title="Documents" action={<div className="no-print"><CsvButton name={`invoices-${from}-to-${to}`} head={["Number", "Type", "Status", "Date", "Guest", "GSTIN", "Taxable", "GST", "Total", "Against"]} rows={r.invoices.map((i) => { const sign = i.kind === "credit_note" ? -1 : 1; return [i.number, LABELS[i.kind], LABELS[i.status] ?? "Issued", i.date, i.guestName, i.gstin, sign * rs(i.taxablePaise), sign * rs(i.taxPaise), sign * rs(i.totalPaise), i.againstNumber]; })} /></div>}>
        <ReportTable columns={[{ label: "Number" }, { label: "Date" }, { label: "Guest" }, { label: "GSTIN" }, { label: "Taxable", right: true }, { label: "GST", right: true }, { label: "Total", right: true }]} rows={r.invoices.map((i) => { const minus = i.kind === "credit_note" ? "-" : ""; return { key: i._id, href: `/invoices/${i._id}`, cells: [i.number, date(i.date), <span key="g">{i.guestName}{i.kind === "credit_note" && <span className="block text-xs text-muted-foreground">Credit note for {i.againstNumber}</span>}</span>, i.gstin || "-", minus + money(i.taxablePaise), minus + money(i.taxPaise), minus + money(i.totalPaise)] }; })} />
      </Panel>
    </div>
  );
}

async function Receivables({ today, clear }: { today: string; clear: boolean }) {
  const r = await load<ReceivablesReport>("/reports/receivables");
  const items = r.items.map((p) => ({ ...p, age: Math.max(0, daysBetween(p.businessDate, today)) })).sort((a, b) => b.age - a.age);
  const buckets = [["Up to 30 days", 0, 30], ["31 to 60 days", 31, 60], ["61 to 90 days", 61, 90], ["More than 90 days", 91, Infinity]] as const;
  const inBucket = (min: number, max: number) => items.filter((p) => p.age >= min && p.age <= max);
  const payers = [...new Set(items.map((p) => p.dueFrom || p.guestName))].map((name) => { const own = items.filter((p) => (p.dueFrom || p.guestName) === name); return { name, count: own.length, total: own.reduce((sum, p) => sum + p.amountPaise, 0) }; }).sort((a, b) => b.total - a.total);
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border bg-card p-4 lg:p-5"><p className="text-sm text-muted-foreground">To be received</p><p className="mt-1 text-4xl leading-none font-semibold">{money(r.totalPaise)}</p><p className="mt-2 text-sm text-muted-foreground">{items.length ? `${items.length} open, oldest ${items[0].age} days` : "Everything has been received."}</p></section>
        <Panel title="By age"><DataBars rows={buckets.map(([label, min, max]) => { const own = inBucket(min, max); const total = own.reduce((sum, p) => sum + p.amountPaise, 0); return { key: label, label, value: total, text: money(total), hint: own.length ? String(own.length) : undefined }; })} /></Panel>
        <Panel title="Who owes most">{payers.length ? <DataBars rows={payers.slice(0, 5).map((p) => ({ key: p.name, label: p.name, value: p.total, text: money(p.total), hint: p.count > 1 ? `${p.count} bills` : undefined }))} /> : <p className="text-sm text-muted-foreground">Nobody.</p>}</Panel>
      </div>
      <Panel flush title="Open amounts" action={<Tools><CsvButton name={`receivables-${today}`} head={["Receipt", "Date", "Days", "Due from", "Guest", "Booking", "Amount"]} rows={items.map((p) => [p.number, p.businessDate, p.age, p.dueFrom, p.guestName, p.reservationNumber, rs(p.amountPaise)])} /></Tools>}>
        <ReportTable empty="Everything has been received." columns={[{ label: "Due from" }, { label: "Guest" }, { label: "Receipt" }, { label: "Date" }, { label: "Age", right: true }, { label: "Amount", right: true }, ...(clear ? [{ label: "", right: true }] : [])]} rows={items.map((p) => ({ key: p._id, href: `/folios/${p.folio}`, cells: [p.dueFrom || p.guestName, <span key="g">{p.guestName}<span className="block text-xs text-muted-foreground">{p.reservationNumber}</span></span>, p.number, date(p.businessDate), p.age > 60 ? <StatusBadge key="a" status="overdue" tone="danger">{p.age} days</StatusBadge> : `${p.age} days`, <b key="m">{money(p.amountPaise)}</b>, ...(clear ? [<ClearCredit key="c" payment={p} trigger={<Button variant="outline" size="sm" className="no-print">Received</Button>} />] : [])] }))} />
      </Panel>
    </div>
  );
}
