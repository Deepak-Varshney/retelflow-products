import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api, apiData } from "@/api/base";
import { FolioView } from "@/components/desk/two/folio-view";
import type { FolioTarget } from "@/components/desk/two/folio-forms";
import { PageHeader } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Me } from "@/lib/base-types";
import { can } from "@/lib/can";
import { shortDate } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Folio, HotelDay, HotelSettings, ReservationDetail, StayDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Bill" };

/** Other open bills of the same booking, where charges can be moved. */
async function openBills(folio: Folio, me: Me): Promise<FolioTarget[]> {
  if (folio.status !== "open" || !can(me, "folios", "update") || !can(me, "stays") || !can(me, "reservations")) return [];
  const booking = await apiData<ReservationDetail | null>(`/reservations/${folio.reservation._id}`, null);
  if (!booking) return [];
  const stays = await Promise.all(booking.stays.map((s) => apiData<StayDetail | null>(`/stays/${s._id}`, null)));
  const found: FolioTarget[] = [
    ...(booking.masterFolio?.status === "open" ? [{ _id: booking.masterFolio._id, label: `Group bill: ${booking.masterFolio.label}` }] : []),
    ...stays.flatMap((s) => (s ? s.folios.filter((f) => f.status === "open").map((f) => ({ _id: f._id, label: `Room ${s.room.number}: ${f.label}` })) : [])),
  ];
  return found.filter((f) => f._id !== folio._id);
}

export default async function FolioPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("folios");
  const { id } = await params;
  const result = await api<Folio>(`/folios/${encodeURIComponent(id)}`);
  if (!result.success) {
    if (/not found/i.test(result.message)) notFound();
    throw new Error(result.message);
  }
  const folio = result.data;
  const [targets, day] = await Promise.all([openBills(folio, me), apiData<HotelDay | null>("/hotel-day", null)]);
  const settings = me.org.settings as Partial<HotelSettings>;
  const stay = folio.stay;

  return (
    <>
      <PageHeader
        title={stay ? `Room ${stay.roomNumber}, ${stay.guestName}` : folio.reservation.groupName || folio.label}
        description={[folio.label, `Booking ${folio.reservation.number}`, stay && `${shortDate(stay.checkIn)} to ${shortDate(stay.checkOut)}`].filter(Boolean).join(", ")}
      >
        {can(me, "reservations") && <Button variant="outline" nativeButton={false} render={<Link href={`/reservations/${folio.reservation._id}`} />}>Booking</Button>}
        {stay && can(me, "stays") && <Button variant="outline" nativeButton={false} render={<Link href={`/stays/${stay._id}`} />}>Stay</Button>}
        {stay?.status === "in_house" && can(me, "stays", "update") && <Button variant="outline" nativeButton={false} render={<Link href={`/stays/${stay._id}/check-out`} />}>Check out</Button>}
      </PageHeader>
      <FolioView
        folio={folio}
        targets={targets}
        businessDate={day?.businessDate ?? null}
        limitBps={can(me, "discounts", "update") ? null : (settings.deskDiscountMaxBps ?? 0)}
        access={{
          add: can(me, "folios", "create"),
          edit: can(me, "folios", "update"),
          voidCharge: can(me, "folios", "delete"),
          pay: can(me, "payments", "create"),
          refund: can(me, "payments", "update"),
          voidPayment: can(me, "payments", "delete"),
          discount: can(me, "discounts", "create"),
          invoice: can(me, "invoices", "create"),
          viewInvoice: can(me, "invoices"),
        }}
      />
    </>
  );
}
