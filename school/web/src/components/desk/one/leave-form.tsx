"use client";

import { useState } from "react";
import { applyLeave } from "@/actions/desk-staff";
import { FormDialog, FormField } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { addDays } from "@/lib/format";
import { LEAVE_TYPES, type LeaveBalance } from "@/lib/types";
import { choices, say, SelectField, TextField } from "./fields";

/** Leave for yourself, or for `staff` when the office takes the call. */
export function LeaveForm({ staff, name, today, balances, trigger }: { staff?: string; name?: string; today: string; balances: LeaveBalance[]; trigger: React.ReactElement }) {
  const [from, setFrom] = useState(staff ? today : addDays(today, 1));
  const left = (type: string) => {
    const b = balances.find((x) => x.type === type);
    return b && type !== "unpaid" ? `${say(type)}, ${Math.max(0, b.allowed - b.used)} left` : say(type);
  };
  return (
    <FormDialog trigger={trigger} title={staff ? `Leave for ${name}` : "Apply for leave"} description={staff ? "It still needs approval." : "The principal is told at once."} action={applyLeave.bind(null, staff ?? null)} submitLabel={staff ? "Record leave" : "Send request"} successMessage={staff ? "Leave recorded" : "Request sent"}>
      <SelectField label="Type" name="type" options={choices(LEAVE_TYPES).map((o) => ({ value: o.value, label: left(o.value) }))} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="From" name="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
        <TextField label="To" name="to" type="date" key={from} min={from} defaultValue={from} required />
      </div>
      <FormField label="Reason" name="reason"><Textarea id="reason" name="reason" required maxLength={300} rows={3} /></FormField>
    </FormDialog>
  );
}
