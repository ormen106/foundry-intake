import "server-only";
import { aiEnabled } from "../ai/provider";
import { extract, phrase, readiness } from "../ai/interviewer";
import { bandFor, cleanAmount } from "./amount";
import { BASE, cleanValue, displayValue, fieldDef, type FieldDef, type Fields } from "./schema";
import {
  hasEvidence, isActive, isGrounded, mergeExtracted, MIN_CONFIDENCE, missingFields, nextAction,
  type Action, type IntakeState,
} from "./controller";

export type TurnInput = {
  /** Free-text answer (text questions, or an AI-written follow-up). */
  message?: string;
  /** A structured answer: choice, multi, scale, date, contact — or an edit made on the card. */
  answer?: { field: string; value: unknown };
  /** Card edits that shouldn't move the form along. */
  silent?: boolean;
};
export type TurnResult = { state: IntakeState; aiLive: boolean };

const UNSURE = /^(i'?m )?(not sure|unsure|don'?t know|no idea|skip|skipped)\.?$/i;
const PLACEHOLDER = /^(unknown|n\/?a|none given|not (specified|stated|mentioned|provided)|unspecified|tbc|-+)?$/i;

/** One step of the form: apply the answer, let the AI read it, ask the controller what's next. */
export async function processTurn(prev: IntakeState, input: TurnInput, maxFollowUps: number, defs: FieldDef[] = BASE): Promise<TurnResult> {
  const s: IntakeState = structuredClone(prev);
  s.activated ??= [];
  if (!aiEnabled()) s.level = 0;
  let aiLive = false;
  const pending = s.pending;
  s.learned = [];

  if (!pending && !input.message && !input.answer) return { state: ask(s, { type: "field", field: "problem" }, defs), aiLive };

  // Structured answer.
  if (input.answer) {
    const def = fieldDef(input.answer.field, defs);
    // An exact amount ("3 times a week") is stored with its band ("weekly"), so scoring is unchanged.
    const amount = def ? cleanAmount(def.key, input.answer.value) : null;
    const v = def ? (amount ? bandFor(def.key, amount) : cleanValue(def, input.answer.value)) : null;
    if (def && v != null) {
      s.fields[def.key] = { value: v, source: input.silent ? "confirmed" : "user", confidence: 1, ...(amount ? { amount } : {}) };
      s.transcript.push({ role: "user", text: def.kind === "contact" ? "(contact details)" : displayValue(def.key, s.fields[def.key], defs), field: def.key });
    }
    if (input.silent) {
      const next = nextAction(s, maxFollowUps, defs);
      if (pending && JSON.stringify(next) === JSON.stringify(pending)) return { state: s, aiLive };
    }
  }

  // Free-text answer.
  const msg = input.message?.trim();
  if (msg) {
    const target = pending?.type === "field" ? pending.field : null;
    s.transcript.push({ role: "user", text: msg, field: target ?? undefined, extra: pending?.type === "extra" });
    if (pending?.type === "extra") {
      s.extras[pending.index].answer = msg;
    } else if (target) {
      const def = fieldDef(target, defs)!;
      if (def.kind === "text") s.fields[def.key] = { value: UNSURE.test(msg) ? "Not sure" : msg, source: "user", confidence: 1 };
    }
    // Guided and above: the AI reads the answer for any OTHER field it mentions.
    if (s.level >= 1 && !UNSURE.test(msg) && msg.length > 12) aiLive = (await extractInto(s, msg, target, defs)) || aiLive;
  }

  if (pending?.type === "field" && missingFields(s, defs).some((d) => d.key === pending.field)) {
    s.attempts[pending.field] = (s.attempts[pending.field] ?? 0) + 1;
  }

  // Ask the controller. A readiness check resolves into: a bank question
  // switched on, an AI-written follow-up, or "ready".
  let action: Action = nextAction(s, maxFollowUps, defs);
  if (action.type === "readiness") {
    aiLive = (await runReadiness(s, defs)) || aiLive;
    action = nextAction(s, maxFollowUps, defs);
  }

  // Conversational level only: reword the next question to fit what's known.
  let prompt: string | undefined;
  if (action.type === "field" && s.level === 3 && action.field !== "contact" && (s.attempts[action.field] ?? 0) === 0) {
    const def = fieldDef(action.field, defs)!;
    const learned = (s.learned ?? []).map((k) => `${fieldDef(k, defs)?.label}: ${displayValue(k, s.fields[k], defs)}`);
    const { question, meta } = await phrase(def, learned, s.transcript);
    aiLive ||= meta.live;
    prompt = question || undefined;
  }
  return { state: ask(s, action, defs, prompt), aiLive };
}

function ask(s: IntakeState, action: Action, defs: FieldDef[], prompt?: string): IntakeState {
  s.pending = action;
  s.prompt = prompt;
  const def = action.type === "field" ? fieldDef(action.field, defs) : undefined;
  const text =
    action.type === "field" ? prompt ?? def!.question
    : action.type === "extra" ? s.extras[action.index].question
    : "Review and send";
  const reason =
    action.type === "extra" ? s.extras[action.index].reason
    : action.type === "field" ? s.activated.find((a) => a.key === action.field)?.reason
    : undefined;
  s.transcript.push({ role: "assistant", text, field: def?.key, reason, extra: action.type === "extra" || !!reason });
  return s;
}

/**
 * The AI reads a free-text answer and fills any OTHER fields it mentions.
 * Rails: a quote from the person's own words, grounded in this message, and never
 * overwriting what the person typed or confirmed. Returns whether a live model answered.
 */
export async function extractInto(s: IntakeState, msg: string, target: string | null, defs: FieldDef[]): Promise<boolean> {
  const before = new Set(Object.keys(s.fields).filter((k) => s.fields[k].source !== "ai"));
  const { extracted, meta } = await extract(msg, target, s.fields, s.transcript, defs);
  const asFields: Fields = {};
  for (const e of extracted) {
    const def = fieldDef(e.field, defs);
    if (!def || def.kind === "contact" || before.has(def.key)) continue;
    // Placeholder answers ("Unknown", "N/A") are the model admitting it doesn't know: never accept them.
    if (PLACEHOLDER.test(String(e.value).trim())) continue;
    const v = cleanValue(def, def.kind === "multi" ? e.value.split(",").map((x) => x.trim()) : e.value);
    if (v == null) continue;
    // Rails: no evidence, no confidence. If the quote isn't really in what the
    // person wrote, halve confidence so the controller still asks the question.
    let confidence = Math.max(0, Math.min(1, e.confidence));
    if (!hasEvidence(e.quote, msg)) confidence *= 0.5;
    // ...and the quote must actually support THIS value (a number for "people", a time word for "how often").
    if (!isGrounded(def.key, v, e.quote, msg, def.kind)) confidence = Math.min(confidence, MIN_CONFIDENCE * 0.8);
    asFields[def.key] = { value: v, source: "ai", confidence, quote: e.quote?.slice(0, 160) };
  }
  const merged = mergeExtracted(s.fields, asFields);
  s.learned = Object.keys(asFields).filter((k) => merged[k] === asFields[k] && asFields[k].confidence >= MIN_CONFIDENCE);
  s.fields = merged;
  return meta.live;
}

/**
 * Readiness check: could triage score the request? Resolves into a bank question
 * switched on, an AI-written follow-up, or "ready". Returns whether a live model answered.
 */
export async function runReadiness(s: IntakeState, defs: FieldDef[]): Promise<boolean> {
  const { result, meta } = await readiness(s.fields, s.extras, defs, s.activated);
  // Prefer the team's own question for that criterion, if there is one not yet asked.
  const bankQ = !result.ready
    ? defs.find((d) => d.mode === "if_needed" && d.criterion === result.criterion && !isActive(d, s) && !s.fields[d.key])
    : undefined;
  const q = result.question.replace(/\s*\((choice|scale|text|multiple choice|select (all|one)[^)]*)\)\s*$/i, "").trim();
  // Requesters can't judge our resourcing or delivery speed: never follow up on those.
  if (result.criterion === "resources" || result.criterion === "speed") result.ready = true;
  if (result.ready) s.readiness = "ready";
  else if (bankQ) s.activated.push({ key: bankQ.key, reason: result.reason.trim() || `Needed to judge ${result.criterion}.` });
  else if (q) {
    const options = (result.options ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 5);
    const type = result.type === "choice" && options.length >= 2 ? "choice" : result.type === "scale" ? "scale" : "text";
    s.extras.push({
      question: q, reason: result.reason.trim(), criterion: result.criterion, type,
      options: type === "choice" ? options : undefined,
      scale: type === "scale" ? { low: result.scaleLow || "Not at all", high: result.scaleHigh || "Very much" } : undefined,
    });
  } else s.readiness = "ready";
  return meta.live;
}
