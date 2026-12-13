import "server-only";
import { z } from "zod";
import { CRITERIA, type CriterionKey } from "../config";
import { BASE, displayValue, type FieldDef, type Fields } from "../intake/schema";
import { ASK_ONLY_FIELDS, type Turn } from "../intake/controller";
import { aiObject } from "./provider";
import { mockExtract, mockPhrase, mockReadiness } from "./mock";

// The AI interviewer has exactly three narrow jobs. It never decides whether
// the intake is complete; lib/intake/controller.ts does that.
export const PROMPT_VERSION = "interviewer-v3";

export type Extracted = { field: string; value: string; confidence: number; quote: string };
export type ReadinessResult = {
  ready: boolean;
  criterion: CriterionKey;
  question: string;
  reason: string;
  type: "text" | "choice" | "scale";
  options: string[];
  scaleLow: string;
  scaleHigh: string;
};

// Scale answers (how much / how often) are opinions: only the requester can give them.
// Not extracted: contact; 1–5 scale answers (opinions only the requester can give);
// "if needed" questions (they exist to be ASKED when triage needs them, so guessing them defeats the point).
// Ask-only fields (urgency, owner, source…) are about the request, not the problem: never offered to the model.
const extractable = (defs: FieldDef[]) =>
  defs.filter((f) => f.kind !== "contact" && f.kind !== "scale" && (f.mode === "always" || f.mode === "later") && !ASK_ONLY_FIELDS.has(f.key));

const describeFields = (defs: FieldDef[]) =>
  extractable(defs).map(
    (f) => `- ${f.key}: ${f.extractHint}${f.options ? ` Allowed values: ${f.options.map((o) => `"${o.value}" (${o.label})`).join(", ")}` : ""}`,
  ).join("\n");

const known = (fields: Fields) =>
  Object.entries(fields)
    .filter(([k]) => k !== "contact")
    .map(([k, v]) => `${k} = ${displayValue(k, v)}${v.source === "ai" ? " (AI guess)" : ""}`)
    .join("\n") || "(nothing yet)";

const recent = (t: Turn[]) => t.slice(-8).map((x) => `${x.role === "user" ? "Staff" : "Assistant"}: ${x.text}`).join("\n");

/** 1. Read the latest answer and pull out any fields it contains. */
export async function extract(message: string, target: string | null, fields: Fields, transcript: Turn[], defs: FieldDef[] = BASE) {
  // Offer only fields still open: not the one being answered (stored as typed) and
  // nothing the person has already answered. This keeps the model looking for OTHER facts.
  const open = extractable(defs).filter((f) => f.key !== target && !(fields[f.key] && fields[f.key].source !== "ai"));
  if (!open.length) return { extracted: [] as Extracted[], meta: { model: "none", ms: 0, live: false } };
  const keys = open.map((f) => f.key) as [string, ...string[]];
  const { data, meta } = await aiObject({
    name: "extraction",
    tier: "fast",
    temperature: 0,
    schema: z.object({
      extracted: z.array(
        z.object({
          field: z.enum(keys),
          value: z.string().describe("For multi-value fields, comma-separated allowed values"),
          confidence: z.number().describe("0 to 1"),
          quote: z.string().describe("The shortest exact phrase (2–8 words) from the latest message that states this value"),
        }),
      ),
    }),
    system:
      "You extract facts for a university AI Foundry intake form from what a staff member writes. " +
      "Only extract what the message actually says or very strongly implies. If a field is not mentioned, leave it out entirely — never fill a field with a default. " +
      "Use exactly the allowed values for choice fields (pick the value whose label matches, e.g. '2 hours' is \"1-4h\"). " +
      "The quote must be the shortest phrase (2–8 words) copied word-for-word from the latest message that states the value — never the whole message. " +
      "If you cannot point to such a phrase, do not return the field. Never return 'none' or 'not sure': if something isn't mentioned, leave the field out. " +
      "For team and tools, use the person's own words (e.g. 'shared inbox'), not a department you guess. For how many people, only answer if a number or 'I/me' is stated. " +
      "Confidence: 0.9 if explicit, 0.6 if implied, lower if a guess. Do not extract names or emails.",
    prompt:
      `Open fields (only these can be returned):\n${describeFields(open)}\n\nConversation so far:\n${recent(transcript)}\n\n` +
      `Latest message:\n"""${message}"""\n\n` +
      "A single answer often contains facts for SEVERAL fields (how often, how many people, how long, which systems, what data). " +
      "Go through every open field and return each one the message gives information about.",
    mock: () => ({ extracted: mockExtract(message, target).filter((e) => keys.includes(e.field)) }),
  });
  return { extracted: data.extracted, meta };
}

/** 2. Phrase the next question naturally (the controller already chose the field). */
export async function phrase(def: FieldDef, acknowledged: string[], transcript: Turn[], alsoAsk?: FieldDef) {
  const { data, meta } = await aiObject({
    name: "question",
    tier: "fast",
    schema: z.object({ question: z.string() }),
    system:
      "You write the title of the next question on LSBU's AI Foundry intake form, tailored to what the staff member already said. " +
      "It is a form heading, not a chat message: no greeting, no acknowledgement, no 'thanks'. " +
      "Plain British English, no jargon, at most 16 words, exactly one question mark. Keep the meaning of the standard wording.",
    prompt:
      `Recent conversation:\n${recent(transcript)}\n\nJust learned: ${acknowledged.join("; ") || "nothing new"}\n\n` +
      `Ask about: ${def.label} — standard wording: "${def.question}" (${def.extractHint})` +
      (alsoAsk ? `\nYou may also ask about ${alsoAsk.label} ("${alsoAsk.question}") in the same sentence.` : ""),
    mock: () => ({ question: mockPhrase(def.key, acknowledged) }),
  });
  return { question: data.question.trim(), meta };
}

/** 3. Readiness check (Adaptive): could a triager score all five criteria? If not, propose ONE question. */
export async function readiness(
  fields: Fields,
  asked: { question: string; answer?: string }[],
  defs: FieldDef[] = BASE,
  activated: { key: string }[] = [],
) {
  // Bank questions already switched on count as asked, so they aren't repeated.
  const bankAsked = activated.map((a) => {
    const d = defs.find((x) => x.key === a.key);
    return { question: d?.question ?? a.key, answer: fields[a.key] ? displayValue(a.key, fields[a.key], defs) : undefined };
  });
  const all = [...asked, ...bankAsked];
  const criteria = CRITERIA.map((c) => c.key) as [CriterionKey, ...CriterionKey[]];
  const { data, meta } = await aiObject({
    name: "readiness",
    tier: "fast",
    temperature: 0,
    schema: z.object({
      ready: z.boolean(),
      criterion: z.enum(criteria),
      question: z.string(),
      reason: z.string(),
      type: z.enum(["text", "choice", "scale"]),
      options: z.array(z.string()).describe("2–5 short options if type is choice, else empty"),
      scaleLow: z.string().describe("Label for 1 if type is scale, else empty"),
      scaleHigh: z.string().describe("Label for 5 if type is scale, else empty"),
    }),
    system:
      "Context: London South Bank University (LSBU), a UK university. Its AI Foundry delivers small automation and AI improvements for staff and students. " +
      "Use university language (students, staff, schools, departments) — never 'company', 'revenue' or 'customers'.\n" +
      "You check whether an AI Foundry intake form has enough detail for a triage panel to score five criteria: " +
      "strategic alignment, benefit potential, complexity, resource requirements, speed to value. " +
      "If one criterion cannot be judged sensibly, propose ONE short form question (max 16 words) that would fix it, and say why in one short sentence " +
      "(e.g. 'Needed to judge complexity'). Prefer an easy-to-answer format: 'choice' with 2–5 options when answers are predictable, " +
      "'scale' (1–5) for how much/how likely, otherwise 'text'. Do not ask for personal data. Do not repeat or rephrase earlier questions, and treat 'Not sure' as an answer. " +
      "Only ask when the answer would change a score by at least one point; if all five can be judged roughly, set ready=true. " +
      "Ask ONLY about benefit, complexity or strategic alignment. Resource requirements and speed to value are judged by the Foundry team: never ask the requester about effort, hours to build, cost or timescales. " +
      "If the request is clearly an IT fault, something an existing tool already does, or far too big for small projects, set ready=true.",
    prompt:
      `Intake so far:\n${known(fields)}\n\nFollow-up questions already asked:\n${all.map((a) => `Q: ${a.question}\nA: ${a.answer ?? "(none)"}`).join("\n") || "(none)"}`,
    mock: () => mockReadiness(fields, all.length),
  });
  return { result: data, meta };
}
