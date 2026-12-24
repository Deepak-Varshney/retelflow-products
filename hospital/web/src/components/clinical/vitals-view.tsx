import { time, dateTime } from "@/lib/format";
import type { Vitals } from "@/lib/types";
import { cn } from "@/lib/utils";
import { dayIST, readings, VITAL_FIELDS, type VitalKey } from "./util";

/** One set of readings in a line that wraps. Nothing is coloured: the reader decides what a number means. */
export function Readings({ vitals, className }: { vitals: Vitals; className?: string }) {
  return (
    <dl className={cn("flex flex-wrap gap-x-5 gap-y-2", className)}>
      {readings(vitals).map((r) => (
        <div key={r.label}>
          <dt className="text-xs text-muted-foreground">{r.label}</dt>
          <dd className="leading-tight"><span className="font-display text-lg font-bold tabular-nums">{r.value}</span> <span className="text-xs text-muted-foreground">{r.unit}</span></dd>
        </div>
      ))}
    </dl>
  );
}

export const takenBy = (v: Vitals) => `${dayIST(v.at) === dayIST(new Date()) ? time(v.at) : dateTime(v.at)}, ${v.by.name}`;

const LINES: { label: string; unit: string; keys: VitalKey[] }[] = [
  ...VITAL_FIELDS.filter((f) => ["tempF", "pulse", "spo2", "respRate", "sugarMgDl", "weightKg"].includes(f.key)).map((f) => ({ label: f.label, unit: f.unit, keys: [f.key] })),
  { label: "Blood pressure", unit: "mmHg", keys: ["bpSys", "bpDia"] },
];

/** A small line for each reading taken at least twice, on its own scale. */
export function VitalLines({ vitals }: { vitals: Vitals[] }) {
  const sets = vitals.filter((v) => !v.voided).sort((a, b) => a.at.localeCompare(b.at));
  const charts = LINES.map((line) => ({ ...line, points: sets.filter((v) => line.keys.every((k) => v[k] !== null)) })).filter((c) => c.points.length > 1);
  if (!charts.length) return <p className="text-sm text-muted-foreground">A line appears here once a reading has been taken twice.</p>;
  return (
    <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
      {charts.map((c) => {
        const all = c.points.flatMap((v) => c.keys.map((k) => v[k] as number));
        const [low, high] = [Math.min(...all), Math.max(...all)];
        const [start, end] = [Date.parse(c.points[0].at), Date.parse(c.points[c.points.length - 1].at)];
        const x = (v: Vitals) => 4 + ((Date.parse(v.at) - start) / (end - start || 1)) * 232;
        const y = (n: number) => (high === low ? 30 : 54 - ((n - low) / (high - low)) * 48);
        const last = c.points[c.points.length - 1];
        const text = (v: Vitals) => c.keys.map((k) => v[k]).join("/");
        return (
          <li key={c.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-muted-foreground">{c.label}</span>
              <span className="text-xs text-muted-foreground"><span className="font-display text-base font-bold text-foreground tabular-nums">{text(last)}</span> {c.unit}</span>
            </div>
            <svg viewBox="0 0 240 60" preserveAspectRatio="none" className="mt-1 h-16 w-full overflow-visible" role="img" aria-label={`${c.label}: ${c.points.map((v) => `${text(v)} at ${dateTime(v.at)}`).join("; ")}`}>
              {c.keys.map((k) => <polyline key={k} points={c.points.map((v) => `${x(v)},${y(v[k] as number)}`).join(" ")} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
              {c.points.flatMap((v) => c.keys.map((k) => <line key={`${v._id}${k}`} x1={x(v)} x2={x(v)} y1={y(v[k] as number)} y2={y(v[k] as number)} stroke="var(--brand)" strokeWidth="7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />))}
            </svg>
            <div className="flex justify-between text-xs text-muted-foreground tabular-nums"><span>{dateTime(c.points[0].at)}</span><span>{low === high ? low : `${low} to ${high}`}</span><span>{dateTime(last.at)}</span></div>
          </li>
        );
      })}
    </ul>
  );
}
