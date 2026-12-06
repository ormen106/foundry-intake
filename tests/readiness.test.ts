import { describe, expect, it } from "vitest";
import { EMPTY_READINESS, involvesPersonalData, missingFor, type Readiness } from "@/lib/readiness";

const data = (v: string[]) => ({ data: { value: v, source: "user" as const, confidence: 1 } });
const ready = (p: Partial<Readiness> = {}): Readiness => ({ ...EMPTY_READINESS, ...p });
const keys = (r: ReturnType<typeof missingFor>) => r.map((c) => c.key);

describe("go-live readiness (client answers, 16 Nov)", () => {
  it("treats staff, student, financial or 'not sure' answers as personal data", () => {
    expect(involvesPersonalData(data(["students"]))).toBe(true);
    expect(involvesPersonalData(data(["unsure"]))).toBe(true);
    expect(involvesPersonalData(data(["none"]))).toBe(false);
    expect(involvesPersonalData({})).toBe(false);
  });

  it("never gates early stages or side lanes", () => {
    for (const s of ["new", "more_info", "backlog", "on_hold", "redirected", "rejected"] as const) {
      expect(missingFor(s, ready(), true)).toEqual([]);
    }
  });

  it("needs a business owner and tester before build", () => {
    expect(keys(missingFor("in_delivery", ready(), false))).toEqual(["businessOwner", "tester"]);
    expect(missingFor("in_delivery", ready({ businessOwner: "HR Ops Manager", tester: "Amelia" }), false)).toEqual([]);
  });

  it("needs a DPIA, or a reason it isn't needed, before build when personal data is involved", () => {
    const base = { businessOwner: "HR Ops Manager", tester: "Amelia" };
    expect(keys(missingFor("in_delivery", ready(base), true))).toEqual(["dpia"]);
    expect(keys(missingFor("in_delivery", ready({ ...base, dpiaStatus: "required" }), true))).toEqual(["dpia"]);
    expect(keys(missingFor("in_delivery", ready({ ...base, dpiaStatus: "not_needed" }), true))).toEqual(["dpia"]);
    expect(missingFor("in_delivery", ready({ ...base, dpiaStatus: "not_needed", dpiaNote: "Anonymised totals only" }), true)).toEqual([]);
    expect(missingFor("in_delivery", ready({ ...base, dpiaStatus: "done" }), true)).toEqual([]);
  });

  it("needs a support route and the owner's acceptance before live, and after", () => {
    const built = { businessOwner: "HR Ops Manager", tester: "Amelia" };
    expect(keys(missingFor("testing", ready(built), false))).toEqual([]);
    expect(keys(missingFor("live", ready(built), false))).toEqual(["support", "accepted"]);
    expect(keys(missingFor("closed", ready(built), false))).toEqual(["support", "accepted"]);
    expect(missingFor("live", ready({ ...built, support: "Service Desk", acceptedAt: "2026-12-01T00:00:00Z" }), false)).toEqual([]);
  });
});

import { LIMITS, stuckList, stuckReason, type StuckInput } from "@/lib/stuck";

const opp = (p: Partial<StuckInput> = {}): StuckInput => ({
  id: 1, stage: "backlog", owner: "Tomás", blocked: false, blockedReason: null, triageStatus: "done", daysInStage: 1, readiness: ready(), ...p,
});

describe("stuck or waiting view", () => {
  it("flags a request waiting on the requester once it passes the limit", () => {
    expect(stuckReason(opp({ stage: "more_info", daysInStage: LIMITS.requester - 1 }))).toBeNull();
    expect(stuckReason(opp({ stage: "more_info", daysInStage: LIMITS.requester }))?.waitingOn).toBe("requester");
  });

  it("puts blocked items first in priority of reasons, with the blocker", () => {
    expect(stuckReason(opp({ blocked: true, blockedReason: "API access", owner: null }))).toMatchObject({ waitingOn: "dependency", reason: "Blocked: API access" });
  });

  it("flags active work with no owner, and testing without business acceptance", () => {
    expect(stuckReason(opp({ owner: null }))?.reason).toBe("No delivery owner");
    expect(stuckReason(opp({ stage: "testing", daysInStage: LIMITS.stage }))?.waitingOn).toBe("business");
  });

  it("ignores healthy items and sorts the longest wait first", () => {
    expect(stuckReason(opp())).toBeNull();
    expect(stuckReason(opp({ stage: "live", daysInStage: 90 }))).toBeNull();
    const list = stuckList([opp({ id: 1, stage: "more_info", daysInStage: 8 }), opp({ id: 2, stage: "in_delivery", daysInStage: 30 })]);
    expect(list.map((x) => x.id)).toEqual([2, 1]);
  });
});
