import type { Metadata } from "next";
import { apiData } from "@/api/base";
import { LiveRefresh } from "@/components/kit";
import { RoomBoard } from "@/components/mobile/housekeeping/room-board";
import { load } from "@/components/mobile/load";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { HkBoard, Ref } from "@/lib/types";

export const metadata: Metadata = { title: "Room board" };

export default async function BoardPage() {
  const me = await requireAccess("housekeeping");
  const lead = can(me, "housekeeping", "create");
  const [board, staff] = await Promise.all([load<HkBoard>("/housekeeping/board"), lead ? apiData<Ref[]>("/housekeeping/staff", []) : []]);
  return (
    <>
      <LiveRefresh seconds={30} />
      <RoomBoard
        board={board}
        // People with no room yet are missing from the board's own list.
        staff={[...board.staff, ...staff.filter((s) => !board.staff.some((b) => b._id === s._id)).map((s) => ({ ...s, assigned: 0, done: 0 }))]}
        lead={lead}
        canUpdate={can(me, "housekeeping", "update")}
        canReport={can(me, "maintenance", "create")}
      />
    </>
  );
}
