"use client";

import { useState } from "react";

/** A UUID that also works on a plain http address, where crypto.randomUUID is missing. */
export function newKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Inside a dialog form: one key for as long as the dialog is open, so a repeated save is counted once. */
export function RequestKey() {
  const [key] = useState(newKey);
  return <input type="hidden" name="requestKey" value={key} />;
}

/**
 * Enter goes to the next field marked `data-step` inside the element, Shift+Enter goes back.
 * `done` runs after the last one.
 */
export function moveOnEnter(event: React.KeyboardEvent<HTMLElement>, done?: () => void) {
  const target = event.target as HTMLElement;
  if (event.key !== "Enter" || event.ctrlKey || event.nativeEvent.isComposing || !target.matches("[data-step]")) return;
  event.preventDefault();
  if (event.repeat) return;
  const steps = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-step]:not(:disabled)"));
  const next = steps[steps.indexOf(target) + (event.shiftKey ? -1 : 1)];
  if (next) focusField(next);
  else if (!event.shiftKey) done?.();
}

export function focusField(element: HTMLElement | null | undefined) {
  if (!element) return;
  element.focus();
  if (element instanceof HTMLInputElement) element.select();
}
