import type { Types } from "mongoose";
import { nextNumber } from "../models/counter.model";

/** For messages people read, for example "₹1,250.00". */
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const sum = <T>(items: T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0);

/** Half the tax each, with an odd paisa on CGST. */
export function splitTax(taxPaise: number) {
  const sgst = Math.trunc(taxPaise / 2);
  return { cgst: taxPaise - sgst, sgst };
}

/** Shares an amount over weights. Always adds up, and no share is larger than its weight while the amount is not larger than all weights. */
export function spread(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!amount || total <= 0) return weights.map(() => 0);
  let seen = 0;
  let given = 0;
  return weights.map((weight) => {
    seen += weight;
    const upTo = Math.round((amount * seen) / total);
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

/** The part of `total` that belongs to `done` out of `of`. Used as a running figure, so parts add up to the total. */
export const portion = (total: number, done: number, of: number) => (done === of ? total : Math.round((total * done) / of));

/** A running document number such as "B-000123". */
export const documentNo = async (org: Types.ObjectId, key: string, prefix: string) => `${prefix}-${String(await nextNumber(org, key)).padStart(6, "0")}`;
