"use client";

import { useState, useTransition } from "react";
import { requestCorrection } from "@/actions/teacher";
import { attempt } from "@/components/mobile/client";
import { say } from "@/components/mobile/say";
import { FormField } from "@/components/kit/layout";
import { ResponsiveDialog } from "@/components/kit/form-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ATTENDANCE_STATUSES, type AttendanceStatus, type SheetStudent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { MARK_STYLE, type Mark } from "./attendance-row";

const FOOT = "border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]";

function StatusChoice({ value, onChange, options = ATTENDANCE_STATUSES }: { value: AttendanceStatus | null; onChange: (status: AttendanceStatus) => void; options?: readonly AttendanceStatus[] }) {
  return (
    <div role="radiogroup" aria-label="Attendance" className="grid grid-cols-2 gap-2">
      {options.map((status) => (
        <button
          key={status}
          type="button"
          role="radio"
          aria-checked={value === status}
          onClick={() => onChange(status)}
          className={cn("press min-h-13 cursor-pointer rounded-xl border bg-card font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", value === status && (MARK_STYLE[status].pill || "bg-success text-card"), value === status && "border-transparent")}
        >
          {status === "leave" ? "On leave" : say(status)}
        </button>
      ))}
    </div>
  );
}

const titleOf = (student: SheetStudent) => (student.rollNo === null ? student.name : `${student.rollNo}. ${student.name}`);

export function MarkDialog({ student, mark, open, onOpenChange, onSave }: { student: SheetStudent; mark: Mark; open: boolean; onOpenChange: (open: boolean) => void; onSave: (mark: Mark) => void }) {
  return (
    <ResponsiveDialog title={titleOf(student)} open={open} onOpenChange={onOpenChange}>
      <MarkForm mark={mark} onSave={onSave} />
    </ResponsiveDialog>
  );
}

/** Mounted with the sheet each time it opens, so it starts from the current mark. */
function MarkForm({ mark, onSave }: { mark: Mark; onSave: (mark: Mark) => void }) {
  const [status, setStatus] = useState(mark.status);
  const [note, setNote] = useState(mark.note);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ status, note: note.trim() }); }}>
      <div className="grid gap-4 px-5 pb-5">
        <StatusChoice value={status} onChange={setStatus} />
        <FormField label="Note" name="note" hint="Optional. For example, came at 8:40 with a slip.">
          <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} autoComplete="off" />
        </FormField>
      </div>
      <div className={FOOT}><Button type="submit" size="lg" className="w-full">Set mark</Button></div>
    </form>
  );
}

export function CorrectionDialog({ student, sheet, open, onOpenChange, onDone }: { student: SheetStudent; sheet: { section: string; date: string; period: number }; open: boolean; onOpenChange: (open: boolean) => void; onDone: (message: string) => void }) {
  return (
    <ResponsiveDialog title={titleOf(student)} description={`Marked ${say(student.status).toLowerCase()}. The principal decides this request.`} open={open} onOpenChange={onOpenChange}>
      <CorrectionForm student={student} sheet={sheet} onDone={onDone} />
    </ResponsiveDialog>
  );
}

function CorrectionForm({ student, sheet, onDone }: { student: SheetStudent; sheet: { section: string; date: string; period: number }; onDone: (message: string) => void }) {
  const [to, setTo] = useState<AttendanceStatus | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        form.set("to", to ?? "");
        setError("");
        start(async () => {
          const result = await attempt(() => requestCorrection({ ...sheet, student: student._id }, form));
          if (result.success) onDone(result.message ?? "Correction sent for approval");
          else setError(result.message ?? "Not sent. Try again.");
        });
      }}
    >
      <div className="grid gap-4 px-5 pb-5">
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">It should be</span>
          <StatusChoice value={to} onChange={setTo} options={ATTENDANCE_STATUSES.filter((s) => s !== student.status)} />
        </div>
        <FormField label="Reason" name="reason">
          <Textarea id="reason" name="reason" required maxLength={300} />
        </FormField>
      </div>
      <div className={FOOT}>
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={pending || !to}>{pending ? "Sending" : "Send request"}</Button>
      </div>
    </form>
  );
}
