import type { Metadata } from "next";
import Link from "next/link";
import { ConciergeBell, Plus } from "lucide-react";
import { cancelOrder, moveOrder } from "@/actions/orders";
import { apiData } from "@/api/base";
import { ReasonDialog } from "@/components/desk/two/controls";
import { NewOrder } from "@/components/desk/two/new-order";
import { ActionButton, DataList, DateFilter, EmptyState, FilterSelect, LiveRefresh, PageHeader, Pager, SearchInput, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import type { Paged, Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { dateTime, money } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import { LABELS, ORDER_STATUSES, type MenuItem, type Order, type OrderRoom, type OrderStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Orders" };

const NEXT: Partial<Record<OrderStatus, OrderStatus>> = { placed: "preparing", preparing: "ready", ready: "delivered" };
const VERB: Partial<Record<OrderStatus, string>> = { placed: "Start", preparing: "Ready", ready: "Delivered" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("orders");
  const params = await searchParams;
  const create = can(me, "orders", "create") && can(me, "menu");
  const [orders, rooms, menu] = await Promise.all([
    apiData<Paged<Order>>("/orders", { items: [], total: 0, page: 1, limit: 25 }, params),
    create ? apiData<OrderRoom[]>("/orders/rooms", []) : [],
    create ? apiData<MenuItem[]>("/menu", []) : [],
  ]);
  const items = (o: Order) => o.items.map((i) => `${i.qty} ${i.name}`).join(", ");
  const actions = (o: Order) => {
    const next = NEXT[o.status];
    return (
      <div className="flex justify-end gap-1">
        {next && can(me, "orders", "update") && <ActionButton variant="outline" size="sm" action={moveOrder.bind(null, o._id, next)}>{VERB[o.status]}</ActionButton>}
        {next && can(me, "orders", "delete") && <ReasonDialog trigger={<Button variant="ghost" size="sm">Cancel</Button>} title={`Cancel ${o.number}?`} text={`For room ${o.roomNumber}. Nothing is added to the bill.`} submitLabel="Cancel order" successMessage="Order cancelled" action={cancelOrder.bind(null, o._id)} />}
        {can(me, "stays") && !next && <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/stays/${o.stay}`} />}>Stay</Button>}
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Orders" description="Room service and restaurant orders charged to a room.">
        {can(me, "orders", "update") && <Button variant="outline" nativeButton={false} render={<Link href="/kitchen" />}>Kitchen screen</Button>}
        {create && <NewOrder rooms={rooms} menu={menu} trigger={<Button><Plus />New order</Button>} />}
      </PageHeader>
      <LiveRefresh seconds={30} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Order, room or guest" />
        <FilterSelect name="status" label="Any status" options={ORDER_STATUSES.map((s) => ({ value: s, label: LABELS[s] }))} />
        <DateFilter name="from" label="From" />
        <DateFilter name="to" label="To" />
      </div>
      <DataList
        rows={orders.items}
        empty={<EmptyState icon={ConciergeBell} title="No orders found" text={create ? "Place one with New order, or change the filters." : "Change the filters."} />}
        columns={[
          { key: "number", label: "Order", render: (o) => <><span className="font-medium">{o.number}</span><span className="block text-xs text-muted-foreground">{dateTime(o.createdAt)}</span></> },
          { key: "room", label: "Room", render: (o) => <><span className="block font-medium">{o.roomNumber}</span><span className="text-xs text-muted-foreground">{o.guestName}</span></> },
          { key: "items", label: "Items", className: "max-w-80 whitespace-normal", render: (o) => <>{items(o)}{(o.note || o.cancelReason) && <span className="block text-xs text-muted-foreground">{o.cancelReason || o.note}</span>}</> },
          { key: "status", label: "Status", render: (o) => <StatusBadge status={o.status}>{LABELS[o.status]}</StatusBadge> },
          { key: "total", label: "Before tax", align: "right", render: (o) => money(o.subtotalPaise) },
          { key: "actions", label: "", align: "right", render: actions },
        ]}
        card={(o) => (
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="font-medium">Room {o.roomNumber}, {o.guestName}</p><p className="text-xs text-muted-foreground">{o.number}, {dateTime(o.createdAt)}</p><p className="mt-1 text-sm">{items(o)}</p>{o.cancelReason && <p className="text-xs text-muted-foreground">{o.cancelReason}</p>}</div>
              <div className="grid shrink-0 justify-items-end gap-1"><StatusBadge status={o.status}>{LABELS[o.status]}</StatusBadge><span className="text-sm font-semibold tabular-nums">{money(o.subtotalPaise)}</span></div>
            </div>
            <div className="mt-1">{actions(o)}</div>
          </div>
        )}
      />
      <Pager {...orders} />
    </>
  );
}
