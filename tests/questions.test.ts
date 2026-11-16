import { describe, expect, it } from "vitest";
import { initialState, isActive, nextAction } from "@/lib/intake/controller";
import { BASE_FIELDS, cleanValue, condOk, resolveFields } from "@/lib/intake/schema";

describe("question bank", () => {
  it("lets the team reword a question and relabel options without changing stored values", () => {
    const defs = resolveFields({ overrides: { frequency: { question: "How often?", optionLabels: { weekly: "Once a week" } } }, custom: [] });
    const f = defs.find((d) => d.key === "frequency")!;
    expect(f.question).toBe("How often?");
    expect(f.options!.find((o) => o.value === "weekly")!.label).toBe("Once a week");
    expect(cleanValue(f, "weekly")).toBe("weekly");
  });

  it("never lets a required (locked) question be switched off", () => {
    const defs = resolveFields({ overrides: { problem: { mode: "off" } }, custom: [] });
    expect(defs.find((d) => d.key === "problem")!.mode).toBe("always");
  });

  it("switching an optional question off removes it from the form", () => {
    const defs = resolveFields({ overrides: { impact: { mode: "off" } }, custom: [] });
    const s = initialState(1);
    expect(isActive(defs.find((d) => d.key === "impact")!, s)).toBe(false);
  });

  it("adds team questions before 'source', with slugged option values", () => {
    const defs = resolveFields({ overrides: {}, custom: [{ key: "custom_volume", label: "Volume", question: "How many cases a month?", kind: "choice", options: ["Under 50", "50 or more"], mode: "always" }] });
    const i = defs.findIndex((d) => d.key === "custom_volume");
    expect(defs[i + 1].key).toBe("source");
    expect(defs[i].options!.map((o) => o.value)).toEqual(["under_50", "50_or_more"]);
  });

  it("asks an 'always' team question in the normal flow", () => {
    const defs = resolveFields({ overrides: {}, custom: [{ key: "custom_x", label: "X", question: "X?", kind: "text", mode: "always" }] });
    const s = initialState(2);
    s.fields = Object.fromEntries(BASE_FIELDS.filter((d) => d.mode === "always" && d.key !== "contact").map((d) => [d.key, { value: d.options?.[0]?.value ?? (d.kind === "scale" ? "3" : d.kind === "multi" ? ["none"] : d.kind === "date" ? "2030-01-01" : "x"), source: "user" as const, confidence: 1 }]));
    expect(nextAction(s, 3, defs)).toEqual({ type: "field", field: "custom_x" });
  });

  it("evaluates branch conditions as data", () => {
    expect(condOk({ field: "urgency", is: "deadline" }, { urgency: { value: "deadline", source: "user", confidence: 1 } })).toBe(true);
    expect(condOk({ field: "frequency", not: "once" }, { frequency: { value: "once", source: "user", confidence: 1 } })).toBe(false);
  });
});
