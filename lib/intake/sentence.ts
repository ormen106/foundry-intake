// The live sentence on the intake canvas: the record read back as plain English,
// with a blank for each core fact. Pure functions, safe in the browser.
//
//   [3 people] in [Registry] spend [3 hours] [moving information between systems] [once a week], using [Excel].
import { amountText } from "./amount";
import { condOk, fieldDef, type FieldDef, type Fields } from "./schema";

export type Piece =
  | { kind: "text"; text: string }
  | { kind: "blank"; field: string; text: string | null; placeholder: string };

/** The fields that appear as blanks in the sentence. */
export const SENTENCE_FIELDS = ["people", "team", "duration", "shape", "frequency", "tools"] as const;

const SHAPE_PHRASE: Record<string, string> = {
  moving_data: "moving information between systems",
  answering: "answering the same questions",
  chasing: "chasing approvals and sign-offs",
  documents: "writing similar documents",
  finding: "looking for information",
  other: "on this task",
};
const FREQ_PHRASE: Record<string, string> = {
  several_day: "several times a day", daily: "every day", weekly: "every week", monthly: "every month", once: "as a one-off",
};
const PEOPLE_PHRASE: Record<string, string> = { "1": "1 person", "2-5": "2–5 people", "6-20": "6–20 people", "20+": "over 20 people" };
const DURATION_PHRASE: Record<string, string> = { lt15: "under 15 minutes", "15-60": "up to an hour", "1-4h": "1–4 hours", day: "half a day or more" };

/** How one blank reads inside the sentence, or null when it is empty. */
export function blankText(key: string, fields: Fields): string | null {
  const fv = fields[key];
  if (!fv || (Array.isArray(fv.value) ? !fv.value.length : !String(fv.value).trim())) return null;
  const v = String(fv.value);
  if (fv.amount) return amountText(key, fv.amount);
  if (key === "shape") return SHAPE_PHRASE[v] ?? null;
  if (key === "frequency") return FREQ_PHRASE[v] ?? v;
  if (key === "people") return PEOPLE_PHRASE[v] ?? v;
  if (key === "duration") return DURATION_PHRASE[v] ?? v;
  return v.length > 60 ? v.slice(0, 57).trimEnd() + "…" : v;
}

/** The sentence for the current record. Blanks whose question is switched off or doesn't apply are left out. */
export function sentence(fields: Fields, defs: FieldDef[]): Piece[] {
  const on = (k: string) => {
    const d = fieldDef(k, defs);
    return !!d && d.mode !== "off" && condOk(d.when, fields);
  };
  const blank = (field: string, placeholder: string): Piece => ({ kind: "blank", field, text: blankText(field, fields), placeholder });
  const t = (text: string): Piece => ({ kind: "text", text });

  const one = fields.people?.amount ? fields.people.amount.n === 1 : fields.people?.value === "1";
  const out: Piece[] = [];
  if (on("people")) out.push(blank("people", "how many people"), t(" in "));
  else out.push(t("Someone in "));
  out.push(blank("team", "which team"), t(on("people") && !one ? " spend " : " spends "));
  out.push(blank("duration", "how long"), t(" "));
  if (on("shape")) out.push(blank("shape", "doing what"), t(" "));
  else out.push(t("on this task "));
  out.push(blank("frequency", "how often"), t(", using "), blank("tools", "which tools"), t("."));
  return out;
}

/**
 * A plain keyword guess at the kind of task, used when the AI doesn't name one.
 * Most specific first: "chasing sign-offs on spreadsheets" is chasing, not moving data.
 */
const SHAPE_CUES: [string, RegExp][] = [
  ["chasing", /\b(chas(e|es|ing)|sign[- ]?offs?|approvals?|waiting (on|for)|reminders?)\b/i],
  ["answering", /\b(enquir(y|ies)|queries|the same questions?|keep asking|asking us|shared inbox)\b/i],
  ["documents", /\b(letters?|drafting|write up|writing (the|up|letters|reports)|templates?|contracts?)\b/i],
  ["moving_data", /\b(cop(y|ies|ying|ied)|re-?key(ing)?|re-?typ(e|ing)|pasting|spreadsheets?|exports?|imports?|transfer(ring)?|entering (the )?data)\b/i],
  ["finding", /\b(finding|search(ing)?|look(ing)? for|track(ing)? down|locat(e|ing))\b/i],
];

export function guessShape(text: string): { shape: string; quote: string } | null {
  for (const [shape, re] of SHAPE_CUES) {
    const m = text.match(re);
    if (m) return { shape, quote: m[0] };
  }
  return null;
}
