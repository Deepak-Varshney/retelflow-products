import type { PaymentInput } from "@/actions/desk-collect";

// A payment stays here from the moment it is sent until the server gives a clear answer.
// After a lost reply or a reload, the same payment with the same key is sent again.
const name = (student: string) => `payment:${student}`;
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

export function subscribePending(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function readPending(student: string): string | null {
  const held = memory.get(name(student));
  if (held) return held;
  try {
    return sessionStorage.getItem(name(student));
  } catch {
    return null;
  }
}

export function writePending(student: string, payment: PaymentInput | null) {
  if (payment) memory.set(name(student), JSON.stringify(payment));
  else memory.delete(name(student));
  try {
    if (payment) sessionStorage.setItem(name(student), JSON.stringify(payment));
    else sessionStorage.removeItem(name(student));
  } catch {
    // Storage is blocked. The copy in memory still covers this visit.
  }
  listeners.forEach((listener) => listener());
}
