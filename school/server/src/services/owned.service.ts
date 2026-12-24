import type { Model, Types } from "mongoose";
import AcademicYear from "../models/academicYear.model";
import { fail, objectId, text } from "../utils/http";
import { activeYear } from "./institution.service";
import { uniq } from "./refs.service";

type Id = Types.ObjectId;

/** Reads a list of ids and checks that every one belongs to the organisation. */
export async function ownedIds(model: Model<any>, org: Id, value: unknown, label: string, { max = 200, min = 1 } = {}): Promise<Id[]> {
  if (!Array.isArray(value)) return min ? fail(400, `Choose at least one ${label}`) : [];
  if (value.length > max) fail(400, `Choose at most ${max} at a time`);
  const ids = uniq(value.map((v) => objectId(v, label[0].toUpperCase() + label.slice(1))));
  if (ids.length < min) fail(400, `Choose at least one ${label}`);
  if (ids.length && (await model.countDocuments({ org, _id: { $in: ids } })) !== ids.length) fail(404, "Not found.");
  return ids;
}

export async function ownedId(model: Model<any>, org: Id, value: unknown, label: string): Promise<Id> {
  const id = objectId(value, label);
  if (!(await model.exists({ _id: id, org }))) fail(404, "Not found.");
  return id;
}

/** The year asked for, or the active one. */
export async function chosenYear(org: Id, value: unknown) {
  const year = value ? await AcademicYear.findOne({ _id: objectId(value, "Academic year"), org }).lean() : await activeYear(org);
  return year ?? (value ? fail(404, "Not found.") : fail(400, "Set an active academic year first."));
}

/** Key the browser makes once per form, so a repeated request is recognised. */
export function requestKey(value: unknown): string {
  const key = text(value, 100);
  if (key.length < 8 || key.startsWith("claim:")) fail(400, "Reload the page and try again.");
  return key;
}
