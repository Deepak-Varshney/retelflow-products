import type { TaxCode } from "../config/enums";
import Org from "../models/org.model";
import TaxRule from "../models/taxRule.model";
import { rupees, type Oid } from "../utils/hotel";
import { fail } from "../utils/http";

const roundHalfUp = (n: number) => Math.floor(n + 0.5);

/** CGST and SGST are half the rate each, rounded on their own. */
export function taxAt(rateBps: number, taxablePaise: number): { cgstPaise: number; sgstPaise: number } {
  const half = roundHalfUp((taxablePaise * rateBps) / 20_000);
  return { cgstPaise: half, sgstPaise: half };
}

export const withTax = (rateBps: number, taxablePaise: number) => {
  const { cgstPaise, sgstPaise } = taxAt(rateBps, taxablePaise);
  return taxablePaise + cgstPaise + sgstPaise;
};

const LABELS: Record<TaxCode, string> = { room: "rooms", food: "food", service: "other services", none: "tax-free items" };

/** Reads the hotel's tax rules once, so many nights can be priced without another query. */
export async function taxTable(org: Oid) {
  const [hotel, rules] = await Promise.all([Org.findById(org, "gstin").lean(), TaxRule.find({ org }).sort({ from: -1 }).lean()]);
  const registered = Boolean(hotel?.gstin);

  /** null when every rate is 0: no GSTIN, or the "none" code without a rule. */
  function ruleFor(code: TaxCode, date: string) {
    const rule = rules.find((r) => r.code === code && r.from <= date);
    if (registered && !rule && code !== "none") return fail(422, `Add the tax rate for ${LABELS[code]} in Settings first.`);
    return rule ?? null;
  }

  return {
    at(code: TaxCode, date: string, taxablePaise: number) {
      const rule = ruleFor(code, date);
      const slab = registered && rule ? rule.slabs.find((s) => s.uptoPaise === null || taxablePaise <= s.uptoPaise) : undefined;
      const rateBps = slab?.rateBps ?? 0;
      return { sac: rule?.sac ?? "", rateBps, ...taxAt(rateBps, taxablePaise) };
    },

    /** The price before tax that gives this price with tax. */
    fromGross(code: TaxCode, date: string, grossPaise: number): number {
      const rule = ruleFor(code, date);
      if (!registered || !rule) return grossPaise;
      let floor = -1;
      let below: number | null = null;
      for (const slab of rule.slabs) {
        const taxable = roundHalfUp((grossPaise * 10_000) / (10_000 + slab.rateBps));
        const inside = slab.uptoPaise === null || taxable <= slab.uptoPaise;
        if (inside && taxable > floor) return taxable;
        // Fits under this slab only at the lower rate, so the price falls in the gap between two slabs.
        if (inside && below !== null)
          fail(422, `No tax slab gives exactly ${rupees(grossPaise)}. Use up to ${rupees(below)} or from ${rupees(withTax(slab.rateBps, floor + 1))}.`);
        floor = slab.uptoPaise ?? floor;
        below = withTax(slab.rateBps, floor);
      }
      return fail(422, `No tax slab gives exactly ${rupees(grossPaise)}. Try another price.`);
    },
  };
}
export type TaxTable = Awaited<ReturnType<typeof taxTable>>;

export async function taxFor(org: Oid, code: TaxCode, date: string, taxablePaise: number): Promise<{ sac: string; rateBps: number; cgstPaise: number; sgstPaise: number }> {
  return (await taxTable(org)).at(code, date, taxablePaise);
}
