import type { Me } from "@/lib/base-types";
import { date } from "@/lib/format";
import { TERMS, type Institution, type ReportCard, type ReportLine } from "@/lib/types";
import { Fact, SchoolHead, Sheet, Signatures } from "./paper";
import { say } from "./shared";
import { cn } from "@/lib/utils";

const mark = (l: ReportLine, value: number | null) => (l.state === "absent" ? "AB" : l.state === "exempt" ? "EX" : (value ?? "-"));
const two = (value: number | null) => (value === null ? "-" : value.toFixed(2));
const one = (value: number | null) => (value === null ? "-" : value.toFixed(1));

function Marks({ card, college }: { card: ReportCard; college: boolean }) {
  const parts = card.lines.find((l) => l.components.length)?.components ?? [];
  const internal = card.lines.some((l) => l.maxInternal > 0);
  const total = (l: ReportLine) => (l.state === "scored" ? (l.theory ?? 0) + (l.internal ?? 0) : null);
  const tight = card.lines.length > 10;
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className={cn("w-full border-collapse text-center tabular-nums [&_td]:border [&_td]:border-foreground/35 [&_td]:px-1.5 [&_th]:border [&_th]:border-foreground/35 [&_th]:px-1.5 [&_th]:py-1.5 [&_th]:align-bottom [&_th]:text-xs [&_th]:font-semibold", tight ? "text-xs [&_td]:py-1" : "[&_td]:py-1.5")}>
        <thead className="bg-muted">
          <tr>
            <th className="!text-left">{college ? "Course" : "Subject"}</th>
            {college && <th>Credits</th>}
            {parts.map((c) => <th key={c.exam}>{c.exam}<span className="block font-normal">{c.weight}%</span></th>)}
            <th>{internal ? "Theory" : "Marks"}</th>
            {internal && <th>Internal</th>}
            {internal && <th>Total</th>}
            <th>Out of</th>
            {!college && <th>Percent</th>}
            <th>Grade</th>
            {college && <th>Grade point</th>}
            {college && <th>Credit points</th>}
          </tr>
        </thead>
        <tbody>
          {card.lines.map((l) => (
            <tr key={l.subject} className="break-inside-avoid">
              <td className="!text-left font-medium">{l.subject}</td>
              {college && <td>{l.credits}</td>}
              {parts.map((c, i) => <td key={c.exam}>{one(l.components[i]?.percent ?? null)}</td>)}
              <td>{mark(l, l.theory)}</td>
              {internal && <td>{l.maxInternal ? mark(l, l.internal) : "-"}</td>}
              {internal && <td className="font-medium">{mark(l, total(l))}</td>}
              <td>{l.maxTheory + l.maxInternal}</td>
              {!college && <td>{l.state === "exempt" ? "EX" : one(l.percent)}</td>}
              <td className={cn("font-semibold", !l.passed && l.state !== "exempt" && "underline underline-offset-2")}>{l.grade || "-"}</td>
              {college && <td>{l.state === "exempt" ? "EX" : l.point}</td>}
              {college && <td>{l.state === "exempt" ? "EX" : l.credits * l.point}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReportCardSheet({ card, me, institution }: { card: ReportCard; me: Me; institution: Institution | null }) {
  const type = institution?.type ?? "school";
  const college = type === "college";
  const terms = TERMS[type];
  const skills = card.skills.filter((s) => s.level);
  const hasMarks = card.assessment === "marks" && card.lines.length > 0;
  const credits = card.lines.filter((l) => l.state !== "exempt").reduce((n, l) => n + l.credits, 0);
  const codes = [card.lines.some((l) => l.state === "absent") && "AB: absent, counted as zero", card.lines.some((l) => l.state === "exempt") && "EX: exempt, not counted", card.lines.some((l) => !l.passed && l.state !== "exempt") && "Underlined grade: below the pass mark"].filter(Boolean).join(".  ");
  const summary: [string, React.ReactNode][] = !hasMarks
    ? []
    : college
      ? [["Credits", credits], ["SGPA", two(card.sgpa)], ["CGPA", two(card.cgpa)], ["Result", say(card.result)]]
      : [["Marks", `${card.obtained} of ${card.max}`], ["Percent", card.percent === null ? "-" : `${two(card.percent)}%`], ["Grade", card.grade || "-"], ["Result", say(card.result)]];
  return (
    <Sheet>
      <SchoolHead me={me} institution={institution} title={terms.reportCard} sub={`${card.exam.name}, ${card.year}`} />
      <dl className="mb-5 grid gap-x-8 gap-y-1.5 border-y py-3 sm:grid-cols-2 print:grid-cols-2">
        <Fact label="Name">{card.student.name}</Fact>
        <Fact label="Admission no.">{card.student.admissionNo}</Fact>
        <Fact label={college ? "Programme" : "Class"}>{card.student.section?.label}</Fact>
        <Fact label={terms.rollNo}>{card.student.rollNo}</Fact>
        <Fact label="Date of birth">{date(card.dob)}</Fact>
        <Fact label="Guardian">{card.guardianName}</Fact>
      </dl>
      {hasMarks && <Marks card={card} college={college} />}
      {summary.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 border border-foreground/35 text-center sm:grid-cols-4 print:grid-cols-4">
          {summary.map(([label, value]) => <div key={label} className="px-2 py-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-display text-base font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
      )}
      {codes && <p className="mt-2 text-xs text-muted-foreground">{codes}.</p>}
      {skills.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-1.5 text-sm font-semibold">Skills</h2>
          <dl className="grid gap-x-8 sm:grid-cols-2 print:grid-cols-2">
            {skills.map((s) => <div key={s.name} className="flex justify-between gap-4 border-b py-1.5"><dt>{s.name}</dt><dd className="font-medium">{s.level && say(s.level)}</dd></div>)}
          </dl>
        </section>
      )}
      <dl className="mt-5 grid gap-2">
        {card.attendancePercent !== null && <Fact label="Attendance">{one(card.attendancePercent)}%</Fact>}
        {card.remark && <Fact label="Remark">{card.remark}</Fact>}
      </dl>
      <Signatures names={[{ label: terms.classTeacher, name: card.classTeacher }, { label: "Guardian" }, { label: "Principal", name: institution?.principalName }]} />
      <p className="mt-3 text-center text-[0.65rem] text-muted-foreground">Published on {date(card.publishedAt)}</p>
    </Sheet>
  );
}
