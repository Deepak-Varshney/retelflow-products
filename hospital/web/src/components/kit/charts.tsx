"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money } from "@/lib/format";

export type ChartPoint = Record<string, string | number>;
export type ChartSeries = { key: string; label: string; color?: string };
type Format = "number" | "money" | "percent";

const show = (value: number, format: Format) => (format === "money" ? money(value) : format === "percent" ? `${value}%` : value.toLocaleString("en-IN"));
const short = (value: number, format: Format) => {
  const n = format === "money" ? value / 100 : value;
  const text = Math.abs(n) >= 1e7 ? `${+(n / 1e7).toFixed(1)}Cr` : Math.abs(n) >= 1e5 ? `${+(n / 1e5).toFixed(1)}L` : Math.abs(n) >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(n);
  return format === "percent" ? `${text}%` : text;
};
const colour = (s: ChartSeries, i: number) => s.color ?? `var(--chart-${(i % 5) + 1})`;

type Props = { data: ChartPoint[]; series: ChartSeries[]; x?: string; format?: Format; height?: number };

const axes = (x: string, format: Format) => [
  <CartesianGrid key="grid" vertical={false} stroke="var(--border)" />,
  <XAxis key="x" dataKey={x} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} minTickGap={16} />,
  <YAxis key="y" width={44} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickFormatter={(v: number) => short(v, format)} />,
  <Tooltip
    key="tip"
    cursor={{ fill: "var(--muted)", opacity: 0.6, stroke: "var(--border)" }}
    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 13, color: "var(--popover-foreground)" }}
    formatter={(v, name) => [show(Number(v), format), name]}
  />,
];

function Legend({ series }: { series: ChartSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {series.map((s, i) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: colour(s, i) }} />{s.label}</li>)}
    </ul>
  );
}

export function ChartArea({ data, series, x = "label", format = "number", height = 220 }: Props) {
  return (
    <div>
      <Legend series={series} />
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
          {axes(x, format)}
          {series.map((s, i) => <Area key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={colour(s, i)} strokeWidth={2} fill={colour(s, i)} fillOpacity={0.12} animationDuration={500} />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartBars({ data, series, x = "label", format = "number", height = 220, stacked }: Props & { stacked?: boolean }) {
  return (
    <div>
      <Legend series={series} />
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
          {axes(x, format)}
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={colour(s, i)} stackId={stacked ? "all" : undefined} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={36} animationDuration={500} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
