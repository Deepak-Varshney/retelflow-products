"use client";

import { useState } from "react";
import { FormField } from "@/components/kit/layout";
import { Input } from "@/components/ui/input";

/** First and last day. The last day follows the first until it is changed. */
export function DayRange({ start, min }: { start: string; min?: string }) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(start);
  return (
    <div className="grid grid-cols-2 gap-3">
      <FormField label="From" name="from"><Input id="from" name="from" type="date" value={from} min={min} required onChange={(e) => { setFrom(e.target.value); if (to < e.target.value || to === from) setTo(e.target.value); }} className="h-11" /></FormField>
      <FormField label="To" name="to"><Input id="to" name="to" type="date" value={to} min={from} required onChange={(e) => setTo(e.target.value)} className="h-11" /></FormField>
    </div>
  );
}
