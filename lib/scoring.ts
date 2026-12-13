// Scoring and benefit maths. Deliberately plain code, never the AI: the AI
// suggests 1–5 scores, people confirm them, and these functions compute the
// priority and totals so the method is transparent and testable.
import { CRITERIA, type CriterionKey, type BenefitCategory } from "./config";
import type { Fields } from "./intake/schema";
import { minutesOf, runsPerMonth } from "./intake/amount";

export type Scores = Partial<Record<CriterionKey, number>>;

/** Weighted priority 0–100. Complexity and resources are inverted (low = good). */
export function priority(scores: Scores, weights: Record<CriterionKey, number>): number | null {
  let total = 0;
  let weightSum = 0;
  for (const c of CRITERIA) {
    const s = scores[c.key];
    if (s == null) continue;
    const norm = ((c.inverted ? 6 - s : s) - 1) / 4; // 0..1
    total += norm * weights[c.key];
    weightSum += weights[c.key];
  }
  return weightSum ? Math.round((total / weightSum) * 100) : null;
}

export type Quadrant = "quick_win" | "major_project" | "fill_in" | "reconsider";
export const QUADRANT_LABEL: Record<Quadrant, string> = {
  quick_win: "Quick win",
  major_project: "Major project",
  fill_in: "Fill-in",
  reconsider: "Reconsider",
};

/** Value = benefit + strategic + speed. Effort = complexity + resources. */
export function quadrant(scores: Scores): Quadrant | null {
  const { benefit, strategic, speed, complexity, resources } = scores;
  if ([benefit, strategic, speed, complexity, resources].some((x) => x == null)) return null;
  const value = (benefit! + strategic! + speed!) / 3;
  const effort = (complexity! + resources!) / 2;
  if (value >= 3) return effort <= 3 ? "quick_win" : "major_project";
  return effort <= 3 ? "fill_in" : "reconsider";
}

const RUNS_PER_MONTH: Record<string, number> = { several_day: 60, daily: 21, weekly: 4, monthly: 1 };
const PEOPLE: Record<string, number> = { "1": 1, "2-5": 3, "6-20": 12, "20+": 30 };
const MINUTES: Record<string, number> = { lt15: 10, "15-60": 35, "1-4h": 150, day: 300 };

/** Hours a month the task costs today, unrounded. Uses exact amounts when given, else the band. Null for one-offs. */
function rawHoursPerMonth(f: Fields): number | null {
  const freq = String(f.frequency?.value ?? "");
  if (!freq || freq === "once") return null;
  const runs = f.frequency?.amount ? runsPerMonth(f.frequency.amount) : RUNS_PER_MONTH[freq] ?? 0;
  const people = f.people?.amount ? f.people.amount.n : PEOPLE[String(f.people?.value)] ?? 1;
  const mins = f.duration?.amount ? minutesOf(f.duration.amount) : MINUTES[String(f.duration?.value)] ?? 0;
  return (runs * people * mins) / 60;
}

/** Hours per month the task costs today, from intake answers. Null for one-offs. */
export function hoursPerMonth(f: Fields): number | null {
  const h = rawHoursPerMonth(f);
  return h == null ? null : Math.round(h);
}

/** Hours per year the task costs today. Null for one-offs. */
export function hoursPerYear(f: Fields): number | null {
  const h = rawHoursPerMonth(f);
  return h == null ? null : Math.round(h * 12);
}

/** A full-time working week, for "about N working weeks" (assumption, editable later). */
export const WORK_WEEK_HOURS = 37.5;

/** Staff cost assumption for turning hours into £ (editable later). */
export const HOURLY_COST_GBP = 28;

export type BenefitRow = {
  opportunityId: number;
  category: BenefitCategory;
  kind: "estimated" | "actual";
  hoursMonth: number | null;
  gbpYear: number | null;
};

/**
 * Rolling totals without double counting: for each opportunity + category,
 * use the ACTUAL figure if one exists, otherwise the ESTIMATED one. Estimated
 * and realised are also reported separately.
 */
export function rollup(rows: BenefitRow[]) {
  const byKey = new Map<string, { est?: BenefitRow; act?: BenefitRow }>();
  for (const r of rows) {
    const k = `${r.opportunityId}:${r.category}`;
    const e = byKey.get(k) ?? {};
    // If several rows of the same kind exist, the later one wins (corrections).
    if (r.kind === "actual") e.act = r;
    else e.est = r;
    byKey.set(k, e);
  }
  let estHours = 0, actHours = 0, estGbp = 0, actGbp = 0, bestHours = 0, bestGbp = 0;
  for (const { est, act } of byKey.values()) {
    estHours += est?.hoursMonth ?? 0;
    estGbp += est?.gbpYear ?? 0;
    actHours += act?.hoursMonth ?? 0;
    actGbp += act?.gbpYear ?? 0;
    const best = act ?? est;
    bestHours += best?.hoursMonth ?? 0;
    bestGbp += best?.gbpYear ?? 0;
  }
  return { estHours, actHours, estGbp, actGbp, bestHours, bestGbp };
}
