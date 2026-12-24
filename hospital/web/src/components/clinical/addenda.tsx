"use client";

import { FilePlus2 } from "lucide-react";
import { Panel } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/base-types";
import { dateTime } from "@/lib/format";
import type { Addendum, PatientBand } from "@/lib/types";
import { ReasonSheet } from "./sheet";

/** Notes added after signing. The first record never changes. */
export function Addenda({ addenda, bare }: { addenda: Addendum[]; bare?: boolean }) {
  if (!addenda.length) return null;
  const list = (
    <ul className="space-y-3">
      {addenda.map((a) => (
        <li key={a._id} className="border-l-2 border-brand pl-3">
          <p className="whitespace-pre-line">{a.text}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Added by {a.by.name}, {dateTime(a.at)}</p>
        </li>
      ))}
    </ul>
  );
  return bare ? list : <Panel title="Addenda">{list}</Panel>;
}

export function AddendumSheet({ patient, run, className, small }: { patient: PatientBand; run: (text: string) => Promise<Result<unknown>>; className?: string; small?: boolean }) {
  return (
    <ReasonSheet
      trigger={(open) => <Button type="button" variant={small ? "ghost" : "outline"} size="lg" className={className} onClick={open}><FilePlus2 />Addendum</Button>}
      title="Add an addendum"
      description="It is saved with your name and the time, and cannot be changed later."
      label="What to add"
      submitLabel="Save addendum"
      patient={patient}
      run={run}
    />
  );
}
