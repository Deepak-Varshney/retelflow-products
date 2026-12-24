import type { FilterQuery } from "mongoose";
import type { BillingMode, GuestTag, MealPlan, ReservationStatus, RoomState, Source, StayStatus } from "../config/enums";
import { can, type AuthUser } from "../middleware/auth";
import ActivityLog from "../models/activityLog.model";
import Folio from "../models/folio.model";
import ForeignReport from "../models/foreignReport.model";
import Guest from "../models/guest.model";
import Org from "../models/org.model";
import RatePlan from "../models/ratePlan.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomType from "../models/roomType.model";
import Stay, { type INightPrice, type IStay } from "../models/stay.model";
import { byId, shortDay, type Oid } from "../utils/hotel";
import { fail } from "../utils/http";
import { addDays, daysBetween, today } from "../utils/time";
import { folioTotals, folioViews, postedNights, upcomingNights } from "./folio.service";
import { guestViews } from "./guest.service";
import { roomStates } from "./room.service";
import { hotelSettings } from "./settings.service";

type Ref = { _id: Oid; name: string };
export type GuestBrief = { _id: Oid; name: string; phone: string; tags: GuestTag[] };
export type StayRow = {
  _id: Oid;
  reservation: Oid;
  reservationNumber: string;
  groupName: string;
  guest: GuestBrief;
  room: { _id: Oid; number: string; state: RoomState };
  type: Ref;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  status: StayStatus;
  mealPlan: MealPlan;
  source: Source;
  eta: string;
  balancePaise: number;
  notes: string;
};

export const LIVE: StayStatus[] = ["booked", "in_house"];
/** Days the guest page stays open after check-out. */
const LINK_DAYS = 3;

/** Nights of a live stay that are not on a bill yet. */
export async function unpostedNights(org: Oid, stay: Oid): Promise<INightPrice[]> {
  const found = await Stay.findOne({ _id: stay, org, status: { $in: LIVE } }, "nightPrices").lean();
  if (!found) return [];
  const posted = new Set((await postedNights(org, [stay])).get(String(stay)) ?? []);
  return found.nightPrices.filter((n) => !posted.has(n.date));
}

/** Bills of some bookings, with the nights still to post added to the bill that will carry them. */
export async function bookingMoney(org: Oid, reservations: Oid[]) {
  const [folios, { roundToRupee }] = await Promise.all([Folio.find({ org, reservation: { $in: reservations } }).sort({ _id: 1 }).lean(), hotelSettings(org)]);
  const [totals, upcoming] = await Promise.all([folioTotals(org, folios.map((f) => f._id)), upcomingNights(org, folios)]);
  return folios.map((folio) => {
    const total = totals.get(String(folio._id));
    const later = upcoming.get(String(folio._id))?.totalPaise ?? 0;
    let totalPaise = total?.totalPaise ?? 0;
    if (later) {
      const exact = totalPaise - (total?.roundOffPaise ?? 0) + later;
      totalPaise = roundToRupee ? Math.round(exact / 100) * 100 : exact;
    }
    const paidPaise = total?.paidPaise ?? 0;
    return { folio, totalPaise, paidPaise, balancePaise: totalPaise - paidPaise };
  });
}

export async function stayRows(
  org: Oid,
  filter: FilterQuery<IStay>,
  { sort = { checkIn: 1, _id: 1 }, skip = 0, limit = 0 }: { sort?: Record<string, 1 | -1>; skip?: number; limit?: number } = {},
): Promise<StayRow[]> {
  const stays = await Stay.find({ $and: [filter, { org, status: { $ne: "holding" } }] }, "-nightPrices -occupants").sort(sort).skip(skip).limit(limit).lean();
  if (!stays.length) return [];
  const reservationIds = [...new Map(stays.map((s) => [String(s.reservation), s.reservation])).values()];
  const [guests, reservations, rooms, types, states, money] = await Promise.all([
    Guest.find({ org, _id: { $in: stays.map((s) => s.guest) } }, "name phone tags").lean(),
    Reservation.find({ org, _id: { $in: reservationIds } }, "number groupName source").lean(),
    Room.find({ org, _id: { $in: stays.map((s) => s.room) } }, "number").lean(),
    RoomType.find({ org }, "name").lean(),
    roomStates(org),
    bookingMoney(org, reservationIds),
  ]);
  const [guestOf, reservationOf, roomOf, typeOf] = [byId(guests), byId(reservations), byId(rooms), byId(types)];
  const balance = new Map<string, number>();
  for (const { folio, balancePaise } of money) if (folio.stay) balance.set(String(folio.stay), (balance.get(String(folio.stay)) ?? 0) + balancePaise);

  return stays.map((s) => {
    const guest = guestOf.get(String(s.guest));
    const reservation = reservationOf.get(String(s.reservation));
    return {
      _id: s._id,
      reservation: s.reservation,
      reservationNumber: reservation?.number ?? "",
      groupName: reservation?.groupName ?? "",
      guest: { _id: s.guest, name: guest?.name ?? "", phone: guest?.phone ?? "", tags: guest?.tags ?? [] },
      room: { _id: s.room, number: roomOf.get(String(s.room))?.number ?? "", state: states.get(String(s.room)) ?? "vacant_dirty" },
      type: { _id: s.type, name: typeOf.get(String(s.type))?.name ?? "" },
      checkIn: s.checkIn,
      checkOut: s.checkOut,
      nights: daysBetween(s.checkIn, s.checkOut),
      adults: s.adults,
      children: s.children,
      infants: s.infants,
      status: s.status as StayStatus,
      mealPlan: s.mealPlan,
      source: reservation?.source ?? "other",
      eta: s.eta,
      balancePaise: balance.get(String(s._id)) ?? 0,
      notes: s.notes,
    };
  });
}

/** Phone and money stay blank for people without access to guests. */
export const veilStay = <T extends Pick<StayRow, "guest" | "balancePaise">>(user: AuthUser, row: T): T =>
  can(user, "guests", "read") ? row : { ...row, guest: { ...row.guest, phone: "" }, balancePaise: 0 };

const brief = ({ _id, label, type, status, totalPaise, paidPaise, balancePaise, invoice }: Awaited<ReturnType<typeof folioViews>>[number]) => ({
  _id,
  label,
  type,
  status,
  totalPaise,
  paidPaise,
  balancePaise,
  invoice,
});

export async function masterFolio(org: Oid, reservation: Oid) {
  const [found] = await folioViews(org, { reservation, type: "master" });
  return found ? brief(found) : null;
}

/** The guest page address, while the page is open for this stay. */
export function guestUrl(stay: Pick<IStay, "guestToken" | "checkOut" | "status">): string | null {
  const open = [...LIVE, "checked_out"].includes(stay.status) && today() <= addDays(stay.checkOut, LINK_DAYS);
  return open && process.env.WEB_URL ? `${process.env.WEB_URL}/g/${stay.guestToken}` : null;
}

export const linkMessage = (hotel: string, guest: string, url: string) =>
  `Hello ${guest.split(" ")[0]}, this is your page for your stay at ${hotel}. Open it for directions, Wi-Fi, room service and your bill: ${url}`;

export async function stayDetail(org: Oid, id: Oid, user: AuthUser) {
  const [stay, [row]] = await Promise.all([Stay.findOne({ _id: id, org, status: { $ne: "holding" } }).select("+guestToken").lean(), stayRows(org, { _id: id })]);
  if (!stay || !row) return fail(404, "This stay was not found.");
  const [plan, reservation, occupants, folios, master, reports, { guestPage }, hotel] = await Promise.all([
    RatePlan.findOne({ _id: stay.ratePlan, org }, "name").lean(),
    Reservation.findOne({ _id: stay.reservation, org }, "billing number").lean(),
    guestViews(org, stay.occupants.length ? stay.occupants : [stay.guest], user),
    folioViews(org, { stay: id }),
    masterFolio(org, stay.reservation),
    ForeignReport.find({ org, stay: id }, "_id").lean(),
    hotelSettings(org),
    Org.findById(org, "name").lean(),
  ]);
  const seesMoney = can(user, "guests", "read");
  const about = [
    { entity: "stay", entityId: String(id) },
    { entity: "reservation", entityId: String(stay.reservation) },
    ...(seesMoney ? [{ entity: "folio", entityId: { $in: folios.map((f) => String(f._id)) } }] : []),
  ];
  const history = await ActivityLog.find({ org, $or: about }, "createdAt summary userName").sort({ createdAt: -1 }).limit(100).lean();
  const url = guestPage.enabled && can(user, "stays", "update") ? guestUrl(stay) : null;
  const phone = row.guest.phone.replace(/\D/g, "");
  return {
    ...veilStay(user, row),
    ratePlan: { _id: stay.ratePlan, name: plan?.name ?? "" },
    billing: (reservation?.billing ?? "each") as BillingMode,
    extraBeds: stay.extraBeds,
    roomLocked: stay.roomLocked,
    nightPrices: seesMoney ? stay.nightPrices : [],
    occupants,
    checkedInAt: stay.checkedInAt,
    checkedOutAt: stay.checkedOutAt,
    cancelledAt: stay.cancelledAt,
    cancelReason: stay.cancelReason,
    folios: seesMoney ? folios.map(brief) : [],
    masterFolio: seesMoney ? master : null,
    foreignReports: reports.map((r) => r._id),
    guestUrl: url,
    whatsappUrl: url && phone && seesMoney ? `https://wa.me/${phone}?text=${encodeURIComponent(linkMessage(hotel?.name ?? "", row.guest.name, url))}` : null,
    timeline: history.map((h) => ({ at: h.createdAt, text: h.summary, by: h.userName })),
  };
}

/** Works out the booking's dates and status again from its stays. */
export async function refreshReservation(org: Oid, id: Oid): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await Reservation.findOne({ _id: id, org }, "__v status").lean<{ __v: number; status: string } | null>();
    if (!current || current.status === "holding") return;
    const stays = await Stay.find({ org, reservation: id, status: { $ne: "holding" } }, "status checkIn checkOut").lean();
    const kept = stays.filter((s) => s.status !== "cancelled" && s.status !== "no_show");
    const some = (status: StayStatus) => kept.some((s) => s.status === status);
    const status: ReservationStatus = !kept.length ? "cancelled" : some("in_house") || (some("checked_out") && some("booked")) ? "in_house" : some("booked") ? "confirmed" : "completed";
    const dates = kept.length ? { checkIn: kept.map((s) => s.checkIn).sort()[0], checkOut: kept.map((s) => s.checkOut).sort().at(-1) } : {};
    // Someone else's refresh in between means the stays above may be out of date, so read them again.
    const { matchedCount } = await Reservation.updateOne({ _id: id, org, __v: current.__v }, { $set: { status, ...dates }, $inc: { __v: 1 } });
    if (matchedCount) return;
  }
}

export const nightLabel = (roomNumber: string, date: string) => `Room ${roomNumber}, night of ${shortDay(date)}`;
