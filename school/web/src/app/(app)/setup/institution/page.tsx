import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { saveInstitutionForm } from "@/actions/desk-setup";
import { InlineForm } from "@/components/desk/one/client";
import { CopyLink } from "@/components/desk/one/copy-link";
import { getInstitution } from "@/components/desk/one/data";
import { CheckField, choices, say, SelectField, TextField } from "@/components/desk/one/fields";
import { PeriodEditor } from "@/components/desk/one/period-editor";
import { FormField, PageHeader, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import { INSTITUTION_TYPES, LATE_FEE_KINDS, WEEKDAYS } from "@/lib/types";

export const metadata: Metadata = { title: "Institution" };

const PARTS = [["identity", "Identity"], ["attendance", "Attendance"], ["bells", "Bell times"], ["fees", "Late fee and UPI"], ["enquiry", "Enquiry form"], ["library", "Library"], ["print", "Prints and skills"]] as const;
const rupees = (paise: number) => (paise ? String(paise / 100) : "");

export default async function InstitutionPage() {
  const me = await requireAccess("settings");
  const i = await getInstitution();
  const editable = can(me, "settings", "update");
  const form = { action: saveInstitutionForm, disabled: !editable };
  const word = i.type === "college" ? "college" : "school";

  return (
    <>
      <PageHeader title="Institution" description={editable ? "Each part saves by itself." : "You can read this. An administrator can change it."} />
      <div className="grid items-start gap-4 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Parts of this page" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-20 lg:mx-0 lg:grid lg:px-0">
          {PARTS.map(([id, label]) => <a key={id} href={`#${id}`} className="press flex h-11 shrink-0 items-center rounded-lg border bg-card px-3 text-sm hover:bg-muted lg:h-9 lg:border-transparent lg:bg-transparent">{label}</a>)}
        </nav>
        <div className="grid min-w-0 gap-4 [&>div]:scroll-mt-20">
          <div id="identity">
            <Panel title="Identity">
              <InlineForm {...form} className="sm:grid-cols-2">
                <TextField label="Name" name="name" defaultValue={i.name} required maxLength={160} fieldClass="sm:col-span-2" />
                <SelectField label="Type" name="type" options={choices(INSTITUTION_TYPES)} defaultValue={i.type} hint="Fixed once students are added" />
                <TextField label={i.type === "college" ? "University" : "Board"} name="board" defaultValue={i.board} maxLength={80} />
                <TextField label="Affiliation number" name="affiliationNo" defaultValue={i.affiliationNo} maxLength={60} />
                <TextField label="UDISE code" name="udiseCode" defaultValue={i.udiseCode} maxLength={40} />
                <TextField label="Head of the institution" name="principalName" defaultValue={i.principalName} maxLength={100} />
                <TextField label="Phone" name="phone" type="tel" defaultValue={i.phone} maxLength={30} />
                <TextField label="Email" name="email" type="email" defaultValue={i.email} />
                <FormField label="Address" name="address" className="sm:col-span-2"><Textarea id="address" name="address" rows={2} maxLength={300} defaultValue={i.address} /></FormField>
              </InlineForm>
            </Panel>
          </div>

          <div id="attendance">
            <Panel title="Attendance">
              <InlineForm {...form} className="sm:grid-cols-3">
                <SelectField label="Marked" name="attendanceMode" options={[{ value: "daily", label: "Once a day" }, { value: "period", label: "In every period" }]} defaultValue={i.attendanceMode} />
                <TextField label="Teachers can change it until" name="attendanceLockTime" type="time" required defaultValue={i.attendanceLockTime} hint="On the same day" />
                <TextField label="Minimum attendance %" name="minAttendancePercent" type="number" min={0} max={100} required defaultValue={i.minAttendancePercent} />
                <fieldset className="sm:col-span-3">
                  <legend className="mb-1.5 text-sm font-medium">Working days</legend>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAYS.map((d) => (
                      <label key={d.value} className="relative flex min-h-11 min-w-13 cursor-pointer items-center justify-center rounded-lg border border-input px-3 text-sm has-checked:border-primary has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand has-focus-visible:ring-3 has-focus-visible:ring-ring/50 lg:min-h-9">
                        <input type="checkbox" name="workingDays" value={d.value} defaultChecked={i.workingDays.includes(d.value)} className="absolute inset-0 cursor-pointer opacity-0" />
                        {d.short}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </InlineForm>
            </Panel>
          </div>

          <div id="bells"><Panel title="Bell times"><PeriodEditor periods={i.periods} editable={editable} /></Panel></div>

          <div id="fees" className="grid gap-4 xl:grid-cols-2">
            <Panel title="Late fee">
              <InlineForm {...form} className="grid-cols-2">
                <SelectField label="Rule" name="lateFeeKind" options={LATE_FEE_KINDS.map((k) => ({ value: k, label: k === "flat" ? "One fixed amount" : k === "none" ? "No late fee" : say(k) }))} defaultValue={i.lateFee.kind} fieldClass="col-span-2" />
                <TextField label="Amount (₹)" name="lateFeeAmount" inputMode="decimal" defaultValue={rupees(i.lateFee.amountPaise)} />
                <TextField label="Free days after due date" name="graceDays" type="number" min={0} max={365} defaultValue={i.lateFee.graceDays} />
                <TextField label="Highest late fee (₹)" name="lateFeeCap" inputMode="decimal" defaultValue={rupees(i.lateFee.capPaise)} hint="Empty means no limit" fieldClass="col-span-2" />
              </InlineForm>
            </Panel>
            <Panel title="UPI payments">
              <InlineForm {...form}>
                <TextField label="UPI ID" name="upiId" defaultValue={i.upiId} maxLength={100} autoCapitalize="none" autoComplete="off" hint="Empty hides UPI from families" />
                <TextField label="Name on the UPI account" name="upiPayeeName" defaultValue={i.upiPayeeName} maxLength={100} hint="Families see this before they pay" />
              </InlineForm>
            </Panel>
          </div>

          <div id="enquiry">
            <Panel title="Online enquiry form" action={i.enquirySlug && i.enquiryOpen && <span className="flex gap-2"><CopyLink path={`/enquire/${i.enquirySlug}`} /><Button nativeButton={false} variant="outline" size="icon" aria-label="Open the form" render={<a href={`/enquire/${i.enquirySlug}`} target="_blank" rel="noreferrer" />}><ExternalLink /></Button></span>}>
              <InlineForm {...form} className="sm:grid-cols-2">
                <TextField label="Link name" name="enquirySlug" defaultValue={i.enquirySlug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Small letters, numbers and hyphens" autoCapitalize="none" hint="The form opens at /enquire/ followed by this name" />
                <CheckField label="Form is open" hint={`Parents can send enquiries to the ${word} without a login`} name="enquiryOpen" defaultChecked={i.enquiryOpen} className="sm:pt-6" />
              </InlineForm>
            </Panel>
          </div>

          <div id="library">
            <Panel title="Library">
              <InlineForm {...form} className="grid-cols-2">
                <TextField label="Days a book can stay out" name="libraryLoanDays" type="number" min={1} max={365} required defaultValue={i.libraryLoanDays} />
                <TextField label="Fine for each late day (₹)" name="libraryFine" inputMode="decimal" defaultValue={rupees(i.libraryFinePerDayPaise)} />
              </InlineForm>
            </Panel>
          </div>

          <div id="print">
            <Panel title="Prints and skills">
              <InlineForm {...form} className="sm:grid-cols-2">
                <FormField label="Line at the bottom of receipts" name="receiptFooter"><Textarea id="receiptFooter" name="receiptFooter" rows={5} maxLength={300} defaultValue={i.receiptFooter} /></FormField>
                <FormField label="Skills on report cards" name="skills" hint="One on each line, up to 12. Class teachers rate these."><Textarea id="skills" name="skills" rows={5} defaultValue={i.skills.join("\n")} /></FormField>
              </InlineForm>
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
