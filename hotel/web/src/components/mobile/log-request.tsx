"use client";

import { logRequest, searchInHouse } from "@/actions/requests";
import { FormDialog, FormField, Picker } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { LABELS, REQUEST_CATEGORIES } from "@/lib/types";
import { RadioTiles } from "./bits";
import { REQUEST_ICONS } from "./helpers";

export function LogRequest({ trigger }: { trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title="Log a request" action={logRequest} submitLabel="Send" successMessage="Request sent to the team">
      <FormField label="Room or guest" name="stay"><Picker name="stay" search={searchInHouse} placeholder="Room number or name" required /></FormField>
      <RadioTiles name="category" label="What do they need?" options={REQUEST_CATEGORIES.map((value) => ({ value, label: LABELS[value], icon: REQUEST_ICONS[value] }))} />
      <FormField label="Details (optional)" name="text"><Input id="text" name="text" maxLength={300} placeholder="Two bath towels" className="h-9" /></FormField>
    </FormDialog>
  );
}
