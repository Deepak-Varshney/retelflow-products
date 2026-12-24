import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { DataList, EmptyState, FilterSelect, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { CancelOrder, CollectButton } from "@/components/desk/two/lab-actions";
import { LabStatus, labStatusText, testNames, Urgent } from "@/components/desk/two/lab-bits";
import { NewLabOrder } from "@/components/desk/two/lab-order-form";
import { load } from "@/components/desk/two/load";
import { readRange } from "@/components/desk/two/range";
import { RangeFilter } from "@/components/desk/two/range-filter";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LAB_ORDER_STATUSES, type LabOrder } from "@/lib/types";

export const metadata: Metadata = { title: "Lab orders" };

export default async function LabOrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("lab-orders");
  const params = await searchParams;
  const range = readRange(params, 30);
  const orders = await load<Paged<LabOrder>>("/lab-orders", { from: range.from, to: range.to, status: params.status, priority: params.priority, q: params.q, page: params.page });
  const open = can(me, "lab-results");
  const update = can(me, "lab-orders", "update");
  const name = (o: LabOrder) => (open ? <Link href={`/lab/orders/${o._id}`} className="font-medium hover:underline">{o.patient.name}</Link> : <span className="font-medium">{o.patient.name}</span>);
  const flags = (o: LabOrder) => <><Urgent order={o} />{o.hasCritical && <StatusBadge status="critical" tone="danger">Critical value</StatusBadge>}</>;
  const act = (o: LabOrder) => update && o.status === "ordered" && <span className="inline-flex items-center gap-1"><CancelOrder id={o._id} orderNo={o.orderNo} size="sm" /><CollectButton id={o._id} size="sm" /></span>;
  return (
    <>
      <PageHeader title="Lab orders">{can(me, "lab-orders", "create") && <NewLabOrder />}</PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput name="q" placeholder="Patient, order or sample number" />
        <FilterSelect name="status" label="Any stage" options={LAB_ORDER_STATUSES.map((s) => ({ value: s, label: labStatusText(s) }))} />
        <FilterSelect name="priority" label="Any priority" options={[{ value: "urgent", label: "Urgent" }, { value: "routine", label: "Routine" }]} />
        <RangeFilter {...range} />
      </div>
      <DataList
        rows={orders.items}
        empty={<EmptyState icon={FlaskConical} title="No lab orders here" text="Choose other dates or clear the filters." />}
        columns={[
          { key: "who", label: "Patient", render: (o) => <>{name(o)}<span className="block text-xs text-muted-foreground">{o.patient.uhid}, {o.patient.age}</span></> },
          { key: "no", label: "Order", render: (o) => <>{o.orderNo}<span className="block text-xs text-muted-foreground">{o.sampleNo ?? "No sample yet"}</span></> },
          { key: "tests", label: "Tests", className: "max-w-sm whitespace-normal", render: testNames },
          { key: "by", label: "Asked by", render: (o) => o.doctor?.name || o.referredBy || "Self" },
          { key: "at", label: "Ordered", render: (o) => dateTime(o.orderedAt) },
          { key: "status", label: "Stage", render: (o) => <span className="flex flex-wrap gap-1"><LabStatus status={o.status} />{flags(o)}</span> },
          { key: "act", label: "", align: "right", render: act },
        ]}
        card={(o) => (
          <div>
            <div className="flex items-start justify-between gap-3"><div className="min-w-0">{name(o)}<p className="text-xs text-muted-foreground">{o.patient.age}, {o.patient.uhid}</p></div><div className="grid shrink-0 justify-items-end gap-1"><LabStatus status={o.status} />{flags(o)}</div></div>
            <p className="mt-1 text-sm">{testNames(o)}</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{o.sampleNo ?? o.orderNo}, {dateTime(o.orderedAt)}</p>{act(o)}</div>
          </div>
        )}
      />
      <Pager {...orders} />
    </>
  );
}
