import "dotenv/config";
import { randomUUID } from "crypto";
import mongoose, { type Types } from "mongoose";
import type { PaymentMethod, Source } from "../config/enums";
import type { AuthUser } from "../middleware/auth";
import ActivityLog from "../models/activityLog.model";
import Charge from "../models/charge.model";
import Folio from "../models/folio.model";
import Guest from "../models/guest.model";
import GuestRequest from "../models/guestRequest.model";
import HotelDay from "../models/hotelDay.model";
import HousekeepingTask from "../models/housekeepingTask.model";
import Invoice from "../models/invoice.model";
import MenuItem from "../models/menuItem.model";
import NightAudit from "../models/nightAudit.model";
import Notification from "../models/notification.model";
import Order from "../models/order.model";
import Org from "../models/org.model";
import Payment from "../models/payment.model";
import RatePlan from "../models/ratePlan.model";
import RateRule from "../models/rateRule.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomType from "../models/roomType.model";
import Stay from "../models/stay.model";
import User from "../models/user.model";
import { runAudit } from "../services/audit.service";
import { creditNote, issueInvoice, postCharge, recordPayment } from "../services/folio.service";
import { checkIn, checkOut, checkOutPreview, type OccupantInput } from "../services/front-desk.service";
import { assignRooms, changeRoom } from "../services/housekeeping.service";
import { freeRooms } from "../services/night.service";
import { advanceOrder, placeOrder } from "../services/order.service";
import { createRequest, createTicket } from "../services/request.service";
import { createReservation, type BookingInput } from "../services/reservation.service";
import { ensureRoles } from "../services/role.service";
import { mergeSettings } from "../services/settings.service";
import { endStay } from "../services/stay-change.service";
import { guestUrl } from "../services/stay.service";
import { addDays, dayRange, daysBetween, today, weekday } from "../utils/time";
import { COMPANIES, FOREIGN, GUESTS, MENU, STAFF } from "./demo-data";
import { assertLocalDatabase } from "./local-only";
import { addTaxRules } from "./tax-rules";

type Oid = Types.ObjectId;
const HISTORY_DAYS = 45;
const AHEAD_DAYS = 30;

// The same numbers every time, so two runs on one day give the same hotel.
let seed = 20261;
const random = () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};
const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const at = (day: string, hour: number, minute = 0) => new Date(dayRange(day).start.getTime() + (hour * 60 + minute) * 60_000);
const settle = () => new Promise((resolve) => setTimeout(resolve, 800));

/** Plainly not a real number. */
const fakeAadhaar = (n: number) => `0000${String(n).padStart(8, "0")}`;

async function setUp() {
  const org = await Org.create({
    name: "Hotel Kesar Haveli (demo)",
    slug: "hotel-kesar-haveli-demo",
    phone: "+919000000000",
    email: "stay@hotel.demo",
    address: "12 Demo Marg, near Hawa Mahal",
    city: "Jaipur",
    state: "Rajasthan",
    pincode: "302002",
    gstin: "08AAAAA0000A1Z5",
    settings: mergeSettings({}, {
      legalName: "Kesar Haveli Hospitality (demo)",
      invoicePrefix: "KH",
      earlyCheckInPaise: 800_00,
      lateCheckOutPaise: 1_000_00,
      guestPage: {
        enabled: true, ordering: true, wifiName: "KesarHaveli-Guest", wifiPassword: "demo-wifi", upiId: "",
        houseRules: "Quiet hours are from 10 pm to 7 am.\nPlease carry your room key when you go out.\nThe rooftop closes at 11 pm.", breakfastTime: "7:30 am to 10:30 am, ground floor",
      },
    }),
  });
  await Promise.all([addTaxRules(org._id), HotelDay.create({ org: org._id, businessDate: addDays(today(), -HISTORY_DAYS) })]);
  const roles = await ensureRoles(org._id);
  const users: AuthUser[] = [];
  for (const [i, [role, login, name, title]] of STAFF.entries()) {
    const user = await User.create({
      org: org._id, name, title, email: `${login}@hotel.demo`, phone: `+91${9_000_000_001 + i}`, password: process.env.DEMO_PASSWORD, role: roles[role]._id,
    });
    users.push({
      _id: user._id, org: org._id, name, role: roles[role]._id, roleKey: role, roleName: roles[role].name, permissions: roles[role].permissions, linkedTo: null, isSuperadmin: false,
    });
  }
  return { org: org._id, users };
}

async function addRooms(org: Oid) {
  const base = { org, extraAdultPaise: 700_00, extraChildPaise: 350_00 };
  const types = await RoomType.insertMany([
    { ...base, code: "STD", name: "Standard", description: "Queen bed, garden side", amenities: ["AC", "TV", "Kettle"], baseOccupancy: 2, maxOccupancy: 3, basePaise: 2_200_00, weekendPaise: 2_500_00, sort: 1 },
    { ...base, code: "DLX", name: "Deluxe", description: "King bed and a sitting corner", amenities: ["AC", "TV", "Kettle", "Mini fridge"], baseOccupancy: 2, maxOccupancy: 4, basePaise: 3_200_00, weekendPaise: 3_600_00, sort: 2 },
    { ...base, code: "FAM", name: "Family", description: "Two queen beds", amenities: ["AC", "TV", "Kettle", "Mini fridge"], baseOccupancy: 4, maxOccupancy: 6, basePaise: 4_800_00, weekendPaise: 5_400_00, sort: 3 },
    { ...base, code: "STE", name: "Haveli Suite", description: "Painted ceiling, balcony and a separate sitting room", amenities: ["AC", "TV", "Kettle", "Mini fridge", "Bathtub"], baseOccupancy: 2, maxOccupancy: 4, basePaise: 8_500_00, weekendPaise: 9_500_00, sort: 4 },
  ]);
  const layout: [index: number, floor: string, first: number, count: number][] = [[0, "1", 101, 8], [1, "2", 201, 8], [2, "3", 301, 4], [3, "4", 401, 2]];
  await Room.insertMany(
    layout.flatMap(([index, floor, first, count]) => Array.from({ length: count }, (_, i) => ({ org, number: String(first + i), floor, type: types[index]._id, hk: "clean" as const, sort: first + i }))),
  );
  const fees = { freeCancelHours: 48, cancelFee: "first_night" as const, noShowFee: "first_night" as const };
  const plans = await RatePlan.insertMany([
    { org, code: "EP", name: "Room only", mealPlan: "EP", ...fees, isDefault: true },
    { org, code: "CP", name: "With breakfast", mealPlan: "CP", mealAdultPaise: 250_00, mealChildPaise: 150_00, ...fees },
    { org, code: "MAP", name: "Breakfast and dinner", mealPlan: "MAP", mealAdultPaise: 650_00, mealChildPaise: 400_00, ...fees },
    { org, code: "EP-NR", name: "Room only, non-refundable", mealPlan: "EP", freeCancelHours: 0, cancelFee: "full", noShowFee: "full" },
  ]);
  // The season that is running or comes next.
  const year = Number(today().slice(0, 4)) - (today().slice(5) <= "01-02" ? 1 : 0);
  await RateRule.insertMany([
    { org, name: "Year end", roomTypes: [], from: `${year}-12-20`, to: `${year + 1}-01-02`, weekdays: [], kind: "percent", value: 2500, minNights: 1, priority: 10 },
    { org, name: "Midweek offer", roomTypes: [types[0]._id], from: addDays(today(), -60), to: addDays(today(), 180), weekdays: [1, 2, 3], kind: "percent", value: -1000, minNights: 1, priority: 5 },
  ]);
  const newYear = { org, name: "New Year", roomTypes: [], from: `${year}-12-30`, to: `${year + 1}-01-01`, weekdays: [], kind: "percent" as const, value: 2500, minNights: 2, priority: 20 };
  return { types, plans, newYear };
}

async function addGuests(org: Oid) {
  const people = GUESTS.map(([name, city, stateName], i) => {
    const company = i < COMPANIES.length ? COMPANIES[i] : "";
    return {
      org, name, city, stateName, phone: `+91${9_100_000_001 + i}`, email: i % 3 ? "" : `${name.split(" ")[0].toLowerCase()}@guest.demo`, address: `${10 + i} Demo Street, ${city}`, company,
      gstin: company ? `08${"BCD"[i].repeat(5)}0000${"BCD"[i]}1Z5` : "",
      tags: company ? ["company" as const] : i >= 10 && i < 13 ? ["vip" as const] : i % 9 === 0 ? ["regular" as const] : [],
      preferences: ["", "Extra pillows", "", "High floor", "", "Jain food"][i % 6],
    };
  });
  const guests = await Guest.insertMany([...people, ...FOREIGN.map(([name, nationality, phone]) => ({ org, name, nationality, phone, email: "", tags: [] }))]);
  return { guests: guests.slice(0, GUESTS.length), foreign: guests.slice(GUESTS.length) };
}

async function main() {
  const uri = assertLocalDatabase(process.env.MONGODB_URI);
  if ((process.env.DEMO_PASSWORD ?? "").length < 8) throw new Error("Set DEMO_PASSWORD (8 or more characters) in .env");
  if (!/^[a-f\d]{64}$/i.test(process.env.DATA_KEY ?? "")) throw new Error("Set DATA_KEY (64 hex characters) in .env");
  // Indexes are built after the wipe, before the first booking needs them.
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  await mongoose.connection.dropDatabase();
  for (const model of Object.values(mongoose.models)) await model.createIndexes();

  const now = today();
  const start = addDays(now, -HISTORY_DAYS);
  const yesterday = addDays(now, -1);
  const { org, users } = await setUp();
  const [owner, manager, desk, desk2, accounts, lead, ...rest] = users;
  const cleaners = rest.slice(0, 3);
  const [{ types, plans, newYear }, { guests, foreign }] = await Promise.all([addRooms(org), addGuests(org)]);
  const [std, dlx, fam, ste] = types;
  const [ep, cp, map] = plans;
  const menu = await MenuItem.insertMany(MENU.map(([category, name, description, price, diet], i) => ({ org, category, name, description, pricePaise: price * 100, diet, sort: i + 1, available: name !== "Ghevar" })));

  const log = (user: AuthUser, action: string, entity: string, entityId: Oid, summary: string, createdAt = new Date()) =>
    ActivityLog.collection.insertOne({ org, user: user._id, userName: user.name, roleName: user.roleName, action, entity, entityId: String(entityId), summary, createdAt });

  type Person = (typeof guests)[number];
  const busyUntil = new Map<string, string>();
  const reserved = new Set<string>();
  let turn = 0;
  /** The next guest on the list who is not staying on that day. */
  const nextGuest = (day: string): Person => {
    for (let i = 0; i < guests.length; i++) {
      const guest = guests[turn++ % guests.length];
      const key = String(guest._id);
      if ((busyUntil.get(key) ?? "") <= day && !(reserved.has(key) && day >= addDays(now, -6) && day <= addDays(now, 4))) return guest;
    }
    return guests[turn++ % guests.length];
  };

  type Booking = { guest: Person; type: Oid; from: string; to: string; plan?: Oid; adults?: number; children?: number; rooms?: number; source?: Source } & Partial<BookingInput>;
  const book = async ({ guest, type, from, to, plan = ep._id, adults = 2, children = 0, rooms = 1, source = "phone", ...more }: Booking) => {
    busyUntil.set(String(guest._id), to);
    const reservation = await createReservation(
      org,
      { clientKey: randomUUID(), guest: { _id: guest._id }, checkIn: from, checkOut: to, source, lines: [{ type, ratePlan: plan, rooms, adults, children, infants: 0 }], sourceRef: source === "ota" ? `DEMO-${between(10000, 99999)}` : "", ...more },
      desk._id,
    );
    const stays = await Stay.find({ org, reservation: reservation._id }, "_id room").sort({ _id: 1 }).lean();
    return { reservation, stays };
  };

  let slip = 1000;
  const pay = async (folio: Oid, amountPaise: number, method: PaymentMethod, dueFrom?: string) => {
    if (amountPaise <= 0) return;
    const reference = method === "cash" ? "" : `DEMO${++slip}`;
    await recordPayment(org, folio, { clientKey: randomUUID(), kind: "payment", method, amountPaise, reference, dueFrom }, pick([desk, desk2, accounts])._id);
  };
  const METHODS: PaymentMethod[] = ["upi", "upi", "upi", "card", "card", "cash", "cash", "bank"];

  const occupant = (guest: Person): OccupantInput => ({
    guest: guest._id,
    name: guest.name,
    phone: guest.phone,
    nationality: "Indian",
    identity: { type: "aadhaar", number: fakeAadhaar(guests.indexOf(guest) + 1) },
  });
  const arrive = async (stay: Oid, people: Person[]) => {
    await checkIn(org, stay, { occupants: people.map(occupant), addEarlyFee: false, allowDirty: true }, desk._id);
  };
  const leave = async (stay: Oid, method: PaymentMethod = pick(METHODS), dueFrom?: string) => {
    const { duePaise } = await checkOutPreview(org, stay);
    const folio = await Folio.findOne({ org, stay, type: "stay" }, "_id").lean();
    if (folio) await pay(folio._id, duePaise, method, dueFrom);
    await checkOut(org, stay, { addLateFee: false, next: [] }, desk2._id);
    return folio!._id;
  };
  const order = async (stay: Oid, steps: ("preparing" | "ready" | "delivered")[], source: "guest" | "staff" = "staff") => {
    const items = Array.from({ length: between(1, 3) }, () => ({ menuItem: String(pick(menu.filter((m) => m.available))._id), qty: between(1, 2) }));
    const placed = await placeOrder(org, { clientKey: randomUUID(), stay, type: "room_service", items, source }, source === "staff" ? desk._id : null);
    for (const step of steps) await advanceOrder(org, placed._id, step, rest[4]._id);
    return placed;
  };

  // ── Bookings the last days and today are built around ──
  const cast = guests.slice(0, 18);
  cast.forEach((g) => reserved.add(String(g._id)));
  type Plan = { stay: Oid; people: Person[]; from: string };
  const planned: Plan[] = [];
  const cue = async (booking: Booking, people = [booking.guest]) => {
    const { reservation, stays } = await book(booking);
    planned.push(...stays.map((s, i) => ({ stay: s._id, people: stays.length > 1 ? [people[i]] : people, from: booking.from })));
    return { reservation, stays };
  };
  const twoAgo = addDays(now, -2);
  await cue({ guest: cast[10], type: ste._id, from: yesterday, to: addDays(now, 2), plan: cp._id, source: "website" });
  const group = await cue(
    { guest: cast[0], type: dlx._id, from: yesterday, to: addDays(now, 2), plan: cp._id, rooms: 4, adults: 2, source: "company", billing: "master", groupName: "Aravalli Textiles offsite", company: COMPANIES[0] },
    [cast[0], cast[3], cast[4], cast[5]],
  );
  // Leaving today
  await cue({ guest: cast[6], type: std._id, from: twoAgo, to: now, source: "ota" });
  await cue({ guest: cast[7], type: std._id, from: twoAgo, to: now, plan: cp._id });
  await cue({ guest: cast[8], type: dlx._id, from: yesterday, to: now, source: "walk_in" });
  await cue({ guest: cast[9], type: fam._id, from: twoAgo, to: now, plan: map._id, adults: 4, children: 1, source: "whatsapp" });
  // Staying on
  await cue({ guest: cast[11], type: std._id, from: twoAgo, to: addDays(now, 1) });
  await cue({ guest: cast[13], type: std._id, from: yesterday, to: addDays(now, 3), adults: 1, source: "company", company: COMPANIES[2] });
  await cue({ guest: cast[14], type: dlx._id, from: yesterday, to: addDays(now, 2), plan: map._id, children: 1, source: "ota" });

  // ── History ────────────────────────────────────────────
  let clerkErrorFixed = false;
  const creditDays = new Set([addDays(start, 15), addDays(start, 33)]);
  const cancelDays = new Set([addDays(start, 10), addDays(start, 26)]);
  const noShowDay = addDays(start, 30);

  for (let date = start; date < now; date = addDays(date, 1)) {
    for (const [i, { _id }] of (await Stay.find({ org, status: "in_house", checkOut: date }, "_id").sort({ _id: 1 }).lean()).entries()) {
      const onAccount = i === 0 && creditDays.has(date);
      const folio = await leave(_id, onAccount ? "credit" : undefined, onAccount ? COMPANIES[1] : undefined);
      if (!clerkErrorFixed && date > addDays(start, 20)) {
        const invoice = await issueInvoice(org, folio, desk2._id);
        if (invoice) {
          await creditNote(org, invoice._id, "Wrong company name on the bill", accounts._id);
          await issueInvoice(org, folio, accounts._id);
          clerkErrorFixed = true;
        }
      }
    }

    for (const plan of planned.filter((p) => p.from === date)) await arrive(plan.stay, plan.people);

    const inHouse = await Stay.countDocuments({ org, status: "in_house" });
    const target = date === yesterday ? 14 : [5, 6].includes(weekday(date)) ? between(15, 17) : between(13, 15);
    for (let i = inHouse; i < target; i++) {
      const nights = Math.max(1, Math.min(between(1, 4), daysBetween(date, date === yesterday ? now : yesterday)));
      const free = await freeRooms(org, date, addDays(date, nights));
      if (!free.length) break;
      const room = pick(free);
      const type = types.find((t) => t._id.equals(room.type))!;
      const guest = nextGuest(date);
      const adults = type === fam ? between(3, 4) : between(1, 2);
      const { stays } = await book({
        guest, type: type._id, from: date, to: addDays(date, nights), plan: pick([ep, ep, cp, cp, map])._id, adults, children: random() < 0.2 ? 1 : 0, source: pick(["walk_in", "phone", "ota", "ota", "website", "whatsapp", "agent"] as const),
        deposit: random() < 0.35 ? { amountPaise: between(5, 15) * 100_00, method: "upi", reference: `DEMO${++slip}` } : undefined,
      });
      await arrive(stays[0]._id, [guest]);
    }

    const [atTable, washing] = [await Stay.find({ org, status: "in_house" }, "_id room").lean(), random() < 0.4];
    for (let i = 0; i < between(2, 4); i++) await order(pick(atTable)._id, ["preparing", "ready", "delivered"]);
    if (washing) {
      const stay = pick(atTable.filter((s) => !group.stays.some((g) => g._id.equals(s._id))));
      const [folio, room] = await Promise.all([Folio.findOne({ org, stay: stay._id, type: "stay" }, "_id").lean(), Room.findById(stay.room, "number").lean()]);
      await postCharge(org, folio!._id, { stay: stay._id, roomNumber: room!.number, businessDate: date, kind: "laundry", taxCode: "service", description: "Laundry, 4 pieces", qty: 4, unitPaise: 60_00, uniqueKey: `manual:${randomUUID()}` }, desk._id);
    }

    if (cancelDays.has(date)) {
      const first = date === addDays(start, 10);
      const { stays } = await book({ guest: nextGuest(date), type: ste._id, from: addDays(date, 1), to: addDays(date, 2), source: "phone" }).catch(() => book({ guest: nextGuest(date), type: std._id, from: addDays(date, 1), to: addDays(date, 2) }));
      const fee = await endStay(org, stays[0]._id, { kind: "cancel", reason: "Change of travel plans", waiveFee: first }, first ? manager._id : desk._id);
      await Stay.updateOne({ _id: stays[0]._id, org }, { cancelledAt: at(date, 16) });
      if (fee) {
        const [folio] = await Folio.find({ org, stay: stays[0]._id }, "_id").lean();
        const [charge] = await Charge.find({ org, folio: folio._id, status: "posted" }).lean();
        await pay(folio._id, Math.round(charge.totalPaise / 100) * 100, "upi");
        await issueInvoice(org, folio._id, desk._id);
      }
    }
    const noShows: Oid[] = [];
    if (date === noShowDay) {
      const [room] = await freeRooms(org, date, addDays(date, 1));
      if (room) noShows.push((await book({ guest: nextGuest(date), type: room.type, from: date, to: addDays(date, 1), source: "ota" })).stays[0]._id);
    }

    // The day's rooms were all cleaned. The audit then makes occupied ones dirty again for the next morning.
    await Room.updateMany({ org }, { hk: "clean" });
    await HousekeepingTask.updateMany({ org, date }, { status: "done", startedAt: at(date, 11), doneAt: at(date, 11, 40) });
    await runAudit(org, { businessDate: date, noShows, keep: [] }, desk._id);
  }

  // ── Today ──────────────────────────────────────────────
  const plannedIds = new Set(planned.map((p) => String(p.stay)));
  for (const { _id } of await Stay.find({ org, status: "in_house", checkOut: now }, "_id").lean()) if (!plannedIds.has(String(_id))) await leave(_id);

  const anna = foreign[0];
  // Guests who leave today are still in some of tonight's free rooms, so she gets one that is empty and clean.
  const isReady = (room: { currentStay: Oid | null; hk: string }) => !room.currentStay && room.hk === "clean";
  const annaRoom = (await freeRooms(org, now, addDays(now, 4), dlx._id)).find(isReady);
  if (!annaRoom) throw new Error("No clean Deluxe room is left for the foreign guest");
  const visit = await book({
    guest: anna, type: dlx._id, from: now, to: addDays(now, 4), source: "website",
    lines: [{ type: dlx._id, ratePlan: cp._id, room: annaRoom._id, rooms: 1, adults: 1, children: 0, infants: 0 }],
  });
  await checkIn(
    org,
    visit.stays[0]._id,
    {
      occupants: [
        {
          guest: anna._id, name: anna.name, phone: anna.phone, nationality: anna.nationality, gender: "female", address: "Demo Strasse 1, Berlin",
          foreign: { passportNumber: "DEMO00001", visaNumber: "DEMOVISA01", visaType: "e-Tourist", oci: false, arrivedFrom: "New Delhi", purpose: "tourism", previousStay: "Demo Guest House, New Delhi" },
        },
      ],
      addEarlyFee: false,
    },
    desk._id,
  );
  await log(desk, "update", "stay", visit.stays[0]._id, `Checked in ${anna.name}`);

  const arrivals = [
    await book({ guest: cast[1], type: std._id, from: now, to: addDays(now, 2), source: "agent", company: COMPANIES[1], eta: "14:30" }),
    await book({ guest: cast[15], type: std._id, from: now, to: addDays(now, 1), source: "ota", eta: "18:00" }),
    await book({ guest: cast[12], type: dlx._id, from: now, to: addDays(now, 3), plan: cp._id, eta: "16:00", deposit: { amountPaise: 3_000_00, method: "upi", reference: `DEMO${++slip}` } }),
    await book({ guest: cast[16], type: fam._id, from: now, to: addDays(now, 2), plan: map._id, adults: 4, children: 2, source: "whatsapp", eta: "20:15" }),
    await book({ guest: cast[17], type: ste._id, from: now, to: addDays(now, 2), plan: cp._id, source: "website", eta: "15:00", deposit: { amountPaise: 5_000_00, method: "card", reference: `DEMO${++slip}` } }),
  ];
  for (const { reservation, stays } of arrivals) await log(desk2, "create", "reservation", reservation._id, `Booked ${reservation.number}, ${stays.length} room from today`);

  const blocked = (await freeRooms(org, now, addDays(now, 3), std._id)).filter(isReady).at(-1);
  if (!blocked) throw new Error("No Standard room is left to block");
  await createTicket(org, { room: blocked._id, category: "plumbing", priority: "normal", title: "Bathroom wall is leaking", detail: "Tiles have to come off. Room is blocked until it dries.", block: { from: now, to: addDays(now, 3) } }, manager._id);

  // ── Ahead ──────────────────────────────────────────────
  await RateRule.create(newYear);
  for (let i = 1; i <= AHEAD_DAYS; i++) {
    const from = addDays(now, i);
    const count = Math.round(5 * (1 - i / (AHEAD_DAYS + 6)) + random());
    for (let n = 0; n < count; n++) {
      const to = addDays(from, between(2, 4) - (from >= newYear.from && from <= newYear.to ? 0 : between(0, 1)));
      const free = await freeRooms(org, from, to);
      if (free.length < 4) break;
      const room = pick(free);
      const type = types.find((t) => t._id.equals(room.type))!;
      const guest = i === 6 && !n ? foreign[1] : nextGuest(from);
      await book({
        guest, type: type._id, from, to, plan: pick(plans)._id, adults: type === fam ? 4 : between(1, 2), source: pick(["phone", "ota", "ota", "website", "whatsapp", "agent"] as const),
        deposit: random() < 0.4 ? { amountPaise: between(5, 20) * 100_00, method: "upi", reference: `DEMO${++slip}` } : undefined,
      });
    }
  }

  // Only what follows should be in the bell menu.
  await settle();
  await Notification.deleteMany({ org });

  // ── Work in progress ───────────────────────────────────
  const tickets: Parameters<typeof createTicket>[1][] = [
    { room: planned[0] ? (await Stay.findById(planned[0].stay, "room").lean())!.room : null, category: "ac", priority: "urgent", title: "AC is blowing warm air", detail: "The guest is in the room and wants it fixed today." },
    { area: "Lobby", category: "electrical", priority: "normal", title: "Two lights near the lift are out" },
    { area: "Rooftop", category: "furniture", priority: "low", title: "One chair leg is loose" },
    { area: "Laundry", category: "plumbing", priority: "normal", title: "Tap does not close fully" },
  ];
  for (const ticket of tickets) await createTicket(org, ticket, pick([lead, desk, cleaners[0]])._id);

  const staying = await Stay.find({ org, status: "in_house", checkOut: { $gt: now } }, "_id room").sort({ _id: 1 }).lean();
  await createRequest(org, { stay: staying[0]._id, category: "towels", text: "Two extra bath towels, please", source: "guest" }, null);
  await createRequest(org, { stay: staying[1]._id, category: "water", text: "Two bottles of water", source: "guest" }, null);
  const accepted = await createRequest(org, { stay: staying[2]._id, category: "cleaning", text: "Please clean the room after 12", source: "guest" }, null);
  await createRequest(org, { stay: staying[3]._id, category: "wake_up", text: "Wake-up call at 5:30 am", source: "staff" }, desk._id);
  await GuestRequest.updateOne({ _id: accepted._id, org }, { status: "accepted", handler: cleaners[1]._id });

  await order(staying[0]._id, [], "guest");
  await order(staying[1]._id, []);
  await order(staying[4]._id, ["preparing"], "guest");
  await order(staying[5]._id, ["preparing", "ready"]);

  const tasks = await HousekeepingTask.find({ org, date: now }, "room").sort({ room: 1 }).lean();
  for (const [i, cleaner] of cleaners.entries()) {
    const rooms = tasks.filter((_, n) => n % cleaners.length === i).map((t) => t.room);
    if (!rooms.length) continue;
    await assignRooms(org, rooms, cleaner._id);
    const [first, second, third] = rooms;
    const step = async (room: Oid | undefined, ...states: ("cleaning" | "clean")[]) => {
      for (const hk of states) if (room) await changeRoom(org, room, { hk }, cleaner);
    };
    await step(first, "cleaning", "clean");
    if (i < 2) await step(second, "cleaning");
    else if (second) await changeRoom(org, second, { skip: "do_not_disturb" }, cleaner);
    if (i === 0) await step(third, "cleaning", "clean");
    if (i === 0) await changeRoom(org, first, { hk: "inspected" }, lead);
  }

  await settle();
  await backdate(org, now);

  const stay = await Stay.findOne({ org, status: "in_house", checkOut: { $gt: now } }).select("+guestToken").sort({ _id: 1 }).lean();
  console.log("Demo hotel is ready. Sign in with the password set as DEMO_PASSWORD:");
  for (const [role, login] of STAFF) console.log(`  ${`${login}@hotel.demo`.padEnd(32)} ${role}`);
  console.log(`Guest page: ${stay ? guestUrl(stay) : "none"}`);
  console.log(`Owner: ${owner.name}`);
}

/** The services stamp the real time. History should show the day it belongs to. */
async function backdate(org: Oid, now: string) {
  const moment = (field: string, time: string) => ({ $dateFromString: { dateString: { $concat: [field, `T${time}:00+05:30`] } } });
  const past = { $lt: now };
  await Promise.all([
    Stay.collection.updateMany({ org, checkIn: past, status: { $in: ["in_house", "checked_out"] } }, [{ $set: { checkedInAt: moment("$checkIn", "14:10") } }]),
    Stay.collection.updateMany({ org, status: "checked_out", checkOut: past }, [{ $set: { checkedOutAt: moment("$checkOut", "10:35") } }]),
    Stay.collection.updateMany({ org, status: "no_show", checkIn: past }, [{ $set: { cancelledAt: moment("$checkIn", "23:40") } }]),
    Charge.collection.updateMany({ org, businessDate: past }, [{ $set: { createdAt: moment("$businessDate", "21:00") } }]),
    Payment.collection.updateMany({ org, businessDate: past }, [{ $set: { createdAt: moment("$businessDate", "10:30") } }]),
    Invoice.collection.updateMany({ org, date: past }, [{ $set: { createdAt: moment("$date", "10:35"), issuedAt: moment("$date", "10:35") } }]),
    NightAudit.collection.updateMany({ org }, [{ $set: { createdAt: moment("$businessDate", "23:40"), startedAt: moment("$businessDate", "23:40"), finishedAt: moment("$businessDate", "23:42") } }]),
    HousekeepingTask.collection.updateMany({ org, date: past }, [{ $set: { createdAt: moment("$date", "00:05") } }]),
  ]);
  const stays = await Stay.find({ org }, "reservation checkIn status").lean();
  const orders = await Order.find({ org, status: "delivered", charge: { $ne: null } }, "charge").lean();
  const charges = await Charge.find({ org, _id: { $in: orders.map((o) => o.charge) }, businessDate: past }, "businessDate").lean();
  const dayOf = new Map(charges.map((c) => [String(c._id), c.businessDate]));
  const orderDates = orders.flatMap((o) => {
    const day = dayOf.get(String(o.charge));
    return day ? [{ updateOne: { filter: { _id: o._id }, update: { $set: { createdAt: at(day, 20), readyAt: at(day, 20, 25), deliveredAt: at(day, 20, 35) } } } }] : [];
  });
  if (orderDates.length) await Order.collection.bulkWrite(orderDates);
  const booked = stays.map((s, i) => {
    const early = addDays(s.checkIn, -(i % 12));
    const day = early < now ? early : addDays(now, -(i % 9) - 1);
    return { reservation: s.reservation, createdAt: at(day, 9 + (i % 9), i % 60) };
  });
  await Reservation.collection.bulkWrite(booked.map((b) => ({ updateOne: { filter: { _id: b.reservation }, update: { $set: { createdAt: b.createdAt } } } })));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
