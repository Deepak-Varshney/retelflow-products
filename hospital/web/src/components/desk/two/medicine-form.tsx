"use client";

import { saveMedicine } from "@/actions/pharmacy";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Result } from "@/lib/base-types";
import { label } from "@/lib/format";
import { DRUG_SCHEDULES, MEDICINE_FORMS, TAX_RATES, type Medicine } from "@/lib/types";

const select = "w-full [&>select]:h-9";

export function MedicineForm({ medicine, packFixed, trigger, onSaved }: { medicine?: Medicine; packFixed?: boolean; trigger: React.ReactElement; onSaved?: (medicine: Medicine) => void }) {
  const save = async (form: FormData): Promise<Result> => {
    const result = await saveMedicine(medicine?._id ?? null, form);
    if (result.success && result.data) onSaved?.(result.data);
    return result;
  };
  return (
    <FormDialog trigger={trigger} wide title={medicine ? medicine.name : "Add a medicine"} description={medicine ? undefined : "Stock comes in through a purchase, with its batch and expiry."} action={save} submitLabel={medicine ? "Save" : "Add medicine"}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FormField label="Brand name" name="name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={medicine?.name} maxLength={120} required className="h-9" /></FormField>
        <FormField label="Strength" name="strength"><Input id="strength" name="strength" defaultValue={medicine?.strength} placeholder="500 mg" maxLength={40} className="h-9" /></FormField>
        <FormField label="Generic name" name="generic" className="sm:col-span-2"><Input id="generic" name="generic" defaultValue={medicine?.generic} maxLength={160} required className="h-9" /></FormField>
        <FormField label="Form" name="form">
          <NativeSelect id="form" name="form" defaultValue={medicine?.form ?? "tablet"} className={select}>{MEDICINE_FORMS.map((f) => <NativeSelectOption key={f} value={f}>{label(f)}</NativeSelectOption>)}</NativeSelect>
        </FormField>
        <FormField label="Manufacturer" name="manufacturer"><Input id="manufacturer" name="manufacturer" defaultValue={medicine?.manufacturer} maxLength={120} className="h-9" /></FormField>
        <FormField label="Drug schedule" name="schedule">
          <NativeSelect id="schedule" name="schedule" defaultValue={medicine?.schedule ?? "none"} className={select}>{DRUG_SCHEDULES.map((s) => <NativeSelectOption key={s} value={s}>{s === "none" ? "Not scheduled" : `Schedule ${s}`}</NativeSelectOption>)}</NativeSelect>
        </FormField>
        <FormField label="GST" name="taxRate">
          <NativeSelect id="taxRate" name="taxRate" defaultValue={String(medicine?.taxRate ?? 5)} className={select}>{TAX_RATES.map((r) => <NativeSelectOption key={r} value={r}>{r}%</NativeSelectOption>)}</NativeSelect>
        </FormField>
        <FormField label="Sold by" name="unit" hint="The smallest thing you sell"><Input id="unit" name="unit" defaultValue={medicine?.unit} placeholder="tablet" maxLength={20} required className="h-9" /></FormField>
        <FormField label="Units in a pack" name="unitsPerPack" hint={packFixed ? "Fixed, because stock has been received" : undefined}><Input id="unitsPerPack" name="unitsPerPack" type="number" min={1} step={1} inputMode="numeric" defaultValue={medicine?.unitsPerPack ?? 10} readOnly={packFixed} required className="h-9 read-only:bg-muted" /></FormField>
        <FormField label="Reorder at, in units" name="reorderUnits"><Input id="reorderUnits" name="reorderUnits" type="number" min={0} step={1} inputMode="numeric" defaultValue={medicine?.reorderUnits ?? 0} className="h-9" /></FormField>
        <FormField label="Rack" name="rack"><Input id="rack" name="rack" defaultValue={medicine?.rack} maxLength={20} className="h-9" /></FormField>
        <FormField label="HSN" name="hsn"><Input id="hsn" name="hsn" defaultValue={medicine?.hsn} inputMode="numeric" maxLength={10} className="h-9" /></FormField>
        <FormField label="In use" name="active">
          <NativeSelect id="active" name="active" defaultValue={String(medicine?.active ?? true)} className={select}>
            <NativeSelectOption value="true">Yes</NativeSelectOption>
            <NativeSelectOption value="false">No, hide it from sale</NativeSelectOption>
          </NativeSelect>
        </FormField>
        <FormField label="Allergy words" name="allergyGroups" className="sm:col-span-2 lg:col-span-3" hint="Extra words the allergy check compares with a patient's recorded allergies, separated by commas. The check matches text only."><Input id="allergyGroups" name="allergyGroups" defaultValue={medicine?.allergyGroups.join(", ")} placeholder="penicillin" maxLength={200} className="h-9" /></FormField>
      </div>
    </FormDialog>
  );
}
