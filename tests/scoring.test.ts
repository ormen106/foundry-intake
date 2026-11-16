import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/config";
import { cleanValue, fieldDef } from "@/lib/intake/schema";
import { hoursPerMonth, priority, quadrant, rollup, type BenefitRow } from "@/lib/scoring";

const W = DEFAULT_SETTINGS.weights;
const u = (v: string) => ({ value: v, source: "user" as const, confidence: 1 });

describe("priority and quadrant", () => {
  it("is 100 for the best possible request and 0 for the worst (complexity/resources inverted)", () => {
    expect(priority({ strategic: 5, benefit: 5, speed: 5, complexity: 1, resources: 1 }, W)).toBe(100);
    expect(priority({ strategic: 1, benefit: 1, speed: 1, complexity: 5, resources: 5 }, W)).toBe(0);
  });
  it("is 50 when everything is middling", () => {
    expect(priority({ strategic: 3, benefit: 3, speed: 3, complexity: 3, resources: 3 }, W)).toBe(50);
  });
  it("is null with no scores, and uses only the criteria scored so far", () => {
    expect(priority({}, W)).toBeNull();
    expect(priority({ benefit: 5 }, W)).toBe(100);
  });
  it("follows the weights", () => {
    const onlyBenefit = { strategic: 0, benefit: 1, speed: 0, complexity: 0, resources: 0 };
    expect(priority({ benefit: 5, strategic: 1, speed: 1, complexity: 5, resources: 5 }, onlyBenefit)).toBe(100);
  });
  it("places requests in the value/effort quadrants", () => {
    expect(quadrant({ strategic: 4, benefit: 4, speed: 4, complexity: 2, resources: 2 })).toBe("quick_win");
    expect(quadrant({ strategic: 4, benefit: 4, speed: 4, complexity: 5, resources: 4 })).toBe("major_project");
    expect(quadrant({ strategic: 2, benefit: 2, speed: 2, complexity: 1, resources: 2 })).toBe("fill_in");
    expect(quadrant({ strategic: 2, benefit: 2, speed: 2, complexity: 5, resources: 5 })).toBe("reconsider");
    expect(quadrant({ benefit: 4 })).toBeNull();
  });
});

describe("staff time estimate", () => {
  it("weekly × 3 people × 2.5 hours ≈ 30 hours a month", () => {
    expect(hoursPerMonth({ frequency: u("weekly"), people: u("2-5"), duration: u("1-4h") })).toBe(30);
  });
  it("is null for one-off tasks", () => {
    expect(hoursPerMonth({ frequency: u("once"), duration: u("day") })).toBeNull();
  });
});

describe("benefit totals never double count", () => {
  const row = (opportunityId: number, kind: "estimated" | "actual", hoursMonth: number | null, gbpYear: number | null = null): BenefitRow =>
    ({ opportunityId, category: "efficiency", kind, hoursMonth, gbpYear });

  it("uses the estimate until an actual exists, then the actual instead", () => {
    const r = rollup([row(1, "estimated", 20), row(2, "estimated", 10), row(2, "actual", 14)]);
    expect(r.estHours).toBe(30);
    expect(r.actHours).toBe(14);
    expect(r.bestHours).toBe(20 + 14); // not 20 + 10 + 14
  });
  it("uses the latest figure when a measurement is corrected", () => {
    const r = rollup([row(1, "actual", 10), row(1, "actual", 12)]);
    expect(r.actHours).toBe(12);
  });
});

describe("input validation", () => {
  it("keeps only one exclusive option in multi-select", () => {
    expect(cleanValue(fieldDef("data")!, ["staff", "none"])).toEqual(["none"]);
    expect(cleanValue(fieldDef("data")!, ["staff", "made-up"])).toEqual(["staff"]);
  });
  it("accepts scale values 1–5 only", () => {
    expect(cleanValue(fieldDef("impact")!, "4")).toBe("4");
    expect(cleanValue(fieldDef("impact")!, "9")).toBeNull();
  });
  it("matches choice answers by value or label", () => {
    expect(cleanValue(fieldDef("frequency")!, "Weekly")).toBe("weekly");
    expect(cleanValue(fieldDef("frequency")!, "fortnightly")).toBeNull();
  });
  it("requires a valid email for contact", () => {
    expect(cleanValue(fieldDef("contact")!, ["Alex", "alex@lsbu.test"])).toEqual(["Alex", "alex@lsbu.test"]);
    expect(cleanValue(fieldDef("contact")!, ["Alex", "not-an-email"])).toBeNull();
  });
});
