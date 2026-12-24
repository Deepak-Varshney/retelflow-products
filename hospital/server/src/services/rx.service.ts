import type { Types } from "mongoose";
import { MEDICINE_FORMS, ROUTES } from "../config/lists";
import type { IAllergyAck, IRxItem } from "../models/clinicalParts";
import Medicine from "../models/medicine.model";
import type { IPatient } from "../models/patient.model";
import { fail, objectId, oneOf, text } from "../utils/http";
import { asList, asObject, whole } from "../utils/input";

/** Medicine lines of a prescription, template or discharge summary. Nothing is filled in for the doctor. */
export async function readRxItems(org: Types.ObjectId, value: unknown): Promise<IRxItem[]> {
  const items = asList(value, 40, "Medicines")
    .map(asObject)
    .map(
      (row): IRxItem => ({
        medicine: row.medicine ? objectId(row.medicine, "Medicine") : null,
        name: text(row.name, 150),
        strength: text(row.strength, 60),
        form: row.form ? oneOf(row.form, MEDICINE_FORMS, "Form") : "other",
        dose: text(row.dose, 80),
        route: row.route ? oneOf(row.route, ROUTES, "Route") : "other",
        frequency: text(row.frequency, 80),
        timing: text(row.timing, 80),
        durationDays: text(row.durationDays) === "" ? null : whole(row.durationDays, "Days", 1, 365),
        instructions: text(row.instructions, 300),
      }),
    );
  await assertMedicines(org, items);
  return items;
}

export async function assertMedicines(org: Types.ObjectId, items: { medicine: Types.ObjectId | null }[]) {
  const ids = [...new Set(items.flatMap((item) => (item.medicine ? [String(item.medicine)] : [])))];
  if (ids.length && (await Medicine.countDocuments({ org, _id: { $in: ids } })) !== ids.length) fail(400, "A medicine was not found. Pick it again.");
}

export function assertCompleteItems(items: IRxItem[]) {
  for (const item of items) if (!item.name || !item.dose || !item.frequency) fail(400, `Fill the name, dose and frequency of ${item.name || "every medicine"}.`);
}

const words = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
const holds = (all: string, phrase: string) => phrase.length > 2 && ` ${all} `.includes(` ${phrase} `);

type Checkable = { medicine: Types.ObjectId | null; name: string };

/**
 * Compares recorded allergies with the medicine's name, generic parts and allergy groups, as whole words.
 * It is a text match only: an empty result does not mean a medicine is safe.
 */
export async function allergyWarnings(org: Types.ObjectId, patient: Pick<IPatient, "allergyStatus" | "allergies">, items: Checkable[]) {
  if (patient.allergyStatus !== "listed" || !patient.allergies.length || !items.length) return [];
  const ids = items.flatMap((item) => (item.medicine ? [item.medicine] : []));
  const known = ids.length ? await Medicine.find({ org, _id: { $in: ids } }).select("name generic allergyGroups").lean() : [];
  const byId = new Map(known.map((row) => [String(row._id), row]));
  return items.flatMap((item) => {
    const medicine = item.medicine ? byId.get(String(item.medicine)) : undefined;
    const generic = medicine?.generic ?? "";
    const names = [item.name, medicine?.name ?? "", generic, ...generic.split(/[+/,&]/), ...(medicine?.allergyGroups ?? [])].map(words).filter(Boolean);
    return patient.allergies
      .filter(({ substance }) => {
        const allergy = words(substance);
        return names.some((name) => name === allergy || holds(name, allergy) || holds(allergy, name));
      })
      .map(({ substance, reaction, severity }) => ({ item: item.name || medicine?.name || "", substance, reaction, severity }));
  });
}

/** Stops until allergies were asked and every warning has a reason. Returns the reason to store, if one was needed. */
export async function clearAllergies(org: Types.ObjectId, patient: Pick<IPatient, "allergyStatus" | "allergies">, items: Checkable[], ack: unknown): Promise<IAllergyAck | undefined> {
  if (!items.length) return undefined;
  if (patient.allergyStatus === "not_asked") fail(422, "Ask about allergies before signing.");
  if (!(await allergyWarnings(org, patient, items)).length) return undefined;
  const reason = text(asObject(ack).reason, 300);
  if (!reason) fail(422, "This prescription has an allergy warning. Review it before signing.");
  return { reason, at: new Date() };
}
