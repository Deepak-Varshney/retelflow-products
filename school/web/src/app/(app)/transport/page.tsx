import type { Metadata } from "next";
import Link from "next/link";
import { Bus, Plus } from "lucide-react";
import { apiData } from "@/api/base";
import { RouteForm } from "@/components/desk/two/route-forms";
import { PhoneLink } from "@/components/desk/two/shared";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { TransportRoute } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Transport" };

export default async function TransportPage() {
  const me = await requireAccess("transport");
  const routes = await apiData<TransportRoute[]>("/transport/routes", []);
  const add = can(me, "transport", "create") && <RouteForm trigger={<Button><Plus />Add route</Button>} />;
  const riders = routes.reduce((sum, r) => sum + r.riders, 0);
  return (
    <>
      <PageHeader title="Transport" description={routes.length ? `${riders} students on ${routes.length} ${routes.length === 1 ? "route" : "routes"}` : undefined}>{routes.length > 0 && add}</PageHeader>
      {!routes.length && <Panel><EmptyState icon={Bus} title="No routes yet" text="Add a route with its stops and times. Bus fees then go on invoices by themselves.">{add}</EmptyState></Panel>}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {routes.map((r) => {
          const first = r.stops[0];
          const last = r.stops.at(-1);
          const over = r.riders > r.capacity;
          return (
            <li key={r._id} className="flex flex-col rounded-xl border bg-card">
              <Link href={`/transport/${r._id}`} className="press block flex-1 rounded-t-xl p-4 hover:bg-muted/50">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="font-display text-lg leading-tight font-semibold">{r.name}</p><p className="text-sm text-muted-foreground">{r.vehicleNo || "No vehicle number"}</p></div>
                  {!r.active && <StatusBadge status="stopped">Not running</StatusBadge>}
                </div>
                <div className="mt-4 flex items-baseline justify-between text-sm"><span>{r.stops.length} stops</span><span className={cn("tabular-nums", over && "font-medium text-destructive")}>{r.riders} of {r.capacity} seats</span></div>
                <div className="mt-1.5 h-2 rounded-r-[4px] bg-muted"><div className={cn("h-full rounded-r-[4px]", over ? "bg-destructive" : "bg-chart-1")} style={{ width: `${Math.min(100, (r.riders / Math.max(1, r.capacity)) * 100)}%` }} /></div>
                {first && last && <p className="mt-3 text-sm text-muted-foreground">{first.name} {first.pickupTime} to {last.name} {last.pickupTime}</p>}
              </Link>
              {r.driverName && <div className="flex items-center justify-between gap-3 border-t px-4 py-2 text-sm"><span className="truncate">{r.driverName}</span>{r.driverPhone && <PhoneLink phone={r.driverPhone} />}</div>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
