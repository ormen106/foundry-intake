import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, intakeLevel, migrateSettings } from "@/lib/config";
import { isComplete, missingFields } from "@/lib/intake/controller";
import type { Fields } from "@/lib/intake/schema";
import { guessShape, sentence } from "@/lib/intake/sentence";
import { BASE } from "@/lib/intake/schema";

vi.mock("server-only", () => ({}));
beforeAll(() => { process.env.AI_MODE = "mock"; });

const user = (v: string | string[]) => ({ value: v, source: "user" as const, confidence: 1 });
const text = (f: Fields) => sentence(f, BASE).map((p) => (p.kind === "text" ? p.text : p.text ?? `[${p.placeholder}]`)).join("");

describe("live sentence", () => {
  it("reads the record back with blanks for what is missing", () => {
    expect(text({})).toBe("[how many people] in [which team] spend [how long] [doing what] [how often], using [which tools].");
  });

  it("uses exact amounts and the kind of task", () => {
    const f: Fields = {
      people: { ...user("2-5"), amount: { n: 3, unit: "people" } }, team: user("Registry"),
      duration: { ...user("1-4h"), amount: { n: 3, unit: "hours" } }, shape: user("moving_data"),
      frequency: { ...user("weekly"), amount: { n: 1, unit: "per_week" } }, tools: user("Excel"),
    };
    expect(text(f)).toBe("3 people in Registry spend 3 hours moving information between systems once a week, using Excel.");
  });

  it("drops 'how many people' for a one-off and agrees the verb for one person", () => {
    expect(text({ frequency: user("once"), team: user("HR") })).toMatch(/^Someone in HR spends \[how long\] \[doing what\] as a one-off/);
    expect(text({ people: user("1"), team: user("HR") })).toMatch(/^1 person in HR spends/);
  });
});

describe("kind of task, by keyword", () => {
  it("prefers the most specific kind", () => {
    expect(guessShape("We keep chasing managers for sign-off on spreadsheets")?.shape).toBe("chasing");
    expect(guessShape("Students send the same questions to our shared inbox")?.shape).toBe("answering");
    expect(guessShape("We copy numbers from four spreadsheets")).toEqual({ shape: "moving_data", quote: "copy" });
    expect(guessShape("The printer is broken")).toBeNull();
  });
});

describe("AI feature switches", () => {
  it("maps switches to the engine level", () => {
    expect(intakeLevel({ readWriting: false, followUps: true })).toBe(0);
    expect(intakeLevel({ readWriting: true, followUps: false })).toBe(1);
    expect(intakeLevel({ readWriting: true, followUps: true })).toBe(2);
  });

  it("carries over settings saved with the old 0–3 dial", () => {
    expect(migrateSettings({ dialLevel: 0 }).ai).toMatchObject({ readWriting: false, followUps: false });
    expect(migrateSettings({ dialLevel: 1 }).ai).toMatchObject({ readWriting: true, followUps: false });
    expect(migrateSettings({ dialLevel: 3 }).ai).toMatchObject({ readWriting: true, followUps: true });
    expect(migrateSettings({}).ai).toMatchObject(DEFAULT_SETTINGS.ai);
    expect("dialLevel" in migrateSettings({ dialLevel: 2 })).toBe(false);
  });
});

describe("canvas changes", () => {
  const ai = { readWriting: true, followUps: true };

  it("reads the writing, never overwrites the person's answers, and keeps a short log", async () => {
    const { newCanvas, processCanvas } = await import("@/lib/intake/canvas");
    let s = newCanvas(ai);
    s = (await processCanvas(s, { kind: "answer", field: "team", value: "Registry office" }, { ai, maxFollowUps: 4 })).state;
    s = (await processCanvas(s, { kind: "write", text: "Every week three of us copy enrolment numbers from spreadsheets into a report." }, { ai, maxFollowUps: 4 })).state;
    expect(s.fields.problem.source).toBe("user");
    expect(s.fields.team).toEqual({ value: "Registry office", source: "user", confidence: 1 });
    expect(s.fields.shape?.value).toBe("moving_data");
    // Re-answering a field replaces its log entry instead of growing the log.
    s = (await processCanvas(s, { kind: "answer", field: "team", value: "Registry" }, { ai, maxFollowUps: 4 })).state;
    expect(s.transcript.filter((t) => t.field === "team")).toHaveLength(2);
  });

  it("stores exact amounts with their band, confirms AI values and clears on empty", async () => {
    const { newCanvas, processCanvas } = await import("@/lib/intake/canvas");
    let s = newCanvas(ai);
    s = (await processCanvas(s, { kind: "answer", field: "duration", value: { amount: { n: 90, unit: "minutes" } } }, { ai, maxFollowUps: 4 })).state;
    expect(s.fields.duration).toMatchObject({ value: "1-4h", amount: { n: 90, unit: "minutes" }, source: "user" });
    s.fields.tools = { value: "Excel", source: "ai", confidence: 0.9, quote: "spreadsheets" };
    s = (await processCanvas(s, { kind: "confirm", field: "tools" }, { ai, maxFollowUps: 4 })).state;
    expect(s.fields.tools).toMatchObject({ source: "confirmed", confidence: 1, quote: "spreadsheets" });
    s = (await processCanvas(s, { kind: "answer", field: "tools", value: "" }, { ai, maxFollowUps: 4 })).state;
    expect(s.fields.tools).toBeUndefined();
  });

  it("with reading switched off, fills nothing in from the writing", async () => {
    const { newCanvas, processCanvas } = await import("@/lib/intake/canvas");
    const off = { readWriting: false, followUps: false };
    const s = (await processCanvas(newCanvas(off), { kind: "write", text: "Every week three of us copy enrolment numbers from spreadsheets." }, { ai: off, maxFollowUps: 4 })).state;
    expect(Object.keys(s.fields)).toEqual(["problem"]);
    // No AI follow-ups: the "if needed" questions are asked to everyone instead.
    expect(missingFields(s).map((d) => d.key)).toContain("data_access");
  });

  it("stops asking follow-ups once the budget is used", async () => {
    const { newCanvas, processCanvas } = await import("@/lib/intake/canvas");
    let s = newCanvas(ai);
    for (const d of BASE) if (d.required && d.mode === "always" && !d.when) s.fields[d.key] = user(d.kind === "multi" ? ["none"] : d.kind === "contact" ? ["A", "a@b.co"] : d.options?.[0].value ?? (d.kind === "scale" ? "3" : "x"));
    s.fields.frequency = user("weekly");
    s.fields.people = user("2-5");
    s = (await processCanvas(s, { kind: "followUp" }, { ai, maxFollowUps: 0 })).state;
    expect(s.readiness).toBe("ready");
    expect(isComplete(s)).toBe(true);
  });
});
