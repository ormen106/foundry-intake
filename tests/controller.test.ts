import { laterMissing } from "@/lib/intake/ask";
import { describe, expect, it } from "vitest";
import {
  completeness, finalFields, hasEvidence, initialState, isComplete, isGrounded, mergeExtracted, nextAction, type IntakeState,
} from "@/lib/intake/controller";
import { BASE, type Fields } from "@/lib/intake/schema";

const user = (v: string | string[]) => ({ value: v, source: "user" as const, confidence: 1 });
const ai = (v: string | string[], confidence = 0.9) => ({ value: v, source: "ai" as const, confidence });

/** Every required field answered, as a person would. */
const full = (): Fields => ({
  problem: user("We retype records"), team: user("HR"), business_area: user("HR"), frequency: user("weekly"),
  people: user("2-5"), duration: user("1-4h"), tools: user("Excel"), data: user(["none"]), outcome: user("Faster"),
  impact: user("4"), urgency: user("none"), owner: user("HR manager"), source: user("individual"),
  // "If needed" bank questions (asked at levels 0–1, or when the readiness check switches them on).
  data_access: user("export"), errors: user("2"), beneficiaries: user("team"),
});
const withFields = (level: 0 | 1 | 2 | 3, fields: Fields): IntakeState => ({ ...initialState(level), fields });

describe("intake controller", () => {
  it("starts by asking for the problem", () => {
    expect(nextAction(initialState(2), 3)).toEqual({ type: "field", field: "problem" });
  });

  it("asks the first missing required field in schema order", () => {
    expect(nextAction(withFields(1, { problem: user("x") }), 3)).toEqual({ type: "field", field: "team" });
  });

  it("skips fields the AI filled confidently", () => {
    const s = withFields(1, { problem: user("x"), team: ai("HR"), business_area: ai("HR") });
    expect(nextAction(s, 3)).toEqual({ type: "field", field: "frequency" });
  });

  it("does not trust low-confidence AI values", () => {
    const s = withFields(1, { problem: user("x"), team: ai("HR", 0.3) });
    expect(nextAction(s, 3)).toEqual({ type: "field", field: "team" });
  });

  it("always asks 'outcome' even if the AI drafted it", () => {
    const f = full();
    f.outcome = ai("Faster", 0.95);
    expect(nextAction(withFields(1, f), 3)).toEqual({ type: "field", field: "outcome" });
  });

  it("branches: one-off tasks skip 'people'; the deadline date is asked after sending, not in the form", () => {
    const f = full();
    delete f.people;
    f.frequency = user("once");
    expect(nextAction(withFields(1, f), 3)).toEqual({ type: "field", field: "contact" }); // 'people' not asked
    f.urgency = user("deadline");
    expect(nextAction(withFields(1, f), 3)).toEqual({ type: "field", field: "contact" });
    expect(laterMissing(f, BASE).map((d) => d.key)).toContain("deadline");
    delete f.urgency;
    expect(laterMissing(f, BASE).map((d) => d.key)).not.toContain("deadline");
  });

  it("Guided (level 1) goes straight to contact; Adaptive (level 2) runs a readiness check first", () => {
    expect(nextAction(withFields(1, full()), 3)).toEqual({ type: "field", field: "contact" });
    expect(nextAction(withFields(2, full()), 3)).toEqual({ type: "readiness" });
  });

  it("Adaptive respects the cap on extra questions", () => {
    const s = withFields(2, full());
    s.extras = [1, 2, 3].map((i) => ({ question: `q${i}`, reason: "r", criterion: "benefit", type: "text" as const, answer: "a" }));
    expect(nextAction(s, 3)).toEqual({ type: "field", field: "contact" });
    expect(nextAction(s, 5)).toEqual({ type: "readiness" });
  });

  it("asks an open extra question before anything else", () => {
    const s = withFields(2, full());
    s.extras = [{ question: "q", reason: "r", criterion: "benefit", type: "text" }];
    expect(nextAction(s, 3)).toEqual({ type: "extra", index: 0 });
  });

  it("only offers to submit once everything including contact is present", () => {
    const f = full();
    f.contact = user(["Alex", "alex@lsbu.test"]);
    const s = withFields(1, f);
    expect(nextAction(s, 3)).toEqual({ type: "confirm" });
    expect(isComplete(s)).toBe(true);
    expect(completeness(s)).toBe(1);
  });

  it("never lets an AI guess overwrite something the person typed", () => {
    const merged = mergeExtracted({ team: user("Payroll") }, { team: ai("HR", 0.99), tools: ai("Excel") });
    expect(merged.team.value).toBe("Payroll");
    expect(merged.tools.value).toBe("Excel");
  });

  it("drops answers from branches that are no longer on the path", () => {
    const f = full();
    f.frequency = user("once");
    expect(finalFields(f).people).toBeUndefined();
  });

  it("hides 'if needed' questions at Adaptive until the readiness check switches one on", () => {
    const f = full();
    delete f.data_access;
    const s = withFields(2, f);
    s.readiness = "ready";
    expect(nextAction(s, 3)).toEqual({ type: "field", field: "contact" });
    s.activated = [{ key: "data_access", reason: "Needed to judge complexity." }];
    expect(nextAction(s, 3)).toEqual({ type: "field", field: "data_access" });
  });

  it("counts activated bank questions towards the follow-up cap", () => {
    const s = withFields(2, full());
    s.activated = [1, 2, 3].map((i) => ({ key: `x${i}`, reason: "r" }));
    expect(nextAction(s, 3)).toEqual({ type: "field", field: "contact" });
  });

  it("only believes a value when the quote supports that field", () => {
    const msg = "Payroll staff spend days every month emailing managers to sign off timesheets.";
    expect(isGrounded("frequency", "monthly", "every month", msg)).toBe(true);
    // "Payroll staff" says nothing about how many people.
    expect(isGrounded("people", "2-5", "Payroll staff", msg)).toBe(false);
    expect(isGrounded("people", "2-5", "Three of us", "Three of us spend two hours")).toBe(true);
    // Not mentioning sensitive data is not evidence there is none.
    expect(isGrounded("data", ["none"], "timesheets", msg)).toBe(false);
    expect(isGrounded("data", ["staff"], "staff training certificates", "We rekey staff training certificates")).toBe(true);
    // Ask-only fields are never filled by the AI.
    expect(isGrounded("urgency", "deadline", "before the payroll deadline", msg)).toBe(false);
    // Free text must use the person's own words: "HR" is a guess, "Payroll" is stated.
    expect(isGrounded("team", "HR", "Payroll staff", msg, "text")).toBe(false);
    expect(isGrounded("team", "Payroll", "Payroll staff", msg, "text")).toBe(true);
    expect(isGrounded("tools", "Planon", "retype them into Planon", "we retype them into Planon", "text")).toBe(true);
  });

  it("requires the AI's quote to appear in what the person wrote", () => {
    expect(hasEvidence("every Monday", "We do it every Monday morning")).toBe(true);
    expect(hasEvidence("my own idea", "We do it every Monday morning")).toBe(false);
    expect(hasEvidence("", "anything")).toBe(false);
    // Quoting a long chunk of the answer is not evidence for any one value.
    const long = "We chase line managers by email to approve timesheets before payroll closes every month";
    expect(hasEvidence(long, long)).toBe(false);
  });
});
