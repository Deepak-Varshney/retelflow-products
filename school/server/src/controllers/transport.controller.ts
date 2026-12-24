import type { Types } from "mongoose";
import Student from "../models/student.model";
import TransportRoute, { type ITransportRoute, type ITransportStop } from "../models/transportRoute.model";
import { isDuplicate } from "../services/institution.service";
import { primaryContacts } from "../services/people.service";
import { studentRefs } from "../services/refs.service";
import { clock, required, rowsOf, whole } from "../utils/fields";
import { fail, handle, objectId, ok, paise, text } from "../utils/http";
import { logActivity } from "../utils/log";

type Id = Types.ObjectId;
type LeanRoute = ITransportRoute & { _id: Id };

const NAME_TAKEN = "A route with this name already exists.";
const nameTaken = (err: unknown) => (isDuplicate(err) ? fail(409, NAME_TAKEN) : Promise.reject(err));

/** Active students per stop, keyed by stop id. */
async function ridersByStop(org: Id, routes: Id[]): Promise<Map<string, number>> {
  const rows = await Student.aggregate<{ _id: Id; count: number }>([{ $match: { org, status: "active", "transport.route": { $in: routes } } }, { $group: { _id: "$transport.stop", count: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
}

async function routeItems(org: Id, routes: LeanRoute[]) {
  const riders = await ridersByStop(org, routes.map((r) => r._id));
  return routes.map((r) => {
    const stops = r.stops.map((s) => ({ _id: s._id, name: s.name, pickupTime: s.pickupTime, dropTime: s.dropTime, monthlyFeePaise: s.monthlyFeePaise, riders: riders.get(String(s._id)) ?? 0 }));
    return {
      _id: r._id,
      name: r.name,
      vehicleNo: r.vehicleNo,
      driverName: r.driverName,
      driverPhone: r.driverPhone,
      attendantName: r.attendantName,
      attendantPhone: r.attendantPhone,
      capacity: r.capacity,
      riders: stops.reduce((sum, s) => sum + s.riders, 0),
      stops,
      active: r.active,
    };
  });
}

export const listRoutes = handle(async (req, res) => {
  const routes = await TransportRoute.find({ org: req.orgId }).sort({ active: -1, name: 1 }).lean<LeanRoute[]>();
  ok(res, await routeItems(req.orgId, routes));
});

export const getRoute = handle(async (req, res) => {
  const org = req.orgId;
  const route = await TransportRoute.findOne({ _id: objectId(req.params.id), org }).lean<LeanRoute>();
  if (!route) return fail(404, "Not found.");
  const students = await Student.find({ org, status: "active", "transport.route": route._id }, "transport").lean();
  const ids = students.map((s) => s._id);
  const [[item], refs, contacts] = await Promise.all([routeItems(org, [route]), studentRefs(org, ids), primaryContacts(org, ids)]);
  const order = new Map(route.stops.map((s, i) => [String(s._id), { i, name: s.name }]));
  const riders = students
    .map((s) => {
      const stop = order.get(String(s.transport!.stop));
      return { i: stop?.i ?? 99, row: { ...refs.get(String(s._id))!, stop: s.transport!.stop, stopName: stop?.name ?? "", guardianPhone: contacts.get(String(s._id))?.phone ?? "" } };
    })
    .sort((a, b) => a.i - b.i || a.row.name.localeCompare(b.row.name));
  ok(res, { ...item, students: riders.map((r) => r.row) });
});

function readRoute(body: Record<string, unknown>, current?: LeanRoute) {
  const changes: Partial<Omit<ITransportRoute, "stops">> & { stops?: Partial<ITransportStop>[] } = {};
  if (!current || "name" in body) changes.name = required(body.name, "Route name", 80);
  for (const [key, max] of [["vehicleNo", 20], ["driverName", 80], ["driverPhone", 20], ["attendantName", 80], ["attendantPhone", 20]] as const) if (key in body) changes[key] = text(body[key], max);
  if ("capacity" in body) changes.capacity = whole(body.capacity, "Seats", { min: 1, max: 200 });
  if ("active" in body) changes.active = body.active === true;
  if (!current || "stops" in body) {
    const known = new Set(current?.stops.map((s) => String(s._id)));
    changes.stops = rowsOf(body.stops ?? [], "Stops", 60).map((s) => ({
      ...(known.has(text(s._id, 24)) && { _id: objectId(s._id) }),
      name: required(s.name, "Stop name", 80),
      pickupTime: s.pickupTime ? clock(s.pickupTime, "Pickup time") : "",
      dropTime: s.dropTime ? clock(s.dropTime, "Drop time") : "",
      monthlyFeePaise: paise(s.monthlyFeePaise ?? 0, "Monthly fee", { max: 1_00_000_00 }),
    }));
  }
  return changes;
}

export const createRoute = handle(async (req, res) => {
  const route = await TransportRoute.create({ org: req.orgId, ...readRoute(req.body) }).catch(nameTaken);
  await logActivity(req, { action: "create", entity: "transport", entityId: route._id, summary: `Added the route ${route.name}` });
  ok(res, (await routeItems(req.orgId, [route.toObject() as LeanRoute]))[0], 201);
});

export const updateRoute = handle(async (req, res) => {
  const org = req.orgId;
  const current = await TransportRoute.findOne({ _id: objectId(req.params.id), org }).lean<LeanRoute>();
  if (!current) return fail(404, "Not found.");
  const changes = readRoute(req.body, current);
  if (changes.stops) {
    const kept = new Set(changes.stops.map((s) => String(s._id)));
    const removed = current.stops.filter((s) => !kept.has(String(s._id))).map((s) => s._id);
    if (removed.length && (await Student.exists({ org, status: "active", "transport.stop": { $in: removed } }))) fail(409, "Move its students to another stop first.");
  }
  const route = await TransportRoute.findOneAndUpdate({ _id: current._id, org }, { $set: changes }, { new: true, runValidators: true }).lean<LeanRoute>().catch(nameTaken);
  if (!route) return fail(404, "Not found.");
  await logActivity(req, { action: "update", entity: "transport", entityId: route._id, summary: `Changed the route ${route.name}`, before: current, after: route });
  ok(res, (await routeItems(org, [route]))[0]);
});

export const deleteRoute = handle(async (req, res) => {
  const org = req.orgId;
  const _id = objectId(req.params.id);
  if (await Student.exists({ org, status: "active", "transport.route": _id })) fail(409, "Move its students to another route first.");
  const route = await TransportRoute.findOneAndDelete({ _id, org }).lean();
  if (!route) return fail(404, "Not found.");
  await logActivity(req, { action: "delete", entity: "transport", entityId: _id, summary: `Deleted the route ${route.name}`, before: route });
  ok(res, { ok: true });
});
