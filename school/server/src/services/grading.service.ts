import type { IGradingScale } from "../models/gradingScale.model";
import type { MarkState } from "../models/mark.model";
import type { Result } from "../models/reportCard.model";

/** Absorbs floating point noise, so 32.999999999 made from exact marks still counts as 33. */
const EPSILON = 1e-9;
export const reaches = (percent: number, limit: number) => percent + EPSILON >= limit;
export const round2 = (n: number) => Math.round((n + EPSILON) * 100) / 100;
export const percentage = (part: number, whole: number) => (part * 100) / whole;

type Scale = Pick<IGradingScale, "passPercent" | "bands">;

export function bandFor(percent: number, scale: Scale) {
  const bands = [...scale.bands].sort((a, b) => b.minPercent - a.minPercent);
  return bands.find((b) => reaches(percent, b.minPercent)) ?? bands.at(-1);
}

export interface SubjectInput {
  state: MarkState;
  theory: number | null;
  internal: number | null;
  maxTheory: number;
  maxInternal: number;
  /** Percent in each earlier exam, null when the student was exempt or did not take the subject there. */
  components: { percent: number | null; weight: number }[];
  ownWeight: number;
  passSeparately: boolean;
}

/** Unrounded result of one subject. Percent is null when the student was exempt. */
export function gradeSubject(input: SubjectInput, scale: Scale): { percent: number | null; grade: string; point: number; passed: boolean } {
  if (input.state === "exempt") return { percent: null, grade: "", point: 0, passed: true };
  const absent = input.state === "absent";
  const theory = absent ? 0 : (input.theory ?? 0);
  const internal = absent ? 0 : (input.internal ?? 0);
  const own = percentage(theory + internal, input.maxTheory + input.maxInternal);

  const used = input.components.filter((c): c is { percent: number; weight: number } => c.percent !== null);
  const weight = input.ownWeight + used.reduce((sum, c) => sum + c.weight, 0);
  // Dividing by the weight in use scales the rest up when a component is dropped.
  const percent = used.length && weight > 0 ? (own * input.ownWeight + used.reduce((sum, c) => sum + c.percent * c.weight, 0)) / weight : own;

  const pass = scale.passPercent;
  const parts = !input.passSeparately || ((!input.maxTheory || reaches(percentage(theory, input.maxTheory), pass)) && (!input.maxInternal || reaches(percentage(internal, input.maxInternal), pass)));
  const passed = reaches(percent, pass) && parts;
  const band = bandFor(percent, scale);
  return { percent, grade: band?.grade ?? "", point: passed ? (band?.point ?? 0) : 0, passed };
}

/** Σ(credits × point) / Σ credits over the subjects that count. */
export function gradePointAverage(lines: { credits: number; point: number; state: MarkState }[]): number | null {
  const counted = lines.filter((l) => l.state !== "exempt" && l.credits > 0);
  const credits = counted.reduce((sum, l) => sum + l.credits, 0);
  return credits ? counted.reduce((sum, l) => sum + l.credits * l.point, 0) / credits : null;
}

/** Card totals. School percent is the mean of the subject percents, not marks over maximum. */
export function gradeCard(lines: (SubjectInput & ReturnType<typeof gradeSubject>)[], scale: Scale) {
  const counted = lines.filter((l) => l.percent !== null);
  const percent = counted.length ? counted.reduce((sum, l) => sum + l.percent!, 0) / counted.length : null;
  const result: Result = !counted.length ? "not_applicable" : counted.every((l) => l.passed) ? "pass" : "needs_improvement";
  return {
    obtained: counted.reduce((sum, l) => sum + (l.state === "scored" ? (l.theory ?? 0) + (l.internal ?? 0) : 0), 0),
    max: counted.reduce((sum, l) => sum + l.maxTheory + l.maxInternal, 0),
    percent,
    grade: percent === null ? "" : (bandFor(percent, scale)?.grade ?? ""),
    result,
  };
}
