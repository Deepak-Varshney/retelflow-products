import type { Metadata } from "next";
import { ChartArea, ChartBars, PageHeader, Panel, PrintButton, Segmented, Stat } from "@/components/kit";
import { ChartFigures, FigureTable, MeterList } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { readRange } from "@/components/desk/two/range";
import { RangeFilter } from "@/components/desk/two/range-filter";
import type { Params } from "@/lib/base-types";
import { date, label, money, shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { BillKind, CollectionReport, OccupancyReport, OpdReport, PaymentMode, RevenueReport } from "@/lib/types";

export const metadata: Metadata = { title: "Reports" };

type Range = { from: string; to: string };
const MODE: Record<PaymentMode, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer" };
const KIND: Record<BillKind, string> = { opd: "OPD", lab: "Lab", pharmacy: "Pharmacy", ipd: "Inpatient" };
const add = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
const wait = (m: number | null) => (m === null ? "-" : `${Math.round(m)} min`);

async function Collections({ from, to }: Range) {
  const r = await load<CollectionReport>("/reports/collections", { from, to });
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Net collected" value={money(r.netPaise)} hint="Payments and deposits, less refunds" tone="brand" />
        <Stat label="Payments on bills" value={money(r.receivedPaise)} />
        <Stat label="Inpatient deposits" value={money(r.depositsPaise)} />
        <Stat label="Refunds" value={money(r.refundedPaise)} />
      </div>
      {r.byDay.length > 1 && (
        <Panel title="Net collected each day">
          <ChartArea data={r.byDay.map((d) => ({ label: shortDate(d.date), net: d.netPaise }))} series={[{ key: "net", label: "Net collected" }]} format="money" />
          <ChartFigures head={["Day", "Net collected"]} rows={r.byDay.map((d) => [date(d.date), money(d.netPaise)])} />
        </Panel>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title="By payment mode" flush>
          <FigureTable head={["Mode", "Received", "Refunded", "Net"]} rows={r.byMode.map((m) => [MODE[m.mode], money(m.receivedPaise), money(m.refundedPaise), money(m.netPaise)])} foot={["Total", money(add(r.byMode, (m) => m.receivedPaise)), money(add(r.byMode, (m) => m.refundedPaise)), money(r.netPaise)]} />
        </Panel>
        <Panel title="By person" flush><FigureTable head={["Collected by", "Net"]} rows={r.byUser.map((u) => [u.user.name, money(u.netPaise)])} /></Panel>
      </div>
      <p className="text-xs text-muted-foreground">A deposit counts on the day it was taken. Using it on the final bill is not counted again.</p>
    </div>
  );
}

async function Revenue({ from, to }: Range) {
  const r = await load<RevenueReport>("/reports/revenue", { from, to });
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Net billed" value={money(r.netPaise)} hint="After credits" tone="brand" />
        <Stat label="Still due" value={money(r.duePaise)} tone={r.duePaise > 0 ? "warning" : "default"} hint="On these bills" />
        <Stat label="Bills" value={add(r.byKind, (k) => k.bills).toLocaleString("en-IN")} />
        <Stat label="GST" value={money(add(r.tax, (t) => t.cgstPaise + t.sgstPaise))} hint="CGST and SGST" />
      </div>
      <Panel title="By type of bill" flush>
        <FigureTable head={["Type", "Bills", "Billed", "Credited", "Net"]} rows={r.byKind.map((k) => [KIND[k.kind], k.bills, money(k.totalPaise), money(k.creditedPaise), money(k.netPaise)])} foot={["Total", add(r.byKind, (k) => k.bills), money(add(r.byKind, (k) => k.totalPaise)), money(add(r.byKind, (k) => k.creditedPaise)), money(r.netPaise)]} />
      </Panel>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="By doctor">
          {r.byDoctor.length ? <MeterList rows={[...r.byDoctor].sort((a, b) => b.netPaise - a.netPaise).map((d) => ({ key: d.doctor._id, name: d.doctor.name, value: d.netPaise, text: money(d.netPaise), hint: `${d.visits} visits` }))} /> : <p className="text-sm text-muted-foreground">Nothing in these dates</p>}
        </Panel>
        <Panel title="GST by rate" flush>
          <FigureTable head={["Rate", "Taxable", "CGST", "SGST"]} rows={r.tax.map((t) => [t.taxRate ? `${t.taxRate}%` : "Exempt or nil", money(t.taxablePaise), money(t.cgstPaise), money(t.sgstPaise)])} foot={r.tax.length ? ["Total", money(add(r.tax, (t) => t.taxablePaise)), money(add(r.tax, (t) => t.cgstPaise)), money(add(r.tax, (t) => t.sgstPaise))] : undefined} />
        </Panel>
      </div>
    </div>
  );
}

async function Opd({ from, to }: Range) {
  const r = await load<OpdReport>("/reports/opd", { from, to });
  const visits = add(r.byDay, (d) => d.visits);
  const noShows = add(r.byDay, (d) => d.noShows);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Visits" value={visits.toLocaleString("en-IN")} tone="brand" />
        <Stat label="New patients" value={add(r.byDay, (d) => d.newPatients).toLocaleString("en-IN")} />
        <Stat label="Did not come" value={noShows.toLocaleString("en-IN")} />
        <Stat label="Visits a day" value={r.byDay.length ? Math.round((visits / r.byDay.length) * 10) / 10 : 0} hint={`Over ${r.byDay.length} ${r.byDay.length === 1 ? "day" : "days"}`} />
      </div>
      {r.byDay.length > 1 && (
        <Panel title="Visits each day">
          <ChartBars data={r.byDay.map((d) => ({ label: shortDate(d.date), visits: d.visits }))} series={[{ key: "visits", label: "Visits" }]} />
          <ChartFigures head={["Day", "Visits", "New patients", "Did not come"]} rows={r.byDay.map((d) => [date(d.date), d.visits, d.newPatients, d.noShows])} />
        </Panel>
      )}
      <Panel title="By doctor" flush>
        <FigureTable head={["Doctor", "Visits", "Walk-ins", "Follow-ups", "Did not come", "Average wait"]} rows={r.byDoctor.map((d) => [d.doctor.name, d.visits, d.walkIns, d.followUps, d.noShows, wait(d.averageWaitMinutes)])} />
      </Panel>
    </div>
  );
}

async function Occupancy({ from, to }: Range) {
  const r = await load<OccupancyReport>("/reports/occupancy", { from, to });
  const used = add(r.byDay, (d) => d.occupied);
  const available = add(r.byDay, (d) => d.beds);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Beds in use" value={available ? `${Math.round((used / available) * 100)}%` : "-"} hint="Average over these dates" tone="brand" />
        <Stat label="Admissions" value={r.admissions.toLocaleString("en-IN")} />
        <Stat label="Discharges" value={r.discharges.toLocaleString("en-IN")} />
        <Stat label="Average stay" value={r.averageStayDays === null ? "-" : `${Math.round(r.averageStayDays * 10) / 10} days`} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {r.byDay.length > 1 && (
          <Panel title="Beds in use each day">
            <ChartArea data={r.byDay.map((d) => ({ label: shortDate(d.date), occupied: d.occupied }))} series={[{ key: "occupied", label: "Beds in use" }]} />
            <ChartFigures head={["Day", "In use", "Beds"]} rows={r.byDay.map((d) => [date(d.date), d.occupied, d.beds])} />
          </Panel>
        )}
        <Panel title="By ward">
          {r.byWard.length ? <MeterList max={100} rows={r.byWard.map((w) => ({ key: w.ward._id, name: w.ward.name, value: w.percent, text: `${Math.round(w.percent)}%`, hint: `${w.bedDays} of ${w.availableBedDays} bed days` }))} /> : <p className="text-sm text-muted-foreground">Nothing in these dates</p>}
        </Panel>
      </div>
    </div>
  );
}

const TABS = { collections: Collections, revenue: Revenue, opd: Opd, occupancy: Occupancy };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("reports");
  const params = await searchParams;
  const range = readRange(params, 30);
  const tab = (params.tab && params.tab in TABS ? params.tab : "collections") as keyof typeof TABS;
  const View = TABS[tab];
  return (
    <>
      <PageHeader title="Reports"><PrintButton /></PageHeader>
      <p className="print-only mb-4 text-sm">{me.org.name}. {label(tab)}, {date(range.from)} to {date(range.to)}.</p>
      <Segmented name="tab" options={[{ value: "collections", label: "Collections" }, { value: "revenue", label: "Revenue and tax" }, { value: "opd", label: "OPD" }, { value: "occupancy", label: "Occupancy" }]} className="mb-3" />
      <div className="no-print mb-4"><RangeFilter {...range} /></div>
      <View from={range.from} to={range.to} />
    </>
  );
}
