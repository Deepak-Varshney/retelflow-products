"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { sendNotice } from "@/actions/teacher";
import { FormDialog } from "@/components/kit/form-dialog";
import { FormField } from "@/components/kit/layout";
import { ChoiceChip } from "@/components/mobile/chips";
import { newKey } from "@/components/mobile/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SectionRef } from "@/lib/types";

function Fields({ sections }: { sections: SectionRef[] }) {
  const [clientKey] = useState(newKey);
  return (
    <>
      <input type="hidden" name="clientKey" value={clientKey} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Send to families of</legend>
        <div className="flex flex-wrap gap-2">
          {sections.map((s) => <ChoiceChip key={s._id} type="checkbox" name="sections" value={s._id} defaultChecked={sections.length === 1}>{s.label}</ChoiceChip>)}
        </div>
      </fieldset>
      <FormField label="Title" name="title"><Input id="title" name="title" required maxLength={120} className="h-11" autoComplete="off" /></FormField>
      <FormField label="Message" name="body"><Textarea id="body" name="body" required maxLength={3000} className="min-h-28" /></FormField>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" name="needsAck" className="size-5 accent-primary" />
        Ask each family to confirm they have read it
      </label>
    </>
  );
}

export function NewNotice({ sections }: { sections: SectionRef[] }) {
  return (
    <FormDialog trigger={<Button size="lg" className="px-4"><Plus />New notice</Button>} title="New notice" action={sendNotice} submitLabel="Send" successMessage="Notice sent">
      <Fields sections={sections} />
    </FormDialog>
  );
}
