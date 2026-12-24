import type { Types } from "mongoose";
import { ID_TYPES, VISIT_PURPOSES, type IdType, type VisitPurpose } from "../config/enums";
import { can, type AuthUser } from "../middleware/auth";
import ForeignReport, { type IForeignReport } from "../models/foreignReport.model";
import Guest, { type GuestDoc, type IGuestIdentity } from "../models/guest.model";
import Stay, { type StayDoc } from "../models/stay.model";
import { calendarDay, fail, oneOf, phoneNumber, text } from "../utils/http";
import { decrypt, encrypt } from "../utils/secret";
import { addDays, today } from "../utils/time";
import { FRONT_DESK, isDuplicate, notifyStaff, stayInfo, uniqueIds } from "./lookup.service";
import { hotelSettings } from "./settings.service";

type Oid = Types.ObjectId;
type WithId<T> = T & { _id: Oid };
export type GuestInput = { name: string; phone?: string; email?: string; nationality?: string; gender?: string; address?: string };
/** The `foreign` object sent at check-in. */
export type ForeignInput = {
  passportNumber: string;
  visaNumber: string;
  visaType: string;
  oci: boolean;
  arrivedFrom: string;
  purpose: VisitPurpose;
  previousStay: string;
  contactPhone?: string;
  contactEmail?: string;
  remarks?: string;
};

const DAY_MS = 86_400_000;
export const GENDERS = ["male", "female", "other", ""] as const;
export const notFound = "This guest was not found.";

/** An email address, or empty. */
export function emailAddress(value: unknown): string {
  const email = text(value, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(422, "Enter a valid email address.");
  return email;
}

/**
 * Links to the saved guest when phone and name match, else creates one. Details given now fill the gaps on the saved record.
 * With `newId`, the same form sent twice at once makes one guest.
 */
export async function findOrCreateGuest(org: Oid, input: { _id: Oid } | GuestInput, newId?: Oid): Promise<GuestDoc> {
  if ("_id" in input) return (await Guest.findOne({ org, _id: input._id })) ?? fail(404, notFound);
  const name = text(input.name, 120).replace(/\s+/g, " ") || fail(422, "Enter the guest's name.");
  const phone = phoneNumber(input.phone);
  const details = {
    email: emailAddress(input.email),
    nationality: text(input.nationality, 60),
    gender: oneOf(text(input.gender, 10), GENDERS, "Gender"),
    address: text(input.address, 300),
  };
  const known = phone ? (await Guest.find({ org, phone }).sort({ _id: 1 }).limit(50)).find((g) => g.name.toLowerCase() === name.toLowerCase()) : null;
  if (!known) {
    try {
      return await Guest.create({ ...(newId && { _id: newId }), org, name, phone, ...details, nationality: details.nationality || "Indian" });
    } catch (err) {
      const twin = newId && isDuplicate(err) ? await Guest.findOne({ org, _id: newId }) : null;
      if (twin) return twin;
      throw err;
    }
  }
  if (details.email && !known.email) known.email = details.email;
  if (details.gender && !known.gender) known.gender = details.gender;
  if (details.address && !known.address) known.address = details.address;
  if (details.nationality) known.nationality = details.nationality;
  return known.save();
}

/** In the order of the ids given. Contact details and ID are left out for people whose role does not include them. */
export async function guestViews(org: Oid, ids: Oid[], user: AuthUser) {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return [];
  const [guests, history] = await Promise.all([
    Guest.find({ org, _id: { $in: wanted } }).lean(),
    Stay.aggregate<{ _id: Oid; stays: number; nights: number; lastStay: string }>([
      { $match: { org, guest: { $in: wanted }, status: { $in: ["in_house", "checked_out"] } } },
      {
        $group: {
          _id: "$guest",
          stays: { $sum: 1 },
          nights: { $sum: { $divide: [{ $subtract: [{ $toDate: "$checkOut" }, { $toDate: "$checkIn" }] }, DAY_MS] } },
          lastStay: { $max: "$checkIn" },
        },
      },
    ]),
  ]);
  const byId = new Map(guests.map((g) => [String(g._id), g]));
  const seen = new Map(history.map((h) => [String(h._id), h]));
  const contact = can(user, "guests", "read");
  const identity = can(user, "identity", "read");
  return wanted.flatMap((id) => {
    const g = byId.get(String(id));
    if (!g) return [];
    const past = seen.get(String(id));
    return [
      {
        _id: g._id,
        name: g.name,
        phone: contact ? g.phone : "",
        tags: g.tags,
        email: contact ? g.email : "",
        nationality: g.nationality,
        gender: g.gender,
        address: contact ? g.address : "",
        city: g.city,
        stateName: g.stateName,
        company: g.company,
        gstin: g.gstin,
        preferences: g.preferences,
        notes: g.notes,
        identity: identity && g.identity ? { type: g.identity.type, last4: g.identity.last4, verifiedAt: g.identity.verifiedAt ?? null } : null,
        stays: past?.stays ?? 0,
        nights: past?.nights ?? 0,
        lastStay: past?.lastStay ?? null,
        createdAt: g.createdAt,
      },
    ];
  });
}

// ── ID records ──────────────────────────────────────────

const AADHAAR = /^\d{12}$/;

async function writeIdentity(org: Oid, guest: Oid, input: { type: IdType; number: string; expiry?: string; country?: string }, by: Oid | null) {
  const type = oneOf(input.type, ID_TYPES, "ID type");
  const number = text(input.number, 40).toUpperCase().replace(/[\s-]/g, "");
  if (type === "aadhaar" ? !AADHAAR.test(number) : !/^[A-Z0-9/]{4,30}$/.test(number)) fail(422, type === "aadhaar" ? "Enter the 12 digit Aadhaar number." : "Enter the ID number as printed.");
  const identity: IGuestIdentity = {
    type,
    last4: number.slice(-4),
    // An Aadhaar number must not be kept in full.
    enc: type === "aadhaar" ? "" : encrypt(number),
    expiry: input.expiry ? calendarDay(input.expiry, "Expiry date") : null,
    country: text(input.country, 60),
    verifiedAt: new Date(),
    verifiedBy: by,
  };
  const saved = await Guest.updateOne({ org, _id: guest }, { $set: { identity } });
  if (!saved.matchedCount) fail(404, notFound);
}

export const saveIdentity = (org: Oid, guest: Oid, input: { type: IdType; number: string; expiry?: string; country?: string }, by: Oid): Promise<void> => writeIdentity(org, guest, input, by);

const stayedIn = (ids: Oid[]) => ({ $or: [{ guest: { $in: ids } }, { occupants: { $in: ids } }] });

/** The first day this guest's ID may be erased, or null when there is nothing to wait for. */
export async function keepIdentityUntil(org: Oid, guest: Oid): Promise<string | null> {
  const [settings, last] = await Promise.all([
    hotelSettings(org),
    Stay.findOne({ org, ...stayedIn([guest]), status: { $in: ["in_house", "checked_out"] } }).sort({ checkOut: -1 }).select("checkOut").lean(),
  ]);
  if (!last) return null;
  const until = addDays(last.checkOut, settings.idRetentionDays);
  return until > today() ? until : null;
}

export async function eraseIdentity(org: Oid, guests: Oid[]): Promise<void> {
  await Promise.all([
    Guest.updateMany({ org, _id: { $in: guests } }, { $set: { identity: null } }),
    ForeignReport.updateMany({ org, guest: { $in: guests } }, { $set: { visaNumberEnc: "" } }),
  ]);
}

/** Erases IDs once the last check-out is older than the retention time. Guests with a stay ahead or in the house keep theirs. */
export async function eraseOldIds(org: Oid): Promise<number> {
  const { idRetentionDays } = await hotelSettings(org);
  const cutoff = addDays(today(), -idRetentionDays);
  const holders = await Guest.find({ org, identity: { $ne: null }, createdAt: { $lt: new Date(Date.now() - idRetentionDays * DAY_MS) } }).select("_id").lean();
  if (!holders.length) return 0;
  const ids = holders.map((h) => h._id);
  const stays = await Stay.find({ org, ...stayedIn(ids), status: { $in: ["booked", "in_house", "checked_out"] } }).select("guest occupants status checkOut").lean();
  const keep = new Set<string>();
  const stayed = new Set<string>();
  for (const stay of stays) {
    const recent = stay.status !== "checked_out" || stay.checkOut >= cutoff;
    for (const person of [stay.guest, ...stay.occupants]) (recent ? keep : stayed).add(String(person));
  }
  const old = ids.filter((id) => stayed.has(String(id)) && !keep.has(String(id)));
  if (old.length) await eraseIdentity(org, old);
  return old.length;
}

// ── Foreigner reports ───────────────────────────────────

/** One report per foreign guest of a stay. Running it again adds nothing. */
export async function openForeignReports(org: Oid, stay: StayDoc, entries: { guest: Oid; details: ForeignInput }[]): Promise<void> {
  if (!entries.length) return;
  const guests = await Guest.find({ org, _id: { $in: uniqueIds(entries.map((e) => e.guest)) } }).select("name nationality identity").lean();
  const byId = new Map(guests.map((g) => [String(g._id), g]));
  const arrivedAt = stay.checkedInAt ?? new Date();
  const rows = entries.map(({ guest, details }) => {
    const person = byId.get(String(guest)) ?? fail(404, notFound);
    const passport = text(details.passportNumber, 40).toUpperCase().replace(/[\s-]/g, "");
    const visa = text(details.visaNumber, 40).toUpperCase();
    if (!passport || (!visa && !details.oci)) fail(422, `Passport and visa details are needed for ${person.name}.`);
    return {
      person,
      passport,
      insert: {
        visaNumberEnc: visa ? encrypt(visa) : "",
        visaType: text(details.visaType, 60),
        oci: details.oci === true,
        arrivedFrom: text(details.arrivedFrom, 120),
        arrivedAt,
        purpose: oneOf(details.purpose, VISIT_PURPOSES, "Purpose of visit"),
        previousStay: text(details.previousStay, 200),
        contactPhone: text(details.contactPhone, 24),
        contactEmail: text(details.contactEmail, 120),
        remarks: text(details.remarks, 500),
        arrivalDueAt: new Date(arrivedAt.getTime() + DAY_MS),
      },
    };
  });
  // The passport number lives only in the guest's ID record.
  await Promise.all(
    rows
      .filter(({ person, passport }) => person.identity?.type !== "passport" || person.identity.last4 !== passport.slice(-4))
      .map(({ person, passport }) => writeIdentity(org, person._id, { type: "passport", number: passport, country: person.nationality }, stay.checkedInBy ?? null)),
  );
  await ForeignReport.bulkWrite(rows.map(({ person, insert }) => ({ updateOne: { filter: { org, stay: stay._id, guest: person._id }, update: { $setOnInsert: insert }, upsert: true } })));
}

export async function closeForeignReports(org: Oid, stay: Oid, departedAt: Date, next: { guest: Oid; text: string }[]): Promise<void> {
  const due = { departedAt, departureDueAt: new Date(departedAt.getTime() + DAY_MS) };
  if (next.length)
    await ForeignReport.bulkWrite(
      next.map((n) => ({ updateOne: { filter: { org, stay, guest: n.guest, departureFiledAt: null }, update: { $set: { nextDestination: text(n.text, 200) } } } })),
    );
  await ForeignReport.updateMany({ org, stay, departedAt: null }, { $set: due });
}

export async function foreignViews(org: Oid, reports: WithId<IForeignReport>[]) {
  const [guests, stays] = await Promise.all([
    Guest.find({ org, _id: { $in: uniqueIds(reports.map((r) => r.guest)) } }).select("name phone tags nationality identity").lean(),
    stayInfo(org, reports.map((r) => r.stay)),
  ]);
  const byId = new Map(guests.map((g) => [String(g._id), g]));
  const now = new Date();
  return reports.map((r) => {
    const g = byId.get(String(r.guest));
    return {
      _id: r._id,
      stay: r.stay,
      guest: { _id: r.guest, name: g?.name ?? "", phone: g?.phone ?? "", tags: g?.tags ?? [], nationality: g?.nationality ?? "" },
      roomNumber: stays.get(String(r.stay))?.roomNumber ?? "",
      passportLast4: g?.identity?.type === "passport" ? g.identity.last4 : "",
      visaNumber: decrypt(r.visaNumberEnc),
      visaType: r.visaType,
      oci: r.oci,
      arrivedFrom: r.arrivedFrom,
      arrivedAt: r.arrivedAt,
      purpose: r.purpose,
      previousStay: r.previousStay,
      contactPhone: r.contactPhone,
      contactEmail: r.contactEmail,
      remarks: r.remarks,
      arrivalDueAt: r.arrivalDueAt,
      arrivalFiledAt: r.arrivalFiledAt ?? null,
      arrivalReference: r.arrivalReference,
      departedAt: r.departedAt ?? null,
      nextDestination: r.nextDestination,
      departureDueAt: r.departureDueAt ?? null,
      departureFiledAt: r.departureFiledAt ?? null,
      overdue: (!r.arrivalFiledAt && r.arrivalDueAt < now) || Boolean(r.departureDueAt && !r.departureFiledAt && r.departureDueAt < now),
    };
  });
}

/** Reports still to be filed. */
export const pendingReports = (org: Oid) => ({ org, $or: [{ arrivalFiledAt: null }, { departedAt: { $ne: null }, departureFiledAt: null }] });

/** Called by the 5-minute timer. Marks a report as reminded before telling anyone, so nobody is told twice. */
export async function remindForeignReports(org: Oid): Promise<void> {
  const soon = new Date(Date.now() + 4 * 3_600_000);
  const halves = [
    { filter: { arrivalFiledAt: null, arrivalRemindedAt: null, arrivalDueAt: { $lte: soon } }, mark: { arrivalRemindedAt: new Date() }, word: "arrival" },
    { filter: { departureFiledAt: null, departureRemindedAt: null, departureDueAt: { $ne: null, $lte: soon } }, mark: { departureRemindedAt: new Date() }, word: "departure" },
  ];
  for (const { filter, mark, word } of halves) {
    const due = await ForeignReport.find({ org, ...filter }).select("_id").limit(100).lean();
    let count = 0;
    for (const { _id } of due) count += (await ForeignReport.updateOne({ org, _id, ...filter }, { $set: mark })).modifiedCount;
    if (count)
      await notifyStaff(org, FRONT_DESK, {
        title: count === 1 ? `A foreign guest's ${word} report is due soon` : `${count} foreign guest ${word} reports are due soon`,
        body: "File it on the government portal, then mark it as filed.",
        href: "/foreign-guests",
      });
  }
}
