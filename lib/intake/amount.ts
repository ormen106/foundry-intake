// Precise answers for "how often", "how many people" and "how long".
//
// People type a number and a unit ("3 times a week", "4 people", "2 hours").
// The record keeps the exact amount AND the old band value (weekly, 2-5, 1-4h),
// so everything that scores or filters on bands keeps working unchanged.
// Plain data and pure functions: safe on the server and in the browser.

export type AmountUnit = "per_day" | "per_week" | "per_month" | "per_year" | "people" | "minutes" | "hours";
export type Amount = { n: number; unit: AmountUnit };

type Spec = { units: AmountUnit[]; max: number; prompt: string };

/** Which fields take an amount, and the units each allows. */
export const AMOUNT_SPEC: Record<string, Spec> = {
  frequency: { units: ["per_day", "per_week", "per_month", "per_year"], max: 500, prompt: "times" },
  people: { units: ["people"], max: 10000, prompt: "people" },
  duration: { units: ["minutes", "hours"], max: 1000, prompt: "each time" },
};

export const UNIT_LABEL: Record<AmountUnit, string> = {
  per_day: "a day", per_week: "a week", per_month: "a month", per_year: "a year",
  people: "people", minutes: "minutes", hours: "hours",
};

export const hasAmount = (key: string) => key in AMOUNT_SPEC;

/** Runs per month for each frequency unit (working days and weeks, as the old bands assumed). */
const PER_MONTH: Partial<Record<AmountUnit, number>> = { per_day: 21, per_week: 4.33, per_month: 1, per_year: 1 / 12 };

/** Validate an amount for a field. Accepts { n, unit } or { amount: { n, unit } }. */
export function cleanAmount(key: string, raw: unknown): Amount | null {
  const spec = AMOUNT_SPEC[key];
  if (!spec || !raw || typeof raw !== "object") return null;
  const r = ("amount" in raw ? (raw as { amount: unknown }).amount : raw) as { n?: unknown; unit?: unknown } | null;
  if (!r || typeof r !== "object") return null;
  const n = Number(r.n);
  const unit = String(r.unit) as AmountUnit;
  if (!spec.units.includes(unit) || !Number.isFinite(n) || n <= 0 || n > spec.max) return null;
  // Whole numbers, except halves of an hour or a time a week ("1.5 hours").
  return { n: Math.round(n * 2) / 2, unit };
}

export const runsPerMonth = (a: Amount) => a.n * (PER_MONTH[a.unit] ?? 0);
export const minutesOf = (a: Amount) => (a.unit === "hours" ? a.n * 60 : a.n);

/** The old band value for an amount, so scoring, filters and AI prompts stay as they were. */
export function bandFor(key: string, a: Amount): string {
  if (key === "frequency") {
    const r = runsPerMonth(a);
    return r >= 40 ? "several_day" : r >= 15 ? "daily" : r >= 3 ? "weekly" : "monthly";
  }
  if (key === "people") return a.n <= 1 ? "1" : a.n <= 5 ? "2-5" : a.n <= 20 ? "6-20" : "20+";
  const m = minutesOf(a);
  return m < 15 ? "lt15" : m <= 60 ? "15-60" : m <= 240 ? "1-4h" : "day";
}

/** A typical amount for a band: used to pre-fill the input when only a band is known. */
export function amountFromBand(key: string, band: string): Amount | null {
  const t: Record<string, Record<string, Amount>> = {
    frequency: { several_day: { n: 3, unit: "per_day" }, daily: { n: 1, unit: "per_day" }, weekly: { n: 1, unit: "per_week" }, monthly: { n: 1, unit: "per_month" } },
    people: { "1": { n: 1, unit: "people" }, "2-5": { n: 3, unit: "people" }, "6-20": { n: 10, unit: "people" }, "20+": { n: 30, unit: "people" } },
    duration: { lt15: { n: 10, unit: "minutes" }, "15-60": { n: 30, unit: "minutes" }, "1-4h": { n: 2, unit: "hours" }, day: { n: 4, unit: "hours" } },
  };
  return t[key]?.[band] ?? null;
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Plain English: "3 times a week", "once a month", "4 people", "1.5 hours". */
export function amountText(key: string, a: Amount): string {
  if (key === "frequency") {
    const times = a.n === 1 ? "once" : a.n === 2 ? "twice" : `${num(a.n)} times`;
    return `${times} ${UNIT_LABEL[a.unit]}`;
  }
  if (key === "people") return a.n === 1 ? "1 person" : `${num(a.n)} people`;
  if (a.unit === "hours") return a.n === 1 ? "1 hour" : `${num(a.n)} hours`;
  return a.n === 1 ? "1 minute" : `${num(a.n)} minutes`;
}
