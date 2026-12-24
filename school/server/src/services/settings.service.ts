import { fail } from "../utils/http";

/** Product settings with their defaults. Unknown keys sent by a client are ignored. */
export const DEFAULT_SETTINGS: Record<string, unknown> = {};

/** Checks a settings change and returns the merged result to store. Throws with a readable message when invalid. */
export function mergeSettings(current: Record<string, unknown>, changes: unknown): Record<string, unknown> {
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) fail(400, "Settings are not valid");
  const known = Object.entries(changes).filter(([key]) => key in DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...current, ...Object.fromEntries(known) };
}
