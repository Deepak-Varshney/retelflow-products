import type { Batch, Medicine, PatientBand, PrescriptionToDispense, Sale } from "@/lib/types";
import { allocate, linePaise, readCount } from "./stock-math";

export type SaleLineDraft = {
  key: string;
  medicine: Medicine;
  /** Undefined while loading, null when this login may not see batches. */
  batches: Batch[] | null | undefined;
  /** Empty means first expiry first. */
  batch: string;
  units: string;
  /** Rupees as typed. */
  discount: string;
  /** What was prescribed, in the doctor's words. */
  note: string;
};

export type SaleKind = "walk_in" | "patient" | "inpatient";

export type SaleCustomer = {
  kind: SaleKind;
  patient: PatientBand | null;
  admission: { _id: string; ipdNo: string; place: string } | null;
  consultation: string;
  name: string;
  phone: string;
  prescriberName: string;
  prescriberAddress: string;
};

export type Prescribed = { key: string; name: string; detail: string; medicine: Medicine | null; batches: Batch[] | null };

export type SalePrefill = { customer: SaleCustomer; source: string; items: Prescribed[]; dispensed: boolean };

export type SaleRights = { payment: boolean; refund: boolean };

export type FinishedSale = { sale: Sale; changePaise: number; expectedPaise: number; askedPaise: number };

export type WaitingPrescription = Pick<PrescriptionToDispense, "consultation" | "rxNo" | "signedAt" | "dispensed"> & { patient: string; doctor: string; items: number };

export const EMPTY_CUSTOMER: SaleCustomer = { kind: "walk_in", patient: null, admission: null, consultation: "", name: "", phone: "", prescriberName: "", prescriberAddress: "" };

/** Rupees typed by a person, or null when it is not an amount. Empty is zero. */
export const readRupees = (text: string) => {
  const clean = text.replace(/[₹,\s]/g, "");
  return !clean ? 0 : /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

export type LineCheck = { units: number | null; parts: { batch: Batch; units: number }[]; grossPaise: number; discountPaise: number; totalPaise: number; problem: string; included: boolean };

/** Works out what will be handed over for one line, and what is wrong with it. */
export function checkLine(line: SaleLineDraft, today: string): LineCheck {
  const base = { parts: [], grossPaise: 0, discountPaise: 0, totalPaise: 0 };
  if (!line.units.trim()) return { ...base, units: null, problem: "", included: false };
  const units = readCount(line.units);
  if (!units) return { ...base, units, problem: "Enter a whole number", included: true };
  if (line.batches === undefined) return { ...base, units, problem: "Loading batches", included: true };
  if (line.batches === null) return { ...base, units, problem: "", included: true };
  const { parts, short } = allocate(line.batches, units, today, line.batch);
  const grossPaise = parts.reduce((sum, p) => sum + linePaise(p.batch, p.units), 0);
  const discountPaise = readRupees(line.discount);
  const problem = short > 0 ? `Only ${units - short} left${line.batch ? " in this batch" : ""}` : discountPaise === null ? "Discount is not an amount" : discountPaise > grossPaise ? "Discount is more than the price" : "";
  return { units, parts, grossPaise, discountPaise: discountPaise ?? 0, totalPaise: grossPaise - (discountPaise ?? 0), problem, included: true };
}
