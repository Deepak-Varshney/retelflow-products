import "dotenv/config";
import { AsyncLocalStorage } from "async_hooks";
import { randomBytes, randomUUID } from "crypto";
import mongoose, { type Types } from "mongoose";
import { ROLE_KEYS, type HotelRoleKey } from "../config/enums";
import Charge from "../models/charge.model";
import Folio from "../models/folio.model";
import ForeignReport from "../models/foreignReport.model";
import Guest from "../models/guest.model";
import GuestRequest from "../models/guestRequest.model";
import HotelDay from "../models/hotelDay.model";
import HousekeepingTask from "../models/housekeepingTask.model";
import Invoice from "../models/invoice.model";
import MenuItem from "../models/menuItem.model";
import NightAudit from "../models/nightAudit.model";
import Order from "../models/order.model";
import Org from "../models/org.model";
import Payment from "../models/payment.model";
import RatePlan from "../models/ratePlan.model";
import RateRule from "../models/rateRule.model";
import Reservation from "../models/reservation.model";
import Role from "../models/role.model";
import Room from "../models/room.model";
import RoomBlock from "../models/roomBlock.model";
import RoomNight from "../models/roomNight.model";
import RoomType from "../models/roomType.model";
import Stay from "../models/stay.model";
import TaxRule from "../models/taxRule.model";
import Ticket from "../models/ticket.model";
import User from "../models/user.model";
import { ensureRoles } from "../services/role.service";
import { startSession } from "../services/session.service";
import { mergeSettings } from "../services/settings.service";
import { addDays, minutesNow, today } from "../utils/time";
import { STAFF } from "./demo-data";
import { assertReviewDatabase } from "./local-only";
import { addTaxRules } from "./tax-rules";

/**
 * Live test of a running server against a throwaway database that holds the demo data.
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_hotel_review PORT=5202 npx tsx src/scripts/demo.ts
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_hotel_review PORT=5202 npx tsx src/index.ts
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_hotel_review PORT=5202 npx tsx src/scripts/check.ts
 * It adds hotels of its own and can be run again. Exits 1 when anything fails.
 */

// Replies are read by their JSON shape, so they are not typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Oid = Types.ObjectId;
type Reply = { status: number; data: Json; message: string; raw: string };
type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

const API = `http://127.0.0.1:${Number(process.env.PORT) || 5202}/api`;
const runId = randomBytes(2);
const NOBODY = "0123456789abcdef01234567";
const SERVER_ERROR = /something went wrong|could not read the request/i;

let passed = 0;
const failures: string[] = [];
/** The parts run side by side. Each keeps its own lines, and its own address so that the rate limit counts it alone. */
const part = new AsyncLocalStorage<{ lines: string[]; address: string }>();
const print = (line: string) => void (part.getStore()?.lines.push(line) ?? console.log(line));
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) passed++;
  else failures.push(name);
  print(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ->  ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
}
const same = (name: string, actual: unknown, expected: unknown) => check(name, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
const says = (r: Reply) => `${r.status} ${r.message}`;
const refused = (name: string, r: Reply, status: number, words?: RegExp) => check(name, r.status === status && (!words || words.test(r.message)), says(r));
const accepted = (name: string, r: Reply) => check(name, r.status === 200 || r.status === 201, says(r));
const count = (replies: Reply[], status: number) => replies.filter((r) => r.status === status).length;
const times = <T>(n: number, run: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => run(i)));
/** Runs a long list a few at a time, so the server is not handed a thousand connections at once. */
async function each<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  const queue = items.map((item, i) => ({ item, i }));
  await times(24, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) out[next.i] = await run(next.item);
  });
  return out;
}

async function call(token: string | null, method: Method, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }), "X-Forwarded-For": part.getStore()?.address ?? "192.0.2.1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let json: Json = {};
  try {
    json = JSON.parse(raw);
  } catch {
    // Not JSON: the raw text is still there for the message.
  }
  return { status: res.status, data: json?.data, message: String(json?.message ?? ""), raw };
}
const must = (r: Reply, doing: string): Json => {
  if (r.status !== 200 && r.status !== 201) throw new Error(`${doing}: ${says(r)}`);
  return r.data;
};
const login = async (identifier: string, password: string): Promise<string> => must(await call(null, "POST", "/auth/login", { identifier, password }), `Sign in as ${identifier}`).accessToken;

// ── A small hotel of our own ────────────────────────────

const T = today();
const day = (n: number) => addDays(T, n);
const GUEST_NAME = "Testfirst Hiddenlast";
const GUEST_PHONE = "+919812345670";
const PASSPORT = "ZX9876543";
const VISA = "VISA7654321";
const AADHAAR = "000087654321";

/** The first rooms are left for tests that name a room. The rest are handed out one by one. */
const SPARE_ROOMS = 30;

type Booking = {
  type?: Oid; from: string; to: string; room?: Oid; rooms?: number; plan?: Oid; adults?: number; price?: number; includesTax?: boolean; key?: string; by?: HotelRoleKey;
  billing?: "each" | "master"; deposit?: number; guest?: Json;
};

async function makeHotel(label: string, businessDate: string, roles: readonly HotelRoleKey[]) {
  const tag = randomBytes(4).toString("hex");
  const org = await Org.create({
    name: `${label} ${tag}`, slug: `check-${tag}`, state: "Rajasthan", gstin: "08AAAAA0000A1Z5",
    settings: mergeSettings({}, { invoicePrefix: "CK", lateCheckOutPaise: 500_00, guestPage: { enabled: true, ordering: true, wifiName: "CheckWifi", wifiPassword: "check-pass", upiId: "hotel@bank" } }),
  });
  await Promise.all([addTaxRules(org._id), HotelDay.create({ org: org._id, businessDate })]);
  const roleOf = await ensureRoles(org._id);
  // Nobody signs in to these with a password, so none is hashed and the sessions are made directly.
  const users = await User.insertMany(roles.map((key) => ({ org: org._id, name: `Check ${key}`, email: `${key}.${tag}@check.demo`, password: randomUUID(), role: roleOf[key]._id })));
  const sessions = await Promise.all(users.map((u) => startSession(u._id)));
  const tokens = Object.fromEntries(roles.map((key, i) => [key, sessions[i].accessToken])) as Record<HotelRoleKey, string>;
  const base = { org: org._id, baseOccupancy: 2, maxOccupancy: 4, extraAdultPaise: 500_00 };
  const [std, solo] = await RoomType.insertMany([
    { ...base, code: "STD", name: "Standard", basePaise: 2_000_00, weekendPaise: 2_000_00 },
    { ...base, code: "SOLO", name: "Solo", basePaise: 3_000_00, weekendPaise: 3_000_00 },
  ]);
  const rooms = await Room.insertMany([
    ...Array.from({ length: SPARE_ROOMS + 60 }, (_, i) => ({ org: org._id, number: String(101 + i), floor: "1", type: std._id, hk: "clean" as const, sort: i })),
    { org: org._id, number: "901", floor: "9", type: solo._id, hk: "clean" as const, sort: 900 },
  ]);
  const soloRoom = rooms[rooms.length - 1];
  let used = SPARE_ROOMS;
  const [plan] = await RatePlan.insertMany([{ org: org._id, code: "EP", name: "Room only", mealPlan: "EP", freeCancelHours: 0, cancelFee: "first_night", noShowFee: "first_night", isDefault: true }]);
  const dish = await MenuItem.create({ org: org._id, name: "Dal", category: "Main", pricePaise: 333_33, diet: "veg", available: true });

  const as = (role: HotelRoleKey, method: Method, path: string, body?: unknown) => call(tokens[role], method, path, body);
  const tryBook = ({ type = std._id, from, to, room, rooms: n, plan: p = plan._id, adults = 1, price, includesTax, key = randomUUID(), by = "manager", billing, deposit, guest }: Booking) =>
    as(by, "POST", "/reservations", {
      clientKey: key, guest: guest ?? { name: GUEST_NAME, phone: GUEST_PHONE }, checkIn: from, checkOut: to, source: "phone", billing,
      lines: [{ type, ratePlan: p, room, rooms: n, adults, children: 0, infants: 0, ...(price === undefined ? {} : { manualPaise: price, manualIncludesTax: includesTax }) }],
      ...(deposit ? { deposit: { amountPaise: deposit, method: "cash" } } : {}),
    });
  /** In a room nobody has used yet, unless one is named. */
  const book = async (input: Booking): Promise<Json> => must(await tryBook({ room: rooms[used++]._id, ...input }), "Book a room").stays[0];
  const person = { name: GUEST_NAME, phone: GUEST_PHONE, nationality: "Indian", identity: { type: "aadhaar", number: AADHAAR } };
  const tryCheckIn = (stay: string, more: object = {}) => as("front_desk", "POST", `/stays/${stay}/check-in`, { occupants: [person], addEarlyFee: false, allowDirty: true, ...more });
  const arrive = async (input: Booking): Promise<Json> => must(await tryCheckIn((await book(input))._id), "Check in");
  const folio = async (stay: string): Promise<Json> => {
    const detail = must(await as("manager", "GET", `/stays/${stay}`), "Read the stay");
    return must(await as("manager", "GET", `/folios/${detail.folios[0]._id}`), "Read the bill");
  };
  const bill = async (id: string): Promise<Json> => must(await as("manager", "GET", `/folios/${id}`), "Read the bill");
  const pay = (id: string, amountPaise: number, more: object = {}, by: HotelRoleKey = "manager") => as(by, "POST", `/folios/${id}/payments`, { clientKey: randomUUID(), kind: "payment", method: "cash", amountPaise, ...more });
  const post = async (stay: string) => must(await as("manager", "POST", `/stays/${stay}/post-nights`), "Post nights");
  const nights = (stay: string) => RoomNight.find({ org: org._id, holder: stay }).sort({ date: 1 }).lean().then((rows) => rows.map((n) => `${n.room} ${n.date}`));
  return { org: org._id, tokens, std, solo, rooms, soloRoom, plan, dish, roleOf, as, tryBook, book, tryCheckIn, arrive, folio, bill, pay, post, nights, person };
}
type Hotel = Awaited<ReturnType<typeof makeHotel>>;

// ── 1. Access ───────────────────────────────────────────

const O = "owner", M = "manager", F = "front_desk", A = "accounts", L = "housekeeping_lead", H = "housekeeper", R = "maintenance", K = "kitchen";
const X = NOBODY;
/** The contract's access matrix, written out again by hand. Everyone not listed must get 403. */
const MATRIX: [Method, string, HotelRoleKey[]][] = [
  ["GET", "/users", [O, M]], ["POST", "/users", [O, M]], ["PATCH", `/users/${X}`, [O, M]], ["GET", "/roles", [O, M]], ["POST", "/roles", [O]], ["PATCH", `/roles/${X}`, [O]], ["DELETE", `/roles/${X}`, [O]],
  ["GET", "/org", [O, M, A]], ["PATCH", "/org", [O, M]], ["GET", "/activity", [O, M]], ["GET", "/login-history", [O, M]], ["GET", "/messages", [O, M]],
  ["POST", "/tax-rules", [O, M]], ["DELETE", `/tax-rules/${X}`, [O, M]],
  ["GET", "/room-types", [O, M, F, A, L, R]], ["POST", "/room-types", [O, M]], ["PATCH", `/room-types/${X}`, [O, M]], ["GET", "/rooms", [O, M, F, A, L, R]], ["POST", "/rooms", [O, M]], ["PATCH", `/rooms/${X}`, [O, M]],
  ["GET", "/room-blocks", [O, M, F, A, L, R]], ["POST", "/room-blocks", [O, M, L, R]], ["PATCH", `/room-blocks/${X}/release`, [O, M, L, R]],
  ["GET", "/rate-plans", [O, M, F, A]], ["POST", "/rate-plans", [O, M]], ["PATCH", `/rate-plans/${X}`, [O, M]], ["GET", "/rate-rules", [O, M, F, A]], ["POST", "/rate-rules", [O, M]],
  ["PATCH", `/rate-rules/${X}`, [O, M]], ["DELETE", `/rate-rules/${X}`, [O, M]], ["GET", "/rates/calendar", [O, M, F, A]], ["PUT", "/rates/cells", [O, M]],
  ["GET", "/availability", [O, M, F, A]], ["POST", "/quote", [O, M, F, A]], ["GET", "/calendar", [O, M, F, A]], ["GET", "/reservations", [O, M, F, A]], ["POST", "/reservations", [O, M, F]],
  ["GET", `/reservations/${X}`, [O, M, F, A]], ["PATCH", `/reservations/${X}`, [O, M, F]], ["POST", `/reservations/${X}/rooms`, [O, M, F]],
  ["GET", "/stays", [O, M, F, A]], ["GET", `/stays/${X}`, [O, M, F, A]], ["PATCH", `/stays/${X}`, [O, M, F]], ["POST", `/stays/${X}/check-in`, [O, M, F]], ["PATCH", `/stays/${X}/dates`, [O, M, F]],
  ["GET", `/stays/${X}/move-options`, [O, M, F, A]], ["PATCH", `/stays/${X}/move`, [O, M, F]], ["PATCH", `/stays/${X}/rates`, [O, M, F]], ["GET", `/stays/${X}/cancel-preview`, [O, M, F, A]],
  ["POST", `/stays/${X}/cancel`, [O, M, F]], ["POST", `/stays/${X}/reinstate`, [O, M, F]], ["POST", `/stays/${X}/post-nights`, [O, M, F, A]], ["GET", `/stays/${X}/check-out`, [O, M, F, A]],
  ["POST", `/stays/${X}/check-out`, [O, M, F]], ["POST", `/stays/${X}/guest-link`, [O, M, F]], ["GET", "/night-audit", [O, M, F, A]], ["POST", "/night-audit", [O, M, F]], ["GET", "/night-audit/history", [O, M, F, A]],
  ["GET", `/folios/${X}`, [O, M, F, A]], ["POST", `/stays/${X}/folios`, [O, M, F, A]], ["PATCH", `/folios/${X}`, [O, M, F, A]], ["POST", `/folios/${X}/charges`, [O, M, F, A]], ["POST", `/charges/${X}/void`, [O, M, A]],
  ["POST", `/folios/${X}/move`, [O, M, F, A]], ["POST", `/charges/${X}/split`, [O, M, F, A]], ["POST", `/folios/${X}/discount`, [O, M, F]], ["GET", "/payments", [O, M, F, A]], ["POST", `/folios/${X}/payments`, [O, M, F, A]],
  ["POST", `/payments/${X}/void`, [O, M, A]], ["POST", `/payments/${X}/clear`, [O, M, A]], ["POST", `/folios/${X}/invoice`, [O, M, F, A]], ["GET", "/invoices", [O, M, F, A]], ["GET", `/invoices/${X}`, [O, M, F, A]],
  ["POST", `/invoices/${X}/credit-note`, [O, M, A]], ["POST", `/invoices/${X}/send`, [O, M, F, A]],
  ["GET", "/guests", [O, M, F, A]], ["POST", "/guests", [O, M, F]], ["GET", `/guests/${X}`, [O, M, F, A]], ["PATCH", `/guests/${X}`, [O, M, F]], ["GET", `/guests/${X}/identity`, [O, M, F]],
  ["PUT", `/guests/${X}/identity`, [O, M, F]], ["DELETE", `/guests/${X}/identity`, [O, M]], ["GET", "/foreign-reports", [O, M, F]], ["PATCH", `/foreign-reports/${X}`, [O, M, F]],
  ["GET", "/housekeeping/mine", [O, M, F, L, H]], ["GET", "/housekeeping/board", [O, M, F, L]], ["GET", "/housekeeping/staff", [O, M, L]], ["PATCH", `/housekeeping/rooms/${X}`, [O, M, F, L, H]], ["POST", "/housekeeping/assign", [O, M, L]],
  ["GET", "/maintenance", [O, M, F, L, H, R]], ["POST", "/maintenance", [O, M, F, L, H, R]], ["GET", `/maintenance/${X}`, [O, M, F, L, H, R]], ["PATCH", `/maintenance/${X}`, [O, M, L, R]],
  ["GET", "/requests", [O, M, F, L, H, R]], ["POST", "/requests", [O, M, F, L]], ["PATCH", `/requests/${X}`, [O, M, F, L, H, R]],
  ["GET", "/menu", [O, M, F, K]], ["POST", "/menu", [O, M, K]], ["PATCH", `/menu/${X}`, [O, M, K]], ["DELETE", `/menu/${X}`, [O, M]], ["GET", "/orders/rooms", [O, M, F, K]], ["GET", "/orders", [O, M, F, K]],
  ["POST", "/orders", [O, M, F, K]], ["PATCH", `/orders/${X}`, [O, M, F, K]],
  ["GET", "/home/front-desk", [O, M, F]], ["GET", "/home/manager", [O, M, A]], ["GET", "/home/owner", [O, M, A]], ["GET", "/home/accounts", [O, M, F, A]], ["GET", "/home/kitchen", [O, M, F, K]],
  ...["occupancy", "collections", "tax", "receivables"].map((name): [Method, string, HotelRoleKey[]] => ["GET", `/reports/${name}`, [O, M, A]]),
];

async function access(hotel: Hotel, demo: Record<string, string>, demoOrg: Oid) {
  print("\n1. Access");
  const results = await each(MATRIX.flatMap(([method, path, allowed]) => ROLE_KEYS.map((role) => ({ method, path, role, may: allowed.includes(role) }))), async ({ method, path, role, may }) => {
    const r = await hotel.as(role, method, path, method === "GET" ? undefined : {});
    return { role, ok: may ? ![401, 403, 429].includes(r.status) && r.status < 500 : r.status === 403, text: `${role} ${method} ${path}: ${r.status}` };
  });
  for (const role of ROLE_KEYS) {
    const wrong = results.filter((r) => r.role === role && !r.ok).map((r) => r.text);
    check(`${role}: ${MATRIX.length} endpoints open or closed as in the contract`, !wrong.length, wrong);
  }
  const open = await each(MATRIX, ([method, path]) => call(null, method, path, method === "GET" ? undefined : {}));
  check("Without a login every endpoint answers 401", open.every((r) => r.status === 401), open.map((r) => r.status));

  // Housekeeper, in the demo hotel where rooms are shared among three people
  const me = must(await call(demo.housekeeper, "GET", "/auth/me"), "Who am I");
  const mine = must(await call(demo.housekeeper, "GET", "/housekeeping/mine"), "My rooms");
  check("Housekeeper sees only own rooms and rooms nobody has", mine.rooms.length > 0 && mine.rooms.every((r: Json) => !r.task?.assignee || r.task.assignee._id === me._id), mine.rooms.length);
  const pages = await Promise.all(["/housekeeping/mine", "/requests", "/maintenance", "/hotel-day", "/notifications"].map((path) => call(demo.housekeeper, "GET", path)));
  const leaks = pages.flatMap((p) => p.raw.match(/"(phone|email|\w*Paise|identity|passport\w*|visa\w*|last4|address)":(?!"",?|null|0[,}])[^,}]*/g) ?? []);
  check("Housekeeper gets no guest phone, money or ID", !leaks.length, leaks.slice(0, 5));
  const other = await HousekeepingTask.findOne({ org: demoOrg, date: (await HotelDay.findOne({ org: demoOrg }).lean())!.businessDate, assignee: { $nin: [null, me._id] } }).lean();
  refused("Housekeeper cannot change a room given to someone else", await call(demo.housekeeper, "PATCH", `/housekeeping/rooms/${other!.room}`, { note: "x" }), 403);
  const tickets = must(await call(demo.housekeeper, "GET", "/maintenance?limit=100"), "Tickets");
  check("Housekeeper sees only tickets they reported", tickets.items.every((t: Json) => t.reportedBy === me.name), tickets.items.map((t: Json) => t.reportedBy));
  const [forLead, forRepairs] = await Promise.all([call(demo.housekeeping_lead, "GET", "/requests?limit=100"), call(demo.maintenance, "GET", "/requests?limit=100")]);
  check("Requests are limited to the kinds each role works on", !forLead.data.items.some((r: Json) => ["wake_up", "luggage", "late_check_out", "other"].includes(r.category)) && forRepairs.data.items.every((r: Json) => r.category === "repair"));

  // Front desk limits
  const stay = await hotel.arrive({ from: day(0), to: day(2), by: F, deposit: 100_00 });
  await hotel.post(stay._id);
  const bill = await hotel.folio(stay._id);
  refused("Front desk cannot refund", await hotel.pay(bill._id, 1_00, { kind: "refund" }, F), 403);
  refused("Front desk cannot void a payment", await hotel.as(F, "POST", `/payments/${bill.payments[0]._id}/void`, { reason: "x" }), 403);
  const discount = (kind: string, value: number, by: HotelRoleKey = F) => hotel.as(by, "POST", `/folios/${bill._id}/discount`, { kind, value, scope: "room", reason: "Check" });
  refused("Front desk discount of 10.01% is refused", await discount("percent", 1001), 403);
  refused("Front desk discount one paisa over the limit is refused", await discount("amount", 200_00 + 1), 403);
  accepted("Front desk discount at the limit is allowed", await discount("percent", 1000));
  refused("Front desk cannot book a room under the limit", await hotel.tryBook({ from: day(3), to: day(4), price: 1_800_00 - 1, by: F }), 403);
  const later = await hotel.book({ from: day(3), to: day(5) });
  const rates = { from: day(3), to: day(4), includesTax: false, reason: "Check" };
  refused("Front desk cannot set a night under the limit", await hotel.as(F, "PATCH", `/stays/${later._id}/rates`, { ...rates, nightlyPaise: 1_799_99 }), 403);
  refused("Front desk cannot waive a cancellation fee", await hotel.as(F, "POST", `/stays/${later._id}/cancel`, { kind: "cancel", reason: "x", waiveFee: true }), 403);
  refused("Accounts cannot save an ID or change rates", await hotel.as(A, "PATCH", `/stays/${later._id}/rates`, { ...rates, nightlyPaise: 1 }), 403);
  const ownerRole = String(hotel.roleOf.owner._id);
  refused("Manager cannot create an owner login", await hotel.as(M, "POST", "/users", { name: "Sneaky", email: `sneaky.${randomUUID()}@check.demo`, password: randomUUID(), role: ownerRole }), 403);

  // ID numbers
  const guest = must(await hotel.as(F, "POST", "/guests", { name: "Masked Person", phone: "+919812345671", org: String(demoOrg), identity: { type: "other", last4: "9999" } }), "Add a guest");
  same("A guest cannot be created in another hotel or with an ID in the body", [String((await Guest.findById(guest._id).lean())!.org), guest.identity], [String(hotel.org), null]);
  accepted("Front desk saves a passport", await hotel.as(F, "PUT", `/guests/${guest._id}/identity`, { type: "passport", number: PASSPORT, country: "Germany" }));
  const foreign = await hotel.book({ from: day(0), to: day(2), guest: { _id: guest._id } });
  accepted(
    "Foreign guest checks in",
    await hotel.tryCheckIn(foreign._id, {
      occupants: [{ guest: guest._id, name: "Masked Person", nationality: "German", foreign: { passportNumber: PASSPORT, visaNumber: VISA, visaType: "e-Tourist", oci: false, arrivedFrom: "Delhi", purpose: "tourism", previousStay: "" } }],
    }),
  );
  const places = ["/guests?limit=100", `/guests/${guest._id}`, `/stays/${foreign._id}`, `/reservations/${foreign.reservation}`, "/activity?limit=100", "/foreign-reports?limit=100", "/home/front-desk", "/night-audit", "/calendar", "/messages"];
  const seen = await Promise.all(ROLE_KEYS.flatMap((role) => places.map(async (path) => ({ role, path, raw: (await hotel.as(role, "GET", path)).raw }))));
  const full = seen.filter((s) => s.raw.includes(PASSPORT) || s.raw.includes(AADHAAR) || (s.raw.includes(VISA) && !([O, M, F] as string[]).includes(s.role)) || (s.role === A && s.raw.includes(PASSPORT.slice(-4))));
  check("No list or detail returns a full ID number, and accounts sees no ID at all", !full.length, full.map((s) => `${s.role} ${s.path}`));
  same("The full passport number comes only from the ID endpoint", must(await hotel.as(F, "GET", `/guests/${guest._id}/identity`), "Read the ID").number, PASSPORT);
  const aadhaarGuest = stay.occupants[0]._id;
  const kept = await Guest.findById(aadhaarGuest).select("+identity.enc").lean();
  check("Aadhaar is kept as the last 4 digits only", kept!.identity!.last4 === AADHAAR.slice(-4) && !kept!.identity!.enc && !must(await hotel.as(O, "GET", `/guests/${aadhaarGuest}/identity`), "Read the ID").number.includes(AADHAAR));

  await guestLink(hotel, stay, later);
}

async function guestLink(hotel: Hotel, stay: Json, later: Json) {
  const token = async (id: string) => (await Stay.findById(id).select("+guestToken").lean())!.guestToken;
  const open = (t: string) => call(null, "GET", `/public/stay/${t}`);
  const inHouse = await token(stay._id);
  const booked = await token(later._id);
  for (const [name, t] of [["wrong", randomBytes(32).toString("base64url")], ["malformed", "abc"], ["operator", "%7B%22$ne%22:1%7D"]]) refused(`Guest link: ${name} token gives 404`, await open(t), 404);
  const secrets = ["Hiddenlast", GUEST_PHONE.slice(3), AADHAAR, String(stay._id), String(stay.guest._id), String(stay.reservation), String(stay.room._id)];
  const [here, before] = await Promise.all([open(inHouse), open(booked)]);
  check("Guest page in the house shows room and Wi-Fi, and no last name, phone, ID or record ids", here.data.roomNumber === stay.room.number && Boolean(here.data.wifi) && !secrets.some((s) => here.raw.includes(s)), secrets.filter((s) => here.raw.includes(s)));
  check("Guest page before arrival hides the room number and Wi-Fi", before.data.roomNumber === null && before.data.wifi === null && !before.raw.includes("check-pass"));
  refused("No food order before check-in", await call(null, "POST", `/public/stay/${booked}/orders`, { clientKey: randomUUID(), items: [{ menuItem: hotel.dish._id, qty: 1 }] }), 409);
  refused("Details cannot be changed after check-in", await call(null, "PATCH", `/public/stay/${inHouse}/details`, { phone: "+919800000000" }), 409);
  must(await hotel.as(F, "POST", `/stays/${later._id}/guest-link`, { reset: true }), "Reset the link");
  refused("An old link stops working after a reset", await open(booked), 404);
  const fresh = await token(later._id);
  must(await hotel.as(F, "POST", `/stays/${later._id}/cancel`, { kind: "cancel", reason: "Check" }), "Cancel");
  refused("The link of a cancelled booking gives 404", await open(fresh), 404);

  const left = await hotel.arrive({ from: day(-1), to: day(0) });
  await hotel.post(left._id);
  const bill = await hotel.folio(left._id);
  must(await hotel.pay(bill._id, bill.balancePaise), "Pay");
  must(await hotel.as(F, "POST", `/stays/${left._id}/check-out`, {}), "Check out");
  const gone = await token(left._id);
  const after = await open(gone);
  check("After check-out the page still opens, without room number or Wi-Fi", after.status === 200 && after.data.roomNumber === null && after.data.wifi === null && !after.raw.includes(`Room ${left.room.number}`), after.data?.bill?.lines);
  refused("After check-out nothing can be asked for", await call(null, "POST", `/public/stay/${gone}/requests`, { category: "towels" }), 409);
  await Stay.updateOne({ _id: left._id }, { checkIn: day(-6), checkOut: day(-4) });
  refused("The link gives 404 four days after check-out", await open(gone), 404);
  await Stay.updateOne({ _id: left._id }, { checkIn: day(-1), checkOut: day(0) });
}

async function isolation(hotel: Hotel, demoOrg: Oid) {
  print("\n   Two hotels");
  const org = demoOrg;
  const [stay, booked, folio, charge, payment, invoice, order, request, ticket, room, type, plan, rule, block, dish, report, user, role, tax] = (await Promise.all([
    Stay.findOne({ org, status: "in_house" }).lean(), Stay.findOne({ org, status: "booked" }).lean(), Folio.findOne({ org, status: "open" }).lean(), Charge.findOne({ org, status: "posted", invoice: null }).lean(),
    Payment.findOne({ org, method: "credit" }).lean(), Invoice.findOne({ org, live: true }).lean(), Order.findOne({ org, status: "placed" }).lean(), GuestRequest.findOne({ org, status: "open" }).lean(), Ticket.findOne({ org }).lean(),
    Room.findOne({ org }).lean(), RoomType.findOne({ org }).lean(), RatePlan.findOne({ org }).lean(), RateRule.findOne({ org }).lean(), RoomBlock.findOne({ org }).lean(), MenuItem.findOne({ org }).lean(),
    ForeignReport.findOne({ org }).lean(), User.findOne({ org }).lean(), Role.findOne({ org }).lean(), TaxRule.findOne({ org }).lean(),
  ])) as Json[];
  const records: [mongoose.Model<Json>, Json][] = [
    [Stay, stay], [Stay, booked], [Folio, folio], [Charge, charge], [Payment, payment], [Invoice, invoice], [Order, order], [GuestRequest, request], [Ticket, ticket], [Room, room], [RoomType, type], [RatePlan, plan],
    [RateRule, rule], [RoomBlock, block], [MenuItem, dish], [ForeignReport, report], [User, user], [Role, role], [TaxRule, tax],
  ].map(([model, row]) => [model as unknown as mongoose.Model<Json>, row as Json]);
  const own = await hotel.arrive({ from: day(0), to: day(2) });
  const ownBill = await hotel.folio(own._id);
  const free = hotel.rooms[29]._id;
  const key = () => randomUUID();
  const line = { type: hotel.std._id, ratePlan: hotel.plan._id, adults: 1 };
  const booking = { clientKey: key(), guest: { name: "A B", phone: "9812345678" }, checkIn: day(5), checkOut: day(6), source: "phone", lines: [line] };
  const requests: [Method, string, unknown?][] = [
    ["GET", `/stays/${stay._id}`], ["PATCH", `/stays/${stay._id}`, { notes: "x" }], ["PATCH", `/stays/${booked._id}/dates`, { checkOut: day(80) }], ["GET", `/stays/${booked._id}/move-options`], ["PATCH", `/stays/${booked._id}/move`, { room: free }],
    ["POST", `/stays/${booked._id}/check-in`, { occupants: [hotel.person] }], ["PATCH", `/stays/${booked._id}/rates`, { from: booked.checkIn, to: booked.checkIn, nightlyPaise: 1, reason: "x" }], ["POST", `/stays/${booked._id}/cancel`, { kind: "cancel", reason: "x" }],
    ["GET", `/stays/${booked._id}/cancel-preview`], ["GET", `/stays/${stay._id}/check-out`], ["POST", `/stays/${stay._id}/check-out`, {}], ["POST", `/stays/${stay._id}/post-nights`], ["POST", `/stays/${stay._id}/guest-link`, { reset: true }],
    ["POST", `/stays/${stay._id}/folios`, { label: "x" }], ["GET", `/reservations/${stay.reservation}`], ["PATCH", `/reservations/${stay.reservation}`, { notes: "x" }],
    ["POST", `/reservations/${stay.reservation}/rooms`, { clientKey: key(), checkIn: day(5), checkOut: day(6), lines: [line] }],
    ["GET", `/folios/${folio._id}`], ["PATCH", `/folios/${folio._id}`, { label: "x" }], ["POST", `/folios/${folio._id}/charges`, { clientKey: key(), kind: "other", description: "x", unitPaise: 100 }], ["POST", `/charges/${charge._id}/void`, { reason: "x" }],
    ["POST", `/charges/${charge._id}/split`, { amountPaise: 1, to: ownBill._id }], ["POST", `/folios/${ownBill._id}/move`, { chargeIds: [charge._id], to: folio._id }], ["POST", `/folios/${folio._id}/move`, { chargeIds: [charge._id], to: ownBill._id }],
    ["POST", `/folios/${folio._id}/discount`, { kind: "percent", value: 100, scope: "all", reason: "x" }], ["POST", `/folios/${folio._id}/payments`, { clientKey: key(), kind: "payment", method: "cash", amountPaise: 100 }],
    ["POST", `/payments/${payment._id}/void`, { reason: "x" }], ["POST", `/payments/${payment._id}/clear`, { method: "cash" }], ["POST", `/folios/${folio._id}/invoice`], ["GET", `/invoices/${invoice._id}`],
    ["POST", `/invoices/${invoice._id}/credit-note`, { reason: "x" }], ["POST", `/invoices/${invoice._id}/send`], ["GET", `/guests/${stay.guest}`], ["PATCH", `/guests/${stay.guest}`, { notes: "x" }], ["GET", `/guests/${stay.guest}/identity`],
    ["PUT", `/guests/${stay.guest}/identity`, { type: "other", number: "ABCD1234" }], ["DELETE", `/guests/${stay.guest}/identity`], ["PATCH", `/foreign-reports/${report._id}`, { remarks: "x" }], ["PATCH", `/housekeeping/rooms/${room._id}`, { note: "x" }],
    ["POST", "/housekeeping/assign", { rooms: [room._id], assignee: null }], ["GET", `/maintenance/${ticket._id}`], ["PATCH", `/maintenance/${ticket._id}`, { note: "x" }], ["PATCH", `/requests/${request._id}`, { status: "done" }],
    ["PATCH", `/orders/${order._id}`, { status: "preparing" }], ["PATCH", `/menu/${dish._id}`, { name: "x" }], ["DELETE", `/menu/${dish._id}`], ["PATCH", `/rooms/${room._id}`, { note: "x" }], ["PATCH", `/room-types/${type._id}`, { name: "x" }],
    ["PATCH", `/rate-plans/${plan._id}`, { name: "x" }], ["PATCH", `/rate-rules/${rule._id}`, { name: "x" }], ["DELETE", `/rate-rules/${rule._id}`], ["PATCH", `/room-blocks/${block._id}/release`], ["DELETE", `/tax-rules/${tax._id}`],
    ["PATCH", `/users/${user._id}`, { name: "x" }], ["PATCH", `/roles/${role._id}`, { name: "x" }], ["DELETE", `/roles/${role._id}`],
    // Another hotel's records named inside our own requests
    ["POST", "/reservations", { ...booking, guest: { _id: stay.guest } }], ["POST", "/reservations", { ...booking, lines: [{ ...line, type: type._id }] }], ["POST", "/reservations", { ...booking, lines: [{ ...line, ratePlan: plan._id }] }],
    ["POST", "/reservations", { ...booking, lines: [{ ...line, room: room._id }] }], ["PATCH", `/stays/${own._id}/move`, { room: room._id }], ["PATCH", `/stays/${own._id}`, { occupants: [stay.guest] }], ["PATCH", `/stays/${own._id}`, { ratePlan: plan._id }],
    ["PATCH", `/reservations/${own.reservation}`, { guest: stay.guest }], ["POST", "/orders", { clientKey: key(), stay: stay._id, type: "restaurant", items: [{ menuItem: hotel.dish._id, qty: 1 }] }],
    ["POST", "/orders", { clientKey: key(), stay: own._id, type: "restaurant", items: [{ menuItem: dish._id, qty: 1 }] }], ["POST", "/requests", { stay: stay._id, category: "water" }], ["POST", "/maintenance", { room: room._id, category: "ac", title: "x" }],
    ["POST", "/room-blocks", { room: room._id, from: day(5), to: day(6), reason: "x" }], ["POST", "/room-blocks", { room: free, from: day(50), to: day(51), reason: "x", ticket: ticket._id }],
    ["POST", "/rooms", { numbers: ["Z1"], floor: "1", type: type._id }], ["POST", "/rate-rules", { name: "x", roomTypes: [type._id], from: day(1), to: day(2), kind: "percent", value: 100 }], ["PUT", "/rates/cells", { type: type._id, dates: [day(1)], pricePaise: 1 }],
    ["POST", "/users", { name: "x", email: `x.${key()}@check.demo`, password: key(), role: role._id }],
  ];
  const snapshot = async () => JSON.stringify(await Promise.all(records.map(([model, row]) => model.findById(row._id).select(model === (User as unknown) ? "-lastLoginAt" : "").lean())));
  const before = await snapshot();
  const wrong: string[] = [];
  for (const [method, path, body] of requests) {
    const r = await hotel.as(O, method, path, body);
    if (r.status < 400 || r.status >= 500) wrong.push(`${method} ${path} ${says(r)}`);
  }
  check(`Owner of one hotel cannot read, change or point at another hotel's records (${requests.length} requests)`, !wrong.length, wrong);
  check("The other hotel's records did not change", before === (await snapshot()));
  const lists = ["/stays", "/reservations", "/guests", "/payments", "/invoices", "/orders", "/requests", "/maintenance", "/users", "/activity", "/foreign-reports", "/night-audit/history", "/rooms", "/room-types", "/rate-plans", "/rate-rules", "/menu", "/calendar", "/housekeeping/board", "/home/owner", "/home/manager", "/home/accounts"];
  const ids = records.map(([, row]) => String(row._id)).concat(String(stay.guest), String(stay.reservation), String(demoOrg));
  const mixed = (await Promise.all(lists.map(async (path) => ({ path, raw: (await hotel.as(O, "GET", `${path}?limit=100`)).raw })))).filter((l) => ids.some((id) => l.raw.includes(id)));
  check("Lists and homes hold nothing from the other hotel", !mixed.length, mixed.map((m) => m.path));
}

// ── 2. Bookings ─────────────────────────────────────────

async function bookings(hotel: Hotel) {
  print("\n2. Bookings");
  const solo = hotel.solo._id;
  const soloRoom = hotel.soloRoom._id;
  const rush = await times(20, () => hotel.tryBook({ type: solo, from: day(10), to: day(12) }));
  same("20 people booking the last free room: one booking, 19 refusals", [count(rush, 201), count(rush, 409)], [1, 19]);
  same("The room holds two nights, and nothing half made is left", [await RoomNight.countDocuments({ org: hotel.org, room: soloRoom }), await RoomNight.countDocuments({ org: hotel.org, expiresAt: { $ne: null } }), await Stay.countDocuments({ org: hotel.org, status: "holding" })], [2, 0, 0]);
  const winner = rush.find((r) => r.status === 201)!.data.stays[0];

  const key = randomUUID();
  const form = { from: day(20), to: day(22), key, deposit: 500_00, guest: { name: "New Person", phone: "9812345688" } };
  const twins = [...(await times(6, () => hotel.tryBook(form))), await hotel.tryBook(form)];
  const ids = new Set(twins.map((r) => r.data?._id));
  const [id] = ids;
  same("The same form sent 7 times gives one booking, one room, one deposit and one guest", [ids.size, await Reservation.countDocuments({ org: hotel.org, clientKey: key }), await Stay.countDocuments({ reservation: id }), await Payment.countDocuments({ reservation: id }), await Guest.countDocuments({ org: hotel.org, name: "New Person" })], [1, 1, 1, 1, 1]);
  const addKey = randomUUID();
  const extra = await times(3, () => hotel.as(M, "POST", `/reservations/${id}/rooms`, { clientKey: addKey, checkIn: day(20), checkOut: day(21), lines: [{ type: hotel.std._id, ratePlan: hotel.plan._id, adults: 1 }] }));
  check("Adding a room with the same key adds it once", (await Stay.countDocuments({ reservation: id })) === 2 && extra.every((r) => r.status === 200 || r.status === 409), extra.map(says));

  const next = await hotel.tryBook({ type: solo, from: day(12), to: day(14) });
  accepted("A stay may start the day another ends", next);
  refused("One shared night is refused", await hotel.tryBook({ type: solo, from: day(11), to: day(13) }), 409, /free|booked/);
  refused("A chosen room that is taken is refused by name", await hotel.tryBook({ type: solo, room: soloRoom, from: day(13), to: day(15) }), 409, /Room 901/);

  const before = await hotel.nights(winner._id);
  refused("Extending onto a booked night is refused", await hotel.as(F, "PATCH", `/stays/${winner._id}/dates`, { checkOut: day(13) }), 409);
  same("The old nights and dates are kept", [await hotel.nights(winner._id), (await Stay.findById(winner._id).lean())!.checkOut], [before, day(12)]);
  const mover = await hotel.book({ from: day(9), to: day(13) });
  const held = await hotel.nights(mover._id);
  refused("Moving onto a booked room is refused", await hotel.as(F, "PATCH", `/stays/${mover._id}/move`, { room: soloRoom, reprice: false }), 409);
  same("The guest keeps the old room and nights", [await hotel.nights(mover._id), String((await Stay.findById(mover._id).lean())!.room)], [held, mover.room._id]);
  accepted("Dates can be moved and shortened", await hotel.as(F, "PATCH", `/stays/${mover._id}/dates`, { checkIn: day(8), checkOut: day(10) }));
  same("Exactly the new nights are held", (await hotel.nights(mover._id)).map((n) => n.split(" ")[1]), [day(8), day(9)]);

  const [one, two] = [await hotel.book({ from: day(30), to: day(33) }), await hotel.book({ from: day(31), to: day(32) })];
  const free = String(hotel.rooms[3]._id);
  const race = await Promise.all([one, two].map((s) => hotel.as(F, "PATCH", `/stays/${s._id}/move`, { room: free, reprice: false })));
  same("Two guests moved to one room at once: one gets it", [count(race, 200), count(race, 409)], [1, 1]);
  same("No night is lost or doubled", [(await hotel.nights(one._id)).length, (await hotel.nights(two._id)).length], [3, 1]);

  must(await hotel.as(F, "POST", `/stays/${winner._id}/cancel`, { kind: "cancel", reason: "Check" }), "Cancel");
  same("Cancelling frees the nights", await hotel.nights(winner._id), []);
  accepted("The freed nights can be booked", await hotel.tryBook({ type: solo, from: day(10), to: day(12) }));
  refused("A cancelled booking cannot come back onto a taken room", await hotel.as(F, "POST", `/stays/${winner._id}/reinstate`), 409);
  same("It stays cancelled and holds nothing", [(await Stay.findById(winner._id).lean())!.status, await hotel.nights(winner._id)], ["cancelled", []]);
  const late = await hotel.book({ from: day(-1), to: day(1) });
  must(await hotel.as(F, "POST", `/stays/${late._id}/cancel`, { kind: "no_show" }), "No-show");
  same("A no-show frees the nights and posts one fee", [await hotel.nights(late._id), await Charge.countDocuments({ stay: late._id, kind: "no_show", status: "posted" })], [[], 1]);
  accepted("A no-show can be brought back when the room is free", await hotel.as(F, "POST", `/stays/${late._id}/reinstate`));
  same("The fee is voided and the nights are held again", [await Charge.countDocuments({ stay: late._id, status: "posted" }), (await hotel.nights(late._id)).length], [0, 2]);
  refused("A guest due later cannot be a no-show", await hotel.as(F, "POST", `/stays/${mover._id}/cancel`, { kind: "no_show" }), 409);

  // Check-in and check-out
  await Room.updateOne({ _id: late.room._id }, { hk: "dirty" });
  refused("Check-in to a dirty room is refused", await hotel.tryCheckIn(late._id, { allowDirty: false }), 409, /not ready/);
  const other = await hotel.book({ from: day(-1), to: day(1) });
  refused("Check-in to another room that is dirty is refused", await hotel.tryCheckIn(other._id, { allowDirty: false, room: String((await Room.findOneAndUpdate({ org: hotel.org, number: "129" }, { hk: "dirty" }))!._id) }), 409, /not ready/);
  same("The refused check-in left the guest in the old room", String((await Stay.findById(other._id).lean())!.room), other.room._id);
  refused("Check-in without an ID is refused", await hotel.tryCheckIn((await hotel.book({ from: day(0), to: day(1), guest: { name: "No Id", phone: "9812345699" } }))._id, { occupants: [{ name: "No Id", phone: "9812345699", nationality: "Indian" }] }), 422, /ID/);
  const doors = await times(4, () => hotel.tryCheckIn(late._id));
  same("Four people checking in one guest: once", count(doors, 200), 1);
  const staying = await hotel.arrive({ from: day(-2), to: day(-1) });
  const following = await hotel.book({ from: day(-1), to: day(1), room: staying.room._id });
  refused("Check-in to an occupied room is refused", await hotel.tryCheckIn(following._id), 409, /still occupied/);
  refused("Check-out with money due is refused", await hotel.as(F, "POST", `/stays/${staying._id}/check-out`, {}), 409, /still due/);
  same("The guest is still in the house", (await Stay.findById(staying._id).lean())!.status, "in_house");
  const bill = await hotel.folio(staying._id);
  must(await hotel.pay(bill._id, bill.balancePaise), "Pay");
  const outs = await times(4, () => hotel.as(F, "POST", `/stays/${staying._id}/check-out`, {}));
  check("Check-out pressed four times makes one invoice", outs.some((r) => r.status === 200) && (await Invoice.countDocuments({ org: hotel.org, folio: bill._id })) === 1, outs.map(says));
  const room = (await Room.findById(staying.room._id).lean())!;
  same("The room is empty and dirty", [room.currentStay, room.hk], [null, "dirty"]);

  // One person pays for a group: rooms may leave, but not the last one while money is due
  const group = must(await hotel.tryBook({ from: day(-1), to: day(0), rooms: 3, billing: "master", guest: { name: "Group Lead", phone: "9812345677" } }), "Book a group");
  // Automatic rooms may still have a guest from another test in them.
  const rooms = group.stays.map((s: Json, i: number) => ({ id: s._id, room: hotel.rooms[10 + i]._id }));
  for (const { id: member, room: to } of rooms) must(await hotel.tryCheckIn(member, { room: to }), "Check in the group");
  const leave = (member: string) => hotel.as(F, "POST", `/stays/${member}/check-out`, {});
  accepted("The first room of a group leaves with the group bill unpaid", await leave(rooms[0].id));
  const exits = await Promise.all([leave(rooms[1].id), leave(rooms[2].id)]);
  check("When the last two rooms leave at once, one is held for the group bill", count(exits, 200) === 1 && count(exits, 409) === 1, exits.map(says));
  const master = await hotel.bill(group.masterFolio._id);
  same("The group bill holds one night for each room", master.charges.length, 3);
  must(await hotel.pay(master._id, master.balancePaise), "Pay the group bill");
  accepted("The last room leaves once the group bill is paid", await leave(rooms[exits.findIndex((r) => r.status === 409) + 1].id));
  same("The booking is complete", (await Reservation.findById(group._id).lean())!.status, "completed");
}

// ── 3. Money ────────────────────────────────────────────

const pick = (row: Json, keys: string[]) => keys.map((k) => row[k]);
const TAX = ["taxablePaise", "rateBps", "cgstPaise", "sgstPaise", "totalPaise"];
const moneyOf = (bills: Json[]) => ["grossPaise", "discountPaise", "taxablePaise", "cgstPaise", "sgstPaise"].map((k) => bills.reduce((s, b) => s + b.totals[k], 0));

async function money(hotel: Hotel) {
  print("\n3. Money");
  const { as, bill, pay } = hotel;
  const night = async (price: number, includesTax = false) => {
    const stay = await hotel.arrive({ from: day(-1), to: day(0), price, includesTax });
    await hotel.post(stay._id);
    return { stay, bill: await hotel.folio(stay._id) };
  };

  // Worked out by hand: half the rate each for CGST and SGST, half a paisa rounds up
  const [atLimit, overLimit, half, gross] = await Promise.all([night(7_500_00), night(7_500_01), night(2_333_40), night(7_875_00, true)]);
  same("₹7,500.00 is taxed at 5%", pick(atLimit.bill.charges[0], TAX), [750_000, 500, 18_750, 18_750, 787_500]);
  same("₹7,500.01 is taxed at 18%", pick(overLimit.bill.charges[0], TAX), [750_001, 1800, 67_500, 67_500, 885_001]);
  same("₹2,333.40 at 2.5% twice is ₹58.335, rounded up to ₹58.34", pick(half.bill.charges[0], TAX), [233_340, 500, 5_834, 5_834, 245_008]);
  same("The bill is rounded to the rupee", pick(half.bill.totals, ["roundOffPaise", "totalPaise"]), [-8, 245_000]);
  same("₹7,875 with tax is ₹7,500 before tax", pick(gross.bill.charges[0], TAX), [750_000, 500, 18_750, 18_750, 787_500]);
  refused("₹8,000 with tax falls between two slabs", await hotel.tryBook({ from: day(40), to: day(41), price: 8_000_00, includesTax: true }), 422, /7,875.*8,850\.01/);

  const key = randomUUID();
  const laundry = { clientKey: key, kind: "laundry", description: "Shirts", qty: 3, unitPaise: 33_33 };
  await times(6, () => as(F, "POST", `/folios/${half.bill._id}/charges`, laundry));
  await as(F, "POST", `/folios/${half.bill._id}/charges`, laundry);
  const charged = (await bill(half.bill._id)).charges.filter((c: Json) => c.kind === "laundry");
  same("The same charge sent 7 times is posted once, 3 x ₹33.33 at 18%", [charged.length, ...pick(charged[0], TAX)], [1, 9_999, 1800, 900, 900, 11_799]);
  const orderKey = randomUUID();
  const orders = await times(6, () => as(F, "POST", "/orders", { clientKey: orderKey, stay: half.stay._id, type: "room_service", items: [{ menuItem: hotel.dish._id, qty: 1, pricePaise: 1 }] }));
  const placed = orders.find((r) => r.status === 201)!.data;
  same("The same order sent 6 times is one order, at the menu price", [await Order.countDocuments({ org: hotel.org, clientKey: orderKey }), placed.subtotalPaise], [1, 333_33]);
  refused("An open order stops check-out", await as(F, "POST", `/stays/${half.stay._id}/check-out`, {}), 409, /still open/);
  for (const status of ["preparing", "ready"]) must(await as(K, "PATCH", `/orders/${placed._id}`, { status }), "Order step");
  await times(5, () => as(K, "PATCH", `/orders/${placed._id}`, { status: "delivered" }));
  const food = (await bill(half.bill._id)).charges.filter((c: Json) => c.kind === "food");
  same("An order delivered 5 times is charged once at 5%", [food.length, ...pick(food[0], TAX)], [1, 33_333, 500, 833, 833, 34_999]);
  const due = (await bill(half.bill._id)).balancePaise;
  same("Balance by hand: 245008 + 11799 + 34999 = 291806, rounded to 291800", due, 291_800);
  const payKey = randomUUID();
  await times(8, () => pay(half.bill._id, 1_000_00, { clientKey: payKey }));
  await pay(half.bill._id, 1_000_00, { clientKey: payKey });
  same("The same payment sent 9 times is taken once", pick(await bill(half.bill._id), ["paidPaise", "balancePaise"]), [1_000_00, due - 1_000_00]);
  const many = await times(5, () => pay(half.bill._id, due - 1_000_00));
  same("Five different payments of the whole balance at once: one is taken", [count(many, 201), (await bill(half.bill._id)).balancePaise], [1, 0]);
  refused("Nothing more can be paid", await pay(half.bill._id, 1), 422, /Nothing is due/);

  // Discount
  const discount = (id: string, body: object) => as(M, "POST", `/folios/${id}/discount`, { scope: "room", reason: "Check", ...body });
  const cut = must(await discount(overLimit.bill._id, { kind: "amount", value: 1 }), "Discount");
  same("A discount comes off before tax and picks the slab again", [cut.charges[0].discountPaise, ...pick(cut.charges[0], TAX)], [1, 750_000, 500, 18_750, 18_750, 787_500]);
  const tenth = must(await discount(overLimit.bill._id, { kind: "percent", value: 1000 }), "Discount");
  same("A new discount replaces the old one: 10% of ₹7,500.01", [tenth.charges[0].discountPaise, ...pick(tenth.charges[0], TAX)], [75_000, 675_001, 500, 16_875, 16_875, 708_751]);
  const none = must(await discount(overLimit.bill._id, { kind: "percent", value: 0 }), "Discount");
  same("Discount 0 puts the price back", pick(none.charges[0], TAX), [750_001, 1800, 67_500, 67_500, 885_001]);
  refused("A discount above the bill is refused", await discount(overLimit.bill._id, { kind: "amount", value: 750_002 }), 422);

  // Move and split
  const second = must(await as(F, "POST", `/stays/${overLimit.stay._id}/folios`, { label: "Company" }), "Add a bill");
  must(await as(F, "POST", `/folios/${overLimit.bill._id}/charges`, { ...laundry, clientKey: randomUUID() }), "Charge");
  must(await discount(overLimit.bill._id, { kind: "percent", value: 333, scope: "all" }), "Discount");
  const pair = async () => [await bill(overLimit.bill._id), await bill(second._id)];
  const whole = moneyOf(await pair());
  const roomCharge = (await bill(overLimit.bill._id)).charges.find((c: Json) => c.kind === "room");
  for (const amountPaise of [1, 333_33, 100_001]) must(await as(F, "POST", `/charges/${roomCharge._id}/split`, { amountPaise, to: second._id }), "Split");
  same("Splitting a charge three times keeps every total", moneyOf(await pair()), whole);
  const splits = await times(4, (i) => as(F, "POST", `/charges/${roomCharge._id}/split`, { amountPaise: 1_000 + i, to: second._id }));
  same("Four splits at once keep every total", moneyOf(await pair()), whole);
  check("Splits answer 200 or 409", splits.every((r) => r.status === 200 || r.status === 409), splits.map(says));
  refused("A split of the whole charge is refused", await as(F, "POST", `/charges/${roomCharge._id}/split`, { amountPaise: 750_001, to: second._id }), 422);
  const ids = (await bill(overLimit.bill._id)).charges.map((c: Json) => c._id);
  await Promise.all([as(F, "POST", `/folios/${overLimit.bill._id}/move`, { chargeIds: ids, to: second._id }), as(F, "POST", `/folios/${overLimit.bill._id}/move`, { chargeIds: ids, to: second._id })]);
  const moved = await pair();
  same("Moving charges keeps every total, and all are on the second bill", [moneyOf(moved), moved[0].charges.length], [whole, 0]);
  refused("A charge cannot move to another booking", await as(F, "POST", `/folios/${second._id}/move`, { chargeIds: ids, to: atLimit.bill._id }), 422, /same booking/);
  await hotel.post(overLimit.stay._id);
  same("A split and moved night is not posted again", moneyOf(await pair()), whole);

  // Refunds
  const paidAhead = await hotel.book({ from: day(-1), to: day(1), deposit: 2_000_00 });
  const spare = must(await as(M, "POST", `/stays/${paidAhead._id}/folios`, { label: "Spare" }), "Add a bill");
  must(await as(M, "POST", `/stays/${paidAhead._id}/cancel`, { kind: "cancel", reason: "Check", waiveFee: true }), "Cancel");
  const cancelled = await hotel.folio(paidAhead._id);
  const refund = (amountPaise: number, id = cancelled._id) => pay(id, amountPaise, { kind: "refund" });
  refused("A refund above the money received is refused", await refund(2_000_01), 422, /Only ₹2,000 can be returned/);
  const back = await times(5, () => refund(2_000_00));
  same("Five refunds of the full amount at once: one is paid", [count(back, 201), (await bill(cancelled._id)).paidPaise], [1, 0]);
  const deposit = cancelled.payments[0];
  refused("A payment that was already returned cannot be voided", await as(M, "POST", `/payments/${deposit._id}/void`, { reason: "Check" }), 409);
  refused("A payment that was already returned cannot move away from its refund", await as(M, "POST", `/folios/${cancelled._id}/move`, { chargeIds: [], paymentIds: [deposit._id], to: spare._id }), 409);
  same("So it cannot be returned a second time", (await refund(1, spare._id)).status, 422);
  const credit = await hotel.arrive({ from: day(-1), to: day(0) });
  await hotel.post(credit._id);
  const creditBill = await hotel.folio(credit._id);
  must(await pay(creditBill._id, creditBill.balancePaise, { method: "credit", dueFrom: "Company" }), "Pay later");
  must(await discount(creditBill._id, { kind: "percent", value: 1000 }), "Discount");
  refused("Pay later money that nobody paid cannot be returned", await refund(1, creditBill._id), 422);

  await invoices(hotel, [atLimit, gross]);
}

async function invoices(hotel: Hotel, ready: { stay: Json; bill: Json }[]) {
  const { as, bill, pay } = hotel;
  const more = await times(8, async () => {
    const stay = await hotel.arrive({ from: day(-1), to: day(0) });
    await hotel.post(stay._id);
    return { stay, bill: await hotel.folio(stay._id) };
  });
  const all = [...ready, ...more];
  refused("An invoice is refused while money is due", await as(F, "POST", `/folios/${all[0].bill._id}/invoice`), 409, /still due/);
  await Promise.all(all.map(({ bill: b }) => pay(b._id, b.balancePaise)));
  const issued = await Promise.all(all.flatMap(({ bill: b }) => [as(F, "POST", `/folios/${b._id}/invoice`), as(F, "POST", `/folios/${b._id}/invoice`)]));
  check("Invoices asked for twice at once all answer 201", issued.every((r) => r.status === 201), issued.map(says));
  const rows = await Invoice.find({ org: hotel.org, kind: "tax_invoice" }).lean();
  const numbers = rows.map((r) => r.number);
  same(`${all.length} bills invoiced at once: one number each, none used twice`, [new Set(issued.map((r) => r.data?.number)).size, new Set(numbers).size], [all.length, numbers.length]);
  const running = numbers.map((n) => Number(n.split("/")[2])).sort((a, b) => a - b);
  check("Invoice numbers run without gaps and fit 16 characters", running.every((n, i) => n === i + 1) && numbers.every((n) => /^CK\/\d{4}\/\d{5}$/.test(n) && n.length <= 16), numbers);
  const broken = rows.filter((r) => {
    const add = (k: "taxablePaise" | "cgstPaise" | "sgstPaise" | "totalPaise") => r.lines.reduce((s, l) => s + l[k], 0);
    return add("totalPaise") + r.totals.roundOffPaise !== r.totalPaise || add("taxablePaise") !== r.taxablePaise || add("cgstPaise") + add("sgstPaise") !== r.taxPaise || r.totals.balancePaise !== 0;
  });
  check("Every invoice adds up from its lines", !broken.length, broken.map((b) => b.number));

  const { stay, bill: b } = all[0];
  const invoice = issued[0].data;
  const spare = must(await as(M, "POST", `/stays/${stay._id}/folios`, { label: "Spare" }), "Add a bill");
  const read = async () => (await as(M, "GET", `/invoices/${invoice._id}`)).raw;
  const frozen = await read();
  const chargeId = b.charges[0]._id;
  const paymentId = (await bill(b._id)).payments[0]._id;
  const tries = await Promise.all([
    as(M, "POST", `/folios/${b._id}/charges`, { clientKey: randomUUID(), kind: "other", description: "x", unitPaise: 100 }), as(M, "POST", `/charges/${chargeId}/void`, { reason: "x" }),
    as(M, "POST", `/folios/${b._id}/discount`, { kind: "percent", value: 100, scope: "all", reason: "x" }), as(M, "PATCH", `/folios/${b._id}`, { billTo: { name: "Other" } }), as(M, "POST", `/payments/${paymentId}/void`, { reason: "x" }),
    as(M, "POST", `/charges/${chargeId}/split`, { amountPaise: 100, to: spare._id }), as(M, "POST", `/folios/${b._id}/move`, { chargeIds: [chargeId], to: spare._id }), as(M, "POST", `/folios/${b._id}/move`, { chargeIds: [], paymentIds: [paymentId], to: spare._id }), pay(b._id, 100),
  ]);
  check("After the invoice the bill takes no change of any kind", tries.every((r) => r.status === 409), tries.map(says));
  must(await as(M, "PATCH", "/org", { address: `New street ${randomUUID()}` }), "Change the address");
  must(await as(M, "PATCH", `/guests/${stay.guest._id}`, { address: "Changed" }), "Change the guest");
  same("The invoice still reads the same", await read(), frozen);
  accepted("The guest can still check out", await as(F, "POST", `/stays/${stay._id}/check-out`, {}));

  const notes = await times(4, () => as(A, "POST", `/invoices/${invoice._id}/credit-note`, { reason: "Wrong name" }));
  const made = await Invoice.find({ org: hotel.org, against: invoice._id }).lean();
  check("A credit note sent four times is one note for the full amount", made.length === 1 && made[0].totalPaise === invoice.totalPaise && made[0].kind === "credit_note" && notes.some((r) => r.status === 201), notes.map(says));
  const open = await bill(b._id);
  same("It cancels the invoice and opens the bill with the money still on it", [(await Invoice.findById(invoice._id).lean())!.status, open.status, open.balancePaise, open.invoice], ["cancelled", "open", 0, null]);
  const again = must(await as(F, "POST", `/folios/${b._id}/invoice`), "Issue again");
  check("The new invoice gets a new number", again.number !== invoice.number && !numbers.includes(again.number), again.number);
  refused("A credit note cannot be cancelled", await as(A, "POST", `/invoices/${made[0]._id}/credit-note`, { reason: "x" }), 422);
}

// ── 4. Night audit ──────────────────────────────────────

async function nightAudit() {
  print("\n4. Night audit");
  const start = day(-3);
  const hotel = await makeHotel("Audit check", start, [M, F]);
  const { as } = hotel;
  const run = (businessDate: string, more: object = {}) => as(F, "POST", "/night-audit", { businessDate, noShows: [], keep: [], ...more });
  const staying = [await hotel.arrive({ from: start, to: day(1) }), await hotel.arrive({ from: start, to: day(1) }), await hotel.arrive({ from: start, to: day(-1) })];
  const [missing, late] = [await hotel.book({ from: start, to: day(1) }), await hotel.book({ from: start, to: day(1) })];
  refused("Audit asks what to do with every arrival", await run(start), 409, /Choose what to do/);
  const choice = { noShows: [missing._id], keep: [late._id] };
  const first = await times(6, () => run(start, choice));
  check("Six audits at once: each answers 200 or 409", first.some((r) => r.status === 200) && first.every((r) => r.status === 200 || r.status === 409), first.map(says));
  accepted("Running it again returns the finished audit", await run(start, choice));
  const nights = async (date: string) => (await Charge.find({ org: hotel.org, kind: "room", status: "posted", businessDate: date }).lean()).map((c) => String(c.stay)).sort();
  const ids = staying.map((s) => String(s._id)).sort();
  same("Each night is posted once", await nights(start), ids);
  same("One audit record, one step forward, one no-show fee", [await NightAudit.countDocuments({ org: hotel.org }), (await HotelDay.findOne({ org: hotel.org }).lean())!.businessDate, await Charge.countDocuments({ stay: missing._id, kind: "no_show" })], [1, day(-2), 1]);
  refused("A later day cannot be skipped to", await run(day(-1)), 409);

  // The server stopped in the middle: one night posted, the audit still marked as running
  await NightAudit.create({ org: hotel.org, businessDate: day(-2), status: "running", auto: false, by: null, startedAt: new Date(Date.now() - 10 * 60_000) });
  must(await as(M, "POST", `/stays/${staying[0]._id}/post-nights`), "Post nights");
  const keep = { keep: [late._id] };
  const second = await times(4, () => run(day(-2), keep));
  check("An interrupted audit is carried on, once", count(second, 200) >= 1 && second.every((r) => r.status === 200 || r.status === 409), second.map(says));
  same("The day after a missed audit is posted once for everyone", await nights(day(-2)), ids);
  refused("A guest past the check-out date stops the audit", await run(day(-1), keep), 409, /due to leave/);
  must(await as(F, "PATCH", `/stays/${staying[2]._id}/dates`, { checkOut: day(1) }), "Extend");
  accepted("The late guest checks in", await hotel.tryCheckIn(late._id));
  accepted("The last missed day closes", await run(day(-1)));
  const everyone = [...ids, String(late._id)].sort();
  same("Every night from the start is on a bill once, also for the late guest", [await nights(start), await nights(day(-2)), await nights(day(-1))], [everyone, everyone, everyone]);
  if (minutesNow() < 22 * 60) refused("Tonight's audit is refused before 10 pm", await run(day(0)), 422, /after 10 pm/);
  const bill = await hotel.folio(staying[1]._id);
  same("Three nights at ₹2,000 with 5% make ₹6,300", pick(bill.totals, ["taxablePaise", "totalPaise"]), [6_000_00, 6_300_00]);
}

// ── 5. Bad input ────────────────────────────────────────

async function badInput(hotel: Hotel) {
  print("\n5. Bad input");
  const stay = await hotel.arrive({ from: day(0), to: day(3) });
  await hotel.post(stay._id);
  const bill = await hotel.folio(stay._id);
  const booked = await hotel.book({ from: day(60), to: day(62) });
  const op = { $gt: "" };
  const tests: [Method, string, unknown?][] = [];
  const add = (method: Method, path: string, ...bodies: unknown[]) => void (bodies.length ? bodies : [undefined]).forEach((body) => tests.push([method, path, body]));
  const AMOUNTS = [-1, 0, 1.5, 1e300, Number.MAX_SAFE_INTEGER, "abc", "", null, true, [], op, [100]];
  const WRONG_DAYS = ["2026-02-30", "2026-13-01", "26-12-2026", "tomorrow", "", null, 5, op, "0000-00-00", "9999-12-31", "0000-01-01"];

  for (const id of ["abc", "null", "undefined", `${NOBODY}0`, "%00", "[object Object]", "$ne", "{}"])
    for (const path of ["/stays/", "/reservations/", "/folios/", "/invoices/", "/guests/", "/maintenance/"]) add("GET", path + encodeURIComponent(id));
  for (const path of ["check-in", "cancel", "check-out", "reinstate", "post-nights", "guest-link", "folios"]) add("POST", `/stays/abc/${path}`, {});
  for (const amountPaise of AMOUNTS) add("POST", `/folios/${bill._id}/payments`, { clientKey: randomUUID(), kind: "payment", method: "cash", amountPaise });
  add("POST", `/folios/${bill._id}/payments`, {}, [], { clientKey: op, kind: "payment", method: "cash", amountPaise: 1 }, { clientKey: randomUUID(), kind: op, method: "cash", amountPaise: 1 }, { clientKey: randomUUID(), kind: "payment", method: "gold", amountPaise: 1 }, { clientKey: randomUUID(), kind: "payment", method: "upi", amountPaise: 1 }, { clientKey: randomUUID(), kind: "refund", method: "cash", amountPaise: 1 });
  for (const unitPaise of AMOUNTS) add("POST", `/folios/${bill._id}/charges`, { clientKey: randomUUID(), kind: "other", description: "x", unitPaise });
  for (const qty of [-1, 0, 1.5, 1e300, "abc", op]) add("POST", `/folios/${bill._id}/charges`, { clientKey: randomUUID(), kind: "other", description: "x", unitPaise: 100, qty });
  add("POST", `/folios/${bill._id}/charges`, { clientKey: randomUUID(), kind: "room", description: "x", unitPaise: 100 });
  for (const value of AMOUNTS.filter((v) => v !== 0)) add("POST", `/folios/${bill._id}/discount`, { kind: "amount", value, scope: "all", reason: "x" });
  add("POST", `/folios/${bill._id}/discount`, { kind: "percent", value: 10_001, scope: "all", reason: "x" }, { kind: "percent", value: 100, scope: "all" }, { kind: op, value: 1, scope: "all", reason: "x" });
  for (const amountPaise of AMOUNTS) add("POST", `/charges/${bill.charges[0]._id}/split`, { amountPaise, to: bill._id });
  add("POST", `/folios/${bill._id}/move`, { chargeIds: op, to: bill._id }, { chargeIds: [op], to: bill._id }, { chargeIds: [bill.charges[0]._id], to: op }, {});
  add("POST", `/charges/${bill.charges[0]._id}/void`, {}, { reason: op });

  const line = { type: hotel.std._id, ratePlan: hotel.plan._id, adults: 1 };
  const booking = { clientKey: randomUUID(), guest: { name: "A", phone: "9812345678" }, checkIn: day(70), checkOut: day(71), source: "phone", lines: [line] };
  const dates: [unknown, unknown][] = [[day(71), day(70)], [day(70), day(70)], [day(-30), day(-29)], [day(70), day(170)], [day(541), day(542)], ...WRONG_DAYS.flatMap((d): [unknown, unknown][] => [[d, day(71)], [day(70), d]])];
  for (const [checkIn, checkOut] of dates) {
    add("POST", "/reservations", { ...booking, checkIn, checkOut });
    add("POST", "/quote", { checkIn, checkOut, lines: [line] });
  }
  for (const n of [-1, 0, 1.5, 1e9, 21, "abc", op, true]) add("POST", "/reservations", { ...booking, lines: [{ ...line, adults: n }] }, { ...booking, lines: [{ ...line, rooms: n }] });
  for (const manualPaise of [-1, 1.5, 1e300, "abc", op]) add("POST", "/reservations", { ...booking, lines: [{ ...line, manualPaise }] });
  for (const amountPaise of AMOUNTS) add("POST", "/reservations", { ...booking, deposit: { amountPaise, method: "cash" } });
  add("POST", "/reservations", {}, [], { ...booking, clientKey: op }, { ...booking, guest: op }, { ...booking, guest: { _id: op } }, { ...booking, guest: { name: "A", phone: "12" } }, { ...booking, guest: { name: op, phone: op } }, { ...booking, lines: {} }, { ...booking, lines: [null] },
    { ...booking, lines: [{ ...line, type: op }] }, { ...booking, lines: Array(21).fill(line) }, { ...booking, source: op }, { ...booking, lines: [{ ...line, adults: 5 }] }, { ...booking, lines: [{ ...line, room: hotel.rooms[0]._id, rooms: 2 }] });
  for (const checkOut of [...WRONG_DAYS, day(60), day(50), day(400)]) add("PATCH", `/stays/${booked._id}/dates`, { checkOut });
  add("PATCH", `/stays/${stay._id}/dates`, { checkIn: day(1), checkOut: day(3) });
  for (const nightlyPaise of [-1, 1.5, 1e300, "abc", null, op]) add("PATCH", `/stays/${booked._id}/rates`, { from: day(60), to: day(61), nightlyPaise, reason: "x" });
  add("PATCH", `/stays/${booked._id}/rates`, { from: day(61), to: day(60), nightlyPaise: 1, reason: "x" }, { from: day(59), to: day(63), nightlyPaise: 1, reason: "x" }, { from: day(60), to: day(61), nightlyPaise: 1 });
  add("PATCH", `/stays/${stay._id}/rates`, { from: day(0), to: day(1), nightlyPaise: 1, reason: "x" });
  add("PATCH", `/stays/${booked._id}`, { adults: 0 }, { adults: 99 }, { adults: op }, { children: -1 }, { occupants: [] }, { occupants: [op] }, { ratePlan: op });
  add("PATCH", `/stays/${booked._id}/move`, {}, { room: op }, { room: NOBODY }, { room: booked.room._id });
  add("POST", `/stays/${booked._id}/cancel`, { kind: "gone", reason: "x" }, { kind: "cancel" }, { kind: op, reason: op });
  add("POST", `/stays/${booked._id}/check-in`, {}, { occupants: [] }, { occupants: [null] }, { occupants: [{ name: op }] }, { occupants: [hotel.person] });
  add("POST", "/night-audit", {}, { businessDate: op }, { businessDate: "2026-02-30" }, { businessDate: day(-2), noShows: [op] });

  for (const qty of [-1, 0, 1.5, 51, 1e300, "abc", op]) add("POST", "/orders", { clientKey: randomUUID(), stay: stay._id, type: "restaurant", items: [{ menuItem: hotel.dish._id, qty }] });
  add("POST", "/orders", { clientKey: randomUUID(), stay: stay._id, type: "restaurant", items: [] }, { clientKey: randomUUID(), stay: stay._id, type: "restaurant", items: [null] }, { clientKey: randomUUID(), stay: op, type: "restaurant", items: [{ menuItem: op, qty: 1 }] });
  for (const pricePaise of AMOUNTS.filter((v) => v !== 0)) add("POST", "/menu", { name: "x", category: "x", diet: "veg", pricePaise });
  for (const basePaise of [-1, 1.5, 1e300, "abc", op]) add("POST", "/room-types", { name: "Bad", code: "BAD", basePaise });
  add("POST", "/room-types", { name: "Bad", code: "BAD", baseOccupancy: 4, maxOccupancy: 2 }, { name: op, code: op }, { name: "Again", code: "STD" });
  add("POST", "/rooms", { numbers: ["101"], floor: "1", type: hotel.std._id }, { numbers: [op], type: hotel.std._id }, { numbers: "101" }, { numbers: Array.from({ length: 101 }, (_, i) => `B${i}`), type: hotel.std._id });
  add("POST", "/rate-rules", { name: "x", from: day(2), to: day(1), kind: "percent", value: 1 }, { name: "x", from: day(1), to: day(2), kind: "percent", value: 1.5 }, { name: "x", from: day(1), to: day(2), kind: "fixed", value: -1 }, { name: "x", from: day(1), to: day(2), kind: "percent", value: op }, { name: "x", from: op, to: op, kind: "percent", value: 1 });
  for (const pricePaise of AMOUNTS.filter((v) => v !== null && v !== 0)) add("PUT", "/rates/cells", { type: hotel.std._id, dates: [day(90)], pricePaise });
  for (const d of WRONG_DAYS) add("PUT", "/rates/cells", { type: hotel.std._id, dates: [d], pricePaise: 100 });
  add("POST", "/tax-rules", { code: "room", name: "x", from: day(9), slabs: [{ uptoPaise: 100, rateBps: 500 }] }, { code: "room", name: "x", from: day(9), slabs: [{ uptoPaise: null, rateBps: -5 }] }, { code: "room", name: "x", from: day(-9), slabs: [{ uptoPaise: null, rateBps: 500 }] }, { code: op, name: "x", from: day(9), slabs: op });
  add("POST", "/room-blocks", { room: hotel.rooms[5]._id, from: day(9), to: day(8), reason: "x" }, { room: hotel.rooms[5]._id, from: day(-50), to: day(8), reason: "x" }, { room: stay.room._id, from: day(0), to: day(1), reason: "x" }, { room: hotel.rooms[5]._id, from: day(1), to: day(900), reason: "x" });
  add("POST", "/maintenance", { category: "ac", title: "x" }, { category: op, title: "x", area: "Hall" }, { category: "ac", title: op, area: "Hall" });
  add("POST", "/requests", { stay: booked._id, category: "water" }, { stay: op, category: "water" }, { stay: stay._id, category: op });
  add("POST", "/guests", {}, { name: op }, { name: "x", phone: "1" }, { name: "x", email: "nope" }, { name: "x", gstin: "123" }, { name: "x", tags: ["boss"] });
  add("PUT", `/guests/${stay.guest._id}/identity`, {}, { type: "aadhaar", number: "123" }, { type: op, number: op }, { type: "passport", number: "A1234567", expiry: "2026-02-30" });
  add("PATCH", "/org", { gstin: "not a gstin" }, { settings: { deskDiscountMaxBps: 10_001 } }, { settings: { invoicePrefix: "TOO LONG" } }, { settings: { idRetentionDays: 1 } }, { settings: { weekendDays: [9] } }, { settings: "x" }, { settings: { earlyCheckInPaise: -1 } });
  add("PATCH", `/housekeeping/rooms/${hotel.rooms[7]._id}`, {}, { hk: op }, { hk: "sparkling" }, { skip: "because" });

  const days = WRONG_DAYS.filter((d) => typeof d === "string" && d) as string[];
  for (const d of days) for (const path of [`/availability?checkIn=${d}&checkOut=${day(3)}`, `/calendar?from=${d}`, `/rates/calendar?from=${d}`, `/room-blocks?from=${d}`, `/reports/tax?from=${d}&to=${day(0)}`, `/payments?from=${d}`, `/orders?to=${d}`, `/stays?on=${d}`]) add("GET", path);
  add("GET", `/reports/occupancy?from=${day(0)}&to=${day(-1)}`);
  add("GET", `/reports/tax?from=${day(-400)}&to=${day(0)}`);
  add("GET", `/availability?checkIn=${day(5)}&checkOut=${day(5)}`);
  add("GET", "/availability?checkIn[$gt]=&checkOut[$gt]=");
  for (const path of ["/stays?status=holding", "/stays?status=in_house&status=booked", "/payments?method=x", "/calendar?days=1000", "/rates/calendar?days=1000", "/rates/calendar?days=-1", "/guests?tag=x", "/housekeeping/board?hk=x", "/users?role=x"]) add("GET", path);

  const wrong: string[] = [];
  await each(tests, async ([method, path, body]) => {
    const r = await hotel.as(O, method, path, body);
    if (r.status < 400 || r.status >= 500 || r.status === 429 || !r.message || SERVER_ERROR.test(r.message)) wrong.push(`${method} ${path} ${JSON.stringify(body)?.slice(0, 160)}: ${says(r)}`);
  });
  check(`${tests.length} bad requests are all refused with 4xx and a message`, !wrong.length, `${wrong.length} wrong`);
  for (const text of wrong) print(`        ${text}`);
  same("None of them changed the bill or the booking", [(await hotel.bill(bill._id)).totals, (await hotel.nights(booked._id)).length], [bill.totals, 2]);

  // Odd but harmless query values: clamped or ignored, never an error
  const lists = ["/stays", "/reservations", "/guests", "/payments", "/invoices", "/orders", "/requests", "/maintenance", "/users", "/activity", "/login-history", "/messages", "/notifications", "/night-audit/history", "/foreign-reports"];
  const queries = ["limit=1000000", "limit=-5&page=-5", "page=1e300", "page=99999999999999999999", "limit=abc&page=abc", "search=%00", "search=%5B(*%2B%3F", "search[$ne]=x", "status[$ne]=x", `search=${"a".repeat(3000)}`];
  const odd: string[] = [];
  for (const path of lists)
    await Promise.all(
      queries.map(async (query) => {
        const r = await hotel.as(O, "GET", `${path}?${query}`);
        if (r.status !== 200 || r.data.limit > 100 || r.data.items.length > 100) odd.push(`${path}?${query.slice(0, 40)}: ${says(r)}`);
      }),
    );
  check(`${lists.length} lists cope with ${queries.length} odd queries and never give more than 100 rows`, !odd.length, odd);
  const signIn = await Promise.all([{ identifier: { $ne: null }, password: { $ne: null } }, { identifier: "owner@hotel.demo", password: { $ne: "" } }, []].map((body) => call(null, "POST", "/auth/login", body)));
  check("Sign-in with operator objects is refused", signIn.every((r) => r.status === 400), signIn.map(says));

  must(await hotel.as(O, "PATCH", `/stays/${booked._id}`, { notes: "ok", status: "in_house", org: NOBODY, checkOut: day(90), nightPrices: [], room: NOBODY, guestToken: "x" }), "Edit the stay");
  const kept = (await Stay.findById(booked._id).select("+guestToken").lean())!;
  same("Fields outside the form are ignored", [kept.notes, kept.status, String(kept.org), kept.checkOut, kept.nightPrices.length, String(kept.room), kept.guestToken.length], ["ok", "booked", String(hotel.org), day(62), 2, booked.room._id, 43]);
}


// ── Run ─────────────────────────────────────────────────

async function main() {
  await mongoose.connect(assertReviewDatabase(process.env.MONGODB_URI), { autoIndex: false, autoCreate: false });
  const demoOrg = await Org.findOne({ slug: "hotel-kesar-haveli-demo" }, "_id").lean();
  if (!demoOrg) throw new Error("Load the demo data into this database first: npx tsx src/scripts/demo.ts");
  const started = Date.now();
  const demo = Object.fromEntries(
    await Promise.all(STAFF.filter(([, email]) => !/\d$/.test(email)).map(async ([role, email]) => [role, await login(`${email}@hotel.demo`, process.env.DEMO_PASSWORD ?? "")])),
  ) as Record<string, string>;
  const small = (roles: readonly HotelRoleKey[]) => makeHotel("Check", day(-2), roles);
  const parts: [string, () => Promise<void>][] = [
    ["Access", async () => access(await small(ROLE_KEYS), demo, demoOrg._id)], ["Two hotels", async () => isolation(await small([O, M, F]), demoOrg._id)], ["Bookings", async () => bookings(await small([M, F]))],
    ["Money", async () => money(await small([M, F, A, K]))], ["Night audit", nightAudit], ["Bad input", async () => badInput(await small([O, M, F]))],
  ];
  const lines = await Promise.all(
    parts.map(([name, run], i) =>
      part.run({ lines: [], address: `10.${runId[0]}.${runId[1]}.${10 + i}` }, async () => {
        await run().catch((err) => check(`${name} ran to the end`, false, err instanceof Error ? `${err.message} ${err.stack?.split("\n").find((l) => l.includes("check.ts:")) ?? ""}` : err));
        return part.getStore()!.lines;
      }),
    ),
  );
  console.log(lines.flat().join("\n"));

  console.log(`\n${passed} passed, ${failures.length} failed, ${Math.round((Date.now() - started) / 1000)} s`);
  if (failures.length) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
