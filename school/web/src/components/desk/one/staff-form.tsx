import { saveStaff } from "@/actions/desk-staff";
import { FormDialog, FormField } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { STAFF_KINDS, type LeaveType, type StaffDetail } from "@/lib/types";
import { choices, SelectField, TextField } from "./fields";

export function StaffForm({ staff, today, trigger }: { staff?: StaffDetail; today: string; trigger: React.ReactElement }) {
  const allowed = (type: LeaveType, fallback: number) => staff?.balances.find((b) => b.type === type)?.allowed ?? fallback;
  return (
    <FormDialog trigger={trigger} wide title={staff ? `Edit ${staff.name}` : "Add a staff member"} description={staff ? undefined : "Lessons are given in Academics. A login can be made after saving."} action={saveStaff.bind(null, staff?._id ?? null)} submitLabel={staff ? "Save" : "Add staff member"} successMessage={staff ? "Saved" : "Staff member added"}>
      <div className="grid gap-4 sm:grid-cols-6">
        <TextField label="Full name" name="name" defaultValue={staff?.name} required maxLength={120} autoFocus fieldClass="sm:col-span-3" />
        <TextField label="Phone" name="phone" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" title="10 digit mobile number" maxLength={10} defaultValue={staff?.phone.slice(-10)} required fieldClass="sm:col-span-3" />
        <SelectField label="Work" name="kind" options={choices(STAFF_KINDS)} defaultValue={staff?.kind ?? "teaching"} fieldClass="sm:col-span-2" />
        <TextField label="Designation" name="designation" defaultValue={staff?.designation} maxLength={80} fieldClass="sm:col-span-2" />
        <TextField label="Department" name="department" defaultValue={staff?.department} maxLength={80} fieldClass="sm:col-span-2" />
        <TextField label="Joined on" name="joinedOn" type="date" defaultValue={staff?.joinedOn ?? today} required fieldClass="sm:col-span-2" />
        <TextField label="Email" name="email" type="email" defaultValue={staff?.email} fieldClass="sm:col-span-2" />
        <TextField label="Qualification" name="qualification" defaultValue={staff?.qualification} maxLength={120} fieldClass="sm:col-span-2" />
        <FormField label="Address" name="address" className="sm:col-span-6"><Textarea id="address" name="address" rows={2} maxLength={300} defaultValue={staff?.address} /></FormField>
        <TextField label="Casual leave a year" name="casual" type="number" min={0} max={365} defaultValue={allowed("casual", 12)} fieldClass="sm:col-span-2" />
        <TextField label="Sick leave a year" name="sick" type="number" min={0} max={365} defaultValue={allowed("sick", 10)} fieldClass="sm:col-span-2" />
        <TextField label="Earned leave a year" name="earned" type="number" min={0} max={365} defaultValue={allowed("earned", 0)} fieldClass="sm:col-span-2" />
      </div>
    </FormDialog>
  );
}
