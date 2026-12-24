import type { Metadata } from "next";
import { History, PackageOpen } from "lucide-react";
import { DataList, Detail, EmptyState, PageHeader, Panel, Stat } from "@/components/kit";
import { BatchAdjust } from "@/components/desk/two/batch-adjust";
import { Expiry, ScheduleBadge } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { MedicineForm } from "@/components/desk/two/medicine-form";
import { unitText } from "@/components/desk/two/stock-math";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, dateTime, label, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Batch, HospitalSettings, MedicineDetail, StockMove } from "@/lib/types";

export const metadata: Metadata = { title: "Medicine" };

const signed = (n: number) => <span className={n > 0 ? "font-medium text-success" : "font-medium"}>{n > 0 ? `+${n}` : n}</span>;
const why = (m: StockMove) => [m.reference, m.reason].filter(Boolean).join(", ") || "-";

export default async function MedicinePage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("purchases"), params]);
  const { medicine: m, batches, moves } = await load<MedicineDetail>(`/medicines/${id}`);
  const today = todayIST();
  const alertDays = (me.org.settings as Partial<HospitalSettings>).expiryAlertDays ?? 90;
  const editable = can(me, "medicines", "update");
  const rows = batches.filter((b) => b.qtyUnits > 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
  const usable = rows.filter((b) => b.expiry >= today);
  const expired = rows.filter((b) => b.expiry < today).reduce((sum, b) => sum + b.qtyUnits, 0);
  const worth = usable.reduce((sum, b) => sum + Math.round((b.packCostPaise * b.qtyUnits) / b.unitsPerPack), 0);
  const adjust = (b: Batch) => editable && <BatchAdjust batch={b} unit={m.unit} expired={b.expiry < today} />;

  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{m.name} {m.strength}<ScheduleBadge schedule={m.schedule} /></span>} description={[m.generic, m.manufacturer].filter(Boolean).join(", ")}>
        {editable && <MedicineForm medicine={m} packFixed={batches.length > 0} trigger={<Button variant="outline">Edit medicine</Button>} />}
      </PageHeader>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Can be sold" value={unitText(m.stockUnits, m.unit)} tone={m.stockUnits <= m.reorderUnits ? "warning" : "success"} hint={m.stockUnits <= 0 ? "Out of stock" : m.stockUnits <= m.reorderUnits ? `Low, reorder at ${m.reorderUnits}` : `Reorder at ${m.reorderUnits}`} />
          <Stat label="Next expiry" value={m.nearestExpiry ? date(m.nearestExpiry) : "-"} />
          <Stat label="Expired on shelf" value={unitText(expired, m.unit)} tone={expired ? "warning" : "default"} hint={expired ? "Remove it below" : "None"} />
          <Stat label="Value at cost" value={money(worth)} />
        </div>
        <Panel>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Detail label="Form">{label(m.form)}</Detail>
            <Detail label="Pack">{unitText(m.unitsPerPack, m.unit)}</Detail>
            <Detail label="GST">{m.taxRate}%</Detail>
            <Detail label="HSN">{m.hsn}</Detail>
            <Detail label="Rack">{m.rack}</Detail>
            <Detail label="Allergy words">{m.allergyGroups.join(", ")}</Detail>
          </dl>
        </Panel>
        <section>
          <h2 className="mb-2 text-[0.95rem] font-semibold">Batches</h2>
          <DataList
            rows={rows}
            empty={<EmptyState icon={PackageOpen} title="No stock on the shelf" text="Enter a purchase to add a batch." />}
            columns={[
              { key: "batch", label: "Batch", render: (b) => <span className="font-medium">{b.batchNo}</span> },
              { key: "expiry", label: "Expiry", render: (b) => <Expiry day={b.expiry} today={today} alertDays={alertDays} /> },
              { key: "received", label: "Received", render: (b) => date(b.receivedAt) },
              { key: "cost", label: "Pack cost", align: "right", render: (b) => money(b.packCostPaise) },
              { key: "mrp", label: "Pack MRP", align: "right", render: (b) => money(b.packMrpPaise) },
              { key: "qty", label: "Left", align: "right", render: (b) => <span className="font-medium">{unitText(b.qtyUnits, m.unit)}</span> },
              { key: "act", label: "", align: "right", render: adjust },
            ]}
            card={(b) => (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 text-sm"><p className="font-medium">{b.batchNo}</p><Expiry day={b.expiry} today={today} alertDays={alertDays} className="text-xs" /><p className="text-xs text-muted-foreground">MRP {money(b.packMrpPaise)}, {unitText(b.qtyUnits, m.unit)} left</p></div>
                {adjust(b)}
              </div>
            )}
          />
        </section>
        <section>
          <h2 className="mb-2 text-[0.95rem] font-semibold">Stock history</h2>
          <DataList
            rows={moves}
            empty={<EmptyState icon={History} title="No stock has moved yet" />}
            columns={[
              { key: "at", label: "When", render: (x) => dateTime(x.at) },
              { key: "kind", label: "What", render: (x) => label(x.kind) },
              { key: "batch", label: "Batch", render: (x) => x.batchNo },
              { key: "why", label: "Reference", className: "whitespace-normal", render: why },
              { key: "by", label: "By", render: (x) => x.by.name },
              { key: "units", label: "Units", align: "right", render: (x) => signed(x.units) },
            ]}
            card={(x) => <div className="flex justify-between gap-3 text-sm"><div className="min-w-0"><p>{label(x.kind)}, batch {x.batchNo}</p><p className="text-xs text-muted-foreground">{dateTime(x.at)}, {x.by.name}</p><p className="text-xs text-muted-foreground">{why(x)}</p></div><span className="tabular-nums">{signed(x.units)}</span></div>}
          />
          {moves.length >= 100 && <p className="mt-2 text-xs text-muted-foreground">Showing the last 100 changes.</p>}
        </section>
      </div>
    </>
  );
}
