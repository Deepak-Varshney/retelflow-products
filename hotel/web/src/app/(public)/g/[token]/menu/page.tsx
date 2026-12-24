import type { Metadata } from "next";
import { Closed } from "@/components/mobile/guest-page/closed";
import { guestMenu, guestPage } from "@/components/mobile/guest-page/load";
import { MenuOrder } from "@/components/mobile/guest-page/menu-order";

export const metadata: Metadata = { title: { absolute: "Menu" }, referrer: "no-referrer" };

export default async function GuestMenuPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [menu, page] = await Promise.all([guestMenu(token), guestPage(token)]);
  if (!menu.success) return <Closed message={menu.message} retry={`/g/${token}/menu`} />;
  if (!page.success) return <Closed message={page.message} retry={`/g/${token}/menu`} />;
  return <MenuOrder token={token} menu={menu.data} canOrder={page.data.status === "in_house" && page.data.orderingOn} roomNumber={page.data.roomNumber} />;
}
