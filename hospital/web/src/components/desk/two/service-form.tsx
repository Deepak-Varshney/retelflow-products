"use client";

import { saveService } from "@/actions/setup";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { label } from "@/lib/format";
import { SERVICE_GROUPS, TAX_RATES, type Service } from "@/lib/types";

const select = "w-full [&>select]:h-9";

export function ServiceForm({ service, trigger }: { service?: Service; trigger: React.ReactElement }) {
  return (
    <FormDialog trigger={trigger} title={service ? service.name : "Add a service"} description="A new price applies to charges added from now on." action={saveService.bind(null, service?._id ?? null)} submitLabel={service ? "Save" : "Add service"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" name="name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={service?.name} maxLength={120} required className="h-9" /></FormField>
        <FormField label="Code" name="code"><Input id="code" name="code" defaultValue={service?.code} maxLength={20} required className="h-9 uppercase" /></FormField>
        <FormField label="Group" name="group">
          <NativeSelect id="group" name="group" defaultValue={service?.group ?? "procedure"} className={select}>{SERVICE_GROUPS.map((g) => <NativeSelectOption key={g} value={g}>{label(g)}</NativeSelectOption>)}</NativeSelect>
        </FormField>
        <FormField label="Price ₹, before GST" name="price"><Input id="price" name="price" inputMode="decimal" defaultValue={service ? service.pricePaise / 100 : ""} required className="h-9" /></FormField>
        <FormField label="GST" name="taxRate" hint="Health care itself is exempt. Ask your CA before setting a rate.">
          <NativeSelect id="taxRate" name="taxRate" defaultValue={String(service?.taxRate ?? 0)} className={select}>{TAX_RATES.map((r) => <NativeSelectOption key={r} value={r}>{r ? `${r}%` : "Exempt, 0%"}</NativeSelectOption>)}</NativeSelect>
        </FormField>
        <FormField label="On the price list" name="active">
          <NativeSelect id="active" name="active" defaultValue={String(service?.active ?? true)} className={select}>
            <NativeSelectOption value="true">Yes</NativeSelectOption>
            <NativeSelectOption value="false">No</NativeSelectOption>
          </NativeSelect>
        </FormField>
      </div>
    </FormDialog>
  );
}
