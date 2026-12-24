import { saveEnquiry } from "@/actions/desk-enquiries";
import { FormDialog, FormField } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { ENQUIRY_SOURCES, GENDERS, type EnquiryDetail, type Level } from "@/lib/types";
import { choices, fromRefs, SelectField, TextField, type Choice } from "./fields";

export function EnquiryForm({ enquiry, levels, levelName, people, trigger }: { enquiry?: EnquiryDetail; levels: Level[]; levelName: string; people: Choice[]; trigger: React.ReactElement }) {
  const owner = enquiry?.assignedTo;
  const owners = owner && !people.some((p) => p.value === owner._id) ? [{ value: owner._id, label: owner.name }, ...people] : people;
  return (
    <FormDialog trigger={trigger} wide title={enquiry ? "Edit enquiry" : "New enquiry"} description={enquiry ? undefined : "Name and phone are enough to start. The rest can wait for the visit."} action={saveEnquiry.bind(null, enquiry?._id ?? null)} submitLabel={enquiry ? "Save" : "Add enquiry"} successMessage={enquiry ? "Saved" : "Enquiry added"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Parent or guardian" name="guardianName" defaultValue={enquiry?.guardianName} required maxLength={120} autoFocus />
        <TextField label="Phone" name="phone" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" title="10 digit mobile number" maxLength={10} defaultValue={enquiry?.phone.slice(-10)} required />
        <TextField label="Student" name="studentName" defaultValue={enquiry?.studentName} required maxLength={120} />
        <SelectField label={levelName} name="level" options={fromRefs(levels)} placeholder="Not decided" defaultValue={enquiry?.level?._id} />
        <SelectField label="Heard from" name="source" options={choices(ENQUIRY_SOURCES)} defaultValue={enquiry?.source ?? "phone"} />
        <TextField label="Next follow-up" name="followUpOn" type="date" defaultValue={enquiry?.followUpOn ?? ""} />
        <SelectField label="Handled by" name="assignedTo" options={owners} placeholder="Nobody yet" defaultValue={owner?._id ?? (enquiry ? "" : people[0]?.value)} />
        <TextField label="Email" name="email" type="email" defaultValue={enquiry?.email} />
        <TextField label="Date of birth" name="dob" type="date" defaultValue={enquiry?.dob ?? ""} />
        <SelectField label="Gender" name="gender" options={choices(GENDERS)} placeholder="Not noted" defaultValue={enquiry?.gender ?? ""} />
        <TextField label="Previous school" name="previousSchool" defaultValue={enquiry?.previousSchool} fieldClass="sm:col-span-2" />
        <FormField label="Address" name="address" className="sm:col-span-2"><Textarea id="address" name="address" rows={2} maxLength={300} defaultValue={enquiry?.address} /></FormField>
      </div>
    </FormDialog>
  );
}
