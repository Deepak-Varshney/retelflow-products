import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Bus } from "lucide-react";
import { deleteRoute, removeRider } from "@/actions/desk-transport";
import { apiData } from "@/api/base";
import { DeleteButton } from "@/components/desk/two/delete-button";
import { RiderForm, RouteForm } from "@/components/desk/two/route-forms";
import { PhoneLink } from "@/components/desk/two/shared";
import { ConfirmButton, Detail, EmptyState, PageHeader, Panel, PrintButton } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/can";
import { date, money, todayIST } from "@/lib/format";
import { requireAccess } from "@/lib/session";
import type { TransportRouteDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Route" };

export default async function RoutePage({ params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([requireAccess("transport"), params]);
  const route = await apiData<TransportRouteDetail | null>(`/transport/routes/${encodeURIComponent(id)}`, null);
  if (!route) notFound();
  const edit = can(me, "transport", "update");
  const people = (name: string, phone: string) => (name ? <>{name}{phone && <span className="block"><PhoneLink phone={phone} /></span>}</> : "");

  return (
    <>
      <PageHeader title={route.name} description={`${route.riders} students, ${route.capacity} seats`}>
        <PrintButton label="Print list" />
        {can(me, "transport", "delete") && route.riders === 0 && <DeleteButton title={`Delete ${route.name}?`} action={deleteRoute.bind(null, route._id)} to="/transport" />}
        {edit && <RouteForm route={route} trigger={<Button variant="outline">Edit route</Button>} />}
        {edit && can(me, "students") && <RiderForm route={route} />}
      </PageHeader>
      <div className="print-only mb-4">
        <p className="text-lg font-semibold">{me.org.name}</p>
        <p className="text-sm">{route.name}, {route.vehicleNo}. {[route.driverName && `Driver ${route.driverName} ${route.driverPhone}`, route.attendantName && `Attendant ${route.attendantName} ${route.attendantPhone}`].filter(Boolean).join(". ")}. {date(todayIST())}</p>
      </div>
      <Panel className="no-print mb-4">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Detail label="Vehicle">{route.vehicleNo}</Detail>
          <Detail label="Driver">{people(route.driverName, route.driverPhone)}</Detail>
          <Detail label="Attendant">{people(route.attendantName, route.attendantPhone)}</Detail>
          <Detail label="Running">{route.active ? "Yes" : "No"}</Detail>
        </dl>
      </Panel>
      {!route.stops.length && <Panel><EmptyState icon={Bus} title="No stops yet" text="Edit the route to add stops and times." /></Panel>}
      <ol className="overflow-hidden rounded-xl border bg-card print:overflow-visible print:rounded-none print:border-0">
        {route.stops.map((s) => {
          const riders = route.students.filter((x) => x.stop === s._id);
          return (
            <li key={s._id} className="border-b border-[var(--rule)] last:border-b-0 print:break-inside-avoid">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 bg-muted/50 px-4 py-2.5 lg:px-5 print:bg-transparent print:px-0">
                <h2 className="font-semibold">{s.name}</h2>
                <p className="text-sm text-muted-foreground tabular-nums">Pick-up {s.pickupTime}, drop {s.dropTime}, <span className="no-print">{money(s.monthlyFeePaise)} a month, </span>{riders.length} {riders.length === 1 ? "student" : "students"}</p>
              </div>
              <ul className="divide-y divide-[var(--rule)]">
                {riders.map((r) => (
                  <li key={r._id} className="flex flex-wrap items-center gap-x-4 px-4 py-2 text-sm lg:px-5 print:px-0 print:py-1">
                    <span className="min-w-0 flex-1 basis-40 font-medium">{r.name}<span className="block text-xs font-normal text-muted-foreground sm:hidden print:hidden">{r.section?.label}</span></span>
                    <span className="hidden w-32 text-muted-foreground sm:block print:block">{r.section?.label}</span>
                    {r.guardianPhone && <span className="w-32"><PhoneLink phone={r.guardianPhone} /></span>}
                    {edit && <ConfirmButton variant="ghost" size="sm" className="no-print" label="Remove" title={`Take ${r.name} off this route?`} text="Bus fees already on an invoice stay there." action={removeRider.bind(null, route._id, r._id)} successMessage="Student removed from the route" />}
                  </li>
                ))}
                {!riders.length && <li className="px-4 py-2.5 text-sm text-muted-foreground lg:px-5 print:px-0">No students at this stop</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </>
  );
}
