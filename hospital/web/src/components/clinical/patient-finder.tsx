"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { requestAccess } from "@/actions/chart";
import { FormField } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { date } from "@/lib/format";
import type { PatientRow } from "@/lib/types";
import { useAct } from "./act";
import { ClinicalSheet } from "./sheet";
import { Wristband } from "./wristband";

const WHY = "This patient is not on your list. Your name, the time and this reason are saved, and the admin is told. Access lasts 24 hours.";

export function PatientFinder({ rows }: { rows: PatientRow[] }) {
  const router = useRouter();
  const [asking, setAsking] = useState<PatientRow | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, setError, act } = useAct();
  const submit = () => {
    if (!asking) return;
    if (reason.trim().length < 5) return setError("Write a reason of at least 5 characters.");
    act(() => requestAccess(asking._id, reason.trim()), () => { setOpen(false); router.push(`/chart/${asking._id}`); });
  };
  const meta = (p: PatientRow) => (
    <span className="flex flex-wrap items-center gap-x-2.5 text-muted-foreground">
      {p.phone && <span className="tabular-nums">{p.phone}</span>}
      {p.lastVisitOn && <span>Last visit {date(p.lastVisitOn)}</span>}
    </span>
  );
  return (
    <>
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {rows.map((p) => {
          const band = <><Wristband patient={p} size="sm" meta={meta(p)} />{(p.restricted || p.admitted) && <span className="mt-1.5 flex gap-2 pl-7">{p.admitted && <StatusBadge status="admitted" />}{p.restricted && <StatusBadge status="restricted"><Lock className="mr-1 size-3" />Needs a reason</StatusBadge>}</span>}</>;
          return (
            <li key={p._id}>
              {p.restricted ? <button type="button" onClick={() => { if (asking?._id !== p._id) setReason(""); setAsking(p); setError(""); setOpen(true); }} className="press w-full cursor-pointer text-left">{band}</button> : <Link href={`/chart/${p._id}`} className="press block">{band}</Link>}
            </li>
          );
        })}
      </ul>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Why do you need this chart?" description={WHY} patient={asking ?? undefined} error={error} pending={pending} submitLabel="Save reason and open chart" onSubmit={submit}>
        <FormField label="Reason" name="access-reason"><Textarea id="access-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
      </ClinicalSheet>
    </>
  );
}

/** The same question, for a chart opened from a link. */
export function AccessGate({ patient }: { patient: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const { pending, error, setError, act } = useAct();
  return (
    <form
      className="mx-auto grid max-w-md gap-4 pt-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim().length < 5) return setError("Write a reason of at least 5 characters.");
        act(() => requestAccess(patient, reason.trim()), () => router.refresh());
      }}
    >
      <div><h1 className="text-xl font-bold">Why do you need this chart?</h1><p className="mt-1.5 text-sm text-muted-foreground">{WHY}</p></div>
      <FormField label="Reason" name="gate-reason"><Textarea id="gate-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-card" /></FormField>
      {error && <p role="alert" className="text-sm font-medium text-warning">{error}</p>}
      <Button type="submit" size="lg" className="h-12 text-base" disabled={pending}>{pending ? "Saving" : "Save reason and open chart"}</Button>
      <Button variant="ghost" size="lg" nativeButton={false} render={<Link href="/chart" />}>Back to search</Button>
    </form>
  );
}
