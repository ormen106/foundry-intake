// The intake controller: plain, deterministic code. It decides WHAT is asked
// next. The AI only helps (reading answers to pre-fill other fields, phrasing,
// and choosing follow-up questions). The AI can never end the intake.
import { bandFor, cleanAmount } from "./amount";
import { BASE, cleanValue, condOk, fieldDef, type FieldDef, type Fields } from "./schema";

export type Level = 0 | 1 | 2 | 3;

/** Log of what was asked and answered (stored for audit). */
export type Turn = {
  role: "assistant" | "user";
  text: string;
  field?: string;
  reason?: string;
  extra?: boolean;
};

/** A follow-up question written by the AI when no bank question fits. */
export type Extra = {
  question: string;
  reason: string;
  criterion: string;
  type: "text" | "choice" | "scale";
  options?: string[];
  scale?: { low: string; high: string };
  answer?: string;
};

export type IntakeState = {
  level: Level;
  fields: Fields;
  transcript: Turn[];
  attempts: Record<string, number>;
  extras: Extra[];
  /** If-needed bank questions switched on by the readiness check, with the reason. */
  activated: { key: string; reason: string }[];
  readiness: "unknown" | "ready";
  pending: Action | null;
  /** Question wording for the pending field (AI-reworded at level 3). */
  prompt?: string;
  /** Fields the AI picked up from the last answer. */
  learned?: string[];
};

export type Action =
  | { type: "field"; field: string }
  | { type: "readiness" }
  | { type: "extra"; index: number }
  | { type: "confirm" };

/** Below this confidence an AI-extracted value doesn't count as answered. */
export const MIN_CONFIDENCE = 0.5;

export function initialState(level: Level): IntakeState {
  return { level, fields: {}, transcript: [], attempts: {}, extras: [], activated: [], readiness: "unknown", pending: null };
}

/** Is this question part of the form right now? */
export function isActive(d: FieldDef, s: Pick<IntakeState, "level" | "fields" | "activated">): boolean {
  if (d.mode === "off" || d.mode === "later" || !condOk(d.when, s.fields)) return false;
  if (d.mode === "if_needed") return s.level < 2 || (s.activated ?? []).some((a) => a.key === d.key);
  return true;
}

export function isFilled(def: FieldDef, fields: Fields): boolean {
  const fv = fields[def.key];
  if (!fv) return false;
  const empty = Array.isArray(fv.value) ? fv.value.length === 0 : !String(fv.value).trim();
  if (empty) return false;
  if (fv.source === "ai" && def.alwaysAsk) return false;
  return fv.source !== "ai" || fv.confidence >= MIN_CONFIDENCE;
}

/** Required questions still unanswered (contact is always asked last). */
export function missingFields(s: Pick<IntakeState, "level" | "fields" | "activated">, defs: FieldDef[] = BASE): FieldDef[] {
  return defs.filter((d) => d.key !== "contact" && d.required && isActive(d, s) && !isFilled(d, s.fields));
}

export function completeness(s: Pick<IntakeState, "level" | "fields" | "activated">, defs: FieldDef[] = BASE): number {
  const req = defs.filter((d) => d.required && isActive(d, s));
  return req.filter((d) => isFilled(d, s.fields)).length / Math.max(1, req.length);
}

/** Follow-ups used so far: AI-written extras plus activated bank questions. */
export const followUpsUsed = (s: IntakeState) => s.extras.length + (s.activated?.length ?? 0);

export function nextAction(s: IntakeState, maxFollowUps: number, defs: FieldDef[] = BASE): Action {
  const missing = missingFields(s, defs);
  if (missing.length) return { type: "field", field: missing[0].key };
  if (s.level >= 2 && s.readiness !== "ready") {
    const open = s.extras.findIndex((e) => e.answer === undefined);
    if (open >= 0) return { type: "extra", index: open };
    if (followUpsUsed(s) < maxFollowUps) return { type: "readiness" };
  }
  const contact = defs.find((d) => d.key === "contact");
  if (contact && !isFilled(contact, s.fields)) return { type: "field", field: "contact" };
  return { type: "confirm" };
}

/**
 * The team's own question for a criterion triage is unsure about, if one is not yet asked.
 * Questions for this kind of task (with a branch condition that holds) come before general ones.
 */
export function pickBankQuestion(s: Pick<IntakeState, "level" | "fields" | "activated">, criterion: string, defs: FieldDef[] = BASE): FieldDef | undefined {
  const open = defs.filter(
    (d) => d.mode === "if_needed" && d.criterion === criterion && condOk(d.when, s.fields) && !isActive(d, s) && !s.fields[d.key],
  );
  return open.find((d) => d.when) ?? open[0];
}

/** Merge AI-extracted values without overwriting anything the person typed or confirmed. */
export function mergeExtracted(fields: Fields, extracted: Fields): Fields {
  const out = { ...fields };
  for (const [k, v] of Object.entries(extracted)) {
    const cur = out[k];
    if (cur && cur.source !== "ai") continue;
    if (cur && cur.confidence > v.confidence) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Rails: the AI must point at a SHORT phrase the person actually wrote.
 * Quoting the whole answer (or a long chunk of it) proves nothing, so it doesn't count.
 */
export const MAX_QUOTE_WORDS = 12;
export function hasEvidence(quote: string | undefined, message: string): boolean {
  const words = (quote ?? "").toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  if (!words.length || words.length > MAX_QUOTE_WORDS) return false;
  const m = message.toLowerCase();
  return words.filter((w) => m.includes(w)).length / words.length >= 0.6;
}

/**
 * Fields the AI never fills from a problem description. They are about the
 * request itself (how urgent, who will own it, where the idea came from), so
 * only the requester can answer them. Measured: almost every AI value for these
 * in the evaluation was a guess (e.g. urgency "soon" from nothing).
 */
export const ASK_ONLY_FIELDS = new Set(["urgency", "deadline", "owner", "source", "contact"]);

/** "None" and "Not sure" are never inferred: not mentioning something is not evidence that it's absent. */
const NEGATIVE = new Set(["none", "unsure", "not sure", "no"]);

/**
 * The words a quote must contain before a value for that field can be believed.
 * A quote about "payroll staff" says nothing about how many people or how long.
 */
const CUES: Record<string, RegExp> = {
  frequency: /\b(every|each|daily|weekly|monthly|annual(ly)?|yearly|termly|week|weeks|month|months|day|days|year|term|semester|season|morning|monday|tuesday|wednesday|thursday|friday|once|twice|times?|hourly|constantly|regularly)\b/,
  people: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|dozen|dozens|couple|few|several|both|i|me|my|myself|alone|only me|just me|whole team|all of us)\b/,
  duration: /\b(\d+|minute|minutes|mins?|hour|hours|hrs?|half|day|days|week|seconds?|quick|quarter|an hour|morning|afternoon)\b/,
  data: /\b(staff|employee|employees|personal|hr|payroll|salary|salaries|student|students|learner|applicant|applicants|budget|budgets|finance|financial|invoice|invoices|payment|payments|bank|supplier|suppliers|cost|costs|money|certificates?|records?|names?|addresses?|marks|grades)\b/,
};

/**
 * Rails, part 2: is an extracted value grounded in what the person wrote?
 * Deterministic and unit-tested. A value that fails is kept as a low-confidence
 * hint on the card, so the question is still asked properly.
 */
export function isGrounded(field: string, value: string | string[], quote: string | undefined, message: string, kind?: string): boolean {
  if (ASK_ONLY_FIELDS.has(field)) return false;
  const values = (Array.isArray(value) ? value : [value]).map((v) => String(v).trim().toLowerCase());
  if (!values.length || values.some((v) => NEGATIVE.has(v))) return false;
  const q = (quote ?? "").toLowerCase();
  const cue = CUES[field];
  if (cue && !cue.test(q)) return false;
  // Free-text values (team, tools) must use the person's own words, not a label the model chose.
  if (kind === "text") {
    const m = message.toLowerCase();
    const words = values.join(" ").match(/[a-z0-9]{3,}/g) ?? values.join(" ").match(/[a-z0-9]{2,}/g) ?? [];
    if (!words.length || words.filter((w) => m.includes(w.replace(/(ing|s)$/, ""))).length / words.length < 0.5) return false;
  }
  return true;
}

/** Keep only answers whose branch still applies (e.g. drop 'people' for one-off tasks). */
export function finalFields(fields: Fields, defs: FieldDef[] = BASE): Fields {
  return Object.fromEntries(
    Object.entries(fields).filter(([k]) => {
      const d = defs.find((x) => x.key === k);
      return d ? condOk(d.when, fields) : false;
    }),
  );
}

export function isComplete(s: Pick<IntakeState, "level" | "fields" | "activated">, defs: FieldDef[] = BASE): boolean {
  return defs.every((d) => !d.required || !isActive(d, s) || isFilled(d, s.fields));
}

/**
 * Re-validate a draft's values on the server (never trust the browser's state):
 * only fields whose branch still applies, each cleaned against its definition.
 * An exact amount wins over the band sent with it: the band is recomputed.
 */
export function cleanFields(raw: Fields, defs: FieldDef[] = BASE): Fields {
  const fields: Fields = {};
  for (const [k, v] of Object.entries(finalFields(raw, defs))) {
    const def = fieldDef(k, defs);
    const amount = def && v.amount ? cleanAmount(k, v.amount) : null;
    const clean = def ? (amount ? bandFor(k, amount) : cleanValue(def, v.value)) : null;
    if (def && clean != null) {
      fields[k] = {
        value: clean,
        ...(amount ? { amount } : {}),
        source: v.source === "ai" ? "ai" : v.source === "confirmed" ? "confirmed" : "user",
        confidence: Math.max(0, Math.min(1, Number(v.confidence) || 0)),
        quote: v.quote ? String(v.quote).slice(0, 200) : undefined,
      };
    }
  }
  return fields;
}
