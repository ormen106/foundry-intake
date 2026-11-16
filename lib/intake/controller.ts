// The intake controller: plain, deterministic code. It decides WHAT is asked
// next. The AI only helps (reading answers to pre-fill other fields, phrasing,
// and choosing follow-up questions). The AI can never end the intake.
import { BASE, condOk, type FieldDef, type Fields } from "./schema";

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
  if (d.mode === "off" || !condOk(d.when, s.fields)) return false;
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
