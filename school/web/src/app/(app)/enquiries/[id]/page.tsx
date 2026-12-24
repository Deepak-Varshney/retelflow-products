import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, UserPlus } from "lucide-react";
import { addEnquiryNote } from "@/actions/desk-enquiries";
import { InlineForm } from "@/components/desk/one/client";
import { enquiryPeople, getInstitution, getSetup, load } from "@/components/desk/one/data";
import { DeleteEnquiryButton, FollowUpDate, LostButton, StagePath } from "@/components/desk/one/enquiry-controls";
import { EnquiryForm } from "@/components/desk/one/enquiry-form";
import { CallButton, LinkButton, say, WhatsAppButton } from "@/components/desk/one/fields";
import { Detail, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/can";
import { date, dateTime, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { TERMS, type EnquiryDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("enquiries");
  const { id } = await params;
  const [enquiry, setup, institution, people] = await Promise.all([load<EnquiryDetail>(`/enquiries/${id}`), getSetup(), getInstitution(), enquiryPeople(me)]);
  const open = enquiry.stage !== "enrolled";
  const editable = can(me, "enquiries", "update") && open;
  const notes = [...enquiry.notes].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <>
      <PageHeader title={enquiry.studentName} description={`${enquiry.number}, received ${date(enquiry.createdAt)} from ${say(enquiry.source).toLowerCase()}`}>
        <CallButton phone={enquiry.phone} name={enquiry.guardianName} showNumber />
        <WhatsAppButton phone={enquiry.phone} name={enquiry.guardianName} showLabel />
        {editable && <EnquiryForm enquiry={enquiry} levels={setup.levels} levelName={TERMS[institution.type].level} people={people} trigger={<Button variant="outline"><Pencil />Edit</Button>} />}
        {open && can(me, "students", "create") && <LinkButton href={`/students/new?enquiry=${id}`}><UserPlus />Enrol</LinkButton>}
      </PageHeader>

      {enquiry.stage === "lost" ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm"><StatusBadge status="lost" /> <span className="min-w-0 flex-1">{enquiry.lostReason}</span></div>
      ) : enquiry.student ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
          <StatusBadge status="enrolled" tone="success" />
          <span className="min-w-0 flex-1">{enquiry.student.admissionNo}{enquiry.student.section && `, ${enquiry.student.section.label}`}</span>
          <Link href={`/students/${enquiry.student._id}`} className="font-medium text-brand hover:underline">Open student record</Link>
        </div>
      ) : null}
      {open && <div className="mb-4"><StagePath id={id} stage={enquiry.stage} editable={editable} /></div>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="Calls and notes" className="order-2 lg:order-1">
          {can(me, "enquiries", "update") && (
            <InlineForm action={addEnquiryNote.bind(null, id)} submitLabel="Add note" successMessage="Note added" resetOnSuccess className="gap-2">
              <Textarea name="text" aria-label="Note" required maxLength={1000} rows={2} placeholder="What was said, and what they asked for" />
            </InlineForm>
          )}
          {notes.length ? (
            <ol className="mt-5 divide-y divide-(--rule) border-t border-(color:--rule)">
              {notes.map((n) => <li key={n._id} className="py-3"><p className="text-sm break-words whitespace-pre-line">{n.text}</p><p className="mt-1 text-xs text-muted-foreground">{n.by}, {dateTime(n.at)}</p></li>)}
            </ol>
          ) : <p className="mt-4 text-sm text-muted-foreground">No notes yet. The first call starts the history.</p>}
        </Panel>

        <div className="order-1 grid gap-4 lg:order-2">
          {open && enquiry.stage !== "lost" && <Panel title="Next follow-up"><FollowUpDate id={id} value={enquiry.followUpOn} today={todayIST()} editable={editable} /></Panel>}
          <Panel title="Details">
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Parent or guardian">{enquiry.guardianName}</Detail>
              <Detail label="Phone">{enquiry.phone}</Detail>
              <Detail label={TERMS[institution.type].level}>{enquiry.level?.name}</Detail>
              <Detail label="Date of birth">{enquiry.dob && date(enquiry.dob)}</Detail>
              <Detail label="Gender">{enquiry.gender && say(enquiry.gender)}</Detail>
              <Detail label="Handled by">{enquiry.assignedTo?.name}</Detail>
              <Detail label="Email">{enquiry.email}</Detail>
              <Detail label="Previous school">{enquiry.previousSchool}</Detail>
              <div className="col-span-2"><Detail label="Address">{enquiry.address}</Detail></div>
            </dl>
            {editable && (
              <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
                {enquiry.stage !== "lost" && <LostButton id={id} />}
                {can(me, "enquiries", "delete") && <DeleteEnquiryButton id={id} />}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
