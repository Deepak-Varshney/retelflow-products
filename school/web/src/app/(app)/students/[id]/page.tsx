import type { Metadata } from "next";
import Link from "next/link";
import { HeartPulse, IndianRupee } from "lucide-react";
import { api, apiData } from "@/api/base";
import { saveApaarId } from "@/actions/desk-students";
import { AttendanceMonths } from "@/components/desk/one/attendance-months";
import { InlineForm } from "@/components/desk/one/client";
import { getInstitution, getSetup, load } from "@/components/desk/one/data";
import { CallButton, LinkButton, say, TextField, WhatsAppButton } from "@/components/desk/one/fields";
import { LoginButton } from "@/components/desk/one/login-button";
import { DocumentList, EditEnrolment, EditGuardians, EditStudent, EditTransport, RecordConsent } from "@/components/desk/one/student-dialogs";
import { Avatar, DataList, Detail, EmptyState, Panel, Segmented, Stat, StatusBadge, type Tone } from "@/components/kit";
import type { Me, Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { date, dateTime, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { TERMS, type ConsentState, type FeeAccount, type InstitutionType, type InvoiceStatus, type ReportCardRow, type StudentAttendance, type StudentDetail, type TransportRoute } from "@/lib/types";

export const metadata: Metadata = { title: "Student" };

const CONSENT_TONE: Record<ConsentState, Tone> = { not_asked: "warning", given: "success", refused: "default" };
const CONSENT_TEXT: Record<ConsentState, string> = { not_asked: "Not asked yet", given: "Allowed", refused: "Not allowed" };
const INVOICE_TONE: Record<InvoiceStatus, Tone> = { due: "info", partial: "warning", paid: "success", overdue: "danger", cancelled: "default" };

export default async function StudentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const me = await requireAccess("students");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const tabs = [
    { value: "record", label: "Record" },
    { value: "family", label: "Family and logins" },
    ...(can(me, "attendance") ? [{ value: "attendance", label: "Attendance" }] : []),
    ...(can(me, "exams") ? [{ value: "results", label: "Results" }] : []),
    ...(can(me, "fees") ? [{ value: "fees", label: "Fees" }] : []),
    { value: "documents", label: "Documents and consent" },
  ];
  const tab = tabs.some((t) => t.value === query.tab) ? query.tab : "record";
  const [student, institution] = await Promise.all([load<StudentDetail>(`/students/${id}`), getInstitution()]);
  const terms = TERMS[institution.type];
  const editable = can(me, "students", "update");
  const primary = student.guardians.find((g) => g.isPrimary) ?? student.guardians[0];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={student.name} className="size-12 text-base" />
          <div className="min-w-0">
            <h1 className="text-[1.4rem] leading-tight font-semibold lg:text-[1.65rem]">{student.name}</h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span className="tabular-nums">{student.admissionNo}</span>
              {student.section && <span>{student.section.label}{student.rollNo && `, roll ${student.rollNo}`}</span>}
              {student.status !== "active" && <StatusBadge status={student.status} />}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {primary && <CallButton phone={primary.phone} name={primary.name} />}
          {primary && <WhatsAppButton phone={primary.phone} name={primary.name} />}
          {can(me, "payments", "create") && <LinkButton href={`/fees/collect?student=${id}`}><IndianRupee />Collect fees</LinkButton>}
          {editable && <EditStudent student={student} />}
        </div>
      </div>
      {student.medicalNote && <p className="mb-4 flex items-start gap-2 rounded-xl bg-warning/12 px-4 py-2.5 text-sm"><HeartPulse className="mt-0.5 size-4 shrink-0 text-warning" /><span><span className="font-medium">Medical note.</span> {student.medicalNote}</span></p>}
      <Segmented name="tab" className="mb-4" options={tabs} />

      {tab === "record" && <Record me={me} student={student} type={institution.type} editable={editable} />}
      {tab === "family" && (
        <Panel title="Guardians" action={editable && <EditGuardians student={student} />} flush>
          <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
            {student.guardians.map((g) => (
              <li key={g._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-5">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{g.name} {g.isPrimary && <StatusBadge status="primary" tone="brand" className="ml-1">Gets messages first</StatusBadge>}</p>
                  <p className="text-sm text-muted-foreground">{[say(g.relation), g.occupation, g.email].filter(Boolean).join(", ")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <CallButton phone={g.phone} name={g.name} showNumber />
                  <WhatsAppButton phone={g.phone} name={g.name} />
                  {can(me, "students", "create") && <LoginButton kind="guardians" id={g._id} name={g.name} hasLogin={g.hasLogin} page={`/students/${id}`} />}
                </div>
              </li>
            ))}
            <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-5">
              <div><p className="font-medium">{student.name}</p><p className="text-sm text-muted-foreground">{student.hasLogin ? "Has a student login" : "No student login"}</p></div>
              {can(me, "students", "create") && <LoginButton kind="students" id={id} name={student.name} hasLogin={student.hasLogin} page={`/students/${id}`} />}
            </li>
          </ul>
        </Panel>
      )}
      {tab === "attendance" && <Attendance id={id} />}
      {tab === "results" && <Results id={id} college={institution.type === "college"} title={terms.reportCard} />}
      {tab === "fees" && <Fees id={id} />}
      {tab === "documents" && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Documents received"><DocumentList id={id} documents={student.documents} today={todayIST()} editable={editable} /></Panel>
          <Panel title="Consent">
            <Consent title="Using their details for education and safety" state={student.dataConsent} note={student.dataConsentBy && `${student.dataConsentBy}, ${dateTime(student.dataConsentAt)}`}>{editable && <RecordConsent student={student} kind="dataConsent" title="Using the student's details" />}</Consent>
            <div className="mt-4 border-t border-(color:--rule) pt-4">
              <Consent title="Making an APAAR ID" state={student.apaarConsent}>{editable && <RecordConsent student={student} kind="apaarConsent" title="Making an APAAR ID" />}</Consent>
              {student.apaarConsent === "given" && (editable ? (
                <InlineForm action={saveApaarId.bind(null, id)} className="mt-4"><TextField label="APAAR ID" name="apaarId" inputMode="numeric" maxLength={20} defaultValue={student.apaarId} /></InlineForm>
              ) : <dl className="mt-4"><Detail label="APAAR ID">{student.apaarId}</Detail></dl>)}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

function Consent({ title, state, note, children }: { title: string; state: ConsentState; note?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><StatusBadge status={state} tone={CONSENT_TONE[state]}>{CONSENT_TEXT[state]}</StatusBadge>{note}</p>
      </div>
      {children}
    </div>
  );
}

async function Record({ me, student, type, editable }: { me: Me; student: StudentDetail; type: InstitutionType; editable: boolean }) {
  const now = student.enrolments.find((e) => e.status === "active");
  const [setup, routes] = await Promise.all([
    editable && now ? getSetup(now.year._id) : null,
    can(me, "transport", "update") ? apiData<TransportRoute[]>("/transport/routes", []) : [],
  ]);
  const section = setup?.sections.find((s) => s._id === student.section?._id);
  const peers = setup?.sections.filter((s) => section && s.level._id === section.level._id && s.year._id === section.year._id && s.status === "active") ?? [];
  const electives = setup?.subjects.filter((s) => section && s.level._id === section.level._id && s.elective && s.active) ?? [];
  const bus = student.transport;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="grid gap-4">
        <Panel title="Details">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Detail label="Date of birth">{date(student.dob)}</Detail>
            <Detail label="Gender">{say(student.gender)}</Detail>
            <Detail label="Blood group">{student.bloodGroup}</Detail>
            <Detail label="Admitted on">{date(student.admittedOn)}</Detail>
            {student.leftOn && <Detail label="Left on">{date(student.leftOn)}</Detail>}
            <Detail label="Previous school">{student.previousSchool}</Detail>
            {student.feeCategory && <Detail label="Fee category">{say(student.feeCategory)}</Detail>}
            {student.socialCategory && <Detail label="Social category">{say(student.socialCategory)}</Detail>}
            {student.penNumber !== undefined && <Detail label="PEN">{student.penNumber}</Detail>}
            <Detail label="Attendance this year">{student.attendancePercent !== null && `${student.attendancePercent}%`}</Detail>
            <div className="col-span-2 sm:col-span-3"><Detail label="Address">{student.address}</Detail></div>
          </dl>
        </Panel>
        <Panel title="Classes" flush>
          <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
            {student.enrolments.map((e) => (
              <li key={e._id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm lg:px-5">
                <div><p className="font-medium">{e.section.label}{e.rollNo && <span className="font-normal text-muted-foreground">, roll {e.rollNo}</span>}</p><p className="text-xs text-muted-foreground">{e.year.name}, from {date(e.from)}{e.to && ` to ${date(e.to)}`}{e.electives.length > 0 && `. Electives: ${e.electives.map((x) => x.name).join(", ")}`}</p></div>
                <span className="flex items-center gap-2">{e.status === "active" && peers.length > 0 && <EditEnrolment student={student} sections={peers} subjects={electives} rollLabel={TERMS[type].rollNo} />}<StatusBadge status={e.status} tone={e.status === "active" ? "success" : "default"}>{e.status === "active" ? "Now" : say(e.status)}</StatusBadge></span>
              </li>
            ))}
            {!student.enrolments.length && <li className="px-4 py-3 text-sm text-muted-foreground lg:px-5">Not in any section.</li>}
          </ul>
        </Panel>
      </div>
      <div className="grid gap-4">
        <Panel title="Brothers and sisters">
          {student.siblings.length ? <ul className="grid gap-1">{student.siblings.map((s) => <li key={s._id}><Link href={`/students/${s._id}`} className="-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-muted"><Avatar name={s.name} className="size-8" /><span><span className="block font-medium">{s.name}</span><span className="text-xs text-muted-foreground">{s.section?.label ?? s.admissionNo}</span></span></Link></li>)}</ul> : <p className="text-sm text-muted-foreground">None here. A child with the same guardian phone is linked by itself.</p>}
        </Panel>
        <Panel title="School bus" action={can(me, "transport", "update") && (routes.length || bus ? <EditTransport student={student} routes={routes} /> : <LinkButton href="/transport" variant="ghost" size="sm">Add a route</LinkButton>)}>
          {bus ? <dl className="grid grid-cols-2 gap-4"><Detail label="Route">{bus.route.name}</Detail><Detail label="Stop">{bus.stop.name}</Detail><Detail label="Pick-up">{bus.stop.pickupTime}</Detail><Detail label="Drop">{bus.stop.dropTime}</Detail></dl> : <p className="text-sm text-muted-foreground">Does not use the bus.</p>}
        </Panel>
      </div>
    </div>
  );
}

async function Attendance({ id }: { id: string }) {
  const record = await load<StudentAttendance>(`/attendance/student/${id}`);
  const { counts, percent, minPercent } = record;
  const low = percent !== null && percent < minPercent;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Attendance" value={percent === null ? "-" : `${percent}%`} hint={`Minimum is ${minPercent}%`} tone={low ? "danger" : "success"} />
        <Stat label="Present" value={counts.present + counts.late} hint={counts.late ? `${counts.late} late` : `of ${counts.total} marked`} />
        <Stat label="Absent" value={counts.absent} />
        <Stat label="On leave" value={counts.leave} hint="Counts as not attended" />
      </div>
      {record.bySubject.length > 0 && (
        <Panel title="By subject">
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {record.bySubject.map((s) => <li key={s.subject._id} className="flex justify-between gap-3 border-b border-(color:--rule) pb-2 text-sm"><span>{s.subject.name}</span><span className="tabular-nums"><span className="text-muted-foreground">{s.attended} of {s.total}</span> <span className={s.percent < minPercent ? "font-medium text-destructive" : "font-medium"}>{s.percent}%</span></span></li>)}
          </ul>
        </Panel>
      )}
      <Panel title={`${date(record.from)} to ${date(record.to)}`}><AttendanceMonths days={record.days} /></Panel>
    </div>
  );
}

async function Results({ id, college, title }: { id: string; college: boolean; title: string }) {
  const cards = await load<Paged<ReportCardRow>>("/report-cards", { student: id, limit: 50 });
  const score = (r: ReportCardRow) => (college && r.sgpa !== null ? `SGPA ${r.sgpa}` : r.percent !== null ? `${r.percent}%` : "-");
  return (
    <DataList
      rows={cards.items}
      href={(r) => `/print/report-card/${r._id}`}
      empty={<EmptyState title="No results yet" text="Results show here after an exam is published." />}
      columns={[
        { key: "exam", label: "Exam", render: (r) => r.exam.name },
        { key: "score", label: "Result", align: "right", render: score },
        { key: "grade", label: "Grade", render: (r) => r.grade || "-" },
        { key: "result", label: "", render: (r) => r.result !== "not_applicable" && <StatusBadge status={r.result} tone={r.result === "pass" ? "success" : "warning"}>{say(r.result)}</StatusBadge> },
        { key: "on", label: "Published", render: (r) => date(r.publishedAt) },
        { key: "print", label: "", align: "right", render: (r) => <LinkButton href={`/print/report-card/${r._id}`} variant="outline" size="sm">{title}</LinkButton> },
      ]}
      card={(r) => <div className="flex items-center justify-between gap-3"><div><p className="font-medium">{r.exam.name}</p><p className="text-sm text-muted-foreground">{date(r.publishedAt)}</p></div><p className="text-right font-medium tabular-nums">{score(r)}<span className="block text-sm font-normal text-muted-foreground">{r.grade}</span></p></div>}
    />
  );
}

async function Fees({ id }: { id: string }) {
  const result = await api<FeeAccount>(`/fees/account/${id}`);
  if (!result.success) return <Panel><p className="text-sm text-muted-foreground">{result.message}</p></Panel>;
  const account = result.data;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Balance" value={money(account.balancePaise)} tone={account.balancePaise ? "warning" : "success"} hint={account.balancePaise ? "Including late fee" : "All clear"} />
        <Stat label="Overdue" value={money(account.overduePaise)} tone={account.overduePaise ? "danger" : "default"} />
      </div>
      <DataList
        rows={account.invoices}
        empty={<EmptyState title="No invoices yet" />}
        columns={[
          { key: "title", label: "Invoice", render: (v) => <span className="font-medium">{v.title}<span className="block text-xs font-normal text-muted-foreground tabular-nums">{v.number}</span></span> },
          { key: "due", label: "Due on", render: (v) => date(v.dueDate) },
          { key: "net", label: "Amount", align: "right", render: (v) => money(v.netPaise) },
          { key: "paid", label: "Paid", align: "right", render: (v) => money(v.paidPaise) },
          { key: "late", label: "Late fee", align: "right", render: (v) => (v.lateFeeDuePaise ? money(v.lateFeeDuePaise) : "-") },
          { key: "balance", label: "Balance", align: "right", render: (v) => <span className="font-medium">{money(v.balancePaise)}</span> },
          { key: "status", label: "Status", render: (v) => <StatusBadge status={v.status} tone={INVOICE_TONE[v.status]} /> },
        ]}
        card={(v) => <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium">{v.title}</p><p className="text-sm text-muted-foreground">Due {date(v.dueDate)}, {money(v.netPaise)}</p></div><div className="text-right"><p className="font-medium tabular-nums">{money(v.balancePaise)}</p><StatusBadge status={v.status} tone={INVOICE_TONE[v.status]} /></div></div>}
      />
      {account.receipts.length > 0 && (
        <Panel title="Receipts" flush>
          <ul className="divide-y divide-(--rule) border-t border-(color:--rule)">
            {account.receipts.map((r) => <li key={r._id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-sm lg:px-5"><span className="min-w-0"><span className="block font-medium tabular-nums">{money(r.amountPaise)} <span className="font-normal text-muted-foreground">{say(r.mode)}</span></span><span className="block truncate text-xs text-muted-foreground">{r.number}, {date(r.paidOn)}{r.status === "cancelled" && ", cancelled"}</span></span><LinkButton href={`/print/receipt/${r._id}`} variant="ghost" size="sm">Print</LinkButton></li>)}
          </ul>
        </Panel>
      )}
    </div>
  );
}
