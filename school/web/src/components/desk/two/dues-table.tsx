"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Send, Smile } from "lucide-react";
import { toast } from "sonner";
import { sendReminders } from "@/actions/desk-fees";
import { DataList, EmptyState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { money, shortDate } from "@/lib/format";
import type { DueRow } from "@/lib/types";
import { PhoneLink, StudentLine } from "./shared";

export function DuesTable({ rows, today, canRemind, canCollect }: { rows: DueRow[]; today: string; canRemind: boolean; canCollect: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const open = rows.filter((r) => r.lastReminderOn !== today).map((r) => r.student._id);
  const chosen = picked.filter((id) => open.includes(id));
  const all = open.length > 0 && chosen.length === open.length;
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  const send = () =>
    start(async () => {
      const result = await sendReminders(chosen);
      if (!result.success) return void toast.error(result.message ?? "The reminders were not sent. Try again.");
      toast.success(result.message);
      setPicked([]);
    });

  const box = (r: DueRow) => canRemind && <Checkbox aria-label={`Select ${r.student.name}`} disabled={r.lastReminderOn === today} checked={chosen.includes(r.student._id)} onCheckedChange={() => toggle(r.student._id)} />;
  const reminded = (r: DueRow) => (r.lastReminderOn ? (r.lastReminderOn === today ? "Reminded today" : `Reminded ${shortDate(r.lastReminderOn)}`) : "Not reminded");
  const late = (r: DueRow) => (r.daysOverdue > 0 ? `${r.daysOverdue} days late` : `Due ${shortDate(r.oldestDueDate)}`);
  const collect = (r: DueRow) => canCollect && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/fees/collect?student=${r.student._id}`} />}>Collect</Button>;

  return (
    <>
      {canRemind && rows.length > 0 && (
        <div className="sticky top-14 z-20 mb-3 flex min-h-14 items-center justify-between gap-3 rounded-xl border bg-card px-4 lg:top-16">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <Checkbox checked={all} indeterminate={!all && chosen.length > 0} disabled={!open.length} onCheckedChange={() => setPicked(all ? [] : open)} />
            {chosen.length ? `${chosen.length} selected` : open.length ? "Select everyone on this page" : "Everyone here was reminded today"}
          </label>
          <Button disabled={!chosen.length || pending} onClick={send}><Send />{pending ? "Sending" : "Send reminder"}</Button>
        </div>
      )}
      <DataList
        rows={rows.map((r) => ({ ...r, _id: r.student._id }))}
        empty={<EmptyState icon={Smile} title="No dues here" text="Nobody matches these filters, or everyone has paid." />}
        columns={[
          ...(canRemind ? [{ key: "pick", label: "", render: box, className: "w-10 pr-0" }] : []),
          { key: "student", label: "Student", render: (r) => <StudentLine student={r.student} /> },
          { key: "guardian", label: "Guardian", render: (r) => r.guardian ? <><span className="block">{r.guardian.name}</span><PhoneLink phone={r.guardian.phone} /></> : "No contact" },
          { key: "late", label: "Oldest due", render: (r) => <span className={r.daysOverdue > 0 ? "text-destructive" : undefined}>{late(r)}</span> },
          { key: "reminder", label: "Reminder", render: (r) => <span className="text-muted-foreground">{reminded(r)}</span> },
          { key: "overdue", label: "Overdue", align: "right" as const, render: (r) => money(r.overduePaise) },
          { key: "balance", label: "Balance", align: "right" as const, render: (r) => <span className="font-medium">{money(r.balancePaise)}</span> },
          { key: "do", label: "", align: "right" as const, render: collect },
        ]}
        card={(r) => (
          <div className="flex gap-3">
            <div className="pt-1">{box(r)}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3"><StudentLine student={r.student} /><span className="shrink-0 font-medium tabular-nums">{money(r.balancePaise)}</span></div>
              <p className="mt-1 text-xs text-muted-foreground"><span className={r.daysOverdue > 0 ? "text-destructive" : undefined}>{late(r)}</span>, {reminded(r).toLowerCase()}</p>
              <div className="mt-1 flex items-center justify-between gap-3 text-sm">{r.guardian ? <PhoneLink phone={r.guardian.phone} /> : <span className="text-muted-foreground">No contact</span>}{collect(r)}</div>
            </div>
          </div>
        )}
      />
    </>
  );
}
