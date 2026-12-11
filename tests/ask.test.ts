import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings } from "@/lib/config";
import { initialState, missingFields } from "@/lib/intake/controller";
import { answersToFields, answerText, cleanAsk, laterMissing } from "@/lib/intake/ask";
import { BASE } from "@/lib/intake/schema";

const user = (v: string) => ({ value: v, source: "user" as const, confidence: 1 });

describe("details asked after sending", () => {
  it("owner, source and the deadline date are not asked in the form", () => {
    const keys = missingFields({ ...initialState(1), fields: { urgency: user("deadline") } }).map((d) => d.key);
    for (const k of ["owner", "source", "deadline"]) expect(keys).not.toContain(k);
  });
  it("are offered after sending when they apply and are missing", () => {
    expect(laterMissing({}, BASE).map((d) => d.key)).toEqual(["owner", "source"]);
    expect(laterMissing({ urgency: user("deadline"), owner: user("Me") }, BASE).map((d) => d.key)).toEqual(["deadline", "source"]);
  });
});

describe("question rounds", () => {
  it("bank questions take their definition from the bank; others are cleaned; at most 3", () => {
    const qs = cleanAsk([
      { key: "data_access", title: "", kind: "text", reason: "Needed to judge complexity." },
      { title: "Who signs it?", kind: "choice", options: [{ value: "x", label: "Dean" }, { value: "y", label: "Head of school" }] },
      { title: "  ", kind: "text" },
      { title: "How painful?", kind: "scale" },
      { title: "Fourth", kind: "text" },
    ], BASE);
    expect(qs).toHaveLength(3);
    expect(qs[0]).toMatchObject({ id: "data_access", key: "data_access", kind: "choice", reason: "Needed to judge complexity." });
    expect(qs[0].options?.length).toBeGreaterThan(1);
    expect(qs[1]).toMatchObject({ kind: "choice", options: [{ value: "Dean", label: "Dean" }, { value: "Head of school", label: "Head of school" }] });
    expect(qs[2]).toMatchObject({ kind: "scale", scale: { low: "Not at all", high: "Very much" } });
    expect(cleanAsk("nope", BASE)).toEqual([]);
    expect(cleanAsk([{ key: "nonsense", title: "" }], BASE)).toEqual([]);
  });

  it("bank answers go into the record (not 'Not sure' or invalid ones); all read back for the team", () => {
    const qs = cleanAsk([{ key: "data_access" }, { key: "errors" }, { title: "Who signs it?", kind: "text" }], BASE);
    const fields = answersToFields(qs, [{ id: "data_access", value: "export" }, { id: "errors", value: "Not sure" }, { id: "q3", value: "The dean" }], BASE);
    expect(fields).toEqual({ data_access: { value: "export", source: "user", confidence: 1 } });
    expect(answerText(qs[0], "export", BASE)).not.toBe("export");
    expect(answerText(qs[2], "The dean", BASE)).toBe("The dean");
  });
});

describe("AI clarifying round", () => {
  it("is off by default and kept off for settings saved before it existed", () => {
    expect(DEFAULT_SETTINGS.ai.clarify).toBe(false);
    expect(migrateSettings({ ai: { readWriting: true, followUps: true } as never }).ai.clarify).toBe(false);
  });
});
