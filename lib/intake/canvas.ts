import "server-only";
// The intake canvas: one screen where people write first and fill gaps in any order.
//
// Same rails as the step-by-step form: plain code decides what is still missing
// (controller.ts), the AI only reads what people wrote and suggests follow-ups,
// and nothing the person typed or confirmed is ever overwritten.
import type { AIFeatures } from "../config";

type IntakeAI = Pick<AIFeatures, "readWriting" | "followUps">;
import { intakeLevel } from "../config";
import { aiEnabled } from "../ai/provider";
import { bandFor, cleanAmount } from "./amount";
import { followUpsUsed, missingFields, type IntakeState } from "./controller";
import { BASE, cleanValue, displayValue, fieldDef, type FieldDef } from "./schema";
import { guessShape } from "./sentence";
import { extractInto, runReadiness } from "./turn";

export type CanvasInput =
  /** The writing box: the problem in the person's own words. */
  | { kind: "write"; text: string }
  /** Any field, in any order: a value, an exact amount, or "" to clear it. */
  | { kind: "answer"; field: string; value: unknown }
  /** Keep a value the AI filled in. */
  | { kind: "confirm"; field: string }
  /** Answer (or skip) an AI-written follow-up. */
  | { kind: "extra"; index: number; answer: string }
  /** Every required detail is in: ask whether a follow-up would help triage. */
  | { kind: "followUp" };

export type CanvasOptions = { ai: IntakeAI; maxFollowUps: number };

const UNSURE = /^(i'?m )?(not sure|unsure|don'?t know|no idea|skip|skipped)\.?$/i;
const MAX_LOG = 76;

/** Replace the logged question and answer for a field, so re-answering doesn't grow the log. */
function log(s: IntakeState, field: string, question: string, answer: string, reason?: string) {
  const extra = !!reason;
  s.transcript = s.transcript.filter((t) => t.field !== field);
  s.transcript.push({ role: "assistant", text: question, field, extra, reason }, { role: "user", text: answer, field, extra });
  if (s.transcript.length > MAX_LOG) s.transcript = s.transcript.slice(-MAX_LOG);
}

export function newCanvas(ai: IntakeAI): IntakeState {
  const level = aiEnabled() ? intakeLevel(ai) : 0;
  return { level, fields: {}, transcript: [], attempts: {}, extras: [], activated: [], readiness: "unknown", pending: null };
}

export async function processCanvas(prev: IntakeState, input: CanvasInput, opts: CanvasOptions, defs: FieldDef[] = BASE) {
  const s: IntakeState = structuredClone(prev);
  s.activated ??= [];
  s.extras ??= [];
  // The server's switches decide, never the client's state.
  s.level = aiEnabled() ? intakeLevel(opts.ai) : 0;
  s.learned = [];
  s.pending = null;
  let aiLive = false;

  if (input.kind === "write") {
    const text = String(input.text ?? "").trim().slice(0, 3000);
    const problem = fieldDef("problem", defs)!;
    if (!text) {
      delete s.fields.problem;
      return { state: s, aiLive };
    }
    s.fields.problem = { value: text, source: "user", confidence: 1 };
    log(s, "problem", problem.question, text);
    if (s.level >= 1 && text.length > 12) {
      aiLive = await extractInto(s, text, "problem", defs);
      // A plain keyword guess at the kind of task if the AI didn't name one.
      const shape = fieldDef("shape", defs);
      if (shape && shape.mode !== "off" && !s.fields.shape) {
        const g = guessShape(text);
        if (g) {
          s.fields.shape = { value: g.shape, source: "ai", confidence: 0.6, quote: g.quote };
          s.learned.push("shape");
        }
      }
    }
  }

  if (input.kind === "answer") {
    const def = fieldDef(input.field, defs);
    if (!def) return { state: s, aiLive };
    if (input.value === "" || input.value == null) {
      delete s.fields[def.key];
      s.transcript = s.transcript.filter((t) => t.field !== def.key);
      return { state: s, aiLive };
    }
    const amount = cleanAmount(def.key, input.value);
    let v = amount ? bandFor(def.key, amount) : cleanValue(def, input.value);
    if (v != null && def.kind === "text" && UNSURE.test(String(v))) v = "Not sure";
    if (v == null) return { state: s, aiLive };
    s.fields[def.key] = { value: v, source: "user", confidence: 1, ...(amount ? { amount } : {}) };
    // Questions switched on by the readiness check are logged as follow-ups, with the reason.
    const why = s.activated.find((a) => a.key === def.key)?.reason;
    log(s, def.key, def.question, def.kind === "contact" ? "(contact details)" : displayValue(def.key, s.fields[def.key], defs), why);
    // A longer written answer can mention other details too.
    if (def.kind === "text" && s.level >= 1 && def.key !== "contact" && String(v).length > 24 && v !== "Not sure") {
      aiLive = await extractInto(s, String(v), def.key, defs);
    }
  }

  if (input.kind === "confirm") {
    const fv = s.fields[input.field];
    if (fv?.source === "ai") s.fields[input.field] = { ...fv, source: "confirmed", confidence: 1 };
  }

  if (input.kind === "extra") {
    const e = s.extras[input.index];
    if (e) {
      e.answer = String(input.answer ?? "").trim().slice(0, 2000) || "Skipped";
      // Logged with its reason, so triage and the audit see why it was asked.
      log(s, `extra-${input.index}`, e.question, e.answer, e.reason || "Follow-up question");
    }
  }

  if (input.kind === "followUp") {
    const open = s.extras.some((e) => e.answer === undefined);
    const ready = !missingFields(s, defs).length && !open && s.readiness !== "ready";
    if (ready && s.level >= 2 && followUpsUsed(s) < opts.maxFollowUps) aiLive = await runReadiness(s, defs);
    else if (ready) s.readiness = "ready";
  }

  return { state: s, aiLive };
}
