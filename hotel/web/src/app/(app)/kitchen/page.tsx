import type { Metadata } from "next";
import Link from "next/link";
import { api } from "@/api/base";
import { KitchenBoard } from "@/components/desk/two/kitchen-board";
import { LiveRefresh, PageHeader } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { KitchenHome } from "@/lib/types";

export const metadata: Metadata = { title: "Kitchen" };

export default async function KitchenPage() {
  const me = await requireAccess("orders");
  const result = await api<KitchenHome>("/home/kitchen");
  if (!result.success) throw new Error(result.message);
  return (
    <>
      <PageHeader title="Kitchen" description="Oldest order first.">
        <Button variant="outline" nativeButton={false} render={<Link href="/orders" />}>All orders</Button>
      </PageHeader>
      <LiveRefresh seconds={10} />
      <KitchenBoard home={result.data} canMove={can(me, "orders", "update")} canCancel={can(me, "orders", "delete")} />
    </>
  );
}
