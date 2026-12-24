"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addConsultAddendum, signConsult } from "@/actions/consult";
import { callNext } from "@/actions/queue";
import { Panel } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { date, dateTime } from "@/lib/format";
import type { ConsultScreen, RxTemplate } from "@/lib/types";
import { useAct } from "./act";
import { AddendumSheet, Addenda } from "./addenda";
import { ConsultEditor } from "./consult-editor";
import { ActionBar, Notice, PatientPin } from "./frame";
import { LabCard } from "./lab-card";
import { RxList } from "./rx-editor";
import { Readings, takenBy } from "./vitals-view";

/** The editor while the note is a draft, the locked record once it is signed. */
export function ConsultView({ screen, templates }: { screen: ConsultScreen; templates: RxTemplate[] }) {
  // Signing and calling the next patient leaves this screen, so it does not flash the locked record on the way.
  const [leaving, setLeaving] = useState(false);
  if (screen.consultation.status === "signed" && !leaving) return <SignedConsult screen={screen} />;
  return <ConsultEditor screen={screen} templates={templates} onLeaving={setLeaving} />;
}

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section><h3 className="font-sans text-sm font-normal tracking-normal text-muted-foreground">{title}</h3><div className="mt-1 leading-relaxed whitespace-pre-line">{children}</div></section>
);

function SignedConsult({ screen: { appointment, consultation: c, vitals, labOrders, patient } }: { screen: ConsultScreen }) {
  const router = useRouter();
  const { pending, error, act } = useAct();
  const unfinished = appointment.status === "in_consult" || appointment.status === "on_hold";
  const next = () =>
    act(() => callNext(appointment.doctor._id), (row) => {
      toast(`Calling ${row.tokenLabel ?? row.patient.name}`);
      router.push("/doctor");
    });

  return (
    <>
      <PatientPin patient={patient} back={{ href: "/doctor", label: "Back to queue" }} meta={appointment.tokenLabel && `Token ${appointment.tokenLabel}, ${date(appointment.date)}`} />
      <div className="max-w-3xl space-y-4">
        <Notice tone="success" icon={<CircleCheck />}><span className="font-semibold">Signed {dateTime(c.signedAt)}, {c.rxNo}</span>. This record is locked. Use an addendum to correct or add to it.</Notice>
        <Panel>
          <div className="space-y-5">
            {vitals && <Block title={`Vitals, ${takenBy(vitals)}`}><Readings vitals={vitals} /></Block>}
            {c.complaint && <Block title="Complaint">{c.complaint}</Block>}
            {c.history && <Block title="History">{c.history}</Block>}
            {c.examination && <Block title="Findings">{c.examination}</Block>}
            {c.diagnoses.length > 0 && <Block title="Diagnosis"><span className="font-semibold">{c.diagnoses.join(", ")}</span></Block>}
            {c.items.length > 0 && <Block title="Medicines"><RxList items={c.items} /></Block>}
            {c.allergyAck && <Block title="Reason given for the allergy warning">{c.allergyAck.reason}</Block>}
            {c.advice && <Block title="Advice">{c.advice}</Block>}
            {c.followUpOn && <Block title="Follow-up">{date(c.followUpOn)}</Block>}
            {c.privateNote && <Block title="Private note, not printed">{c.privateNote}</Block>}
          </div>
        </Panel>
        <Addenda addenda={c.addenda} />
        {labOrders.map((o) => <LabCard key={o._id} order={o} />)}
        <Button variant="ghost" size="lg" nativeButton={false} render={<Link href={`/chart/${patient._id}`} />}>Open full chart</Button>
      </div>
      <ActionBar>
        {error && <p role="alert" className="mb-2 text-sm font-medium text-warning">{error}</p>}
        <div className="flex gap-2">
          <AddendumSheet patient={patient} run={addConsultAddendum.bind(null, c._id, appointment._id)} className="h-12 flex-1" />
          <Button variant="outline" size="lg" className="h-12 flex-1" nativeButton={false} render={<a href={`/print/prescription/${c._id}`} target="_blank" rel="noreferrer" />}><Printer />Print</Button>
          {unfinished ? (
            <Button size="lg" className="h-12 flex-1" disabled={pending} onClick={() => act(() => signConsult(c._id, appointment._id, c.version))}>Finish visit</Button>
          ) : (
            <Button size="lg" className="h-12 flex-1" disabled={pending} onClick={next}>Call next</Button>
          )}
        </div>
      </ActionBar>
    </>
  );
}
