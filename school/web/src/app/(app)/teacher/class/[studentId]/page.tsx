import type { Metadata } from "next";
import { HeartPulse, Phone } from "lucide-react";
import { api } from "@/api/base";
import { Avatar } from "@/components/kit/avatar";
import { Detail } from "@/components/kit/layout";
import { StatusBadge } from "@/components/kit/status-badge";
import { AttendanceView } from "@/components/mobile/attendance-view";
import { Back } from "@/components/mobile/back";
import { Problem } from "@/components/mobile/problem";
import { resultText } from "@/components/mobile/report";
import { Block, Line, Two } from "@/components/mobile/ruled";
import { say } from "@/components/mobile/say";
import type { Paged } from "@/lib/base-types";
import { date } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { ReportCardRow, StudentAttendance, StudentDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Student" };

export default async function TeacherStudentPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await params;
  const id = encodeURIComponent(studentId);
  const [, result, attendance, cards] = await Promise.all([
    requireAccess("students"),
    api<StudentDetail>(`/students/${id}`),
    api<StudentAttendance>(`/attendance/student/${id}`),
    api<Paged<ReportCardRow>>("/report-cards", { query: { student: studentId, limit: 20 } }),
  ]);
  if (!result.success)
    return (
      <>
        <Back href="/teacher/class">Students</Back>
        <Problem title="This student did not load" message={result.message} />
      </>
    );
  const s = result.data;
  return (
    <>
      <Back href={s.section ? `/teacher/class?section=${s.section._id}` : "/teacher/class"}>Students</Back>
      <header className="mb-4 flex items-center gap-3.5">
        <Avatar name={s.name} className="size-14 text-lg" />
        <div className="min-w-0">
          <h1 className="text-[1.5rem] leading-tight font-bold break-words">{s.name}</h1>
          <p className="text-sm text-muted-foreground">{[s.section?.label, s.rollNo !== null && `roll no. ${s.rollNo}`, s.admissionNo].filter(Boolean).join(", ")}</p>
        </div>
      </header>

      {s.medicalNote && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/8 px-4 py-3">
          <HeartPulse className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="min-w-0"><h2 className="text-sm font-semibold">Medical note</h2><p className="text-sm break-words">{s.medicalNote}</p></div>
        </div>
      )}

      <div className="grid gap-6">
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Block title="Family">
            {s.guardians.map((g) => (
              <Line key={g._id} className="pr-2">
                <Two top={g.name} bottom={`${say(g.relation)}${g.isPrimary ? ", first contact" : ""}`} />
                {g.phone && <a href={`tel:+91${g.phone}`} className="press flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium text-primary tabular-nums"><Phone className="size-4" />Call</a>}
              </Line>
            ))}
          </Block>
          <Block title="Results">
            {!cards.success ? (
              <p className="px-4 py-3.5 text-sm text-destructive">{cards.message}</p>
            ) : cards.data.items.length ? (
              cards.data.items.map((c) => (
                <Line key={c._id} href={`/print/report-card/${c._id}`}>
                  <Two top={c.exam.name} bottom={resultText(c)} />
                  {c.result !== "not_applicable" && <StatusBadge status={c.result}>{say(c.result)}</StatusBadge>}
                </Line>
              ))
            ) : (
              <p className="px-4 py-3.5 text-sm text-muted-foreground">Results show here after the school publishes them.</p>
            )}
          </Block>
        </div>
        <section>
          <h2 className="mb-2 px-1 text-[1.05rem] font-semibold">Attendance</h2>
          {attendance.success ? <AttendanceView data={attendance.data} /> : <p className="rounded-xl border bg-card px-4 py-3.5 text-sm text-destructive">{attendance.message}</p>}
        </section>
        <section className="rounded-xl border bg-card p-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Detail label="Date of birth">{date(s.dob)}</Detail>
            <Detail label="Blood group">{s.bloodGroup}</Detail>
            <Detail label="Bus stop">{s.transport ? s.transport.stop.name : "Does not use the bus"}</Detail>
            <Detail label="Electives">{s.enrolments.find((e) => e.status === "active")?.electives.map((e) => e.name).join(", ")}</Detail>
            {s.siblings.length > 0 && <Detail label="Brothers and sisters">{s.siblings.map((b) => `${b.name}${b.section ? ` (${b.section.label})` : ""}`).join(", ")}</Detail>}
          </dl>
        </section>
      </div>
    </>
  );
}
