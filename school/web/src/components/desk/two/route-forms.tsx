"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { findStudents } from "@/actions/desk-lookup";
import { saveRoute, setRider } from "@/actions/desk-transport";
import { FormDialog, FormField, Picker } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TransportRoute } from "@/lib/types";
import { newKey } from "./key";
import { CheckLine, Choice } from "./shared";

type Stop = { id: string; _id?: string; name: string; pickupTime: string; dropTime: string; fee: string; riders: number };
const blank = (): Stop => ({ id: newKey(), name: "", pickupTime: "", dropTime: "", fee: "", riders: 0 });

function Stops({ route }: { route?: TransportRoute }) {
  const [rows, setRows] = useState<Stop[]>(() => route?.stops.map((s) => ({ id: s._id, _id: s._id, name: s.name, pickupTime: s.pickupTime, dropTime: s.dropTime, fee: String(s.monthlyFeePaise / 100), riders: s.riders })) ?? [blank()]);
  const change = (id: string, part: Partial<Stop>) => setRows((now) => now.map((r) => (r.id === id ? { ...r, ...part } : r)));
  return (
    <div className="grid gap-3">
      <input type="hidden" name="stops" value={JSON.stringify(rows)} />
      <p className="text-sm font-medium">Stops, in the order of the morning run</p>
      {rows.map((r, n) => (
        <div key={r.id} className="grid grid-cols-2 items-end gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_7.5rem_7.5rem_7rem_auto]">
          <FormField label={`Stop ${n + 1}`} name={`s-${r.id}`} className="col-span-2 sm:col-span-1"><Input id={`s-${r.id}`} value={r.name} onChange={(e) => change(r.id, { name: e.target.value })} required className="h-9" /></FormField>
          <FormField label="Pick-up" name={`p-${r.id}`}><Input id={`p-${r.id}`} type="time" value={r.pickupTime} onChange={(e) => change(r.id, { pickupTime: e.target.value })} required className="h-9" /></FormField>
          <FormField label="Drop" name={`d-${r.id}`}><Input id={`d-${r.id}`} type="time" value={r.dropTime} onChange={(e) => change(r.id, { dropTime: e.target.value })} required className="h-9" /></FormField>
          <FormField label="Fee a month" name={`f-${r.id}`}><Input id={`f-${r.id}`} inputMode="decimal" placeholder="₹" value={r.fee} onChange={(e) => change(r.id, { fee: e.target.value })} className="h-9 tabular-nums" /></FormField>
          <Button type="button" variant="ghost" size="icon-lg" className="justify-self-end" title={r.riders ? "Move its students to another stop first" : "Remove stop"} aria-label={`Remove ${r.name || "stop"}`} disabled={rows.length === 1 || r.riders > 0} onClick={() => setRows((now) => now.filter((x) => x.id !== r.id))}><X /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => setRows((now) => [...now, blank()])}><Plus />Add stop</Button>
    </div>
  );
}

export function RouteForm({ route, trigger }: { route?: TransportRoute; trigger: React.ReactElement }) {
  const input = (name: "name" | "vehicleNo" | "driverName" | "driverPhone" | "attendantName" | "attendantPhone", label: string, required = false) => (
    <FormField label={label} name={name}><Input id={name} name={name} type={name.endsWith("Phone") ? "tel" : "text"} defaultValue={route?.[name]} required={required} maxLength={80} className="h-9" /></FormField>
  );
  return (
    <FormDialog wide trigger={trigger} title={route ? `Edit ${route.name}` : "Add route"} action={saveRoute.bind(null, route?._id ?? null)} submitLabel="Save route" successMessage="Route saved">
      <div className="grid gap-4 sm:grid-cols-3">
        {input("name", "Route name", true)}
        {input("vehicleNo", "Vehicle number")}
        <FormField label="Seats" name="capacity"><Input id="capacity" name="capacity" type="number" min={1} max={200} defaultValue={route?.capacity ?? 40} required className="h-9" /></FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("driverName", "Driver")}
        {input("driverPhone", "Driver's phone")}
        {input("attendantName", "Attendant")}
        {input("attendantPhone", "Attendant's phone")}
      </div>
      <Stops route={route} />
      {route && <CheckLine name="active" defaultChecked={route.active}>Route is running</CheckLine>}
    </FormDialog>
  );
}

export function RiderForm({ route }: { route: TransportRoute }) {
  const full = route.riders >= route.capacity;
  return (
    <FormDialog trigger={<Button><Plus />Add student</Button>} title={`Add a student to ${route.name}`} description={full ? `This bus is full: ${route.riders} students for ${route.capacity} seats. You can still add one.` : `${route.capacity - route.riders} seats free. The bus fee is added from the next invoice.`} action={setRider.bind(null, route._id)} submitLabel="Add to route" successMessage="Student added to the route">
      <FormField label="Student" name="student"><Picker name="student" search={findStudents} placeholder="Name or admission number" required /></FormField>
      <FormField label="Stop" name="stop"><Choice name="stop" required placeholder="Choose a stop" options={route.stops.map((s) => ({ value: s._id, label: `${s.name}, ${s.pickupTime}` }))} /></FormField>
    </FormDialog>
  );
}
