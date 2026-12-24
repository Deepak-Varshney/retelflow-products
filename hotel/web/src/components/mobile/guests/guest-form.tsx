import { saveGuest } from "@/actions/guests";
import { FormDialog, FormField } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { GUEST_TAGS, LABELS, type Guest } from "@/lib/types";

export function GuestForm({ guest, trigger }: { guest?: Guest; trigger: React.ReactElement }) {
  const input = (name: keyof Guest & string, label: string, props?: React.ComponentProps<"input">) => (
    <FormField label={label} name={name}><Input id={name} name={name} defaultValue={String(guest?.[name] ?? "")} maxLength={200} className="h-9" {...props} /></FormField>
  );
  return (
    <FormDialog wide trigger={trigger} title={guest ? guest.name : "Add a guest"} action={saveGuest.bind(null, guest?._id ?? null)} submitLabel={guest ? "Save" : "Add guest"}>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("name", "Name", { required: true })}
        {input("phone", "Phone", { type: "tel" })}
        {input("email", "Email", { type: "email" })}
        {input("nationality", "Nationality", { defaultValue: guest?.nationality || "Indian", required: true })}
        <FormField label="Gender" name="gender">
          <NativeSelect id="gender" name="gender" defaultValue={guest?.gender ?? ""} className="w-full [&>select]:h-9">
            <NativeSelectOption value="">Not given</NativeSelectOption>
            <NativeSelectOption value="female">Female</NativeSelectOption>
            <NativeSelectOption value="male">Male</NativeSelectOption>
            <NativeSelectOption value="other">Other</NativeSelectOption>
          </NativeSelect>
        </FormField>
        {input("city", "City")}
        {input("address", "Address")}
        {input("stateName", "State")}
        {input("company", "Company")}
        {input("gstin", "GSTIN", { maxLength: 15, autoCapitalize: "characters" })}
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Tags</legend>
        <div className="flex flex-wrap gap-2">
          {GUEST_TAGS.map((tag) => (
            <label key={tag} className="press relative flex h-11 cursor-pointer items-center rounded-full border px-4 text-sm has-checked:border-primary has-checked:bg-accent has-checked:font-medium has-checked:text-accent-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
              <input type="checkbox" name="tags" value={tag} defaultChecked={guest?.tags.includes(tag)} className="absolute inset-0 cursor-pointer opacity-0" />{LABELS[tag]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormField label="What they like" name="preferences"><Textarea id="preferences" name="preferences" defaultValue={guest?.preferences} maxLength={500} placeholder="Quiet room, extra pillow, tea without sugar" /></FormField>
      <FormField label="Private notes" name="notes" hint="Staff only. The guest never sees this."><Textarea id="notes" name="notes" defaultValue={guest?.notes} maxLength={500} /></FormField>
    </FormDialog>
  );
}
