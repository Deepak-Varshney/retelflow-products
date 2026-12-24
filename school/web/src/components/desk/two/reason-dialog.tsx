"use client";

import { FormDialog, FormField } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import type { Result } from "@/lib/base-types";

/** Asks for a reason, then runs the action. `children` sits above the reason. */
export function ReasonDialog({ trigger, title, description, action, submitLabel, successMessage, children }: { trigger: React.ReactElement; title: string; description?: string; action: (form: FormData) => Promise<Result>; submitLabel: string; successMessage?: string; children?: React.ReactNode }) {
  return (
    <FormDialog trigger={trigger} title={title} description={description} action={action} submitLabel={submitLabel} successMessage={successMessage}>
      {children}
      <FormField label="Reason" name="reason"><Textarea id="reason" name="reason" required maxLength={300} /></FormField>
    </FormDialog>
  );
}
