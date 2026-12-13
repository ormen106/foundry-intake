import { describe, expect, it } from "vitest";
import { cleanFields, initialState, isActive, missingFields, pickBankQuestion } from "@/lib/intake/controller";
import { BASE, type Fields } from "@/lib/intake/schema";
import { stripFor } from "@/lib/intake/strip";

const user = (v: string | string[]) => ({ value: v, source: "user" as const, confidence: 1 });
const ai = (v: string, confidence = 0.9) => ({ value: v, source: "ai" as const, confidence });
const at = (level: 0 | 1 | 2, fields: Fields, activated: { key: string; reason: string }[] = []) => ({ ...initialState(level), fields, activated });

describe("questions for each kind of task", () => {
  it("every shape question shows only for its own kind of task", () => {
    const shapeQs = BASE.filter((d) => d.when?.field === "shape");
    expect(shapeQs.length).toBeGreaterThanOrEqual(10);
    for (const d of shapeQs) {
      expect(isActive(d, at(0, { shape: user(d.when!.is!) }))).toBe(true);
      expect(isActive(d, at(0, { shape: user("other") }))).toBe(false);
      expect(d.mode).toBe("if_needed");
      expect(d.criterion).toBeTruthy();
    }
  });

  it("with follow-ups off, asks this kind's questions to everyone; with them on, only when switched on", () => {
    const f = { shape: user("answering") };
    expect(missingFields(at(0, f)).map((d) => d.key)).toEqual(expect.arrayContaining(["ans_volume", "ans_repeat", "ans_written", "ans_who"]));
    expect(missingFields(at(0, f)).map((d) => d.key)).not.toContain("ch_signoffs");
    expect(missingFields(at(2, f)).map((d) => d.key)).not.toContain("ans_volume");
  });

  it("the readiness check prefers this kind's question over a general one, and never another kind's", () => {
    expect(pickBankQuestion(at(2, { shape: user("chasing") }), "complexity")?.key).toBe("ch_signoffs");
    expect(pickBankQuestion(at(2, { shape: user("moving_data") }), "complexity")?.key).toBe("md_layout");
    // No kind of task yet: the general question.
    expect(pickBankQuestion(at(2, {}), "complexity")?.key).toBe("data_access");
    // Already asked: the next one.
    expect(pickBankQuestion(at(2, { shape: user("chasing") }, [{ key: "ch_signoffs", reason: "x" }]), "complexity")?.key).toBe("ch_tracking");
  });
});

describe("process strip", () => {
  it("waits until the kind of task is known (and confident)", () => {
    expect(stripFor({}, BASE)).toBeNull();
    expect(stripFor({ shape: ai("moving_data", 0.3) }, BASE)).toBeNull();
  });

  it("draws today's task from the answers, flags mistakes, and offers 'if it were fixed' once the outcome is known", () => {
    const f: Fields = {
      shape: ai("moving_data"), tools: user("Excel"), problem: user("We copy numbers and often get typos"),
      people: { ...user("2-5"), amount: { n: 3, unit: "people" } }, duration: user("1-4h"), frequency: user("weekly"),
    };
    const s = stripFor(f, BASE)!;
    expect(s.today.map((b) => b.label)).toEqual(["Excel", "Copied by hand", "The finished result"]);
    expect(s.today[1]).toMatchObject({ manual: true, warn: "Mistakes happen", sub: "3 people · 1–4 hours · every week" });
    expect(s.fixed).toBeNull();
    const fixed = stripFor({ ...f, outcome: user("The report builds itself") }, BASE)!.fixed!;
    expect(fixed[1]).toMatchObject({ automated: true, sub: "The report builds itself" });
  });
});

describe("server-side cleaning", () => {
  it("drops unknown fields and answers whose branch no longer applies, and recomputes bands from amounts", () => {
    const f = cleanFields({
      shape: user("chasing"), ch_signoffs: user("2-3"), ans_volume: user("lt10"), nonsense: user("x"),
      people: { ...user("1"), amount: { n: 12, unit: "people" } }, frequency: user("weekly"),
    } as Fields);
    expect(Object.keys(f).sort()).toEqual(["ch_signoffs", "frequency", "people", "shape"]);
    expect(f.people).toMatchObject({ value: "6-20", amount: { n: 12, unit: "people" } });
  });
});
