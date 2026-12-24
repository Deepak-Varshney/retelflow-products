import { BadgeCheck, ClipboardCheck, IndianRupee, UsersRound } from "lucide-react";
import Link from "next/link";
import { apiData } from "@/api/base";
import { ChartBars, DataList, DateFilter, EmptyState, FilterSelect, Panel } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { date, money, shortDate, todayIST } from "@/lib/format";
import type { AdmissionsReport, AttendanceReport, CollectionReport, DuesReport, ExamRow, RecordsReport, ResultsReport } from "@/lib/types";
import { CsvButton } from "./csv-button";
import { BarList, say, Status, StudentLine } from "./shared";

const AGE: Record<DuesReport["ageing"][number]["bucket"], string> = { not_due: "Not due yet", "1_30": "1 to 30 days late", "31_60": "31 to 60 days late", "61_90": "61 to 90 days late", over_90: "Over 90 days late" };
const pct = (value: number | null) => (value === null ? "-" : `${value.toFixed(1)}%`);
const rupees = (paise: number) => paise / 100;

function range(params: Params) {
  const today = todayIST();
  const from = params.from || `${today.slice(0, 8)}01`;
  const to = params.to || today;
  return from <= to ? { from, to } : { from: to, to: from };
}

function Bar({ dates, children }: { dates?: { from: string; to: string }; children: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      {dates ? <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><DateFilter name="from" label="From" fallback={dates.from} />to<DateFilter name="to" label="To" fallback={dates.to} /></div> : <span />}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Totals({ items }: { items: { label: string; value: string; danger?: boolean }[] }) {
  return (
    <dl className="mb-4 grid grid-cols-2 divide-[var(--rule)] overflow-hidden rounded-xl border bg-card sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none sm:divide-x">
      {items.map((i) => <div key={i.label} className="px-4 py-3 lg:px-5"><dt className="text-xs text-muted-foreground">{i.label}</dt><dd className={`font-display text-2xl font-semibold tabular-nums ${i.danger ? "text-destructive" : ""}`}>{i.value}</dd></div>)}
    </dl>
  );
}

const failed = <Panel><EmptyState title="This report could not load" text="Change the dates or refresh the page." /></Panel>;

export async function Attendance({ params }: { params: Params }) {
  const dates = range(params);
  const report = await apiData<AttendanceReport | null>("/reports/attendance", null, dates);
  if (!report) return failed;
  const marked = report.bySection.filter((s) => s.percent !== null);
  return (
    <>
      <Bar dates={dates}><CsvButton name={`attendance-${dates.from}-${dates.to}`} head={["Section", "Students", "Attendance %", `Below ${report.minPercent}%`]} rows={report.bySection.map((s) => [s.section.label, s.strength, s.percent, s.belowMin])} /></Bar>
      <Totals items={[{ label: "Sections with attendance", value: `${marked.length} of ${report.bySection.length}` }, { label: `Students below ${report.minPercent}%`, value: String(report.bySection.reduce((n, s) => n + s.belowMin, 0)), danger: report.shortage.length > 0 }]} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Attendance by section">
          {marked.length ? <BarList max={100} rows={marked.map((s) => ({ key: s.section._id, label: s.section.label, value: s.percent ?? 0, text: pct(s.percent), hint: s.belowMin ? `${s.belowMin} below ${report.minPercent}%` : undefined }))} /> : <EmptyState icon={ClipboardCheck} title="No attendance in these dates" />}
        </Panel>
        <Panel title={`Below ${report.minPercent}%`} flush action={<CsvButton name={`shortage-${dates.from}-${dates.to}`} head={["Student", "Admission no.", "Section", "Attended", "Marked", "Percent"]} rows={report.shortage.map((s) => [s.student.name, s.student.admissionNo, s.student.section?.label ?? "", s.attended, s.total, s.percent])} />}>
          {report.shortage.length ? (
            <ul className="mt-2 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
              {report.shortage.map((s) => <li key={s.student._id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm lg:px-5"><StudentLine student={s.student} /><span className="shrink-0 text-right tabular-nums"><span className="block font-medium text-destructive">{pct(s.percent)}</span><span className="text-xs text-muted-foreground">{s.attended} of {s.total}</span></span></li>)}
            </ul>
          ) : <EmptyState icon={BadgeCheck} title="Everyone is above the minimum" />}
        </Panel>
      </div>
    </>
  );
}

const SHOWN = 100;

export async function Collection({ params }: { params: Params }) {
  const dates = range(params);
  const report = await apiData<CollectionReport | null>("/reports/collection", null, dates);
  if (!report) return failed;
  return (
    <>
      <Bar dates={dates}><CsvButton name={`collection-${dates.from}-${dates.to}`} head={["Receipt", "Date", "Student", "Admission no.", "Section", "Paid by", "Reference", "Amount (Rs)", "Collected by"]} rows={report.receipts.map((r) => [r.number, r.paidOn, r.student.name, r.student.admissionNo, r.student.section?.label ?? "", say(r.mode), r.reference, rupees(r.amountPaise), r.collectedBy])} /></Bar>
      <Totals items={[{ label: "Collected", value: money(report.totalPaise) }, { label: "Fees", value: money(report.principalPaise) }, { label: "Late fee", value: money(report.lateFeePaise) }, { label: "Receipts", value: report.count.toLocaleString("en-IN") }]} />
      {!report.count ? <Panel><EmptyState icon={IndianRupee} title="Nothing collected in these dates" /></Panel> : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel title="Collected each day"><ChartBars data={report.byDay.map((d) => ({ label: shortDate(d.date), amount: d.amountPaise }))} series={[{ key: "amount", label: "Collected" }]} format="money" /></Panel>
          <Panel title="By payment mode"><BarList rows={report.byMode.map((m) => ({ key: m.mode, label: say(m.mode), value: m.amountPaise, text: money(m.amountPaise), hint: `${m.count}` }))} /></Panel>
          <div className="lg:col-span-2">
            <DataList
              rows={report.receipts.slice(0, SHOWN)}
              empty={null}
              columns={[
                { key: "number", label: "Receipt", render: (r) => <Link href={`/print/receipt/${r._id}`} className="font-medium hover:underline">{r.number}</Link> },
                { key: "date", label: "Date", render: (r) => date(r.paidOn) },
                { key: "student", label: "Student", render: (r) => <StudentLine student={r.student} /> },
                { key: "mode", label: "Paid by", render: (r) => say(r.mode) },
                { key: "by", label: "Collected by", render: (r) => r.collectedBy },
                { key: "amount", label: "Amount", align: "right", render: (r) => money(r.amountPaise) },
              ]}
              card={(r) => <Link href={`/print/receipt/${r._id}`} className="flex items-start justify-between gap-3"><span className="min-w-0"><StudentLine student={r.student} /><span className="text-xs text-muted-foreground">{date(r.paidOn)}, {say(r.mode)}</span></span><span className="font-medium tabular-nums">{money(r.amountPaise)}</span></Link>}
            />
            {report.receipts.length > SHOWN && <p className="mt-3 text-sm text-muted-foreground">Showing the first {SHOWN} receipts. The CSV has all {report.receipts.length.toLocaleString("en-IN")}.</p>}
          </div>
        </div>
      )}
    </>
  );
}

export async function Dues() {
  const report = await apiData<DuesReport | null>("/reports/dues", null);
  if (!report) return failed;
  return (
    <>
      <Bar><CsvButton name={`dues-${todayIST()}`} head={["Section", "Billed (Rs)", "Paid (Rs)", "Balance (Rs)"]} rows={report.bySection.map((s) => [s.section.label, rupees(s.billedPaise), rupees(s.paidPaise), rupees(s.balancePaise)])} /></Bar>
      <Totals items={[{ label: "Outstanding today", value: money(report.outstandingPaise) }, { label: "Overdue", value: money(report.overduePaise), danger: report.overduePaise > 0 }]} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Panel title="How late the dues are"><BarList rows={report.ageing.map((a) => ({ key: a.bucket, label: AGE[a.bucket], value: a.amountPaise, text: money(a.amountPaise), hint: `${a.students} ${a.students === 1 ? "student" : "students"}` }))} /></Panel>
        <DataList
          rows={report.bySection.map((s) => ({ ...s, _id: s.section._id }))}
          empty={<EmptyState icon={IndianRupee} title="No invoices yet" />}
          columns={[
            { key: "section", label: "Section", render: (s) => <Link href={`/fees/dues?section=${s._id}`} className="font-medium hover:underline">{s.section.label}</Link> },
            { key: "billed", label: "Billed", align: "right", render: (s) => money(s.billedPaise) },
            { key: "paid", label: "Paid", align: "right", render: (s) => money(s.paidPaise) },
            { key: "share", label: "Paid %", align: "right", render: (s) => (s.billedPaise ? `${Math.round((s.paidPaise / s.billedPaise) * 100)}%` : "-") },
            { key: "balance", label: "Balance", align: "right", render: (s) => <span className="font-medium">{money(s.balancePaise)}</span> },
          ]}
          card={(s) => <Link href={`/fees/dues?section=${s._id}`} className="flex items-center justify-between gap-3"><span><span className="block font-medium">{s.section.label}</span><span className="text-xs text-muted-foreground tabular-nums">{money(s.paidPaise)} of {money(s.billedPaise)} paid</span></span><span className="font-medium tabular-nums">{money(s.balancePaise)}</span></Link>}
        />
      </div>
    </>
  );
}

export async function Results({ params }: { params: Params }) {
  const exams = await apiData<ExamRow[]>("/exams", [], { status: "published" });
  const exam = params.exam ?? exams.toSorted((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))[0]?._id;
  if (!exam) return <Panel><EmptyState icon={ClipboardCheck} title="No published results yet" text="Publish an exam and its analysis appears here." /></Panel>;
  const report = await apiData<ResultsReport | null>("/reports/results", null, { exam });
  if (!report) return failed;
  const appeared = report.sections.reduce((n, s) => n + s.appeared, 0);
  const passed = report.sections.reduce((n, s) => n + s.passed, 0);
  const passRate = (s: { appeared: number; passed: number }) => (s.appeared ? `${Math.round((s.passed / s.appeared) * 100)}%` : "-");
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <FilterSelect name="exam" label="Latest exam" options={exams.map((e) => ({ value: e._id, label: e.name }))} />
        <div className="flex flex-wrap gap-2">
          <CsvButton name={`results-${report.exam.name}`} head={["Section", "Appeared", "Passed", "Average %"]} rows={report.sections.map((s) => [s.section.label, s.appeared, s.passed, s.averagePercent])} />
        </div>
      </div>
      <Totals items={[{ label: report.exam.name, value: `${appeared} students` }, { label: "Passed every subject", value: String(passed) }, { label: "Pass rate", value: passRate({ appeared, passed }) }]} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <DataList
          rows={report.sections.map((s) => ({ ...s, _id: s.section._id }))}
          empty={<EmptyState title="No sections" />}
          columns={[
            { key: "section", label: "Section", render: (s) => <Link href={`/exams/${report.exam._id}?tab=results&section=${s._id}`} className="font-medium hover:underline">{s.section.label}</Link> },
            { key: "passed", label: "Passed", align: "right", render: (s) => `${s.passed} of ${s.appeared}` },
            { key: "rate", label: "Pass rate", align: "right", render: passRate },
            { key: "average", label: "Average", align: "right", render: (s) => pct(s.averagePercent) },
          ]}
          card={(s) => <Link href={`/exams/${report.exam._id}?tab=results&section=${s._id}`} className="flex items-center justify-between gap-3"><span><span className="block font-medium">{s.section.label}</span><span className="text-xs text-muted-foreground">{s.passed} of {s.appeared} passed</span></span><span className="font-medium tabular-nums">{pct(s.averagePercent)}</span></Link>}
        />
        <Panel title="Students in each grade">{report.grades.length ? <ChartBars data={report.grades.map((g) => ({ label: g.grade, count: g.count }))} series={[{ key: "count", label: "Students" }]} height={200} /> : <EmptyState title="No grades for this exam" />}</Panel>
        <div className="lg:col-span-2">
          <div className="mb-2 flex items-center justify-between gap-3"><h2 className="text-[0.95rem] font-semibold">By subject</h2><CsvButton name={`subjects-${report.exam.name}`} head={["Subject", "Average %", "Highest %", "Below pass"]} rows={report.subjects.map((s) => [s.subject, s.averagePercent, s.highestPercent, s.belowPass])} /></div>
          <DataList
            rows={report.subjects.map((s) => ({ ...s, _id: s.subject }))}
            empty={<EmptyState title="No subject marks" />}
            columns={[
              { key: "subject", label: "Subject", render: (s) => <span className="font-medium">{s.subject}</span> },
              { key: "average", label: "Average", align: "right", render: (s) => pct(s.averagePercent) },
              { key: "highest", label: "Highest", align: "right", render: (s) => pct(s.highestPercent) },
              { key: "below", label: "Below pass", align: "right", render: (s) => <span className={s.belowPass ? "text-destructive" : undefined}>{s.belowPass}</span> },
            ]}
            card={(s) => <div className="flex items-center justify-between gap-3"><span><span className="block font-medium">{s.subject}</span><span className="text-xs text-muted-foreground">Highest {pct(s.highestPercent)}, {s.belowPass} below pass</span></span><span className="font-medium tabular-nums">{pct(s.averagePercent)}</span></div>}
          />
        </div>
      </div>
    </>
  );
}

export async function Admissions({ params }: { params: Params }) {
  const dates = range(params);
  const report = await apiData<AdmissionsReport | null>("/reports/admissions", null, dates);
  if (!report) return failed;
  const total = report.stages.reduce((n, s) => n + s.count, 0);
  const enrolled = report.stages.find((s) => s.stage === "enrolled")?.count ?? 0;
  return (
    <>
      <Bar dates={dates}><CsvButton name={`admissions-${dates.from}-${dates.to}`} head={["Source", "Enquiries", "Enrolled"]} rows={report.sources.map((s) => [say(s.source), s.enquiries, s.enrolled])} /></Bar>
      <Totals items={[{ label: "Enquiries", value: String(total) }, { label: "Enrolled", value: String(enrolled) }, { label: "Enrolled of all enquiries", value: total ? `${Math.round((enrolled / total) * 100)}%` : "-" }]} />
      {!total ? <Panel><EmptyState icon={UsersRound} title="No enquiries in these dates" /></Panel> : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Panel title="Where enquiries stand now"><BarList rows={report.stages.map((s) => ({ key: s.stage, label: say(s.stage), value: s.count, text: String(s.count) }))} /></Panel>
          <Panel title="Where they came from"><BarList rows={report.sources.map((s) => ({ key: s.source, label: say(s.source), value: s.enquiries, text: String(s.enquiries), hint: `${s.enrolled} enrolled` }))} /></Panel>
          <Panel title="Why they were lost">{report.lostReasons.length ? <BarList rows={report.lostReasons.map((r) => ({ key: r.reason, label: r.reason, value: r.count, text: String(r.count) }))} /> : <EmptyState icon={BadgeCheck} title="None lost" />}</Panel>
        </div>
      )}
    </>
  );
}

export async function Records() {
  const report = await apiData<RecordsReport | null>("/reports/records", null);
  if (!report) return failed;
  return (
    <>
      <Bar><CsvButton name={`records-${todayIST()}`} head={["Student", "Admission no.", "Section", "Missing", "Data consent", "APAAR consent"]} rows={report.rows.map((r) => [r.student.name, r.student.admissionNo, r.student.section?.label ?? "", r.missing.join("; "), say(r.dataConsent), say(r.apaarConsent)])} /></Bar>
      <Totals items={[{ label: "Active students", value: String(report.total) }, { label: "Complete records", value: String(report.complete) }, { label: "Need something", value: String(report.total - report.complete) }]} />
      <DataList
        rows={report.rows.map((r) => ({ ...r, _id: r.student._id }))}
        empty={<EmptyState icon={BadgeCheck} title="Every record is complete" />}
        columns={[
          { key: "student", label: "Student", render: (r) => <Link href={`/students/${r._id}`} className="block hover:underline"><StudentLine student={r.student} /></Link> },
          { key: "missing", label: "Missing", className: "whitespace-normal", render: (r) => r.missing.join(", ") || "-" },
          { key: "data", label: "Data consent", render: (r) => <Status value={r.dataConsent} /> },
          { key: "apaar", label: "APAAR consent", render: (r) => <Status value={r.apaarConsent} /> },
        ]}
        card={(r) => <Link href={`/students/${r._id}`} className="block"><StudentLine student={r.student} /><p className="mt-1 text-sm">{r.missing.length ? `Missing: ${r.missing.join(", ")}` : "Consent not recorded"}</p></Link>}
      />
    </>
  );
}
