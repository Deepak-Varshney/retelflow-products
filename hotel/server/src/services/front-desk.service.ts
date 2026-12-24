import type { IdType, PaymentMethod } from "../config/enums";
import Folio from "../models/folio.model";
import ForeignReport from "../models/foreignReport.model";
import type { GuestDoc } from "../models/guest.model";
import Reservation from "../models/reservation.model";
import Room from "../models/room.model";
import RoomNight from "../models/roomNight.model";
import Stay, { type IStay } from "../models/stay.model";
import { minutesOf, rupees, shortDay, sum, type Oid, type Row } from "../utils/hotel";
import { fail, phoneNumber } from "../utils/http";
import { withLock } from "../utils/lock";
import { minutesNow, today } from "../utils/time";
import { businessDate } from "./day.service";
import { folioTotals, folioViews, issueInvoice, postedNights, recordPayment, voidCharge } from "./folio.service";
import { closeForeignReports, emailAddress, findOrCreateGuest, openForeignReports, saveIdentity, type ForeignInput } from "./guest.service";
import { roomVacated } from "./housekeeping.service";
import { nightsOf } from "./night.service";
import { openOrders } from "./order.service";
import { hotelSettings } from "./settings.service";
import { feeCharge, leaveDate, postFee, postNights, roomFolio } from "./stay-bill.service";
import { moveLocked, undoable } from "./stay-change.service";
import { LIVE, refreshReservation, stayRows } from "./stay.service";

export type OccupantInput = {
  guest?: Oid;
  name: string;
  phone?: string;
  email?: string;
  nationality: string;
  gender?: "male" | "female" | "other" | "";
  address?: string;
  identity?: { type: IdType; number: string; expiry?: string; country?: string };
  foreign?: ForeignInput;
};
export type DepositInput = { clientKey: string; amountPaise: number; method: PaymentMethod; reference?: string; dueFrom?: string };
export type CheckInInput = { occupants: OccupantInput[]; room?: Oid; addEarlyFee: boolean; allowDirty?: boolean; deposit?: DepositInput };

/** Minutes after check-out time before a late fee is suggested. */
const LATE_AFTER = 60;

const needsReport = (person: OccupantInput) => (person.nationality || "Indian").toLowerCase() !== "indian" || person.foreign?.oci === true;

/** Saves one guest from the check-in form. What was typed now replaces what was on record; empty boxes change nothing. */
async function saveOccupant(org: Oid, person: OccupantInput) {
  const { identity: _identity, foreign: _foreign, guest: id, ...details } = person;
  if (!id) return findOrCreateGuest(org, details);
  const guest = await findOrCreateGuest(org, { _id: id });
  const typed = {
    name: details.name,
    phone: phoneNumber(details.phone),
    email: emailAddress(details.email),
    nationality: details.nationality,
    gender: details.gender,
    address: details.address,
  };
  guest.set(Object.fromEntries(Object.entries(typed).filter(([, value]) => value)));
  return guest.save();
}

export async function checkIn(org: Oid, id: Oid, input: CheckInInput, by: Oid): Promise<{ room: string }> {
  const [main] = input.occupants;
  if (!main) fail(422, "Add the main guest.");
  for (const person of input.occupants) {
    const f = person.foreign;
    if (needsReport(person) && (!f?.passportNumber || (!f.visaNumber && !f.oci) || !f.arrivedFrom)) fail(422, `Passport and visa details are needed for ${person.name}.`);
  }

  const result = await withLock(Stay, org, id, async (stay) => {
    if (stay.status === "in_house") fail(409, "This guest has already checked in.");
    if (stay.status !== "booked") fail(409, "This booking is closed, so it cannot be checked in.");
    const date = await businessDate(org);
    const latest = date > today() ? date : today();
    if (stay.checkIn > latest) fail(409, `This booking starts on ${shortDay(stay.checkIn)}. Change the dates first.`);
    if (stay.checkOut <= date) fail(409, `This booking ended on ${shortDay(stay.checkOut)}. Change the dates first.`);

    const guests: GuestDoc[] = [];
    for (const person of input.occupants) guests.push(await saveOccupant(org, person));
    if (!main.identity && !needsReport(main) && !guests[0].identity) fail(422, "Add an ID for the main guest.");
    await Promise.all(input.occupants.map((person, i) => person.identity && saveIdentity(org, guests[i]._id, person.identity, by)));

    const [room, settings, reservation] = await Promise.all([
      Room.findOne({ _id: input.room ?? stay.room, org }).lean(),
      hotelSettings(org),
      Reservation.findOne({ _id: stay.reservation, org }, "company").lean(),
    ]);
    if (!room) return fail(404, "This room was not found.");
    const ready = room.hk === "inspected" || (room.hk === "clean" && !settings.requireInspection);
    if (!ready && !input.allowDirty && !room.currentStay) fail(409, `Room ${room.number} is not ready. Ask housekeeping or choose another room.`);
    if (room.currentStay) fail(409, `Room ${room.number} is still occupied.`);
    // Only once the new room can be used, so a refused check-in leaves the booking as it was.
    if (!room._id.equals(stay.room)) await moveLocked(stay, room._id, false);

    await undoable(async (undo) => {
      const taken = await Room.updateOne({ _id: room._id, org, currentStay: null }, { currentStay: id });
      if (!taken.matchedCount) fail(409, `Room ${room.number} is still occupied.`);
      undo(() => Room.updateOne({ _id: room._id, org, currentStay: id }, { currentStay: null }));

      if (input.addEarlyFee && settings.earlyCheckInPaise > 0) {
        const fee = await postFee(stay, "early", settings.earlyCheckInPaise, by);
        undo(() => voidCharge(org, fee._id, "Check-in was not completed", by));
      }
      if (input.deposit) {
        const { deposit } = input;
        await recordPayment(org, await roomFolio(stay), { ...deposit, kind: "deposit", dueFrom: deposit.dueFrom || reservation?.company }, by);
      }
      const unique = guests.filter((g, i) => guests.findIndex((other) => other._id.equals(g._id)) === i);
      stay.set({ status: "in_house", checkedInAt: new Date(), checkedInBy: by, guest: guests[0]._id, occupants: unique.map((g) => g._id) });
      const foreign = input.occupants.flatMap((person, i) => (needsReport(person) && person.foreign ? [{ guest: guests[i]._id, details: person.foreign }] : []));
      if (foreign.length) undo(() => ForeignReport.deleteMany({ org, stay: id, arrivalFiledAt: null }));
      await openForeignReports(org, stay, foreign);
      await stay.save();
    });
    // The guest came after the audit of the first night. If this fails, the next audit or check-out posts them.
    await postNights(stay, nightsOf(stay.checkIn, date), by).catch((err) => console.error("[check-in] nights not posted yet:", err));
    return { room: room.number, reservation: stay.reservation };
  });
  await refreshReservation(org, result.reservation);
  return { room: result.room };
}

export const postDueNights = (org: Oid, id: Oid, by: Oid) =>
  withLock(Stay, org, id, async (stay) => {
    if (stay.status !== "in_house") fail(409, "Nights can be posted only while the guest is in the house.");
    return postNights(stay, nightsOf(stay.checkIn, await leaveDate(stay)), by);
  });

const otherLiveRooms = (org: Oid, stay: Pick<Row<IStay>, "_id" | "reservation">) => Stay.exists({ org, reservation: stay.reservation, _id: { $ne: stay._id }, status: { $in: ["holding", ...LIVE] } });

export async function checkOutPreview(org: Oid, id: Oid) {
  const stay = await Stay.findOne({ _id: id, org, status: { $ne: "holding" } }).lean();
  if (!stay) return fail(404, "This stay was not found.");
  if (stay.status !== "in_house") fail(409, "This guest is not in the house.");
  const [settings, leave, posted, [row], folios, masters, orders, others, lateFee] = await Promise.all([
    hotelSettings(org),
    leaveDate(stay),
    postedNights(org, [id]),
    stayRows(org, { _id: id }),
    folioViews(org, { stay: id }),
    folioViews(org, { reservation: stay.reservation, type: "master" }),
    openOrders(org, { stay: id }),
    otherLiveRooms(org, stay),
    feeCharge(org, id, ["late"]),
  ]);
  const done = new Set(posted.get(String(id)) ?? []);
  const unposted = stay.nightPrices.filter((n) => n.date < leave && !done.has(n.date));
  const nights = sum(unposted, (n) => n.totalPaise);
  const due = (bills: typeof folios, extra: number) => {
    // The nights go on the first bill, which is then rounded again as a whole.
    return sum(bills, (bill) => {
      if (bill !== bills[0] || !extra) return bill.balancePaise;
      const exact = bill.totals.totalPaise - bill.totals.roundOffPaise + extra;
      return (settings.roundToRupee ? Math.round(exact / 100) * 100 : exact) - bill.paidPaise;
    });
  };
  const late = today() > stay.checkOut || (today() === stay.checkOut && minutesNow() > minutesOf(settings.checkOutTime) + LATE_AFTER);
  return {
    stay: row,
    folios,
    unpostedNights: unposted,
    lateCheckOut: { applies: late && settings.lateCheckOutPaise > 0 && !lateFee, feePaise: settings.lateCheckOutPaise },
    openOrders: orders.map((o) => ({ _id: o._id, number: o.number })),
    duePaise: due(folios, masters.length ? 0 : nights),
    masterDuePaise: due(masters, masters.length ? nights : 0),
    isLastOfGroup: masters.length > 0 && !others,
  };
}

/** Works after the status is saved, and again if the server stopped before it was finished. */
export async function finishCheckOut(stay: Row<IStay>, next: { guest: Oid; text: string }[] = []) {
  const { org, _id: id } = stay;
  await RoomNight.deleteMany({ org, holder: id, date: { $gte: stay.checkOut } });
  await closeForeignReports(org, id, stay.checkedOutAt ?? new Date(), next);
  const { modifiedCount } = await Room.updateOne({ _id: stay.room, org, currentStay: id }, { currentStay: null });
  if (modifiedCount) await roomVacated(org, stay.room);
  await refreshReservation(org, stay.reservation);
}

/** Safe to call again: nights, the late fee and invoices are never made twice. */
export const checkOut = (org: Oid, id: Oid, input: { addLateFee: boolean; next: { guest: Oid; text: string }[] }, by: Oid) =>
  withLock(Stay, org, id, async (stay) => {
    if (stay.status === "checked_out") return finishCheckOut(stay.toObject<Row<IStay>>(), input.next);
    if (stay.status !== "in_house") fail(409, "This guest is not in the house.");
    const [order] = await openOrders(org, { stay: id });
    if (order) fail(409, `Order ${order.number} is still open.`);
    const settings = await hotelSettings(org);
    const leave = await leaveDate(stay);
    await postNights(stay, nightsOf(stay.checkIn, leave), by);
    if (input.addLateFee && settings.lateCheckOutPaise > 0) await postFee(stay, "late", settings.lateCheckOutPaise, by);

    // The booking lock stops the last two rooms of a group from each seeing the other as still here.
    await withLock(Reservation, org, stay.reservation, async () => {
      const [bills, last] = await Promise.all([
        Folio.find({ org, $or: [{ stay: id }, { reservation: stay.reservation, type: "master" }] }, "type label").sort({ _id: 1 }).lean(),
        otherLiveRooms(org, stay).then((others) => !others),
      ]);
      const settle = bills.filter((b) => b.type !== "master" || last);
      const totals = await folioTotals(org, settle.map((b) => b._id));
      for (const bill of settle) {
        const balance = totals.get(String(bill._id))?.balancePaise ?? 0;
        if (balance > 0 && bill.type === "master") fail(409, `This is the last room of the group. ${rupees(balance)} is due on the group bill.`);
        if (balance > 0) fail(409, `${rupees(balance)} is still due on the ${bill.type === "stay" ? "room bill" : `bill "${bill.label}"`}.`);
        if (balance < 0) fail(409, `Return ${rupees(-balance)} to the guest before check-out.`);
      }
      for (const bill of settle) await issueInvoice(org, bill._id, by);
      const nightPrices = stay.toObject<Row<IStay>>().nightPrices.filter((n) => n.date < leave);
      stay.set({ status: "checked_out", checkedOutAt: new Date(), checkedOutBy: by, checkOut: leave, nightPrices });
      await stay.save();
    });
    await finishCheckOut(stay.toObject<Row<IStay>>(), input.next);
  });
