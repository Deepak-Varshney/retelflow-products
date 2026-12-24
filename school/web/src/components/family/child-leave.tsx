"use client";

import { applyForChildLeave, cancelChildLeave } from "@/actions/family";
import { ConfirmButton, FormDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { DayRange } from "@/components/mobile/day-range";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addDays } from "@/lib/format";

export function ApplyChildLeave({ student, name, today }: { student: string; name: string; today: string }) {
  return (
    <FormDialog trigger={<Button size="lg" className="px-4">Apply for leave</Button>} title={`Leave for ${name.split(" ")[0]}`} description="The class teacher gets this at once." action={applyForChildLeave.bind(null, student)} submitLabel="Send request" successMessage="Leave request sent">
      <DayRange start={today} min={addDays(today, -7)} />
      <FormField label="Reason" name="reason"><Textarea id="reason" name="reason" required maxLength={300} placeholder="Fever since last night" /></FormField>
    </FormDialog>
  );
}

export function CancelChildLeave({ id }: { id: string }) {
  return <ConfirmButton label="Cancel" confirmLabel="Cancel leave" title="Cancel this leave request?" variant="ghost" action={() => cancelChildLeave(id)} successMessage="Leave cancelled" />;
}
