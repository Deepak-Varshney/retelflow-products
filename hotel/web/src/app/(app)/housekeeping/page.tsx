import type { Metadata } from "next";
import { LiveRefresh } from "@/components/kit";
import { MyRooms } from "@/components/mobile/housekeeping/my-rooms";
import { load } from "@/components/mobile/load";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { HkMine } from "@/lib/types";

export const metadata: Metadata = { title: "My rooms" };

export default async function HousekeepingPage() {
  const me = await requireAccess("housekeeping");
  const mine = await load<HkMine>("/housekeeping/mine");
  return (
    <>
      <LiveRefresh seconds={45} />
      <MyRooms mine={mine} name={me.name.split(" ")[0]} canReport={can(me, "maintenance", "create")} canUpdate={can(me, "housekeeping", "update")} />
    </>
  );
}
