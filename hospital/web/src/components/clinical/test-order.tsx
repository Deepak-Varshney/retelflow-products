"use client";

import { useState } from "react";
import { FlaskConical, X } from "lucide-react";
import { toast } from "sonner";
import { cancelTests, orderTests, searchTests } from "@/actions/consult";
import { FormField } from "@/components/kit/layout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { LabOrder, LabPriority, LabTestOption, PatientBand } from "@/lib/types";
import { useAct, useUnsaved } from "./act";
import { SearchField, useSearch } from "./medicine-search";
import { Chips, ClinicalSheet, ReasonSheet } from "./sheet";
import { newKey } from "./util";

/** Sends tests to the lab. The order goes at once and appears on the lab's list. */
export function TestOrder({ patient, appointment, admission, doctor, variant = "outline", label = "Order tests", className }: { patient: PatientBand; appointment?: string; admission?: string; doctor?: string; variant?: "outline" | "default"; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const [tests, setTests] = useState<LabTestOption[]>([]);
  const [priority, setPriority] = useState<LabPriority>("routine");
  const [clinicalNote, setNote] = useState("");
  const search = useSearch<LabTestOption>(searchTests);
  const { pending, error, setError, act } = useAct();
  useUnsaved(tests.length > 0);

  const submit = () => {
    if (!tests.length) return setError("Add at least one test.");
    act(() => orderTests({ requestKey, patient: patient._id, doctor, appointment, admission, tests: tests.map((t) => t._id), priority, clinicalNote: clinicalNote.trim() }), (order) => {
      if (order.tests.length !== tests.length) toast.warning(`${order.orderNo} was already sent with ${order.tests.map((t) => t.name).join(", ")}. Order anything missing separately.`, { duration: 10_000 });
      else toast.success(`Tests sent to the lab, ${order.orderNo}`);
      setRequestKey("");
      setTests([]);
      setPriority("routine");
      setNote("");
      setOpen(false);
    });
  };

  return (
    <>
      <Button type="button" variant={variant} size="lg" className={className} onClick={() => { setRequestKey((k) => k || newKey()); setOpen(true); }}><FlaskConical />{label}</Button>
      <ClinicalSheet open={open} onOpenChange={setOpen} title="Order tests" patient={patient} error={error} pending={pending} submitLabel={tests.length ? `Send ${tests.length} ${tests.length === 1 ? "test" : "tests"} to the lab` : "Send to the lab"} onSubmit={submit}>
        {tests.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {tests.map((t) => (
              <li key={t._id} className="row-in flex items-center justify-between gap-2 pl-3.5">
                <span className="min-w-0 py-2"><span className="block font-semibold">{t.name}</span><span className="block text-xs text-muted-foreground">{t.sampleType}</span></span>
                <button type="button" aria-label={`Remove ${t.name}`} onClick={() => setTests(tests.filter((x) => x._id !== t._id))} className="grid size-12 shrink-0 cursor-pointer place-items-center text-muted-foreground"><X className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-2">
          <SearchField id="test-search" label="Search tests" query={search.query} onChange={search.setQuery} searching={search.searching} />
          {search.error && <p role="alert" className="text-sm text-warning">{search.error}</p>}
          {search.ready && !search.searching && !search.error && !search.items.length && <p className="text-sm text-muted-foreground">No test matches. Ask the lab to add it to the test list.</p>}
          {search.items.length > 0 && (
            <ul className="divide-y rounded-xl border">
              {search.items.filter((t) => !tests.some((x) => x._id === t._id)).map((t) => (
                <li key={t._id}><button type="button" onClick={() => { setTests([...tests, t]); search.setQuery(""); setError(""); }} className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left active:bg-raised lg:hover:bg-raised"><span className="font-medium">{t.name}</span><span className="shrink-0 text-xs text-muted-foreground">{t.code}</span></button></li>
              ))}
            </ul>
          )}
        </div>
        <Chips label="Priority" value={priority} options={[{ value: "routine", label: "Routine" }, { value: "urgent", label: "Urgent" }]} onChange={setPriority} />
        <FormField label="Note for the lab" name="lab-note"><Textarea id="lab-note" rows={2} maxLength={300} value={clinicalNote} onChange={(e) => setNote(e.target.value)} /></FormField>
      </ClinicalSheet>
    </>
  );
}

/** Only before the sample is taken. */
export function CancelTests({ order, path }: { order: LabOrder; path: string }) {
  return <ReasonSheet trigger={(open) => <Button type="button" variant="ghost" size="lg" onClick={open}>Cancel order</Button>} title={`Cancel ${order.orderNo}?`} patient={order.patient} submitLabel="Cancel this order" destructive run={cancelTests.bind(null, order._id, path)} />;
}
