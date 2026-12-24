import type { Types } from "mongoose";
import Counter from "../models/counter.model";
import { financialYear } from "../utils/time";
import { activeYear } from "./institution.service";

/** Reserves one or more numbers in a row, e.g. RCP/2026-27/00001. The count restarts with each academic year. */
export async function documentNumbers(org: Types.ObjectId, key: string, prefix: string, digits: number, count = 1): Promise<string[]> {
  const year = (await activeYear(org))?.name ?? financialYear();
  const reserve = () => Counter.findOneAndUpdate({ org, key: `${key}:${year}` }, { $inc: { value: count } }, { new: true, upsert: true });
  // Two first calls at once can both try to insert; the loser retries as an update.
  const { value } = (await reserve().catch((err) => (err?.code === 11000 ? reserve() : Promise.reject(err))))!;
  return Array.from({ length: count }, (_, i) => `${prefix}/${year}/${String(value - count + 1 + i).padStart(digits, "0")}`);
}

export const documentNumber = async (...args: [Types.ObjectId, string, string, number]) => (await documentNumbers(...args))[0];
