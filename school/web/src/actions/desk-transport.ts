"use server";

import { mutate } from "@/api/base";
import { field, jsonRows, paiseOrZero, refuse, seg, ticked, whole } from "@/components/desk/two/action-utils";

export async function saveRoute(id: string | null, form: FormData) {
  const stops = [];
  for (const row of jsonRows(form, "stops")) {
    const name = String(row.name ?? "").trim();
    if (!name) return refuse("Every stop needs a name.");
    const monthlyFeePaise = paiseOrZero(row.fee);
    if (monthlyFeePaise === null) return refuse(`Check the monthly fee for ${name}.`);
    stops.push({ ...(row._id ? { _id: String(row._id) } : {}), name, pickupTime: String(row.pickupTime ?? ""), dropTime: String(row.dropTime ?? ""), monthlyFeePaise });
  }
  if (!stops.length) return refuse("Add at least one stop.");
  const text = Object.fromEntries(["name", "vehicleNo", "driverName", "driverPhone", "attendantName", "attendantPhone"].map((key) => [key, field(form, key)]));
  const body = { ...text, capacity: whole(field(form, "capacity")), stops, active: id ? ticked(form, "active") : true };
  return mutate(id ? `/transport/routes/${seg(id)}` : "/transport/routes", id ? "PATCH" : "POST", body, ["/transport", ...(id ? [`/transport/${id}`] : [])]);
}

export async function deleteRoute(id: string) {
  return mutate(`/transport/routes/${seg(id)}`, "DELETE");
}

export async function setRider(route: string, form: FormData) {
  if (!field(form, "student")) return refuse("Choose a student.");
  return mutate(`/students/${seg(field(form, "student"))}/transport`, "PUT", { route, stop: field(form, "stop") }, [`/transport/${route}`]);
}

export async function removeRider(route: string, student: string) {
  return mutate(`/students/${seg(student)}/transport`, "PUT", { route: null, stop: null }, [`/transport/${route}`]);
}
