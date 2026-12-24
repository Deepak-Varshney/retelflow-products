import { saveHospitalSettings } from "@/actions/setup";
import { DisplayLink } from "@/components/desk/two/display-link";
import { Detail, FormDialog, FormField, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { getMe } from "@/lib/session";
import type { HospitalSettings } from "@/lib/types";

const YesNo = ({ name, value, yes, no }: { name: string; value: boolean; yes: string; no: string }) => (
  <NativeSelect id={name} name={name} defaultValue={String(value)} className="w-full [&>select]:h-9">
    <NativeSelectOption value="true">{yes}</NativeSelectOption>
    <NativeSelectOption value="false">{no}</NativeSelectOption>
  </NativeSelect>
);

/** Hospital settings. The defaults come from the server, which also checks every value. */
export async function ProductSettings({ settings, editable }: { settings: Record<string, unknown>; editable: boolean }) {
  const me = await getMe();
  const s: HospitalSettings = {
    registrationNo: "", drugLicenceNo: "", printHeader: "", printFooter: "", privacyNotice: "",
    lateGraceMinutes: 15, maxDiscountPct: 10, labPayFirst: false, ipdMedicineTaxExempt: true, expiryAlertDays: 90,
    ...(settings as Partial<HospitalSettings>),
  };
  return (
    <>
      <Panel
        title="Hospital"
        action={editable && (
          <FormDialog wide trigger={<Button variant="outline" size="sm">Edit</Button>} title="Hospital settings" action={saveHospitalSettings} successMessage="Settings saved">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Hospital registration number" name="registrationNo"><Input id="registrationNo" name="registrationNo" defaultValue={s.registrationNo} maxLength={60} className="h-9" /></FormField>
              <FormField label="Drug licence number" name="drugLicenceNo"><Input id="drugLicenceNo" name="drugLicenceNo" defaultValue={s.drugLicenceNo} maxLength={60} className="h-9" /></FormField>
              <FormField label="Warn before expiry, days" name="expiryAlertDays"><Input id="expiryAlertDays" name="expiryAlertDays" type="number" min={1} max={365} required defaultValue={s.expiryAlertDays} className="h-9" /></FormField>
              <FormField label="Late arrival allowed, minutes" name="lateGraceMinutes" hint="A patient this late still keeps their slot's place"><Input id="lateGraceMinutes" name="lateGraceMinutes" type="number" min={0} max={120} required defaultValue={s.lateGraceMinutes} className="h-9" /></FormField>
              <FormField label="Discount without approval, %" name="maxDiscountPct" hint="More than this needs someone with discount approval"><Input id="maxDiscountPct" name="maxDiscountPct" type="number" min={0} max={100} required defaultValue={s.maxDiscountPct} className="h-9" /></FormField>
              <FormField label="Lab payment" name="labPayFirst"><YesNo name="labPayFirst" value={s.labPayFirst} yes="Before the sample" no="Any time" /></FormField>
              <FormField label="Medicines for inpatients" name="ipdMedicineTaxExempt" hint="A common reading is exempt. Confirm it with your CA."><YesNo name="ipdMedicineTaxExempt" value={s.ipdMedicineTaxExempt} yes="No GST" no="Charge GST" /></FormField>
              <FormField label="Text at the top of prints" name="printHeader" className="sm:col-span-2"><Textarea id="printHeader" name="printHeader" maxLength={300} defaultValue={s.printHeader} /></FormField>
              <FormField label="Text at the bottom of prints" name="printFooter" className="sm:col-span-2 lg:col-span-3"><Textarea id="printFooter" name="printFooter" maxLength={300} defaultValue={s.printFooter} /></FormField>
              <FormField label="Privacy notice" name="privacyNotice" hint="Shown at registration. Have it checked by a lawyer." className="sm:col-span-2 lg:col-span-3"><Textarea id="privacyNotice" name="privacyNotice" maxLength={2000} rows={5} defaultValue={s.privacyNotice} /></FormField>
            </div>
          </FormDialog>
        )}
      >
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Hospital registration number">{s.registrationNo}</Detail>
          <Detail label="Drug licence number">{s.drugLicenceNo}</Detail>
          <Detail label="Warn before expiry">{s.expiryAlertDays} days</Detail>
          <Detail label="Late arrival allowed">{s.lateGraceMinutes} minutes</Detail>
          <Detail label="Discount without approval">Up to {s.maxDiscountPct}%</Detail>
          <Detail label="Lab payment">{s.labPayFirst ? "Before the sample" : "Any time"}</Detail>
          <Detail label="Medicines for inpatients">{s.ipdMedicineTaxExempt ? "No GST" : "GST is charged"}</Detail>
          <Detail label="Text at the top of prints"><span className="whitespace-pre-line">{s.printHeader}</span></Detail>
          <Detail label="Text at the bottom of prints"><span className="whitespace-pre-line">{s.printFooter}</span></Detail>
          <div className="sm:col-span-2 lg:col-span-3"><Detail label="Privacy notice">{s.privacyNotice && <span className="line-clamp-4 whitespace-pre-line">{s.privacyNotice}</span>}</Detail></div>
        </dl>
      </Panel>
      <Panel title="Waiting-room screen">
        <p className="mb-3 text-sm text-muted-foreground">Open this on the TV in the waiting room. It shows token numbers only, never names, and needs no login.</p>
        <DisplayLink path={`/display/${me.org.slug}`} />
      </Panel>
    </>
  );
}
