import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type Column<T> = { key: string; label: string; render: (row: T) => React.ReactNode; className?: string; align?: "right" };

/**
 * A table from 768px, stacked rows below it. `card` draws one phone row.
 * With `href`, the first column and the whole phone row open the record.
 */
export function DataList<T extends { _id: string }>({ rows, columns, href, card, empty }: { rows: T[]; columns: Column<T>[]; href?: (row: T) => string; card: (row: T) => React.ReactNode; empty: React.ReactNode }) {
  if (!rows.length) return <div className="rounded-xl border bg-card">{empty}</div>;
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="hidden md:block print:block">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {columns.map((c) => <TableHead key={c.key} className={cn("h-10 px-4 text-xs text-muted-foreground", c.align === "right" && "text-right", c.className)}>{c.label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row._id} className="relative">
                {columns.map((c, i) => (
                  <TableCell key={c.key} className={cn("px-4 py-2.5", c.align === "right" && "text-right tabular-nums", c.className)}>
                    {i === 0 && href ? <Link href={href(row)} className="font-medium hover:underline">{c.render(row)}</Link> : c.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y md:hidden print:hidden">
        {rows.map((row) => (
          <li key={row._id}>{href ? <Link href={href(row)} className="block px-4 py-3.5 transition-colors active:bg-muted">{card(row)}</Link> : <div className="px-4 py-3.5">{card(row)}</div>}</li>
        ))}
      </ul>
    </div>
  );
}
