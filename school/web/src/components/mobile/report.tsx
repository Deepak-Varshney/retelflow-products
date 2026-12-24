import Link from "next/link";
import { Printer } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";
import { Button } from "@/components/ui/button";
import { shortDate, roomLabel } from "@/lib/format";
import type { ExamPaper, ReportCard, ReportCardRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { clock, dueText, percentText, say } from "./say";
import { Block, Line, RuledPage, RuledRow, Two } from "./ruled";

const marksText = (line: ReportCard["lines"][number]) => {
  if (line.state === "absent") return "AB";
  if (line.state === "exempt") return "EX";
  return `${(line.theory ?? 0) + (line.internal ?? 0)} of ${line.maxTheory + line.maxInternal}`;
};

/** A published result: the total first, then one ruled row per subject with its grade in the margin. */
export function ReportView({ card }: { card: ReportCard }) {
  const college = card.sgpa !== null;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold break-words">{card.exam.name}</h2>
            <p className="text-[0.8125rem] text-muted-foreground">{card.year}. Published {shortDate(card.publishedAt)}</p>
          </div>
          {card.result !== "not_applicable" && <StatusBadge status={card.result}>{say(card.result)}</StatusBadge>}
        </div>
        {card.assessment === "marks" && (
          <dl className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
            <div>
              <dt className="text-[0.8125rem] text-muted-foreground">{college ? "SGPA" : "Overall"}</dt>
              <dd className="font-display text-[2.6rem] leading-none font-bold tabular-nums">{college ? card.sgpa!.toFixed(2) : percentText(card.percent)}</dd>
            </div>
            {college ? (
              <div><dt className="text-[0.8125rem] text-muted-foreground">CGPA</dt><dd className="font-display text-2xl leading-tight font-semibold tabular-nums">{card.cgpa?.toFixed(2) ?? "-"}</dd></div>
            ) : (
              <div><dt className="text-[0.8125rem] text-muted-foreground">Grade</dt><dd className="font-display text-2xl leading-tight font-semibold">{card.grade || "-"}</dd></div>
            )}
            <div><dt className="text-[0.8125rem] text-muted-foreground">Marks</dt><dd className="font-display text-2xl leading-tight font-semibold tabular-nums">{card.obtained} of {card.max}</dd></div>
          </dl>
        )}
        {card.skills.some((s) => s.level) && (
          <ul className="mt-5 grid gap-2 border-t border-rule pt-4 text-sm">
            {card.skills.filter((s) => s.level).map((s) => <li key={s.name} className="flex items-center justify-between gap-3">{s.name}<StatusBadge status={s.level!}>{say(s.level!)}</StatusBadge></li>)}
          </ul>
        )}
        {card.remark && (
          <figure className="mt-5 border-t border-rule pt-4">
            <blockquote className="text-pretty break-words">{card.remark}</blockquote>
            {card.classTeacher && <figcaption className="mt-1 text-[0.8125rem] text-muted-foreground">{card.classTeacher}</figcaption>}
          </figure>
        )}
        <Button variant="outline" size="lg" className="mt-5 w-full sm:w-auto" nativeButton={false} render={<Link href={`/print/report-card/${card._id}`} />}><Printer />Open to print</Button>
      </section>
      {card.lines.length > 0 && (
        <RuledPage>
          {card.lines.map((line) => (
            <RuledRow key={line.subject} mark={<span className={cn("font-display text-lg font-semibold", line.passed || line.state === "exempt" ? "text-foreground" : "text-destructive")}>{line.grade || "-"}</span>}>
              <Two top={line.subject} bottom={line.credits > 0 ? `${line.credits} credits` : line.maxInternal > 0 && line.state === "scored" ? `Theory ${line.theory ?? "-"}, internal ${line.internal ?? "-"}` : undefined} />
              <span className={cn("shrink-0 font-medium tabular-nums", !line.passed && line.state !== "exempt" && "text-destructive")}>{marksText(line)}</span>
            </RuledRow>
          ))}
        </RuledPage>
      )}
    </div>
  );
}

export const resultText = (row: Pick<ReportCardRow, "sgpa" | "percent" | "grade" | "result">) =>
  row.sgpa !== null ? `SGPA ${row.sgpa.toFixed(2)}` : row.percent !== null ? `${percentText(row.percent)}${row.grade ? `, grade ${row.grade}` : ""}` : "Remarks and skills";

export function DateSheet({ papers, today }: { papers: ExamPaper[]; today: string }) {
  return (
    <Block title="Coming papers">
      {papers.map((p) => (
        <Line key={p._id}>
          <Two top={p.subject.name} bottom={`${p.exam.name}${p.room ? `. ${roomLabel(p.room)}` : ""}`} />
          <span className="shrink-0 text-right text-sm leading-snug">
            <span className="block font-medium">{p.date ? dueText(p.date, today).replace(/^Due /, "").replace(/^./, (c) => c.toUpperCase()) : "Date not set"}</span>
            {p.startTime && <span className="block text-[0.8125rem] text-muted-foreground">{clock(p.startTime)}</span>}
          </span>
        </Line>
      ))}
    </Block>
  );
}
