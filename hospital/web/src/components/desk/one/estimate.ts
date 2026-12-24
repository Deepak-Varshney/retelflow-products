import type { Charge, Service } from "@/lib/types";

type Line = { taxablePaise: number; taxRate: number; taxPaise: number };

export const chargeLine = (c: Charge): Line => ({ taxablePaise: c.totalPaise - c.taxPaise, taxRate: c.taxRate, taxPaise: c.taxPaise });

/** Tax is added only when the hospital has a GSTIN. */
export function serviceLine(service: Service, qty: number, taxed: boolean): Line {
  const taxablePaise = service.pricePaise * qty;
  const taxRate = taxed ? service.taxRate : 0;
  return { taxablePaise, taxRate, taxPaise: Math.round((taxablePaise * taxRate) / 100) };
}

/**
 * The same sum the server does for a counter bill (contract 6.11), so the amount to collect shows before saving.
 * The server's figure is the one that counts.
 */
export function estimate(lines: Line[], discountPaise: number) {
  const subtotalPaise = lines.reduce((sum, l) => sum + l.taxablePaise, 0);
  const discount = Math.min(discountPaise, subtotalPaise);
  let seen = 0;
  let given = 0;
  let taxPaise = 0;
  for (const line of lines) {
    seen += line.taxablePaise;
    const upTo = subtotalPaise ? Math.round((discount * seen) / subtotalPaise) : 0;
    const share = upTo - given;
    given = upTo;
    taxPaise += share ? Math.round(((line.taxablePaise - share) * line.taxRate) / 100) : line.taxPaise;
  }
  return { subtotalPaise, taxPaise, totalPaise: Math.round((subtotalPaise - discount + taxPaise) / 100) * 100 };
}
