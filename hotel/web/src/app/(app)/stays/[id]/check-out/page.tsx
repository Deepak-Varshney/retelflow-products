import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api, apiData } from "@/api/base";
import { LinkButton } from "@/components/desk/one/bits";
import { CheckOut, CheckedOut } from "@/components/desk/one/check-out";
import { EmptyState, PageHeader, Panel } from "@/components/kit";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, type CheckOutPreview, type HotelDay, type HotelSettings, type StayDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Check out" };

export default async function CheckOutPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAccess("stays", "update");
  const id = encodeURIComponent((await params).id);
  const result = await api<StayDetail>(`/stays/${id}`);
  if (!result.success) {
    if (/not found/i.test(result.message)) notFound();
    throw new Error(result.message);
  }
  const stay = result.data;
  if (stay.status === "checked_out") return <CheckedOut stay={stay} may={{ send: can(me, "invoices", "create"), view: can(me, "invoices") }} />;
  if (stay.status !== "in_house")
    return (
      <>
        <PageHeader title="Check out" />
        <Panel><EmptyState title={`${stay.guest.name}: ${LABELS[stay.status].toLowerCase()}`} text="Only a guest who is in house can check out."><LinkButton href={`/stays/${stay._id}`}>Open the stay</LinkButton></EmptyState></Panel>
      </>
    );

  const [preview, day] = await Promise.all([api<CheckOutPreview>(`/stays/${id}/check-out`), apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false })]);
  if (!preview.success) throw new Error(preview.message);
  const settings = me.org.settings as Partial<HotelSettings>;

  return (
    <CheckOut
      stay={stay}
      preview={preview.data}
      businessDate={day.businessDate}
      limitBps={can(me, "discounts", "update") ? null : (settings.deskDiscountMaxBps ?? 0)}
      may={{ pay: can(me, "payments", "create"), refund: can(me, "payments", "update"), charge: can(me, "folios", "create"), post: can(me, "folios", "update"), discount: can(me, "discounts", "create") }}
    />
  );
}
