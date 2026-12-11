import { describe, expect, it } from "vitest";
import { amountFromBand, amountText, bandFor, cleanAmount } from "@/lib/intake/amount";
import { displayValue, fieldDef } from "@/lib/intake/schema";
import { hoursPerMonth, hoursPerYear } from "@/lib/scoring";
import type { Amount } from "@/lib/intake/amount";

const amt = (key: string, a: Amount) => ({ value: bandFor(key, a), amount: a, source: "user" as const, confidence: 1 });

describe("exact amounts", () => {
  it("accepts a number with a unit the field allows, and rejects anything else", () => {
    expect(cleanAmount("frequency", { n: 3, unit: "per_week" })).toEqual({ n: 3, unit: "per_week" });
    expect(cleanAmount("frequency", { amount: { n: "2", unit: "per_day" } })).toEqual({ n: 2, unit: "per_day" });
    expect(cleanAmount("duration", { n: 1.5, unit: "hours" })).toEqual({ n: 1.5, unit: "hours" });
    expect(cleanAmount("frequency", { n: 3, unit: "hours" })).toBeNull();
    expect(cleanAmount("people", { n: 0, unit: "people" })).toBeNull();
    expect(cleanAmount("people", { n: -4, unit: "people" })).toBeNull();
    expect(cleanAmount("people", { n: "lots", unit: "people" })).toBeNull();
    expect(cleanAmount("problem", { n: 3, unit: "people" })).toBeNull();
    expect(cleanAmount("frequency", "weekly")).toBeNull();
  });

  it("maps every amount to a valid band, so scoring and filters keep working", () => {
    const cases: [string, Amount, string][] = [
      ["frequency", { n: 3, unit: "per_day" }, "several_day"],
      ["frequency", { n: 1, unit: "per_day" }, "daily"],
      ["frequency", { n: 5, unit: "per_week" }, "daily"],
      ["frequency", { n: 1, unit: "per_week" }, "weekly"],
      ["frequency", { n: 2, unit: "per_month" }, "monthly"],
      ["frequency", { n: 4, unit: "per_year" }, "monthly"],
      ["people", { n: 1, unit: "people" }, "1"],
      ["people", { n: 5, unit: "people" }, "2-5"],
      ["people", { n: 12, unit: "people" }, "6-20"],
      ["people", { n: 40, unit: "people" }, "20+"],
      ["duration", { n: 10, unit: "minutes" }, "lt15"],
      ["duration", { n: 1, unit: "hours" }, "15-60"],
      ["duration", { n: 3, unit: "hours" }, "1-4h"],
      ["duration", { n: 6, unit: "hours" }, "day"],
    ];
    for (const [key, a, band] of cases) {
      expect(bandFor(key, a)).toBe(band);
      expect(fieldDef(key)!.options!.some((o) => o.value === band)).toBe(true);
    }
  });

  it("reads naturally", () => {
    expect(amountText("frequency", { n: 1, unit: "per_month" })).toBe("once a month");
    expect(amountText("frequency", { n: 2, unit: "per_week" })).toBe("twice a week");
    expect(amountText("frequency", { n: 3, unit: "per_day" })).toBe("3 times a day");
    expect(amountText("people", { n: 1, unit: "people" })).toBe("1 person");
    expect(amountText("duration", { n: 1.5, unit: "hours" })).toBe("1.5 hours");
    expect(displayValue("frequency", amt("frequency", { n: 3, unit: "per_week" }))).toBe("3 times a week");
    // Without an amount the band label is shown, as before.
    expect(displayValue("frequency", { value: "weekly", source: "ai", confidence: 0.9 })).toBe("Weekly");
  });

  it("pre-fills the input from a band", () => {
    expect(amountFromBand("frequency", "weekly")).toEqual({ n: 1, unit: "per_week" });
    expect(amountFromBand("frequency", "once")).toBeNull();
  });

  it("uses exact amounts for staff time, and bands when there is no amount", () => {
    // 3 people, 3 hours, every week: 3 × 3 × 4.33 = 39 h a month, 468 h a year.
    const f = {
      frequency: amt("frequency", { n: 1, unit: "per_week" }),
      people: amt("people", { n: 3, unit: "people" }),
      duration: amt("duration", { n: 3, unit: "hours" }),
    };
    expect(hoursPerMonth(f)).toBe(39);
    expect(hoursPerYear(f)).toBe(468);
    // Mixed: exact frequency, band people (2-5 → 3) and duration (1-4h → 150 min).
    expect(hoursPerMonth({ frequency: amt("frequency", { n: 4, unit: "per_month" }), people: { value: "2-5", source: "user", confidence: 1 }, duration: { value: "1-4h", source: "user", confidence: 1 } })).toBe(30);
    expect(hoursPerYear({ frequency: { value: "once", source: "user", confidence: 1 } })).toBeNull();
  });
});
