"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { issueCertificate } from "@/actions/desk-certificates";
import { findStudents } from "@/actions/desk-lookup";
import { FormDialog, FormField, Picker, type PickerOption } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CERTIFICATE_KINDS } from "@/lib/types";
import { Choice, options } from "./shared";

function Fields({ student, today, canOverride }: { student?: PickerOption; today: string; canOverride: boolean }) {
  const [kind, setKind] = useState("bonafide");
  return (
    <>
      <FormField label="Certificate" name="kind"><Choice name="kind" value={kind} onChange={(e) => setKind(e.target.value)} options={options(CERTIFICATE_KINDS)} /></FormField>
      <FormField label="Student" name="student"><Picker name="student" search={findStudents} placeholder="Name or admission number" defaultOption={student} required /></FormField>
      <FormField label="Purpose" name="purpose" hint={kind === "bonafide" ? "Printed on the certificate, for example: opening a bank account" : undefined}><Input id="purpose" name="purpose" required={kind === "bonafide"} maxLength={150} className="h-9" /></FormField>
      {kind !== "bonafide" && <FormField label="Conduct" name="conduct"><Input id="conduct" name="conduct" defaultValue="Good" required maxLength={80} className="h-9" /></FormField>}
      {kind === "transfer" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Last day" name="leftOn"><Input id="leftOn" name="leftOn" type="date" max={today} defaultValue={today} required className="h-9" /></FormField>
            <FormField label="Reason for leaving" name="reasonForLeaving"><Input id="reasonForLeaving" name="reasonForLeaving" placeholder="Family moving to another city" required maxLength={150} className="h-9" /></FormField>
          </div>
          {canOverride && <FormField label="If fees are due, why issue it anyway?" name="overrideDues" hint="Leave empty when nothing is due. The reason is recorded."><Input id="overrideDues" name="overrideDues" maxLength={200} className="h-9" /></FormField>}
          <p className="rounded-lg bg-warning/10 px-3 py-2.5 text-sm">Issuing this marks the student as left and closes their login.</p>
        </>
      )}
    </>
  );
}

export function CertificateForm({ student, today, canOverride }: { student?: PickerOption; today: string; canOverride: boolean }) {
  const router = useRouter();
  const issue = async (form: FormData) => {
    const result = await issueCertificate(form);
    if (result.success && result.data) router.push(`/print/certificate/${result.data._id}`);
    return result;
  };
  return (
    <FormDialog trigger={<Button><Plus />Issue certificate</Button>} title="Issue certificate" action={issue} submitLabel="Issue and open" successMessage="Certificate issued">
      <Fields student={student} today={today} canOverride={canOverride} />
    </FormDialog>
  );
}
