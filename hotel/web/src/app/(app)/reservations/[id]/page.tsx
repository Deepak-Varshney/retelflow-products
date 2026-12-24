import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BedDouble, ChevronRight, MessageCircle, Phone, Plus } from "lucide-react";
import { api } from "@/api/base";
import { Line, LinkButton } from "@/components/desk/one/bits";
import { CancelDialog } from "@/components/desk/one/cancel-dialog";
import { EditReservationDialog } from "@/components/desk/one/stay-dialogs";
import { nights, people, plural } from "@/components/desk/one/util";
import { RoomTag } from "@/components/hotel/room-tag";
import { Detail, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, dateTime, money, shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type ReservationDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Booking" };

export default async function ReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("reservations");
  const { id } = await params;
  const result = await api<ReservationDetail>(`/reservations/${encodeURIComponent(id)}`);
  if (!result.success) {
    if (/not found/i.test(result.message)) notFound();
    throw new Error(result.message);
  }
  const booking = result.data;
  const booked = booking.stays.filter((s) => s.status === "booked");
  const open = booking.status !== "cancelled" && booking.status !== "completed";
  const mayEdit = can(me, "reservations", "update");
  const mayCancel = can(me, "reservations", "delete");
  const mayWaive = can(me, "discounts", "update");
  const phone = booking.guest.phone;

  return (
    <>
      <PageHeader title={booking.groupName || booking.guest.name} description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={booking.status}>{LABELS[booking.status]}</StatusBadge>{booking.number}, {date(booking.checkIn)} to {date(booking.checkOut)}</span>}>
        {mayEdit && <EditReservationDialog booking={booking} mayFindGuests={can(me, "guests")} trigger={<Button variant="outline">Edit</Button>} />}
        {mayEdit && open && <LinkButton href={`/reservations/new?add=${booking._id}`} variant="outline"><Plus />Add room</LinkButton>}
        {mayCancel && booked.length > 0 && <CancelDialog stays={booked.map((s) => s._id)} mayWaive={mayWaive} trigger={<Button variant="destructive">{booking.stays.length > 1 && booked.length < booking.stays.length ? `Cancel ${plural(booked.length, "room")}` : "Cancel booking"}</Button>} />}
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel title={plural(booking.stays.length, "room")} flush>
          {!booking.stays.length && <EmptyState icon={BedDouble} title="No rooms on this booking" />}
          <ul className="divide-y border-t">
            {booking.stays.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center gap-3 px-4 py-3 lg:px-5">
                <Link href={`/stays/${s._id}`} className="group flex min-w-0 flex-1 basis-56 items-center gap-3">
                  <RoomTag number={s.room.number} state={s.room.state} out={s.status === "in_house"} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium group-hover:underline">{s.guest.name}</span>
                    <span className="block text-sm text-muted-foreground">{s.type.name}, {shortDate(s.checkIn)} to {shortDate(s.checkOut)}, {nights(s.nights)}</span>
                    <span className="block text-xs text-muted-foreground">{people(s)}, {LABELS[s.mealPlan].toLowerCase()}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
                <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                  <span className="mr-auto text-sm tabular-nums sm:mr-2 sm:text-right">{s.balancePaise > 0 ? <span className="font-semibold text-primary">{money(s.balancePaise)} due</span> : s.balancePaise < 0 ? <span className="text-success">{money(-s.balancePaise)} to return</span> : <span className="text-muted-foreground">{booking.billing === "master" ? "On group bill" : "Nothing due"}</span>}</span>
                  <StatusBadge status={s.status}>{LABELS[s.status]}</StatusBadge>
                  {s.status === "booked" && s.checkIn <= todayIST() && can(me, "stays", "create") && <LinkButton href={`/stays/${s._id}/check-in`}>Check in</LinkButton>}
                  {s.status === "in_house" && can(me, "stays", "update") && <LinkButton href={`/stays/${s._id}/check-out`} variant="outline">Check out</LinkButton>}
                  {s.status === "booked" && mayCancel && booking.stays.length > 1 && <CancelDialog stays={[s._id]} mayWaive={mayWaive} trigger={<Button variant="ghost">Cancel</Button>} />}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="grid gap-4">
          <Panel title="Money">
            <Line label="Total" value={money(booking.totalPaise)} />
            <Line label="Paid" value={money(booking.paidPaise)} />
            <Line strong label={booking.balancePaise < 0 ? "To return" : "Due"} value={money(Math.abs(booking.balancePaise))} />
            {booking.masterFolio && can(me, "folios") && <LinkButton href={`/folios/${booking.masterFolio._id}`} variant="outline" size="lg" className="mt-3 w-full">Open the group bill, {money(Math.abs(booking.masterFolio.balancePaise))} {booking.masterFolio.balancePaise < 0 ? "paid ahead" : "due"}</LinkButton>}
          </Panel>
          <Panel title="Booked by">
            <p className="font-medium">{can(me, "guests") ? <Link href={`/guests/${booking.guest._id}`} className="hover:underline">{booking.guest.name}</Link> : booking.guest.name}</p>
            {phone && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="outline" nativeButton={false} render={<a href={`tel:${phone}`} />}><Phone />{phone}</Button>
                <Button variant="outline" nativeButton={false} render={<a href={`https://wa.me/${phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" />}><MessageCircle />WhatsApp</Button>
              </div>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t pt-4">
              <Detail label="Source">{LABELS[booking.source]}</Detail>
              <Detail label="Their number">{booking.sourceRef}</Detail>
              <Detail label="Company">{booking.company}</Detail>
              <Detail label="Who pays">{LABELS[booking.billing]}</Detail>
              <Detail label="Booked on">{dateTime(booking.createdAt)}</Detail>
              <Detail label="Taken by">{booking.createdBy?.name}</Detail>
            </dl>
            {booking.notes && <p className="mt-4 rounded-lg bg-muted p-3 text-sm whitespace-pre-line">{booking.notes}</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
