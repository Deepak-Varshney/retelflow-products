"use client";

import { applyForLeave, cancelMyLeave } from "@/actions/teacher";
import { ConfirmButton, FormDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { ChoiceChip } from "@/components/mobile/chips";
import { DayRange } from "@/components/mobile/day-range";
import { say } from "@/components/mobile/say";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LEAVE_TYPES, type LeaveBalance } from "@/lib/types";

export function ApplyLeave({ today, balances }: { today: string; balances: LeaveBalance[] }) {
  const left = (type: string) => {
    const b = balances.find((x) => x.type === type);
    return b && b.allowed > 0 ? ` (${Math.max(0, b.allowed - b.used)})` : "";
  };
  return (
    <FormDialog trigger={<Button size="lg" className="w-full sm:w-auto sm:px-5">Apply for leave</Button>} title="Apply for leave" action={applyForLeave} submitLabel="Send request" successMessage="Leave request sent">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Type, with days left</legend>
        <div className="flex flex-wrap gap-2">
          {LEAVE_TYPES.filter((t) => t === "unpaid" || left(t)).map((t, i) => <ChoiceChip key={t} type="radio" name="type" value={t} defaultChecked={i === 0}>{say(t)}{left(t)}</ChoiceChip>)}
        </div>
      </fieldset>
      <DayRange start={today} />
      <FormField label="Reason" name="reason"><Textarea id="reason" name="reason" required maxLength={300} /></FormField>
    </FormDialog>
  );
}

export function CancelLeave({ id }: { id: string }) {
  return <ConfirmButton label="Cancel" confirmLabel="Cancel leave" title="Cancel this leave?" text="Lessons covered for you on those days go back to you." variant="ghost" action={() => cancelMyLeave(id)} successMessage="Leave cancelled" />;
}
