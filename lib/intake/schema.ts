// The question bank: every field an opportunity record can hold.
//
// Base fields come from the client's Project Overview. The Foundry team can
// edit wording, switch optional questions on/off, mark them "if needed", and
// add their own (Admin → Questions). Everything here is plain data, so the
// bank can be stored, edited and sent to the browser.
import { BUSINESS_AREAS, type CriterionKey } from "../config";
import { amountText, type Amount } from "./amount";

export type FieldKind = "text" | "choice" | "multi" | "scale" | "date" | "contact";
export type Option = { value: string; label: string };
export type ScaleLabels = { low: string; high: string };
/** always: asked every time · if_needed: asked when triage would be unsure (or when AI is off) · off: never */
/** always: asked in the form · if_needed: asked when triage would be unsure · later: asked after sending · off. */
export type Mode = "always" | "if_needed" | "later" | "off";
/** Show a field only when another field has (or lacks) a value. */
export type Cond = { field: string; is?: string; not?: string; includesAny?: string[] };

export type FieldValue = {
  value: string | string[];
  source: "user" | "ai" | "confirmed";
  confidence: number; // 0–1
  quote?: string; // the requester's words the AI based this on
  /** The exact number the person gave (how often / how many / how long). `value` then holds its band. */
  amount?: Amount;
};
export type Fields = Record<string, FieldValue>;

export type FieldDef = {
  key: string;
  label: string;
  question: string;
  help?: string;
  kind: FieldKind;
  options?: Option[];
  exclusive?: string[];
  scale?: ScaleLabels;
  placeholder?: string;
  required: boolean;
  mode: Mode;
  /** Required by the client brief: wording can change, but it can't be switched off. */
  locked?: boolean;
  /** The AI may draft it, but the person must confirm it in their own words. */
  alwaysAsk?: boolean;
  when?: Cond;
  /** Which triage criterion this question helps judge (used for if-needed questions). */
  criterion?: CriterionKey;
  extractHint: string;
  custom?: boolean;
};

export const BASE_FIELDS: FieldDef[] = [
  {
    key: "problem", label: "Problem", kind: "text", required: true, mode: "always", locked: true,
    question: "What's slowing you or your team down?",
    help: "Describe what happens today and what goes wrong. You don't need to suggest a solution.",
    placeholder: "e.g. Every Monday three of us copy enrolment numbers from separate spreadsheets into one report…",
    extractHint: "The core problem or task in one or two sentences, in the requester's words.",
  },
  {
    key: "shape", label: "Kind of task", kind: "choice", required: false, mode: "always",
    question: "What's it most like?",
    help: "Pick the closest. 'Something else' is fine.",
    options: [
      { value: "moving_data", label: "Moving information between systems" },
      { value: "answering", label: "Answering the same questions" },
      { value: "chasing", label: "Chasing approvals or sign-offs" },
      { value: "documents", label: "Writing similar documents" },
      { value: "finding", label: "Finding information" },
      { value: "other", label: "Something else" },
    ],
    extractHint:
      "The kind of task. moving_data = copying, re-keying or moving data between spreadsheets or systems; answering = replying to repeated questions or enquiries; " +
      "chasing = chasing people for approvals, sign-offs or returns; documents = writing similar letters, reports or documents; finding = searching for information spread across places. " +
      "Only if clear; never 'other'.",
  },
  {
    key: "team", label: "Team affected", kind: "text", required: true, mode: "always", locked: true,
    question: "Which team or role deals with this?",
    extractHint: "The team, department or job role that experiences the problem.",
  },
  {
    key: "business_area", label: "Business area", kind: "choice", required: true, mode: "always", locked: true,
    question: "Which part of the university is this in?",
    options: BUSINESS_AREAS.map((b) => ({ value: b, label: b })),
    extractHint: `One of: ${BUSINESS_AREAS.join(", ")}.`,
  },
  {
    key: "frequency", label: "How often", kind: "choice", required: true, mode: "always", locked: true,
    question: "How often does this come up?",
    options: [
      { value: "several_day", label: "Several times a day" },
      { value: "daily", label: "Daily" },
      { value: "weekly", label: "Weekly" },
      { value: "monthly", label: "Monthly" },
      { value: "once", label: "It's a one-off" },
    ],
    extractHint: "How often the task happens. 'every Monday' or 'each week' = weekly; 'every month', 'monthly' or 'month end' = monthly; 'dozens of times a day' = several_day.",
  },
  {
    key: "people", label: "People involved", kind: "choice", required: true, mode: "always", locked: true,
    question: "How many people deal with it?",
    options: [
      { value: "1", label: "Just me" },
      { value: "2-5", label: "2 – 5" },
      { value: "6-20", label: "6 – 20" },
      { value: "20+", label: "More than 20" },
    ],
    when: { field: "frequency", not: "once" },
    extractHint: "How many people do this task.",
  },
  {
    key: "duration", label: "Time each time", kind: "choice", required: true, mode: "always", locked: true,
    question: "Each time, roughly how long does it take?",
    options: [
      { value: "lt15", label: "Under 15 minutes" },
      { value: "15-60", label: "15 minutes to an hour" },
      { value: "1-4h", label: "1 – 4 hours" },
      { value: "day", label: "Half a day or more" },
    ],
    extractHint: "Time per occurrence, per person. 'a few minutes' = lt15; 'half an hour' = 15-60; '2 hours' = 1-4h; 'all morning', 'a day', 'most of two days' = day.",
  },
  {
    key: "tools", label: "Tools and systems", kind: "text", required: true, mode: "always", locked: true,
    question: "Which tools or systems are involved?",
    help: "For example Excel, SharePoint, email or an in-house system. 'Not sure' is fine.",
    extractHint: "Named tools, spreadsheets or systems used today.",
  },
  {
    key: "data", label: "Sensitive data", kind: "multi", required: true, mode: "always", locked: true,
    question: "Does it involve any of these?",
    help: "Select all that apply. Don't include any real data.",
    exclusive: ["none", "unsure"],
    options: [
      { value: "staff", label: "Staff personal information" },
      { value: "students", label: "Student personal information" },
      { value: "financial", label: "Financial information" },
      { value: "none", label: "None of these" },
      { value: "unsure", label: "Not sure" },
    ],
    extractHint: "staff | students | financial | none | unsure. Only if clearly stated.",
  },
  {
    key: "outcome", label: "Desired outcome", kind: "text", required: true, mode: "always", locked: true, alwaysAsk: true,
    question: "If this were fixed, what would be different?",
    extractHint: "The desired outcome or benefit if solved.",
  },
  {
    key: "impact", label: "Expected difference", kind: "scale", required: true, mode: "always",
    question: "How much difference would fixing this make to your team?",
    scale: { low: "A little", high: "A great deal" },
    criterion: "benefit",
    extractHint: "1–5, only if the person clearly says how big a difference it would make.",
  },
  {
    key: "data_access", label: "Data access", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    question: "Can the information be exported from those systems?",
    options: [
      { value: "export", label: "Yes, to Excel or CSV" },
      { value: "api", label: "There's an integration or API" },
      { value: "manual", label: "Only by copying it by hand" },
      { value: "unsure", label: "Not sure" },
    ],
    extractHint: "Only if they explicitly say whether data can be exported, downloaded or accessed through an integration. Using email is NOT evidence.",
  },
  {
    key: "errors", label: "Mistakes and rework", kind: "scale", required: true, mode: "if_needed", criterion: "benefit",
    question: "How often does this lead to mistakes or rework?",
    scale: { low: "Rarely", high: "All the time" },
    extractHint: "1–5 only if the person says how often mistakes happen.",
  },
  {
    key: "beneficiaries", label: "Who benefits", kind: "choice", required: true, mode: "if_needed", criterion: "strategic",
    question: "Who would notice the improvement most?",
    options: [
      { value: "students", label: "Students" },
      { value: "team", label: "Staff in my team" },
      { value: "departments", label: "Other departments" },
      { value: "leadership", label: "Senior leadership" },
      { value: "external", label: "External partners" },
    ],
    extractHint: "Who mainly benefits.",
  },
  // Questions for one kind of task (see 'shape'). Asked when triage would be unsure about their criterion, or to everyone with follow-ups off.
  {
    key: "md_layout", label: "Layout changes", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "moving_data" },
    question: "Does the layout of the information change from one time to the next?",
    options: [
      { value: "no", label: "No, it's always the same" },
      { value: "sometimes", label: "Sometimes" },
      { value: "often", label: "Often" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "md_users", label: "Who uses the result", kind: "choice", required: true, mode: "if_needed", criterion: "strategic",
    when: { field: "shape", is: "moving_data" },
    question: "Who uses the finished result?",
    options: [
      { value: "team", label: "My team" },
      { value: "departments", label: "Other departments" },
      { value: "leadership", label: "Senior leadership" },
      { value: "students", label: "Students" },
      { value: "external", label: "External partners or regulators" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ans_volume", label: "Questions a week", kind: "choice", required: true, mode: "if_needed", criterion: "benefit",
    when: { field: "shape", is: "answering" },
    question: "Roughly how many of these questions come in a week?",
    options: [
      { value: "lt10", label: "Fewer than 10" },
      { value: "10-50", label: "10 – 50" },
      { value: "50-200", label: "50 – 200" },
      { value: "200+", label: "More than 200" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ans_repeat", label: "Same questions", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "answering" },
    question: "Are most of them the same handful of questions?",
    options: [
      { value: "mostly", label: "Yes, mostly the same" },
      { value: "half", label: "About half" },
      { value: "varied", label: "No, they vary a lot" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ans_written", label: "Answers written down", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "answering" },
    question: "Are the answers written down anywhere?",
    options: [
      { value: "one_place", label: "Yes, in one place" },
      { value: "scattered", label: "Partly, in several places" },
      { value: "heads", label: "No, people just know them" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ans_who", label: "Who asks", kind: "choice", required: true, mode: "if_needed", criterion: "strategic",
    when: { field: "shape", is: "answering" },
    question: "Who mostly asks?",
    options: [
      { value: "students", label: "Students" },
      { value: "applicants", label: "Applicants" },
      { value: "staff", label: "Staff" },
      { value: "external", label: "People outside the university" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ch_signoffs", label: "Sign-offs", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "chasing" },
    question: "How many people need to sign off each one?",
    options: [
      { value: "1", label: "One" },
      { value: "2-3", label: "Two or three" },
      { value: "4+", label: "Four or more" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ch_late", label: "When it's late", kind: "choice", required: true, mode: "if_needed", criterion: "benefit",
    when: { field: "shape", is: "chasing" },
    question: "What happens when it's late?",
    options: [
      { value: "minor", label: "Nothing serious" },
      { value: "delays", label: "Delays for students or staff" },
      { value: "risk", label: "Money, compliance or reputation is at risk" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "ch_tracking", label: "Tracking who's late", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "chasing" },
    question: "How do you know who is late today?",
    options: [
      { value: "spreadsheet", label: "A spreadsheet" },
      { value: "email", label: "Searching email" },
      { value: "memory", label: "We remember" },
      { value: "system", label: "A system tells us" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "doc_repeat", label: "Repeated text", kind: "choice", required: true, mode: "if_needed", criterion: "benefit",
    when: { field: "shape", is: "documents" },
    question: "How much of each document is the same text?",
    options: [
      { value: "most", label: "Almost all of it" },
      { value: "half", label: "About half" },
      { value: "little", label: "Very little" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "doc_template", label: "Template", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "documents" },
    question: "Is there a template today?",
    options: [
      { value: "yes", label: "Yes" },
      { value: "partly", label: "Partly" },
      { value: "no", label: "No" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "doc_check", label: "Checked before sending", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "documents" },
    question: "Does someone check each one before it goes out?",
    options: [
      { value: "always", label: "Yes, always" },
      { value: "sometimes", label: "Sometimes" },
      { value: "no", label: "No" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "find_places", label: "Places to look", kind: "choice", required: true, mode: "if_needed", criterion: "benefit",
    when: { field: "shape", is: "finding" },
    question: "How many places do you have to look?",
    options: [
      { value: "1-2", label: "One or two" },
      { value: "3-5", label: "Three to five" },
      { value: "6+", label: "Six or more" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "find_latest", label: "Latest version", kind: "choice", required: true, mode: "if_needed", criterion: "complexity",
    when: { field: "shape", is: "finding" },
    question: "How do you know you've found the latest version?",
    options: [
      { value: "clear", label: "It's always clear" },
      { value: "ask", label: "We check with colleagues" },
      { value: "unsure", label: "Often we can't be sure" },
    ],
    extractHint: "Only if clearly stated.",
  },
  {
    key: "urgency", label: "Urgency", kind: "choice", required: true, mode: "always", locked: true,
    question: "Is there a deadline?",
    options: [
      { value: "none", label: "No" },
      { value: "soon", label: "Not a fixed date, but soon" },
      { value: "deadline", label: "Yes, a fixed date" },
    ],
    extractHint: "none | soon | deadline.",
  },
  {
    key: "deadline", label: "Deadline", kind: "date", required: true, mode: "later", locked: true,
    question: "What's the date?",
    when: { field: "urgency", is: "deadline" },
    extractHint: "A date in YYYY-MM-DD if a fixed deadline is given.",
  },
  {
    key: "owner", label: "Business owner", kind: "text", required: true, mode: "later", locked: true,
    question: "Who could own the solution in your area?",
    help: "A name or job role. 'Not sure' is fine.",
    extractHint: "A person or role who could own the solution day to day.",
  },
  {
    key: "tester", label: "Tester", kind: "text", required: true, mode: "off", criterion: "resources",
    question: "Who could help test a solution?",
    help: "A name or job role. 'Not sure' is fine.",
    extractHint: "A person or role who could test a solution.",
  },
  {
    key: "source", label: "Source", kind: "choice", required: true, mode: "later", locked: true,
    question: "How did this idea come up?",
    options: [
      { value: "individual", label: "My own idea" },
      { value: "team", label: "Team conversation" },
      { value: "hackathon", label: "Foundry hackathon" },
      { value: "workshop", label: "Workshop" },
    ],
    extractHint: "Only if they say it came from a hackathon, workshop or team discussion.",
  },
  {
    key: "contact", label: "Contact", kind: "contact", required: true, mode: "always", locked: true,
    question: "Who should we reply to?",
    extractHint: "Never extract.",
  },
];

// ---------- the team's edits ----------

export type QuestionOverride = { question?: string; help?: string; label?: string; mode?: Mode; optionLabels?: Record<string, string> };
export type CustomQuestion = {
  key: string; label: string; question: string; help?: string;
  kind: "text" | "choice" | "scale"; options?: string[]; scale?: ScaleLabels; mode: Mode; criterion?: CriterionKey;
};
export type QuestionBank = { overrides: Record<string, QuestionOverride>; custom: CustomQuestion[] };
export const EMPTY_BANK: QuestionBank = { overrides: {}, custom: [] };

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "option";

/** Apply the team's edits to the base fields. Locked fields keep their mode; option VALUES never change (scoring uses them). */
export function resolveFields(bank: QuestionBank = EMPTY_BANK): FieldDef[] {
  const base = BASE_FIELDS.map((d) => {
    const o = bank.overrides[d.key];
    if (!o) return d;
    return {
      ...d,
      question: o.question?.trim() || d.question,
      help: o.help === undefined ? d.help : o.help.trim() || undefined,
      label: o.label?.trim() || d.label,
      mode: d.locked ? d.mode : o.mode ?? d.mode,
      options: d.options?.map((op) => ({ ...op, label: o.optionLabels?.[op.value]?.trim() || op.label })),
    };
  });
  const custom: FieldDef[] = bank.custom.map((c) => ({
    key: c.key, label: c.label, question: c.question, help: c.help, kind: c.kind, mode: c.mode, criterion: c.criterion,
    required: true, custom: true,
    options: c.kind === "choice" ? (c.options ?? []).map((l) => ({ value: slug(l), label: l })) : undefined,
    scale: c.kind === "scale" ? c.scale ?? { low: "Low", high: "High" } : undefined,
    extractHint: c.question,
  }));
  const i = base.findIndex((d) => d.key === "source");
  return [...base.slice(0, i), ...custom, ...base.slice(i)];
}

export const BASE = resolveFields();

// ---------- helpers ----------

export const fieldDef = (key: string, defs: FieldDef[] = BASE) => defs.find((f) => f.key === key);

export function condOk(c: Cond | undefined, f: Fields): boolean {
  if (!c) return true;
  const v = f[c.field]?.value;
  const vals = Array.isArray(v) ? v : v == null ? [] : [v];
  if (c.is !== undefined && !vals.includes(c.is)) return false;
  if (c.not !== undefined && vals.includes(c.not)) return false;
  if (c.includesAny && !c.includesAny.some((x) => vals.includes(x))) return false;
  return true;
}

/** Fields whose branch condition holds (ignores mode). */
export const visibleFields = (f: Fields, defs: FieldDef[] = BASE) => defs.filter((d) => condOk(d.when, f));

export function optionLabel(key: string, v: string, defs: FieldDef[] = BASE): string {
  return fieldDef(key, defs)?.options?.find((o) => o.value === v)?.label ?? v;
}

export function displayValue(key: string, fv?: FieldValue, defs: FieldDef[] = BASE): string {
  if (!fv) return "";
  const v = fv.value;
  if (fv.amount && !Array.isArray(v)) return amountText(key, fv.amount);
  if (key === "contact" && Array.isArray(v)) return v.filter(Boolean).join(" · ");
  if (Array.isArray(v)) return v.map((x) => optionLabel(key, x, defs)).join(", ");
  const def = fieldDef(key, defs);
  if (def?.kind === "scale" && v) return `${v} / 5`;
  if (def?.kind === "date" && v) {
    const d = new Date(v);
    return isNaN(+d) ? v : d.toLocaleDateString("en-GB", { dateStyle: "medium" });
  }
  return optionLabel(key, v, defs);
}

/** Validate a value against its field definition. Returns the cleaned value or null. */
export function cleanValue(def: FieldDef, raw: unknown): string | string[] | null {
  if (def.kind === "multi") {
    const arr = (Array.isArray(raw) ? raw : [raw]).map(String).filter((x) => def.options!.some((o) => o.value === x));
    if (!arr.length) return null;
    const excl = arr.find((x) => def.exclusive?.includes(x));
    return excl ? [excl] : arr;
  }
  if (def.kind === "contact") {
    const arr = Array.isArray(raw) ? raw.map((x) => String(x).trim()) : [];
    return arr.length === 2 && arr[0] && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(arr[1]) ? arr : null;
  }
  const s = String(raw ?? "").trim().slice(0, 2000);
  if (!s) return null;
  if (def.kind === "choice") {
    const hit = def.options!.find((o) => o.value === s || o.label.toLowerCase() === s.toLowerCase());
    return hit ? hit.value : null;
  }
  if (def.kind === "date") return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  if (def.kind === "scale") {
    const n = Math.round(Number(s));
    return n >= 1 && n <= 5 ? String(n) : null;
  }
  return s;
}
