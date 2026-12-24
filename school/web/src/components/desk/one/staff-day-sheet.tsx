"use client";

import { useState, useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { saveStaffDay } from "@/actions/desk-staff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StaffDay, StaffDayStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const MARKS: { value: StaffDayStatus; label: string; on: string }[] = [
  { value: "present", label: "Present", on: "bg-success/14 text-success" },
  { value: "absent", label: "Absent", on: "bg-destructive/14 text-destructive" },
  { value: "half_day", label: "Half day", on: "bg-warning/16 text-warning" },
  { value: "leave", label: "Leave", on: "bg-info/14 text-info" },
];

export function StaffDaySheet({ day, editable }: { day: StaffDay; editable: boolean }) {
  const [rows, setRows] = useState(() => day.rows.map((r) => ({ ...r, status: r.status ?? (r.onLeave ? ("leave" as const) : null) })));
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const change = (id: string, part: Partial<StaffDay["rows"][number]>) => {
    setRows((list) => list.map((r) => (r.staff._id === id ? { ...r, ...part } : r)));
    setChanged(true);
  };
  const open = rows.filter((r) => !r.status).length;
  const count = (status: StaffDayStatus) => rows.filter((r) => r.status === status).length;

  const save = () => start(async () => {
    setError("");
    const result = await saveStaffDay({ date: day.date, version: day.version, rows: rows.flatMap((r) => (r.status ? [{ staff: r.staff._id, status: r.status, inTime: r.inTime, note: r.note }] : [])) });
    if (!result.success) return setError(result.message ?? "Could not save. Try again.");
    toast.success("Staff attendance saved");
    setChanged(false);
  });

  return (
    <>
      <div className="overflow-hidden rounded-xl border bg-card">
        {editable && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <p className="text-sm text-muted-foreground">{open ? `${open} of ${rows.length} not marked` : "Everyone is marked"}</p>
            {open > 0 && <Button variant="outline" onClick={() => { setRows((list) => list.map((r) => ({ ...r, status: r.status ?? "present" }))); setChanged(true); }}><CheckCheck />{open === rows.length ? "Everyone present" : "Rest are present"}</Button>}
          </div>
        )}
        <ul className="divide-y divide-(--rule)">
          {rows.map((r) => (
            <li key={r.staff._id} className="grid items-center gap-x-4 gap-y-2 px-4 py-2.5 lg:grid-cols-[minmax(10rem,1fr)_auto_8rem_minmax(8rem,14rem)]">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{r.staff.name}</p><p className="truncate text-xs text-muted-foreground">{r.designation || r.staff.staffNo}{r.onLeave && ", approved leave"}</p></div>
              <div role="radiogroup" aria-label={r.staff.name} className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
                {MARKS.map((m) => (
                  <label key={m.value} className={cn("relative flex h-11 cursor-pointer items-center justify-center rounded-md px-2 text-[0.8rem] whitespace-nowrap text-muted-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:h-8 lg:px-3", r.status === m.value && cn("font-medium", m.on), !editable && "cursor-default")}>
                    <input type="radio" name={`day-${r.staff._id}`} disabled={!editable || pending} checked={r.status === m.value} onChange={() => change(r.staff._id, { status: m.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                    {m.label}
                  </label>
                ))}
              </div>
              {(r.status === "present" || r.status === "half_day") && <Input type="time" aria-label={`In-time for ${r.staff.name}`} disabled={!editable || pending} value={r.inTime} onChange={(e) => change(r.staff._id, { inTime: e.target.value })} className="h-8 lg:col-start-3" />}
              {r.status && r.status !== "present" && <Input aria-label={`Note for ${r.staff.name}`} placeholder="Note" maxLength={120} disabled={!editable || pending} value={r.note} onChange={(e) => change(r.staff._id, { note: e.target.value })} className="h-8 lg:col-start-4" />}
            </li>
          ))}
        </ul>
      </div>
      {editable && (
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 shadow-lg lg:bottom-4">
          <p className="min-w-0 text-sm tabular-nums">{count("present")} present, {count("absent")} absent, {count("leave")} on leave{count("half_day") > 0 && `, ${count("half_day")} half day`}{error && <span role="alert" className="block text-destructive">{error}</span>}</p>
          <Button size="lg" onClick={save} disabled={pending || (!changed && day.version !== null) || open === rows.length} className="min-w-24">{pending ? "Saving" : "Save"}</Button>
        </div>
      )}
    </>
  );
}
