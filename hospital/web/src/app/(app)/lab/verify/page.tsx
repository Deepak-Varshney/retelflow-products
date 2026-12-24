import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, OctagonAlert } from "lucide-react";
import { EmptyState, LiveRefresh, PageHeader, StatusBadge } from "@/components/kit";
import { byNeed, OutOfRange, testNames, Urgent } from "@/components/desk/two/lab-bits";
import { load } from "@/components/desk/two/load";
import { Reveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { LabHome } from "@/lib/types";

export const metadata: Metadata = { title: "Verify reports" };

export default async function VerifyPage() {
  await requireAccess("lab-verify", "update");
  const home = await load<LabHome>("/home/lab");
  const orders = [...home.toVerify].sort((a, b) => Number(b.hasCritical) - Number(a.hasCritical) || byNeed(a, b));
  const critical = orders.filter((o) => o.hasCritical).length;
  return (
    <>
      <LiveRefresh />
      <PageHeader title="Verify reports" description={orders.length ? `${orders.length} waiting${critical ? `, ${critical} with a critical value` : ""}. Critical first, then urgent, then the oldest.` : undefined} />
      {!orders.length ? <div className="rounded-xl border bg-card"><EmptyState icon={BadgeCheck} title="Every report is verified" text="Finished results come here for your check." /></div> : (
        <Reveal as="ul" className="overflow-hidden rounded-xl border bg-card">
          {orders.map((o) => (
            <li key={o._id} className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b px-4 py-4 last:border-b-0 lg:px-5">
              <div className="min-w-60 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{o.patient.name}</span>
                  <span className="text-sm text-muted-foreground">{o.patient.age}, {o.patient.uhid}</span>
                  {o.hasCritical && <StatusBadge status="critical" tone="danger"><OctagonAlert className="mr-1 size-3.5" />Critical value</StatusBadge>}
                  <Urgent order={o} />
                </div>
                <p className="mt-0.5 mb-1.5 text-sm text-muted-foreground">{testNames(o)}. {o.sampleNo}, entered {dateTime(o.resultedAt)}{o.resultedBy && ` by ${o.resultedBy.name}`}</p>
                <OutOfRange order={o} />
              </div>
              <Button size="lg" nativeButton={false} variant={o.hasCritical ? "default" : "outline"} render={<Link href={`/lab/orders/${o._id}`} />} className="max-sm:w-full">Check and verify</Button>
            </li>
          ))}
        </Reveal>
      )}
    </>
  );
}
