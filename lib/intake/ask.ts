// Question rounds after sending: the Foundry (or, if an admin allows it, the AI)
// asks a few tap-to-answer questions; answers to bank questions go back into the record.
// Pure functions, safe in the browser.
import { cleanValue, condOk, displayValue, fieldDef, optionLabel, type FieldDef, type Fields, type Option } from "./schema";

export const MAX_ASK_QUESTIONS = 3;

/** One question in a round. With `key` it is the bank question of that name; otherwise written for this request. */
export type AskQ = {
  id: string;
  key?: string;
  title: string;
  kind: "choice" | "scale" | "text";
  options?: Option[];
  scale?: { low: string; high: string };
  reason?: string;
};
export type AskAnswer = { id: string; value: string };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A question for a bank field, with the team's current wording. */
export function bankAsk(d: FieldDef, reason?: string): AskQ | null {
  if (!["choice", "scale", "text"].includes(d.kind)) return null;
  return { id: d.key, key: d.key, title: d.question, kind: d.kind as AskQ["kind"], options: d.options, scale: d.scale, reason };
}

/** Clean a round sent from the browser: known bank questions take their definition from the bank; others are plain questions. */
export function cleanAsk(raw: unknown, defs: FieldDef[]): AskQ[] {
  if (!Array.isArray(raw)) return [];
  const out: AskQ[] = [];
  for (const r of raw.slice(0, 20) as Partial<AskQ>[]) {
    if (out.length >= MAX_ASK_QUESTIONS) break;
    if (!r || typeof r !== "object") continue;
    const reason = str(r.reason, 160) || undefined;
    const d = r.key ? fieldDef(r.key, defs) : undefined;
    const title = str(r.title, 200);
    if (d) {
      const q = bankAsk(d, reason);
      if (q && !out.some((x) => x.key === d.key)) out.push({ ...q, title: title || q.title });
      continue;
    }
    if (!title) continue;
    const options = Array.isArray(r.options) ? r.options.map((o) => str(typeof o === "string" ? o : o?.label, 60)).filter(Boolean).slice(0, 5) : [];
    const kind = r.kind === "choice" && options.length >= 2 ? "choice" : r.kind === "scale" ? "scale" : "text";
    out.push({
      id: `q${out.length + 1}`, title, kind, reason,
      options: kind === "choice" ? options.map((o) => ({ value: o, label: o })) : undefined,
      scale: kind === "scale" ? { low: str(r.scale?.low, 40) || "Not at all", high: str(r.scale?.high, 40) || "Very much" } : undefined,
    });
  }
  return out;
}

/** The answer as the team reads it. */
export function answerText(q: AskQ, value: string, defs: FieldDef[]): string {
  if (q.key) return displayValue(q.key, { value, source: "user", confidence: 1 }, defs);
  if (q.kind === "scale" && /^[1-5]$/.test(value)) return `${value} / 5`;
  return value;
}

/** Answers that belong in the record (bank questions), cleaned against their definitions. */
export function answersToFields(qs: AskQ[], answers: AskAnswer[], defs: FieldDef[]): Fields {
  const out: Fields = {};
  for (const q of qs) {
    const a = answers.find((x) => x.id === q.id);
    const d = q.key ? fieldDef(q.key, defs) : undefined;
    if (!a || !d || a.value === "Not sure") continue;
    const v = cleanValue(d, a.value);
    if (v != null) out[d.key] = { value: v, source: "user", confidence: 1 };
  }
  return out;
}

/** Details asked after sending (mode "later") that apply to this request and are still missing. */
export function laterMissing(fields: Fields, defs: FieldDef[]): FieldDef[] {
  return defs.filter((d) => d.mode === "later" && condOk(d.when, fields) && !fields[d.key]);
}

export { optionLabel };
