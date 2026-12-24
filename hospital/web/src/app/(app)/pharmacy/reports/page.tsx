import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenCheck, PackageCheck } from "lucide-react";
import { DataList, EmptyState, PageHeader, Pager, Panel, PrintButton, Segmented, Stat } from "@/components/kit";
import { Expiry, FigureTable } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { readRange } from "@/components/desk/two/range";
import { RangeFilter } from "@/components/desk/two/range-filter";
import { unitText } from "@/components/desk/two/stock-math";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { H1Entry, HospitalSettings, StockReport } from "@/lib/types";

export const metadata: Metadata = { title: "Pharmacy reports" };

const cost = (b: StockReport["expired"][number]) => Math.round((b.packCostPaise * b.qtyUnits) / b.unitsPerPack);

async function Stock({ alertDays, linked }: { alertDays: number; linked: boolean }) {
  const report = await load<StockReport>("/reports/stock");
  const today = todayIST();
  const name = (id: string, text: string) => (linked ? <Link href={`/pharmacy/stock/${id}`} className="font-medium hover:underline">{text}</Link> : text);
  const batchRows = (rows: StockReport["expired"]) => rows.map((b) => [name(b.medicine, b.medicineName), b.batchNo, <Expiry key="e" day={b.expiry} today={today} alertDays={alertDays} />, b.qtyUnits.toLocaleString("en-IN"), money(cost(b))]);
  const loss = report.expired.reduce((sum, b) => sum + cost(b), 0);
  const atRisk = report.expiring.reduce((sum, b) => sum + cost(b), 0);
  const head = ["Medicine", "Batch", "Expiry", "Units", "At cost"];
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Stock at cost" value={money(report.stockCostPaise)} />
        <Stat label="Stock at MRP" value={money(report.stockMrpPaise)} />
        <Stat label="Expiring, at cost" value={money(atRisk)} tone={atRisk ? "warning" : "default"} hint={`${report.expiring.length} batches in ${alertDays} days`} />
        <Stat label="Expired, at cost" value={money(loss)} tone={loss ? "warning" : "default"} hint={report.expired.length ? `${report.expired.length} batches to remove` : "None on the shelf"} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Expired" flush><FigureTable head={head} rows={batchRows(report.expired)} empty="No expired stock on the shelf." /></Panel>
        <Panel title="Expiring" flush><FigureTable head={head} rows={batchRows(report.expiring)} empty={`Nothing expires in the next ${alertDays} days.`} /></Panel>
      </div>
      <Panel title="To reorder" flush>
        {report.low.length ? <FigureTable head={["Medicine", "Manufacturer", "Reorder at", "In stock"]} rows={report.low.map((m) => [name(m._id, `${m.name} ${m.strength}`), m.manufacturer || "-", m.reorderUnits, unitText(m.stockUnits, m.unit)])} /> : <EmptyState icon={PackageCheck} title="Nothing to reorder" />}
      </Panel>
    </div>
  );
}

async function Register({ params }: { params: Params }) {
  const range = readRange(params, 30);
  const entries = await load<Paged<H1Entry>>("/reports/h1", { from: range.from, to: range.to, page: params.page, limit: 100 });
  const rows = entries.items.map((e, i) => ({ ...e, _id: `${e.saleNo}-${e.batchNo}-${i}` }));
  return (
    <>
      <div className="no-print mb-4 flex flex-wrap gap-2"><RangeFilter {...range} /></div>
      <p className="mb-3 text-sm">Schedule H1 register, {date(range.from)} to {date(range.to)}. {entries.total} {entries.total === 1 ? "entry" : "entries"}.</p>
      {/* A printed page is narrower than a tablet, so ask for the table there. */}
      <div className="print:[&>div>div]:block print:[&>div>ul]:hidden">
      <DataList
        rows={rows}
        empty={<EmptyState icon={BookOpenCheck} title="No Schedule H1 sales in these dates" />}
        columns={[
          { key: "at", label: "When", render: (e) => dateTime(e.at) },
          { key: "sale", label: "Sale", render: (e) => e.saleNo },
          { key: "patient", label: "Patient", render: (e) => e.patientName },
          { key: "doctor", label: "Prescriber", className: "whitespace-normal", render: (e) => <>{e.prescriberName}<span className="block text-xs text-muted-foreground">{e.prescriberAddress}</span></> },
          { key: "medicine", label: "Medicine", className: "whitespace-normal", render: (e) => e.medicine },
          { key: "batch", label: "Batch", render: (e) => e.batchNo },
          { key: "units", label: "Units", align: "right", render: (e) => e.units },
        ]}
        card={(e) => <div className="text-sm"><p className="flex justify-between gap-3 font-medium"><span>{e.medicine}</span><span className="tabular-nums">x {e.units}</span></p><p className="text-xs text-muted-foreground">{e.saleNo}, batch {e.batchNo}, {dateTime(e.at)}</p><p className="mt-1 text-xs">{e.patientName}, by {e.prescriberName}{e.prescriberAddress && `, ${e.prescriberAddress}`}</p></div>}
      />
      </div>
      <Pager {...entries} />
    </>
  );
}

export default async function PharmacyReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("stock-reports");
  const params = await searchParams;
  const alertDays = (me.org.settings as Partial<HospitalSettings>).expiryAlertDays ?? 90;
  return (
    <>
      <PageHeader title="Pharmacy reports"><PrintButton /></PageHeader>
      <Segmented name="tab" options={[{ value: "stock", label: "Stock and expiry" }, { value: "h1", label: "Schedule H1 register" }]} className="mb-4" />
      {params.tab === "h1" ? <Register params={params} /> : <Stock alertDays={alertDays} linked={can(me, "purchases")} />}
    </>
  );
}
