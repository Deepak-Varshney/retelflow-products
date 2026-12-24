/** Ranked amounts in one colour. Every value is written out, so the bar only helps the eye. */
export function DataBars({ rows }: { rows: { key: string; label: string; value: number; text: string; hint?: string }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0">{r.label}{r.hint && <span className="ml-2 text-xs text-muted-foreground">{r.hint}</span>}</span><span className="font-medium tabular-nums">{r.text}</span></div>
          <div aria-hidden className="mt-1.5 h-1.5 rounded-r bg-muted"><div className="h-full rounded-r bg-chart-1" style={{ width: `${Math.max(0, r.value / top) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
