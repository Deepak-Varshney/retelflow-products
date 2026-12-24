"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { addConcession } from "@/actions/desk-fees";
import { findStudents } from "@/actions/desk-lookup";
import { FormDialog, FormField, Picker } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FeeHead } from "@/lib/types";
import { Choice } from "./shared";

function Amount() {
  const [kind, setKind] = useState("percent");
  return (
    <>
      <FormField label="Type" name="kind"><Choice name="kind" value={kind} onChange={(e) => setKind(e.target.value)} options={[{ value: "percent", label: "Percentage" }, { value: "amount", label: "Fixed amount on each invoice" }]} /></FormField>
      {kind === "percent" ? <FormField label="Percent" name="percent"><Input id="percent" name="percent" type="number" min={1} max={100} step="0.01" required className="h-9" /></FormField> : <FormField label="Amount in rupees" name="amount"><Input id="amount" name="amount" inputMode="decimal" required className="h-9" /></FormField>}
    </>
  );
}

export function ConcessionForm({ heads }: { heads: FeeHead[] }) {
  return (
    <FormDialog trigger={<Button><Plus />Add concession</Button>} title="Add concession" description="It applies to invoices made from now on. To change an unpaid invoice, cancel it and bill again." action={addConcession} submitLabel="Add concession" successMessage="Concession added">
      <FormField label="Student" name="student"><Picker name="student" search={findStudents} placeholder="Name or admission number" required /></FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="On" name="head"><Choice name="head" placeholder="All heads except transport" options={heads.map((h) => ({ value: h._id, label: h.name }))} /></FormField>
        <Amount />
      </div>
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" placeholder="Second child" required maxLength={200} className="h-9" /></FormField>
    </FormDialog>
  );
}
