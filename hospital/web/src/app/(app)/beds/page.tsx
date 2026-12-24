import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble } from "lucide-react";
import { BedBoard } from "@/components/desk/one/bed-board";
import { load } from "@/components/desk/one/load";
import { LiveRefresh, PageHeader } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { WardBoard } from "@/lib/types";

export const metadata: Metadata = { title: "Beds" };

export default async function BedsPage() {
  const me = await requireAccess("beds");
  const board = await load<WardBoard>("/beds/board");
  const admit = can(me, "admissions", "create");
  return (
    <>
      <LiveRefresh seconds={20} />
      <PageHeader title="Beds" description={`${board.counts.free ?? 0} free right now. Choose a bed to see who is in it or change its state.`}>
        {admit && <Button size="lg" nativeButton={false} render={<Link href="/admissions/new" />}><BedDouble />Admit a patient</Button>}
      </PageHeader>
      <BedBoard board={board} can={{ update: can(me, "beds", "update"), admit, stays: can(me, "admissions"), bedside: can(me, "clinical") }} />
    </>
  );
}
