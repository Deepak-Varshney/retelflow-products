import { AlertTriangle } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { DrugSchedule } from "@/lib/types";
import { expiryText } from "./stock-math";

const daysTo = (day: string, today: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);

/** Expiry in words as well as colour. Red is kept for clinical danger, so stock uses amber. */
export function Expiry({ day, today, alertDays = 90, className }: { day: string; today: string; alertDays?: number; className?: string }) {
  const left = daysTo(day, today);
  const near = left <= alertDays;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap tabular-nums", near && "font-medium text-warning", className)}>
      {near && <AlertTriangle className="size-3.5 shrink-0" />}
      {expiryText(day)}
      {near && <span className="font-normal">{left < 0 ? "expired" : left === 0 ? "last day" : `${left} days left`}</span>}
    </span>
  );
}

export function ScheduleBadge({ schedule }: { schedule: DrugSchedule }) {
  return schedule === "none" ? null : <StatusBadge status="schedule" tone={schedule === "H" ? "info" : "warning"}>Schedule {schedule}</StatusBadge>;
}

export type MeterRow = { key: string; name: string; value: number; text: string; hint?: string };

/** Named rows with a bar on one shared scale. The figure is always written, so the bar is never the only way to read it. */
export function MeterList({ rows, max }: { rows: MeterRow[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{r.name}</span>
            <span className="shrink-0 tabular-nums">{r.hint && <span className="mr-2 text-xs text-muted-foreground">{r.hint}</span>}<span className="font-medium">{r.text}</span></span>
          </div>
          <div aria-hidden className="mt-1.5 h-2 rounded-full bg-muted">
            <div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.max(0, Math.min(100, (r.value / top) * 100))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export type Cell = React.ReactNode;

/** A plain figures table. The first column is text, the rest align right, and it scrolls inside its own box. */
export function FigureTable({ head, rows, foot, empty = "Nothing in these dates" }: { head: string[]; rows: Cell[][]; foot?: Cell[]; empty?: string }) {
  if (!rows.length) return <p className="px-4 pt-2 pb-5 text-sm text-muted-foreground lg:px-5">{empty}</p>;
  const side = (i: number) => cn("px-4 py-2 lg:px-5", i > 0 && "text-right tabular-nums");
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">{head.map((h, i) => <TableHead key={h} className={cn("h-9 px-4 text-xs text-muted-foreground lg:px-5", i > 0 && "text-right")}>{h}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, r) => <TableRow key={r}>{row.map((cell, i) => <TableCell key={i} className={side(i)}>{cell}</TableCell>)}</TableRow>)}
        {foot && <TableRow className="border-t-2 font-semibold hover:bg-transparent">{foot.map((cell, i) => <TableCell key={i} className={side(i)}>{cell}</TableCell>)}</TableRow>}
      </TableBody>
    </Table>
  );
}

/** The figures behind a chart, closed until asked for. */
export function ChartFigures({ head, rows }: { head: string[]; rows: Cell[][] }) {
  return (
    <details className="group mt-3 text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground lg:min-h-8">
        <span className="group-open:hidden">Show the figures</span>
        <span className="hidden group-open:inline">Hide the figures</span>
      </summary>
      <div className="-mx-4 mt-1 max-h-72 overflow-y-auto border-t lg:-mx-5"><FigureTable head={head} rows={rows} /></div>
    </details>
  );
}
