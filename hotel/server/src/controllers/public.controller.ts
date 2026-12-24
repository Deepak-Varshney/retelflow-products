import type { Request } from "express";
import type { Types } from "mongoose";
import { REQUEST_CATEGORIES } from "../config/enums";
import Charge from "../models/charge.model";
import Folio from "../models/folio.model";
import Guest, { type IGuest } from "../models/guest.model";
import GuestRequest from "../models/guestRequest.model";
import Invoice from "../models/invoice.model";
import MenuItem from "../models/menuItem.model";
import Order from "../models/order.model";
import Org from "../models/org.model";
import Payment from "../models/payment.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomType from "../models/roomType.model";
import Stay, { type IStay } from "../models/stay.model";
import { emailAddress } from "../services/guest.service";
import { placeOrder } from "../services/order.service";
import { createRequest } from "../services/request.service";
import { hotelSettings } from "../services/settings.service";
import { bookingMoney } from "../services/stay.service";
import { fail, handle, ok, oneOf, phoneNumber, text } from "../utils/http";
import { withLock } from "../utils/lock";
import { addDays, daysBetween, today } from "../utils/time";

type GuestStay = IStay & { _id: Types.ObjectId };
const GONE = "This link is no longer active. Please call the hotel.";
const OPEN = ["booked", "in_house", "checked_out"] as const;
const LINK_DAYS = 3;
const MAX_OPEN_REQUESTS = 10;

/** The stay behind a guest link. The token is the only proof of who is asking, so every check happens here. */
async function openStay(req: Request) {
  const token = req.params.token;
  if (!/^[\w-]{43}$/.test(token)) return fail(404, GONE);
  // The token index starts with the hotel, so the active hotels are named in the query.
  const hotels = await Org.find({ status: "active" }).select("_id").lean();
  const stay = await Stay.findOne({ org: { $in: hotels.map((h) => h._id) }, guestToken: token, status: { $in: OPEN } }).lean();
  if (!stay || today() > addDays(stay.checkOut, LINK_DAYS)) return fail(404, GONE);
  const settings = await hotelSettings(stay.org);
  if (!settings.guestPage.enabled) return fail(404, GONE);
  return { stay, settings };
}

const firstName = (name: string) => name.replace(/^(mr|mrs|ms|miss|dr|shri|smt)\.?\s+/i, "").split(/\s+/)[0] ?? "";

/** Lists every field by hand: nothing reaches this page unless it is named here. */
async function guestPage(stay: GuestStay, settings: Awaited<ReturnType<typeof hotelSettings>>) {
  const { org } = stay;
  const inHouse = stay.status === "in_house";
  const [hotel, reservation, guest, room, type, folio, requests, orders] = await Promise.all([
    Org.findById(org).select("name phone address city state pincode").lean(),
    Reservation.findOne({ org, _id: stay.reservation }).select("number billing").lean(),
    Guest.findOne({ org, _id: stay.guest }).select("name").lean(),
    inHouse ? Room.findOne({ org, _id: stay.room }).select("number").lean() : null,
    RoomType.findOne({ org, _id: stay.type }).select("name").lean(),
    // Only the room's own bill. A split bill may be for a company, and the group bill is the organiser's.
    Folio.findOne({ org, stay: stay._id, type: "stay" }).select("_id").lean(),
    GuestRequest.find({ org, stay: stay._id, source: "guest" }).sort({ createdAt: -1 }).limit(20).select("category text status createdAt").lean(),
    Order.find({ org, stay: stay._id }).sort({ createdAt: -1 }).limit(20).select("number status subtotalPaise createdAt").lean(),
  ]);
  const [charges, payments, invoices, money] = folio
    ? await Promise.all([
        Charge.find({ org, folio: folio._id, status: "posted" }).sort({ businessDate: 1, createdAt: 1 }).select("businessDate description totalPaise").lean(),
        Payment.find({ org, folio: folio._id, status: "recorded" }).sort({ createdAt: 1 }).select("businessDate method kind amountPaise").lean(),
        Invoice.find({ org, folio: folio._id, live: true }).select("number totalPaise").lean(),
        bookingMoney(org, [stay.reservation]),
      ])
    : [[], [], [], []];
  const due = money.find((m) => m.folio._id.equals(folio!._id));
  const paidPaise = due?.paidPaise ?? 0;
  // `due` includes nights still to come; the bill so far is what has been charged.
  const sumPaise = charges.reduce((sum, c) => sum + c.totalPaise, 0);
  const totalPaise = settings.roundToRupee ? Math.round(sumPaise / 100) * 100 : sumPaise;
  const balancePaise = totalPaise - paidPaise;
  const { upiId, wifiName, wifiPassword, breakfastTime, houseRules, ordering } = settings.guestPage;
  return {
    hotel: {
      name: hotel?.name ?? "",
      phone: hotel?.phone ?? "",
      address: [hotel?.address, hotel?.city, hotel?.state, hotel?.pincode].filter(Boolean).join(", "),
      checkInTime: settings.checkInTime,
      checkOutTime: settings.checkOutTime,
    },
    status: stay.status,
    guestFirstName: firstName(guest?.name ?? ""),
    reservationNumber: reservation?.number ?? "",
    roomNumber: room?.number ?? null,
    typeName: type?.name ?? "",
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    nights: daysBetween(stay.checkIn, stay.checkOut),
    adults: stay.adults,
    children: stay.children,
    mealPlan: stay.mealPlan,
    eta: stay.eta,
    detailsDone: Boolean(stay.guestDetailsAt),
    wifi: inHouse && wifiName ? { name: wifiName, password: wifiPassword } : null,
    breakfastTime,
    houseRules,
    orderingOn: ordering,
    bill: {
      expectedPaise: reservation?.billing === "master" ? null : (due?.totalPaise ?? 0),
      totalPaise,
      paidPaise,
      balancePaise,
      // The room number is shown only while the guest is in the house.
      lines: charges.map((c) => ({ date: c.businessDate, description: inHouse ? c.description : c.description.replace(/^Room [^,]+, night/, "Night"), totalPaise: c.totalPaise })),
      payments: payments.map((p) => ({ date: p.businessDate, method: p.method, kind: p.kind, amountPaise: p.amountPaise })),
      upiUrl:
        upiId && balancePaise > 0
          ? `upi://pay?pa=${encodeURIComponent(upiId).replace("%40", "@")}&pn=${encodeURIComponent(hotel?.name ?? "")}&am=${(balancePaise / 100).toFixed(2)}&cu=INR`
          : null,
      invoices: invoices.map((i) => ({ number: i.number, totalPaise: i.totalPaise })),
    },
    requests: requests.map((r) => ({ _id: r._id, category: r.category, text: r.text, status: r.status, createdAt: r.createdAt })),
    orders: orders.map((o) => ({ _id: o._id, number: o.number, status: o.status, subtotalPaise: o.subtotalPaise, createdAt: o.createdAt })),
  };
}

export const getPage = handle(async (req, res) => {
  const { stay, settings } = await openStay(req);
  ok(res, await guestPage(stay, settings));
});

export const saveDetails = handle(async (req, res) => {
  const { stay, settings } = await openStay(req);
  const { body } = req;
  const guest: Partial<IGuest> = {};
  const phone = phoneNumber(body.phone);
  const email = emailAddress(body.email);
  if (phone) guest.phone = phone;
  if (email) guest.email = email;
  if (text(body.address)) guest.address = text(body.address, 300);
  if (text(body.city)) guest.city = text(body.city, 80);
  if (text(body.nationality)) guest.nationality = text(body.nationality, 60);
  const eta = text(body.eta, 20);
  // The status is in the filter, so nothing can be changed once the guest has checked in.
  const saved = await Stay.findOneAndUpdate({ org: stay.org, _id: stay._id, status: "booked" }, { $set: { guestDetailsAt: new Date(), ...(eta ? { eta } : {}) } }, { new: true }).lean();
  if (!saved) return fail(409, "You have already checked in. Please tell the front desk about any change.");
  if (Object.keys(guest).length) await Guest.updateOne({ org: stay.org, _id: stay.guest }, { $set: guest });
  ok(res, await guestPage(saved, settings));
});

export const askHotel = handle(async (req, res) => {
  const { stay, settings } = await openStay(req);
  const category = oneOf(req.body.category, REQUEST_CATEGORIES, "Request");
  const message = text(req.body.text, 300);
  await withLock(Stay, stay.org, stay._id, async (current) => {
    if (current.status !== "in_house") fail(409, "Requests open once you have checked in.");
    const open = await GuestRequest.countDocuments({ org: stay.org, stay: stay._id, source: "guest", status: { $in: ["open", "accepted"] } });
    if (open >= MAX_OPEN_REQUESTS) fail(409, "Your earlier requests are still being handled. Please call the front desk.");
    await createRequest(stay.org, { stay: stay._id, category, text: message, source: "guest" }, null);
  });
  ok(res, await guestPage(stay, settings), 201);
});

export const getMenu = handle(async (req, res) => {
  const { stay, settings } = await openStay(req);
  const [hotel, items] = await Promise.all([
    Org.findById(stay.org).select("name").lean(),
    settings.guestPage.ordering
      ? MenuItem.find({ org: stay.org, active: true, available: true }).sort({ category: 1, sort: 1, name: 1 }).select("name category description pricePaise diet available sort").lean()
      : [],
  ]);
  const categories = new Map<string, typeof items>();
  for (const item of items) categories.set(item.category, [...(categories.get(item.category) ?? []), item]);
  ok(res, { hotelName: hotel?.name ?? "", categories: [...categories].map(([name, list]) => ({ name, items: list })) });
});

export const orderFood = handle(async (req, res) => {
  const { stay, settings } = await openStay(req);
  if (!settings.guestPage.ordering) fail(409, "Ordering is closed. Please call the front desk.");
  if (stay.status !== "in_house") fail(409, "Ordering opens once you have checked in.");
  const key = text(req.body.clientKey, 60) || fail(400, "Refresh the page and try again.");
  // The stay is part of the key, so one guest can never reach another guest's order.
  await placeOrder(stay.org, { clientKey: `guest:${stay._id}:${key}`, stay: stay._id, type: "room_service", items: req.body.items, note: req.body.note, source: "guest" }, null);
  ok(res, await guestPage(stay, settings), 201);
});
