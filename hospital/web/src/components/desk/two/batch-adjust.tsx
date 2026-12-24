"use client";

import { useState } from "react";
import { adjustBatch } from "@/actions/pharmacy";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Batch } from "@/lib/types";
import { RequestKey } from "./keys";
import { expiryText, unitText } from "./stock-math";

function Fields({ batch, unit, expired }: { batch: Batch; unit: string; expired: boolean }) {
  const [change, setChange] = useState(expired ? "expired" : "remove");
  const [units, setUnits] = useState(expired ? String(batch.qtyUnits) : "");
  const count = Number(units) || 0;
  const after = batch.qtyUnits + (change === "add" ? count : -count);
  return (
    <>
      <RequestKey />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="What happened" name="change">
          <NativeSelect id="change" name="change" value={change} onChange={(e) => setChange(e.target.value)} className="w-full [&>select]:h-9">
            <NativeSelectOption value="remove">Take out: broken, lost or miscounted</NativeSelectOption>
            <NativeSelectOption value="expired">Take out: expired</NativeSelectOption>
            <NativeSelectOption value="add">Put in: found or miscounted</NativeSelectOption>
          </NativeSelect>
        </FormField>
        <FormField label={`How many ${unit}`} name="units">
          <Input id="units" name="units" type="number" inputMode="numeric" min={1} max={change === "add" ? undefined : batch.qtyUnits} step={1} required value={units} onChange={(e) => setUnits(e.target.value)} className="h-9" />
        </FormField>
      </div>
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" minLength={3} maxLength={200} required defaultValue={expired ? "Expired stock removed" : ""} className="h-9" /></FormField>
      <p className="rounded-lg bg-muted px-3 py-2 text-sm">Now {unitText(batch.qtyUnits, unit)}. After this <span className="font-semibold tabular-nums">{unitText(Math.max(0, after), unit)}</span>.</p>
    </>
  );
}

export function BatchAdjust({ batch, unit, expired }: { batch: Batch; unit: string; expired: boolean }) {
  return (
    <FormDialog trigger={<Button size="sm" variant={expired && batch.qtyUnits > 0 ? "secondary" : "ghost"}>{expired && batch.qtyUnits > 0 ? "Remove expired" : "Adjust"}</Button>} title={`Batch ${batch.batchNo}`} description={`Expiry ${expiryText(batch.expiry)}. The change is kept in the stock history with your name.`} action={adjustBatch.bind(null, batch._id, batch.medicine)} submitLabel="Save change" successMessage="Stock changed">
      <Fields batch={batch} unit={unit} expired={expired} />
    </FormDialog>
  );
}
