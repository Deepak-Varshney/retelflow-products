"use client";

import { saveSupplier } from "@/actions/pharmacy";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Result } from "@/lib/base-types";
import type { Supplier } from "@/lib/types";

export function SupplierForm({ supplier, trigger, onSaved }: { supplier?: Supplier; trigger: React.ReactElement; onSaved?: (supplier: Supplier) => void }) {
  const save = async (form: FormData): Promise<Result> => {
    const result = await saveSupplier(supplier?._id ?? null, form);
    if (result.success && result.data) onSaved?.(result.data);
    return result;
  };
  return (
    <FormDialog trigger={trigger} title={supplier ? supplier.name : "Add a supplier"} action={save} submitLabel={supplier ? "Save" : "Add supplier"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" name="name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={supplier?.name} maxLength={120} required className="h-9" /></FormField>
        <FormField label="Phone" name="phone"><Input id="phone" name="phone" type="tel" defaultValue={supplier?.phone} className="h-9" /></FormField>
        <FormField label="Drug licence number" name="drugLicenceNo"><Input id="drugLicenceNo" name="drugLicenceNo" defaultValue={supplier?.drugLicenceNo} maxLength={60} className="h-9" /></FormField>
        <FormField label="GSTIN" name="gstin"><Input id="gstin" name="gstin" defaultValue={supplier?.gstin} maxLength={15} className="h-9 uppercase" /></FormField>
        <FormField label="In use" name="active">
          <NativeSelect id="active" name="active" defaultValue={String(supplier?.active ?? true)} className="w-full [&>select]:h-9">
            <NativeSelectOption value="true">Yes</NativeSelectOption>
            <NativeSelectOption value="false">No</NativeSelectOption>
          </NativeSelect>
        </FormField>
        <FormField label="Address" name="address" className="sm:col-span-2"><Input id="address" name="address" defaultValue={supplier?.address} maxLength={200} className="h-9" /></FormField>
      </div>
    </FormDialog>
  );
}
