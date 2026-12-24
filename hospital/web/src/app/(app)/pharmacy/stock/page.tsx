import type { Metadata } from "next";
import { Boxes, Plus } from "lucide-react";
import { DataList, EmptyState, PageHeader, Pager, SearchInput, Segmented, StatusBadge } from "@/components/kit";
import { Expiry, ScheduleBadge } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { MedicineForm } from "@/components/desk/two/medicine-form";
import { unitText } from "@/components/desk/two/stock-math";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { label, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { STOCK_FILTERS, type HospitalSettings, type Medicine, type StockFilter } from "@/lib/types";

export const metadata: Metadata = { title: "Stock" };

const EMPTY: Record<StockFilter, string> = { all: "No medicine matches", low: "Nothing is running low", out: "Nothing is out of stock", expiring: "Nothing is close to expiry", expired: "No expired stock on the shelf" };

const level = (m: Medicine) =>
  !m.active ? <StatusBadge status="inactive">Not in use</StatusBadge>
  : m.stockUnits <= 0 ? <StatusBadge status="out" tone="warning">Out of stock</StatusBadge>
  : m.stockUnits <= m.reorderUnits ? <StatusBadge status="low" tone="warning">Low</StatusBadge>
  : <StatusBadge status="ok" tone="success">In stock</StatusBadge>;

export default async function StockPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("medicines");
  const params = await searchParams;
  const filter = STOCK_FILTERS.find((f) => f === params.filter) ?? "all";
  const medicines = await load<Paged<Medicine>>("/medicines", { q: params.q, filter, page: params.page });
  const today = todayIST();
  const alertDays = (me.org.settings as Partial<HospitalSettings>).expiryAlertDays ?? 90;
  return (
    <>
      <PageHeader title="Stock" description="Unexpired units on the shelf. Open a medicine for its batches and history.">
        {can(me, "medicines", "create") && <MedicineForm trigger={<Button size="lg"><Plus />Add medicine</Button>} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Brand or generic name" />
        <Segmented name="filter" options={STOCK_FILTERS.map((f) => ({ value: f, label: f === "out" ? "Out of stock" : label(f) }))} />
      </div>
      <DataList
        rows={medicines.items}
        href={can(me, "purchases") ? (m) => `/pharmacy/stock/${m._id}` : undefined}
        empty={<EmptyState icon={Boxes} title={EMPTY[filter]} text={filter === "all" ? "Change the search or add the medicine." : undefined} />}
        columns={[
          { key: "name", label: "Medicine", render: (m) => <>{m.name} {m.strength}<span className="block text-xs font-normal text-muted-foreground">{m.generic}</span></> },
          { key: "form", label: "Form", render: (m) => <span className="flex items-center gap-2">{label(m.form)}<ScheduleBadge schedule={m.schedule} /></span> },
          { key: "maker", label: "Manufacturer", className: "hidden xl:table-cell", render: (m) => m.manufacturer || "-" },
          { key: "rack", label: "Rack", render: (m) => m.rack || "-" },
          { key: "expiry", label: "Next expiry", render: (m) => (m.nearestExpiry ? <Expiry day={m.nearestExpiry} today={today} alertDays={alertDays} /> : "-") },
          { key: "level", label: "Level", render: level },
          { key: "stock", label: "Stock", align: "right", render: (m) => <><span className="font-medium">{unitText(m.stockUnits, m.unit)}</span><span className="block text-xs text-muted-foreground">Reorder at {m.reorderUnits}</span></> },
        ]}
        card={(m) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium">{m.name} {m.strength}<ScheduleBadge schedule={m.schedule} /></p><p className="truncate text-xs text-muted-foreground">{[m.generic, m.rack && `Rack ${m.rack}`].filter(Boolean).join(", ")}</p>{m.nearestExpiry && <p className="mt-1 text-xs">Expiry <Expiry day={m.nearestExpiry} today={today} alertDays={alertDays} /></p>}</div>
            <div className="grid shrink-0 justify-items-end gap-1"><span className="font-medium tabular-nums">{unitText(m.stockUnits, m.unit)}</span>{level(m)}</div>
          </div>
        )}
      />
      <Pager {...medicines} />
    </>
  );
}
