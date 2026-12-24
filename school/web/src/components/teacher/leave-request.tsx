"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { decideStudentLeave } from "@/actions/teacher";
import { FormDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { attempt } from "@/components/mobile/client";
import { leaveDays } from "@/components/mobile/say";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { StudentLeave } from "@/lib/types";

/** A family's leave request with the decision in place. */
export function LeaveRequest({ leave }: { leave: StudentLeave }) {
  const [decided, setDecided] = useState(false);
  const [pending, start] = useTransition();
  const approve = () =>
    start(async () => {
      const result = await attempt(() => decideStudentLeave(leave._id, "approved"));
      if (!result.success) return void toast.error(result.message ?? "Not saved. Try again.");
      setDecided(true);
      toast.success("Leave approved");
    });
  return (
    <div className="border-b border-rule px-4 py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium break-words">{leave.student.name}</p>
          <p className="text-[0.8125rem] text-muted-foreground">{leave.student.section?.label}{leave.student.rollNo !== null && `, roll no. ${leave.student.rollNo}`}</p>
        </div>
        <p className="shrink-0 text-right text-sm font-medium tabular-nums">{leaveDays(leave.from, leave.to)}</p>
      </div>
      <p className="mt-1.5 text-sm break-words">{leave.reason}</p>
      <div className="mt-2.5 flex gap-2">
        <Button size="lg" className="flex-1" disabled={pending || decided} onClick={approve}>{decided ? "Approved" : pending ? "Saving" : "Approve"}</Button>
        <FormDialog
          trigger={<Button size="lg" variant="outline" className="flex-1" disabled={pending || decided}>Reject</Button>}
          title={`Reject leave for ${leave.student.name}?`}
          description="The family sees your note."
          action={decideStudentLeave.bind(null, leave._id, "rejected")}
          submitLabel="Reject leave"
          successMessage="Leave rejected"
        >
          <FormField label="Reason" name="note"><Textarea id="note" name="note" required maxLength={300} /></FormField>
        </FormDialog>
      </div>
    </div>
  );
}
