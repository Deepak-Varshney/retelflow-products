import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, IndianRupee, PackageCheck, PackageMinus, Pill, ShoppingBasket } from "lucide-react";
import { EmptyState, LiveRefresh, PageHeader, Panel, SearchInput, Stat, StatusBadge } from "@/components/kit";
import { CountUp, Reveal } from "@/components/motion";
import { Expiry } from "@/components/desk/two/bits";
import { load } from "@/components/desk/two/load";
import { unitText } from "@/components/desk/two/stock-math";
import { Button } from "@/components/ui/button";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime, todayIST, time } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { HospitalSettings, PharmacyHome, PrescriptionToDispense } from "@/lib/types";

export const metadata: Metadata = { title: "Pharmacy" };

export default async function PharmacyPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("sales", "create");
  const q = (await searchParams).q ?? "";
  // A search also finds prescriptions of the last month, for people who come back later.
  const [home, found] = await Promise.all([load<PharmacyHome>("/home/pharmacy"), q ? load<PrescriptionToDispense[]>("/prescriptions/to-dispense", { q }) : null]);
  const today = todayIST();
  const alertDays = (me.org.settings as Partial<HospitalSettings>).expiryAlertDays ?? 90;
  const waiting = home.prescriptions.filter((p) => !p.dispensed).sort((a, b) => a.signedAt.localeCompare(b.signedAt));
  const shown = found ?? waiting;
  const detail = can(me, "purchases");

  return (
    <>
      <LiveRefresh />
      <PageHeader title="Pharmacy">
        {detail && <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/pharmacy/purchases/new" />}>Enter a purchase</Button>}
        <Button size="lg" nativeButton={false} render={<Link href="/pharmacy/sale" />}><ShoppingBasket />New sale</Button>
      </PageHeader>
      <Reveal className="grid gap-4">
        <div data-reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="To dispense" value={<CountUp value={waiting.length} />} icon={Pill} tone="brand" hint={waiting.length ? `Oldest signed ${time(waiting[0].signedAt)}` : "Nobody is waiting"} />
          <Stat label="Sold today" value={<CountUp value={home.salesTodayPaise} format="money" />} icon={IndianRupee} hint={`${home.salesTodayCount} ${home.salesTodayCount === 1 ? "sale" : "sales"}`} />
          <Stat label="Low stock" value={<CountUp value={home.low.length} />} icon={PackageMinus} tone={home.low.length ? "warning" : "success"} hint={home.low.length ? "At or below reorder level" : "All above reorder level"} />
          <Stat label="Expiring" value={<CountUp value={home.expiring.length} />} icon={AlertTriangle} tone={home.expiring.length ? "warning" : "success"} hint={`Batches within ${alertDays} days`} />
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div data-reveal>
            <Panel title={found ? "Prescriptions found" : "Prescriptions to dispense"} action={<SearchInput name="q" placeholder="Patient or RX number" className="w-44 sm:w-60" />} flush>
              {!shown.length ? found ? <EmptyState icon={Pill} title="No prescription matches" text="The search looks back 30 days." /> : <EmptyState icon={PackageCheck} title="Every prescription is dispensed" text="New ones appear here when a doctor signs." /> : (
                <ul className="divide-y">
                  {shown.map((p) => {
                    const short = p.items.filter((i) => i.stockUnits === 0).length;
                    const unmatched = p.items.filter((i) => i.stockUnits === null).length;
                    return (
                      <li key={p.consultation} className="flex items-center gap-4 px-4 py-3 lg:px-5">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{p.patient.name} <span className="text-sm font-normal text-muted-foreground">{p.patient.age}, {p.patient.uhid}</span></p>
                          <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{p.items.map((i) => `${i.name} ${i.strength}`.trim()).join(", ")}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{p.rxNo}, {p.doctor.name}, {found ? dateTime(p.signedAt) : time(p.signedAt)}</p>
                          {p.dispensed && <StatusBadge status="dispensed" tone="success" className="mt-1">Already dispensed</StatusBadge>}
                          {(short > 0 || unmatched > 0) && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-warning"><AlertTriangle className="size-3.5" />{[short && `${short} out of stock`, unmatched && `${unmatched} to match by hand`].filter(Boolean).join(", ")}</p>}
                        </div>
                        <Button size="lg" nativeButton={false} variant={p.dispensed ? "outline" : "default"} render={<Link href={`/pharmacy/sale?rx=${p.consultation}&no=${encodeURIComponent(p.rxNo)}`} />}>Dispense</Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>

          <div className="grid gap-4">
            <div data-reveal>
              <Panel title="Expiring soon" action={<Link href="/pharmacy/stock?filter=expiring" className="inline-flex min-h-11 items-center text-sm text-brand hover:underline">See all</Link>} flush>
                {!home.expiring.length ? <p className="px-4 pt-1 pb-5 text-sm text-muted-foreground lg:px-5">Nothing expires in the next {alertDays} days.</p> : (
                  <ul className="divide-y">
                    {home.expiring.slice(0, 6).map((b) => (
                      <li key={b._id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm lg:px-5">
                        <span className="min-w-0">{detail ? <Link href={`/pharmacy/stock/${b.medicine}`} className="font-medium hover:underline">{b.medicineName}</Link> : <span className="font-medium">{b.medicineName}</span>}<span className="block text-xs text-muted-foreground">Batch {b.batchNo}, {b.qtyUnits} left</span></span>
                        <Expiry day={b.expiry} today={today} alertDays={alertDays} className="text-xs" />
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
            <div data-reveal>
              <Panel title="Running low" action={<Link href="/pharmacy/stock?filter=low" className="inline-flex min-h-11 items-center text-sm text-brand hover:underline">See all</Link>} flush>
                {!home.low.length ? <p className="px-4 pt-1 pb-5 text-sm text-muted-foreground lg:px-5">Every medicine is above its reorder level.</p> : (
                  <ul className="divide-y">
                    {home.low.slice(0, 6).map((m) => (
                      <li key={m._id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm lg:px-5">
                        <span className="min-w-0">{detail ? <Link href={`/pharmacy/stock/${m._id}`} className="font-medium hover:underline">{m.name} {m.strength}</Link> : <span className="font-medium">{m.name} {m.strength}</span>}<span className="block text-xs text-muted-foreground">Reorder at {m.reorderUnits}</span></span>
                        <span className="shrink-0 font-medium text-warning tabular-nums">{m.stockUnits > 0 ? `${unitText(m.stockUnits, m.unit)} left` : "Out of stock"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </div>
      </Reveal>
    </>
  );
}
