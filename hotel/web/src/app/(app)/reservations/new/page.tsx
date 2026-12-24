import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { api, apiData } from "@/api/base";
import { BookingForm } from "@/components/desk/one/booking-form";
import { isDay, later } from "@/components/desk/one/util";
import { PageHeader } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { addDays, todayIST } from "@/lib/format";
import { getMe } from "@/lib/session";
import type { Availability, HotelDay, RatePlan, ReservationDetail } from "@/lib/types";

export const metadata: Metadata = { title: "New booking" };

export default async function NewReservationPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [me, params] = await Promise.all([getMe(), searchParams]);
  const adding = params.add;
  if (!can(me, "reservations", adding ? "update" : "create")) redirect("/");
  const [day, plans, booking] = await Promise.all([
    apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false }),
    apiData<RatePlan[]>("/rate-plans", []),
    adding ? api<ReservationDetail>(`/reservations/${encodeURIComponent(adding)}`) : null,
  ]);
  if (adding && !booking?.success) redirect("/reservations");
  const add = booking?.success ? booking.data : null;

  const first = day.businessDate < todayIST() ? day.businessDate : todayIST();
  const checkIn = later(isDay(params.checkIn) ? params.checkIn : (add?.checkIn ?? day.businessDate), first);
  const asked = isDay(params.checkOut) ? params.checkOut : add?.checkOut;
  const checkOut = asked && asked > checkIn ? asked : addDays(checkIn, 1);
  const availability = await apiData<Availability>("/availability", { checkIn, checkOut, nights: 1, rows: [] }, { checkIn, checkOut });
  const walkIn = params.walkin === "1" && !add;

  return (
    <>
      <PageHeader title={add ? `Add rooms to ${add.number}` : walkIn ? "Walk-in" : "New booking"} description={add ? add.groupName || add.guest.name : walkIn ? "Pick a ready room, add the guest, then go on to check-in." : undefined} />
      <BookingForm
        key={`${checkIn}${checkOut}${params.room ?? ""}${params.walkin ?? ""}`}
        first={first}
        initial={availability}
        plans={plans.filter((p) => p.active)}
        room={params.room}
        walkIn={walkIn}
        rounds={Boolean(me.org.settings.roundToRupee)}
        add={add && { _id: add._id, number: add.number }}
        may={{ guests: can(me, "guests"), deposit: can(me, "payments", "create"), price: can(me, "discounts", "create") || can(me, "discounts", "update"), checkIn: can(me, "stays", "create") }}
      />
    </>
  );
}
