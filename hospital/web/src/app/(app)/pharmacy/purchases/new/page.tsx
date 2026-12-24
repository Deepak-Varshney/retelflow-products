import type { Metadata } from "next";
import { PageHeader } from "@/components/kit";
import { load } from "@/components/desk/two/load";
import { PurchaseEntry } from "@/components/desk/two/purchase-entry";
import type { Paged } from "@/lib/base-types";
import { can } from "@/lib/can";
import { todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { Supplier } from "@/lib/types";

export const metadata: Metadata = { title: "Enter a purchase" };

export default async function NewPurchasePage() {
  const me = await requireAccess("purchases", "create");
  const suppliers = await load<Paged<Supplier>>("/suppliers", { limit: 100 });
  return (
    <>
      <PageHeader title="Enter a purchase" description="Copy the supplier's invoice. Enter moves to the next box." />
      <PurchaseEntry suppliers={suppliers.items.filter((s) => s.active)} today={todayIST()} canAddMedicine={can(me, "medicines", "create")} />
    </>
  );
}
