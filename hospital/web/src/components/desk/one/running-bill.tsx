import { label, money, shortDate } from "@/lib/format";
import type { Charge, RunningBill } from "@/lib/types";
import { CancelCharge } from "./stay-actions";

type BedRun = RunningBill["bedDays"][number] & { to: string; days: number; sumPaise: number };

/** Neighbouring days in the same bed at the same rate become one line. */
function bedRuns(days: RunningBill["bedDays"]) {
  const runs: BedRun[] = [];
  for (const day of days) {
    const last = runs.at(-1);
    if (last && last.ward === day.ward && last.bedLabel === day.bedLabel && last.ratePaise === day.ratePaise) {
      last.to = day.date;
      last.days += 1;
      last.sumPaise += day.totalPaise;
    } else runs.push({ ...day, to: day.date, days: 1, sumPaise: day.totalPaise });
  }
  return runs;
}

const line = "flex min-h-11 items-center gap-3 px-4 py-1.5 text-sm lg:min-h-10 lg:px-5";
const heading = "flex justify-between bg-muted/60 px-4 py-1.5 text-xs font-normal tracking-normal text-muted-foreground lg:px-5";

function Sub({ children }: { children: React.ReactNode }) {
  return <span className="block text-xs text-muted-foreground">{children}</span>;
}

export function RunningBillLines({ bill, page, canCancel }: { bill: RunningBill; page: string; canCancel: boolean }) {
  const charges = bill.charges.filter((c) => c.status !== "cancelled" && c.kind !== "bed");
  const kinds = [...new Set(charges.map((c) => c.kind))];
  const bedTotal = bill.bedDays.reduce((sum, d) => sum + d.totalPaise, 0);
  const tax = bill.bedDays.reduce((sum, d) => sum + d.taxPaise, 0) + charges.reduce((sum, c) => sum + c.taxPaise, 0);
  const sumOf = (rows: Charge[]) => rows.reduce((sum, c) => sum + c.totalPaise, 0);

  return (
    <div>
      {bill.bedDays.length > 0 && (
        <section>
          <h3 className={heading}><span>Bed and nursing</span><span className="tabular-nums">{money(bedTotal)}</span></h3>
          <ul className="divide-y">
            {bedRuns(bill.bedDays).map((r) => (
              <li key={r.date} className={line}>
                <span className="min-w-0 flex-1">{r.ward}, bed {r.bedLabel}<Sub>{shortDate(r.date)}{r.days > 1 && ` to ${shortDate(r.to)}`}, {r.days} x {money(r.ratePaise)}</Sub></span>
                <span className="tabular-nums">{money(r.sumPaise)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {kinds.map((kind) => {
        const rows = charges.filter((c) => c.kind === kind);
        return (
          <section key={kind}>
            <h3 className={heading}><span>{label(kind)}</span><span className="tabular-nums">{money(sumOf(rows))}</span></h3>
            <ul className="divide-y">
              {rows.map((c) => (
                <li key={c._id} className={line}>
                  <span className="min-w-0 flex-1">{c.name}<Sub>{shortDate(c.date)}, {c.qty} x {money(c.unitPaise)}{c.by && `, ${c.by.name}`}</Sub></span>
                  <span className="tabular-nums">{money(c.totalPaise)}</span>
                  {canCancel && c.kind === "service" && c.status === "open" && <CancelCharge charge={c} page={page} />}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!bill.bedDays.length && !charges.length && <p className="px-4 pb-5 text-sm text-muted-foreground lg:px-5">No charges yet. Bed days, tests, medicines and services add themselves here.</p>}
      <dl className="grid gap-1 border-t px-4 py-3 text-sm tabular-nums lg:px-5">
        {tax > 0 && <div className="flex justify-between text-muted-foreground"><dt>GST included</dt><dd>{money(tax)}</dd></div>}
        <div className="flex justify-between"><dt>Total so far</dt><dd>{money(bill.totalPaise)}</dd></div>
        <div className="flex justify-between"><dt>Deposit</dt><dd>- {money(bill.depositPaise)}</dd></div>
        <div className="flex items-baseline justify-between pt-1 font-medium"><dt>{bill.balancePaise < 0 ? "Deposit left over" : "To collect"}</dt><dd className="font-display text-xl font-semibold">{money(Math.abs(bill.balancePaise))}</dd></div>
      </dl>
    </div>
  );
}
