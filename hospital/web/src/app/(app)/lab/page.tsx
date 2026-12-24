import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical, TestTubeDiagonal } from "lucide-react";
import { EmptyState, LiveRefresh, PageHeader, Panel, Stat } from "@/components/kit";
import { CountUp, Reveal } from "@/components/motion";
import { CancelOrder, CollectButton } from "@/components/desk/two/lab-actions";
import { byNeed, sampleTypes, testNames, Urgent } from "@/components/desk/two/lab-bits";
import { NewLabOrder } from "@/components/desk/two/lab-order-form";
import { load } from "@/components/desk/two/load";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { LabHome, LabOrder } from "@/lib/types";

export const metadata: Metadata = { title: "Lab" };

function Row({ order, when, unpaid, children }: { order: LabOrder; when: string; unpaid?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 lg:px-5">
      <div className="min-w-48 flex-1">
        <Link href={`/lab/orders/${order._id}`} className="flex flex-wrap items-center gap-2 font-medium hover:underline">{order.patient.name}<span className="text-sm font-normal text-muted-foreground">{order.patient.age}, {order.patient.uhid}</span><Urgent order={order} /></Link>
        <p className="mt-0.5 text-sm">{testNames(order)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{[order.sampleNo ?? order.orderNo, sampleTypes(order), when].filter(Boolean).join(", ")}</p>
        {unpaid && <p className="mt-0.5 text-xs font-medium text-warning">Not paid yet</p>}
      </div>
      <div className="flex items-center gap-1">{children}</div>
    </li>
  );
}

export default async function LabPage() {
  const me = await requireAccess("lab-results");
  const home = await load<LabHome>("/home/lab");
  const collect = [...home.toCollect].sort(byNeed);
  const enter = [...home.toResult].sort(byNeed);
  const update = can(me, "lab-orders", "update");
  const edit = can(me, "lab-results", "update");
  return (
    <>
      <LiveRefresh />
      <PageHeader title="Lab">{can(me, "lab-orders", "create") && <NewLabOrder />}</PageHeader>
      <Reveal className="grid gap-4">
        <div data-reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Samples to collect" value={<CountUp value={home.counts.ordered} />} tone="info" />
          <Stat label="Results to enter" value={<CountUp value={home.counts.collected} />} tone="brand" />
          <Stat label="Waiting to verify" value={<CountUp value={home.counts.resulted} />} tone="warning" />
          <Stat label="Verified" value={<CountUp value={home.counts.verified} />} tone="success" />
        </div>
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <div data-reveal>
            <Panel title="Collect samples" flush>
              {!collect.length ? <EmptyState icon={TestTubeDiagonal} title="No samples to collect" text="New orders appear here by themselves." /> : (
                <ul className="divide-y">{collect.map((o) => <Row key={o._id} order={o} when={`ordered ${dateTime(o.orderedAt)}`} unpaid={!o.paid && !o.admission}>{update && <><CancelOrder id={o._id} orderNo={o.orderNo} size="sm" /><CollectButton id={o._id} /></>}</Row>)}</ul>
              )}
            </Panel>
          </div>
          <div data-reveal>
            <Panel title="Enter results" flush>
              {!enter.length ? <EmptyState icon={FlaskConical} title="No results to enter" text="Collected samples wait here." /> : (
                <ul className="divide-y">{enter.map((o) => <Row key={o._id} order={o} when={`collected ${dateTime(o.collectedAt)}`}>{edit && <Button size="lg" nativeButton={false} render={<Link href={`/lab/orders/${o._id}`} />}>Enter results</Button>}</Row>)}</ul>
              )}
            </Panel>
          </div>
        </div>
      </Reveal>
    </>
  );
}
