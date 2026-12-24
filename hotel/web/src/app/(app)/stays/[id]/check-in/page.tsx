import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api, apiData } from "@/api/base";
import { LinkButton } from "@/components/desk/one/bits";
import { CheckInForm } from "@/components/desk/one/check-in-form";
import { clockIST } from "@/components/desk/one/util";
import { EmptyState, PageHeader, Panel } from "@/components/kit";
import { can } from "@/lib/can";
import { shortDate, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type HotelDay, type HotelSettings, type MoveOption, type StayDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Check in" };

export default async function CheckInPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("stays", "create");
  const id = encodeURIComponent((await params).id);
  const [result, options, day] = await Promise.all([api<StayDetail>(`/stays/${id}`), apiData<MoveOption[]>(`/stays/${id}/move-options`, []), apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false })]);
  if (!result.success) {
    if (/not found/i.test(result.message)) notFound();
    throw new Error(result.message);
  }
  const stay = result.data;
  const today = todayIST();
  const latest = day.businessDate > today ? day.businessDate : today;
  const settings = me.org.settings as Partial<HotelSettings>;
  const early = stay.checkIn === today && clockIST() < (settings.checkInTime ?? "13:00");

  if (stay.status !== "booked" || stay.checkIn > latest)
    return (
      <>
        <PageHeader title="Check in" />
        <Panel>
          <EmptyState title={stay.status !== "booked" ? `${stay.guest.name}: ${LABELS[stay.status].toLowerCase()}` : `${stay.guest.name} arrives on ${shortDate(stay.checkIn)}`} text={stay.status !== "booked" ? "There is nothing to check in." : "To check in today, change the arrival date first."}>
            <LinkButton href={`/stays/${stay._id}`}>Open the stay</LinkButton>
          </EmptyState>
        </Panel>
      </>
    );

  return (
    <CheckInForm
      stay={stay}
      options={options}
      early={early ? { time: settings.checkInTime ?? "13:00", feePaise: settings.earlyCheckInPaise ?? 0 } : null}
      may={{ deposit: can(me, "payments", "create"), identity: can(me, "identity", "create"), move: can(me, "stays", "update") || can(me, "stays", "create") }}
    />
  );
}
