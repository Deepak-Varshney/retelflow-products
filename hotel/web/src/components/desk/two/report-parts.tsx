import Link from "next/link";
import { cn } from "@/lib/utils";

export type ReportColumn = { label: string; right?: boolean };

/** A plain table for reports. It scrolls in its own box and prints in full. */
export function ReportTable({ columns, rows, total, empty = "Nothing in these dates." }: { columns: ReportColumn[]; rows: { key: string; cells: React.ReactNode[]; href?: string }[]; total?: React.ReactNode[]; empty?: string }) {
  if (!rows.length) return <p className="px-4 pb-5 text-sm text-muted-foreground lg:px-5">{empty}</p>;
  const cell = (i: number) => cn("px-3 py-2 first:pl-4 last:pr-4 lg:first:pl-5 lg:last:pr-5", columns[i]?.right ? "text-right tabular-nums whitespace-nowrap" : "text-left");
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full text-sm print:text-[10px]">
        <thead className="border-y bg-muted/50 text-xs text-muted-foreground"><tr>{columns.map((c, i) => <th key={c.label} scope="col" className={cn(cell(i), "font-medium whitespace-nowrap")}>{c.label}</th>)}</tr></thead>
        <tbody className="divide-y">{rows.map((r) => <tr key={r.key} className="break-inside-avoid hover:bg-muted/50">{r.cells.map((value, i) => <td key={i} className={cell(i)}>{i === 0 && r.href ? <Link href={r.href} className="font-medium hover:underline">{value}</Link> : value}</td>)}</tr>)}</tbody>
        {total && <tfoot className="border-t-2 font-semibold"><tr>{total.map((value, i) => <td key={i} className={cell(i)}>{value}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}

export function Figure({ label, value, hint, main }: { label: string; value: React.ReactNode; hint?: string; main?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 leading-tight font-semibold", main ? "text-3xl" : "text-xl")}>{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

export function Figures({ children }: { children: React.ReactNode }) {
  return <dl className="grid grid-cols-2 items-end gap-x-6 gap-y-4 rounded-xl border bg-card p-4 lg:flex lg:flex-wrap lg:gap-x-12 lg:p-5 print:flex print:border-0 print:px-0">{children}</dl>;
}
