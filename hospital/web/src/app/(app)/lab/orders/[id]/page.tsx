import type { Metadata } from "next";
import Link from "next/link";
import { Check, Printer } from "lucide-react";
import { Wristband } from "@/components/clinical/wristband";
import { PageHeader, Panel, StatusBadge } from "@/components/kit";
import { CancelOrder, CollectButton } from "@/components/desk/two/lab-actions";
import { LabStatus, sampleTypes, Urgent } from "@/components/desk/two/lab-bits";
import { LabReport } from "@/components/desk/two/lab-report";
import { load } from "@/components/desk/two/load";
import { ResultsGrid } from "@/components/desk/two/results-grid";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { dateTime } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { HospitalSettings, LabOrder } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Lab order" };

export default async function LabOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("lab-results"), params]);
  const order = await load<LabOrder>(`/lab-orders/${id}`);
  const update = can(me, "lab-orders", "update");
  const edit = can(me, "lab-results", "update");
  const verify = can(me, "lab-verify", "update");
  const payFirst = Boolean((me.org.settings as Partial<HospitalSettings>).labPayFirst) && !order.paid && !order.admission;
  const steps = [
    { label: "Ordered", at: order.orderedAt, by: order.doctor?.name || order.referredBy },
    { label: "Sample collected", at: order.collectedAt, by: order.collectedBy?.name },
    { label: "Results entered", at: order.resultedAt, by: order.resultedBy?.name },
    { label: "Verified", at: order.verifiedAt, by: order.verifiedBy?.name },
  ];

  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-2">{order.orderNo}<LabStatus status={order.status} /><Urgent order={order} />{order.revisions.length > 0 && <StatusBadge status="revised" tone="info">Revised</StatusBadge>}</span>}>
        {verify && <Button variant="outline" nativeButton={false} render={<Link href="/lab/verify" />}>Reports to verify</Button>}
        {order.status === "verified" && <Button variant="outline" nativeButton={false} render={<Link href={`/print/lab/${order._id}`} target="_blank" />}><Printer />Print</Button>}
      </PageHeader>
      <div className="sticky top-[3.75rem] z-20 mb-4 lg:top-[4.5rem]"><Wristband patient={order.patient} meta={order.sampleNo ? `Sample ${order.sampleNo}` : undefined} /></div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          {(order.status === "ordered" || order.status === "cancelled" || (order.status === "collected" && !edit)) && (
            <Panel title="Tests">
              <ul className="grid gap-2 text-sm">{order.tests.map((t) => <li key={t.test} className="flex flex-wrap justify-between gap-x-4"><span className="font-medium">{t.name}</span><span className="text-muted-foreground">{t.sampleType}</span></li>)}</ul>
              {order.status === "ordered" && (
                <div className="mt-5 border-t pt-4">
                  <p className="mb-3 text-sm text-muted-foreground">Take: {sampleTypes(order) || "sample as listed"}. Check the name and UHID with the patient first.</p>
                  {payFirst && <p className="mb-3 text-sm font-medium text-warning">Payment is needed before the sample. Send the patient to billing.</p>}
                  {update && <div className="flex gap-2"><CollectButton id={order._id} /><CancelOrder id={order._id} orderNo={order.orderNo} /></div>}
                </div>
              )}
              {order.status === "collected" && <p className="mt-4 text-sm text-muted-foreground">The lab is working on this sample.</p>}
            </Panel>
          )}
          {order.status === "collected" && edit && <ResultsGrid key={order._id} order={order} />}
          {(order.status === "resulted" || order.status === "verified") && <LabReport key={order._id} order={order} canEdit={edit} canVerify={verify} />}
        </div>
        <div className="grid gap-4">
          {order.clinicalNote && <Panel title="Note from the doctor"><p className="text-sm whitespace-pre-line">{order.clinicalNote}</p></Panel>}
          <Panel title="Progress">
            <ol className="grid gap-3 text-sm">
              {steps.map((s) => (
                <li key={s.label} className="flex gap-3">
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border", s.at && "border-transparent bg-success/14 text-success")}>{s.at && <Check className="size-3.5" />}</span>
                  <span className={cn(!s.at && "text-muted-foreground")}>{s.label}<span className="block text-xs text-muted-foreground">{s.at ? [dateTime(s.at), s.by].filter(Boolean).join(", ") : "Not yet"}</span></span>
                </li>
              ))}
            </ol>
          </Panel>
          {order.revisions.length > 0 && <Panel title="Revisions"><ul className="grid gap-3 text-sm">{order.revisions.map((r, i) => <li key={i}>{r.reason}<span className="block text-xs text-muted-foreground">{r.by.name}, {dateTime(r.at)}</span></li>)}</ul></Panel>}
        </div>
      </div>
    </>
  );
}
