import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe, Lock, LogIn, LogOut } from "lucide-react";
import { reinstateStay } from "@/actions/stays";
import { api, apiData } from "@/api/base";
import { Line, LinkButton, Notice } from "@/components/desk/one/bits";
import { CancelDialog } from "@/components/desk/one/cancel-dialog";
import { StickyBar } from "@/components/desk/one/parts";
import { DatesDialog, EditStayDialog, GuestLink, MoveDialog, RatesDialog } from "@/components/desk/one/stay-dialogs";
import { later, nights, people, plural } from "@/components/desk/one/util";
import { RoomTag } from "@/components/hotel/room-tag";
import { ConfirmButton, Detail, Panel, StatusBadge } from "@/components/kit";
import { Reveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { addDays, dateTime, money, shortDate, todayIST, weekdayDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type FolioBrief, type HotelDay, type RatePlan, type StayDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Stay" };

function BillRow({ folio, group, open, live }: { folio: FolioBrief; group?: boolean; open: boolean; live: boolean }) {
  const text = <><span className="block font-medium">{group ? "Group bill" : folio.label || LABELS[folio.type]}</span><span className="text-xs text-muted-foreground">{money(folio.totalPaise)} billed, {money(folio.paidPaise)} paid</span></>;
  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-2 text-sm lg:px-5">
      {open ? <Link href={`/folios/${folio._id}`} className="min-w-0 flex-1 hover:underline">{text}</Link> : <span className="min-w-0 flex-1">{text}</span>}
      {folio.invoice && <LinkButton href={`/invoices/${folio.invoice}`} variant="outline" size="sm">Invoice</LinkButton>}
      <span className="shrink-0 text-right tabular-nums">{folio.balancePaise > 0 ? <span className="font-semibold text-primary">{money(folio.balancePaise)} due</span> : folio.balancePaise < 0 ? <span className="text-success">{money(-folio.balancePaise)} {live ? "paid ahead" : "to return"}</span> : <span className="text-muted-foreground">Settled</span>}</span>
    </li>
  );
}

export default async function StayPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("stays");
  const { id } = await params;
  const [result, day, plans] = await Promise.all([
    api<StayDetail>(`/stays/${encodeURIComponent(id)}`),
    apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false }),
    can(me, "rates") ? apiData<RatePlan[]>("/rate-plans", []) : ([] as RatePlan[]),
  ]);
  if (!result.success) {
    if (/not found/i.test(result.message)) notFound();
    throw new Error(result.message);
  }
  const stay = result.data;
  const booked = stay.status === "booked";
  const inHouse = stay.status === "in_house";
  const live = booked || inHouse;
  const mayEdit = live && can(me, "stays", "update");
  const mayCancel = can(me, "reservations", "delete");
  const mayWaive = can(me, "discounts", "update");
  const priceFrom = booked ? stay.checkIn : later(day.businessDate, stay.checkIn);
  const mayPrice = mayEdit && (can(me, "discounts", "create") || can(me, "discounts", "update")) && priceFrom < stay.checkOut;
  const main = booked && can(me, "stays", "create") ? { href: `/stays/${stay._id}/check-in`, text: "Check in", icon: LogIn } : inHouse && can(me, "stays", "update") ? { href: `/stays/${stay._id}/check-out`, text: "Check out", icon: LogOut } : null;
  const total = stay.nightPrices.reduce((n, p) => n + p.totalPaise, 0);

  return (
    <div>
      <Reveal className="grid gap-4">
        <header data-reveal className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-xl border bg-card p-4 lg:p-5">
          <RoomTag number={stay.room.number} state={stay.room.state} out={inHouse} size="lg" className="text-[1.35rem] lg:text-[1.6rem]" />
          <div className="min-w-0 flex-1 basis-52">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={stay.status}>{LABELS[stay.status]}</StatusBadge>{stay.guest.tags.map((t) => <StatusBadge key={t} status={t} tone={t === "watch" ? "warning" : "default"}>{LABELS[t]}</StatusBadge>)}{stay.roomLocked && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" />Asked for this room</span>}</div>
            <h1 className="mt-1.5 text-[1.4rem] leading-tight font-semibold lg:text-[1.65rem]">{stay.guest.name}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">{weekdayDate(stay.checkIn)} to {weekdayDate(stay.checkOut)}, {nights(stay.nights)}</p>
            {can(me, "reservations") ? <Link href={`/reservations/${stay.reservation}`} className="mt-0.5 inline-flex min-h-8 items-center text-sm font-medium text-primary hover:underline">{stay.reservationNumber}{stay.groupName && `, ${stay.groupName}`}</Link> : <p className="text-sm">{stay.reservationNumber}</p>}
          </div>
          <div className="flex w-full flex-wrap gap-2 lg:w-auto lg:justify-end">
            {mayEdit && <MoveDialog stay={stay} trigger={<Button variant="outline" size="lg" className="flex-1 lg:flex-none">Move</Button>} />}
            {mayEdit && <DatesDialog key={`${stay.checkIn}${stay.checkOut}`} stay={stay} businessDate={day.businessDate} trigger={<Button variant="outline" size="lg" className="flex-1 lg:flex-none">{booked ? "Change dates" : "Extend"}</Button>} />}
            {mayEdit && <EditStayDialog stay={stay} plans={plans.filter((p) => p.active)} trigger={<Button variant="outline" size="lg" className="flex-1 lg:flex-none">Edit</Button>} />}
            {main && <LinkButton href={main.href} size="lg" className="hidden px-4 lg:inline-flex"><main.icon />{main.text}</LinkButton>}
          </div>
        </header>

        {(stay.status === "cancelled" || stay.status === "no_show") && (
          <div data-reveal className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
            <p>{LABELS[stay.status]} {stay.cancelledAt && dateTime(stay.cancelledAt)}{stay.cancelReason && `: ${stay.cancelReason}`}</p>
            {mayCancel && <ConfirmButton label="Bring it back" title="Bring this booking back?" text="The room is held again if it is still free, and the fee is taken off the bill." action={reinstateStay.bind(null, stay._id)} successMessage="The booking is back" />}
          </div>
        )}
        {stay.foreignReports.length > 0 && can(me, "identity") && <div data-reveal><Notice icon={Globe} tone="info" href="/foreign-guests">{plural(stay.foreignReports.length, "foreign guest report")} for this stay.</Notice></div>}

        <div data-reveal className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="grid gap-4">
            {can(me, "folios") && (
              <Panel title="Bills" flush action={<span className="text-sm">{stay.balancePaise > 0 ? <span className="font-semibold text-primary tabular-nums">{money(stay.balancePaise)} due for the stay</span> : stay.balancePaise < 0 ? <span className="text-success tabular-nums">{money(-stay.balancePaise)} to return</span> : <span className="text-muted-foreground">Nothing due</span>}</span>}>
                <ul className="divide-y border-t">
                  {stay.folios.map((f) => <BillRow key={f._id} folio={f} open live={stay.status === "booked" || stay.status === "in_house"} />)}
                  {stay.masterFolio && <BillRow folio={stay.masterFolio} group open live={stay.status === "booked" || stay.status === "in_house"} />}
                </ul>
              </Panel>
            )}
            <Panel title="Nights and price" flush action={mayPrice && <RatesDialog stay={stay} from={priceFrom} trigger={<Button variant="outline">Change price</Button>} />}>
              <ul className="divide-y border-t">
                {stay.nightPrices.map((n) => (
                  <li key={n.date} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm lg:px-5">
                    <span>
                      <span className="block font-medium">{weekdayDate(n.date)}</span>
                      <span className="text-xs text-muted-foreground">{n.source === "manual" ? "Agreed price" : [`Room ${money(n.roomPaise)}`, n.extraPaise > 0 && `extra guests ${money(n.extraPaise)}`, n.mealPaise > 0 && `meals ${money(n.mealPaise)}`].filter(Boolean).join(", ")}{n.discountPaise > 0 && `, discount ${money(n.discountPaise)}`}</span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums"><span className="block font-medium">{money(n.totalPaise)}</span><span className="text-xs text-muted-foreground">with {n.rateBps / 100}% tax</span></span>
                  </li>
                ))}
              </ul>
              <div className="border-t px-4 py-2 lg:px-5"><Line strong label={`${nights(stay.nightPrices.length)} with tax`} value={money(total)} /></div>
            </Panel>
            <Panel title="History">
              {stay.timeline.length ? <ol className="grid gap-3.5 border-l pl-4 text-sm">{stay.timeline.map((t, i) => <li key={i} className="relative before:absolute before:top-1.5 before:-left-[1.28rem] before:size-2 before:rounded-full before:bg-brass"><p>{t.text}</p><p className="text-xs text-muted-foreground">{[t.by, dateTime(t.at)].filter(Boolean).join(", ")}</p></li>)}</ol> : <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}
            </Panel>
          </div>

          <div className="grid gap-4">
            <Panel title="Stay">
              <dl className="grid grid-cols-2 gap-3.5">
                <Detail label="Room">{stay.room.number}, {stay.type.name}</Detail>
                <Detail label="Guests">{people(stay)}</Detail>
                <Detail label="Plan">{stay.ratePlan.name}</Detail>
                <Detail label="Meals">{LABELS[stay.mealPlan]}</Detail>
                <Detail label="Extra beds">{stay.extraBeds || "None"}</Detail>
                <Detail label="Source">{LABELS[stay.source]}</Detail>
                {booked && <Detail label="Arrival time">{stay.eta || "Not given"}</Detail>}
                {stay.checkedInAt && <Detail label="Checked in">{dateTime(stay.checkedInAt)}</Detail>}
                {stay.checkedOutAt && <Detail label="Checked out">{dateTime(stay.checkedOutAt)}</Detail>}
                <Detail label="Who pays">{LABELS[stay.billing]}</Detail>
              </dl>
              {stay.notes && <p className="mt-4 rounded-lg bg-muted p-3 text-sm whitespace-pre-line">{stay.notes}</p>}
            </Panel>
            <Panel title="Guests" flush>
              <ul className="divide-y border-t">
                {(stay.occupants.length ? stay.occupants : [{ ...stay.guest, nationality: "", identity: null }]).map((g) => (
                  <li key={g._id} className="px-4 py-3 text-sm lg:px-5">
                    <p className="font-medium">{can(me, "guests") ? <Link href={`/guests/${g._id}`} className="hover:underline">{g.name}</Link> : g.name}</p>
                    <p className="text-muted-foreground">{[g.phone, g.nationality, g.identity && `${LABELS[g.identity.type]} ending ${g.identity.last4}`].filter(Boolean).join(", ")}</p>
                  </li>
                ))}
              </ul>
            </Panel>
            {stay.status !== "cancelled" && stay.status !== "no_show" && <Panel title="Guest link"><GuestLink stay={stay} editable={can(me, "stays", "update")} /></Panel>}
            {booked && mayCancel && (
              <div className="flex flex-wrap gap-2">
                {stay.checkIn <= day.businessDate && <CancelDialog stays={[stay._id]} kind="no_show" mayWaive={mayWaive} trigger={<Button variant="outline" size="lg">Mark as no-show</Button>} />}
                <CancelDialog stays={[stay._id]} mayWaive={mayWaive} trigger={<Button variant="destructive" size="lg">Cancel this room</Button>} />
              </div>
            )}
            {!live && stay.checkedOutAt && <p className="text-xs text-muted-foreground">The guest link works until {shortDate(addDays(stay.checkOut, 3))}.</p>}
          </div>
        </div>
      </Reveal>
      {main && <StickyBar className="lg:hidden"><LinkButton href={main.href} size="lg" className="h-12 w-full text-base"><main.icon />{main.text}{main.text === "Check out" && stay.balancePaise > 0 && `, ${money(stay.balancePaise)} due`}</LinkButton></StickyBar>}
    </div>
  );
}
