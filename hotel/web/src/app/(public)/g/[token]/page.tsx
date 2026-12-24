import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ChevronRight, Clock, Coffee, KeyRound, MapPin, Phone, ReceiptText, ScrollText, ShoppingBasket, Utensils, Wifi, Wrench } from "lucide-react";
import { RoomTag } from "@/components/hotel/room-tag";
import { LiveRefresh, StatusBadge } from "@/components/kit";
import { Age, CopyButton } from "@/components/mobile/bits";
import { ArrivalForm } from "@/components/mobile/guest-page/arrival-form";
import { AskTiles } from "@/components/mobile/guest-page/ask-tiles";
import { Closed } from "@/components/mobile/guest-page/closed";
import { guestPage } from "@/components/mobile/guest-page/load";
import { REQUEST_ICONS, telHref } from "@/components/mobile/helpers";
import { Button } from "@/components/ui/button";
import { money, shortDate, weekdayDate } from "@/lib/format";
import { LABELS, type GuestPage } from "@/lib/types";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await guestPage((await params).token);
  return { title: { absolute: page.success ? `Your stay at ${page.data.hotel.name}` : "Your stay" }, referrer: "no-referrer" };
}

const clock = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return Number.isNaN(h) ? value : `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

function Card({ id, title, aside, children }: { id?: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3"><h2 className="text-xl leading-tight font-semibold">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

function Bill({ page }: { page: GuestPage }) {
  const { bill } = page;
  const over = page.status === "checked_out";
  return (
    <Card id="bill" title={over ? "Your bill" : "Bill so far"} aside={bill.balancePaise <= 0 && bill.paidPaise > 0 && <StatusBadge status="done">Paid</StatusBadge>}>
      <dl className="grid gap-2">
        {page.status === "booked" && bill.expectedPaise !== null && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Expected for the stay, with tax</dt><dd className="tabular-nums">{money(bill.expectedPaise)}</dd></div>}
        {bill.totalPaise > 0 && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Charges, with tax</dt><dd className="tabular-nums">{money(bill.totalPaise)}</dd></div>}
        {bill.paidPaise > 0 && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Paid</dt><dd className="tabular-nums">{money(bill.paidPaise)}</dd></div>}
        {(bill.balancePaise > 0 || bill.totalPaise > 0) && <div className="flex items-baseline justify-between gap-4 border-t pt-2.5"><dt className="font-medium">{bill.balancePaise >= 0 ? "To pay now" : over ? "The hotel owes you" : "Paid ahead"}</dt><dd className="text-2xl font-semibold tabular-nums">{money(Math.abs(bill.balancePaise))}</dd></div>}
      </dl>
      {page.status === "in_house" && bill.expectedPaise !== null && bill.expectedPaise > bill.totalPaise && <p className="mt-2 text-sm text-muted-foreground">About {money(bill.expectedPaise)} in all by check-out.</p>}
      {bill.expectedPaise === null && <p className="mt-2 text-sm text-muted-foreground">Your group&apos;s organiser pays for the room.</p>}
      {bill.upiUrl && (
        <>
          <Button size="lg" className="mt-4 h-[3.25rem] w-full rounded-xl text-base" nativeButton={false} render={<a href={bill.upiUrl} />}>Pay {money(bill.balancePaise)} by UPI</Button>
          <p className="mt-2 text-center text-sm text-muted-foreground">Show the payment at the front desk. They will add it here.</p>
        </>
      )}
      {(bill.lines.length > 0 || bill.payments.length > 0) && (
        <details className="group mt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">See every item<ChevronRight className="size-4 transition-transform group-open:rotate-90" /></summary>
          <ul className="divide-y border-t text-sm">
            {bill.lines.map((l, i) => <li key={i} className="flex justify-between gap-4 py-2.5"><span className="min-w-0">{l.description}<span className="block text-xs text-muted-foreground">{shortDate(l.date)}</span></span><span className="tabular-nums">{money(l.totalPaise)}</span></li>)}
            {bill.payments.map((p, i) => <li key={`p${i}`} className="flex justify-between gap-4 py-2.5 text-success"><span>{LABELS[p.kind]}, {LABELS[p.method]}<span className="block text-xs text-muted-foreground">{shortDate(p.date)}</span></span><span className="tabular-nums">{p.kind === "refund" ? "" : "-"}{money(p.amountPaise)}</span></li>)}
          </ul>
        </details>
      )}
      {bill.invoices.map((i) => <p key={i.number} className="mt-2 flex items-center gap-2 text-sm"><ReceiptText className="size-4 text-muted-foreground" />Invoice {i.number}<span className="ml-auto tabular-nums">{money(i.totalPaise)}</span></p>)}
    </Card>
  );
}

export default async function StayPage({ params }: Props) {
  const { token } = await params;
  const result = await guestPage(token);
  if (!result.success) return <Closed message={result.message} retry={`/g/${token}`} />;
  const page = result.data;
  const { hotel, status } = page;
  const here = status === "in_house";
  const live = [...page.requests.filter((r) => r.status === "open" || r.status === "accepted"), ...page.orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled")].length > 0;
  const bar = [
    here && { href: "#ask", label: "Ask", icon: Wrench },
    here && page.orderingOn && { href: `/g/${token}/menu`, label: "Food", icon: Utensils },
    { href: "#bill", label: "Bill", icon: ReceiptText },
    hotel.phone && { href: telHref(hotel.phone), label: "Call hotel", icon: Phone },
  ].filter((b) => typeof b === "object");

  return (
    <div className="pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
      {/* Guests on the hotel's Wi-Fi share one address, so this asks rarely and only while something is on its way. */}
      {live && <LiveRefresh seconds={120} />}
      <header className="night-wall overflow-hidden px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-16 text-[#f6eeee]">
        <div className="mx-auto flex max-w-xl items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#e0b45c]">{hotel.name}</p>
            <h1 className="mt-5 text-[2rem] leading-[1.05] font-semibold break-words">{here ? `Welcome, ${page.guestFirstName}` : status === "booked" ? `See you soon, ${page.guestFirstName}` : `Thank you, ${page.guestFirstName}`}</h1>
            <p className="mt-2 text-[0.95rem] text-[#dccbcd]">{page.typeName}<br />{weekdayDate(page.checkIn)} to {weekdayDate(page.checkOut)}</p>
          </div>
          <div className="relative -mt-8 shrink-0 pt-8">
            <span aria-hidden className="absolute top-0 left-1/2 h-14 w-px bg-[#e0b45c]/60" />
            {here && page.roomNumber ? <RoomTag number={page.roomNumber} state="occupied_ready" out={false} size="lg" className="tag-swing [&_.room-tag-band]:hidden [&_.room-tag-number]:mb-[0.9em]" /> : <span className="tag-swing brass grid h-32 w-24 place-items-center rounded-t-[2.2rem] rounded-b-xl pt-4"><KeyRound className="size-9" /><span className="px-1 pb-3 text-center text-xs font-medium">{status === "booked" ? page.reservationNumber : "Come back soon"}</span></span>}
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-10 grid max-w-xl gap-3 px-3">
        {status === "booked" && (
          <>
            <Card title="Your arrival">
              <ul className="grid gap-3">
                <li className="flex gap-3"><Clock className="mt-0.5 size-5 shrink-0 text-brass-text" />Check in from {clock(hotel.checkInTime)}, check out by {clock(hotel.checkOutTime)}</li>
                <li className="flex gap-3"><ScrollText className="mt-0.5 size-5 shrink-0 text-brass-text" />Each adult needs a photo ID. Foreign guests need passport and visa.</li>
                {hotel.address && <li className="flex gap-3"><MapPin className="mt-0.5 size-5 shrink-0 text-brass-text" />{hotel.address}</li>}
              </ul>
              {hotel.address && <Button variant="outline" size="lg" className="mt-4 h-12 w-full" nativeButton={false} render={<a href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${hotel.name}, ${hotel.address}` })}`} target="_blank" rel="noreferrer" />}><MapPin />Directions</Button>}
            </Card>
            <Card title={page.detailsDone ? "We have your details" : "Save time at the desk"}>
              <ArrivalForm token={token} done={page.detailsDone} eta={page.eta} />
            </Card>
          </>
        )}

        {here && page.wifi?.name && (
          <section className="flex items-center gap-3 rounded-2xl border bg-card py-2.5 pr-2 pl-4">
            <Wifi className="size-6 shrink-0 text-brass-text" />
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{page.wifi.name}</p>{page.wifi.password && <p className="text-sm break-all text-muted-foreground">{page.wifi.password}</p>}</div>
            {page.wifi.password && <CopyButton value={page.wifi.password} label="Copy the Wi-Fi password" className="px-3 text-sm font-medium text-primary">Copy password</CopyButton>}
          </section>
        )}

        {here && (
          <Card id="ask" title="What can we bring you?">
            <AskTiles token={token} />
            {page.requests.length > 0 && (
              <ul className="mt-4 divide-y border-t">
                {page.requests.slice(0, 6).map((r) => {
                  const Icon = REQUEST_ICONS[r.category];
                  return <li key={r._id} className="flex items-center gap-3 py-3"><Icon className="size-5 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{LABELS[r.category]}</span><span className="block truncate text-sm text-muted-foreground">{r.text || <><Age at={r.createdAt} className="inline" /> ago</>}</span></span><StatusBadge status={r.status}>{r.status === "open" ? "Sent" : r.status === "accepted" ? "On the way" : LABELS[r.status]}</StatusBadge></li>;
                })}
              </ul>
            )}
          </Card>
        )}

        {here && (page.orderingOn || page.orders.length > 0) && (
          <Card id="food" title="Food to your room">
            {page.orders.length > 0 && (
              <ul className="mb-3 divide-y">
                {page.orders.slice(0, 4).map((o) => <li key={o._id} className="flex items-center gap-3 py-2.5 first:pt-0"><ShoppingBasket className="size-5 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 text-sm">Order {o.number}<span className="block text-muted-foreground tabular-nums">{money(o.subtotalPaise)} plus tax</span></span><StatusBadge status={o.status}>{o.status === "placed" ? "Sent" : LABELS[o.status]}</StatusBadge></li>)}
              </ul>
            )}
            {page.orderingOn && <Button size="lg" className="h-[3.25rem] w-full rounded-xl text-base" nativeButton={false} render={<Link href={`/g/${token}/menu`} />}><Utensils />See the menu</Button>}
          </Card>
        )}

        <Bill page={page} />

        {status !== "checked_out" && (here || page.breakfastTime || page.houseRules) && (
          <Card title="Good to know">
            <ul className="grid gap-3">
              {here && <li className="flex gap-3"><CalendarClock className="mt-0.5 size-5 shrink-0 text-brass-text" />Check out by {clock(hotel.checkOutTime)} on {weekdayDate(page.checkOut)}</li>}
              <li className="flex gap-3"><Coffee className="mt-0.5 size-5 shrink-0 text-brass-text" />{LABELS[page.mealPlan]}{page.breakfastTime && `. Breakfast ${page.breakfastTime}`}</li>
              {page.houseRules && <li className="flex gap-3"><ScrollText className="mt-0.5 size-5 shrink-0 text-brass-text" /><span className="min-w-0 break-words whitespace-pre-line">{page.houseRules}</span></li>}
            </ul>
          </Card>
        )}
      </main>

      <nav aria-label="Quick links" className="glass fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto grid max-w-md auto-cols-fr grid-flow-col rounded-2xl border p-1.5 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.35)]">
        {bar.map((b) => {
          const inner = <><b.icon className="size-5" />{b.label}</>;
          const look = "press flex h-[3.25rem] flex-col items-center justify-center gap-1 rounded-xl text-xs leading-none font-medium active:bg-accent";
          return b.href.startsWith("/") ? <Link key={b.label} href={b.href} className={look}>{inner}</Link> : <a key={b.label} href={b.href} className={look}>{inner}</a>;
        })}
      </nav>
    </div>
  );
}
