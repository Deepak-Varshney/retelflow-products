import type { Types } from "mongoose";
import TaxRule, { type ITaxRule } from "../models/taxRule.model";

const FROM = "2025-09-22";

/** Starting GST rates. They are data: the hotel changes them in Settings, after checking with its accountant. */
const RULES: Pick<ITaxRule, "code" | "name" | "sac" | "slabs">[] = [
  { code: "room", name: "Room stay", sac: "9963", slabs: [{ uptoPaise: 7_500_00, rateBps: 500 }, { uptoPaise: null, rateBps: 1800 }] },
  { code: "food", name: "Food and drinks", sac: "9963", slabs: [{ uptoPaise: null, rateBps: 500 }] },
  { code: "service", name: "Other services", sac: "9997", slabs: [{ uptoPaise: null, rateBps: 1800 }] },
  { code: "none", name: "No tax", sac: "", slabs: [{ uptoPaise: null, rateBps: 0 }] },
];

/** Adds the rates a hotel does not have yet. */
export async function addTaxRules(org: Types.ObjectId) {
  const have = new Set(await TaxRule.distinct("code", { org }));
  await TaxRule.insertMany(RULES.filter((r) => !have.has(r.code)).map((r) => ({ ...r, org, from: FROM })));
}
