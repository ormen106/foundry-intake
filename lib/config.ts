// Domain vocabulary shared by every part of the app: the client's five
// assessment criteria, the five decision outcomes, pipeline stages, the six
// benefit categories and demo roles. Labels are editable in Settings.

export const CRITERIA = [
  {
    key: "strategic",
    label: "Strategic alignment",
    inverted: false,
    scale: ["No link to priorities", "Weak link", "Supports a team goal", "Supports a university priority", "Directly delivers a strategic objective"],
  },
  {
    key: "benefit",
    label: "Benefit potential",
    inverted: false,
    scale: ["Negligible", "< 5 h/month or minor", "5–20 h/month or clear quality gain", "20–60 h/month or service improvement", "> 60 h/month or major risk/£ impact"],
  },
  {
    key: "complexity",
    label: "Complexity",
    inverted: true,
    scale: ["Trivial, existing feature", "Simple, one system", "Moderate, 2 systems or some data work", "Hard, several systems or sensitive data", "Very hard, new platform or integration"],
  },
  {
    key: "resources",
    label: "Resource requirements",
    inverted: true,
    scale: ["Hours", "1–2 days", "Up to 1 sprint", "Several sprints", "Needs extra staff or vendor"],
  },
  {
    key: "speed",
    label: "Speed to value",
    inverted: false,
    scale: ["Months before any value", "Value in 1–2 months", "Value within a month", "Value within 2 weeks", "Value within days"],
  },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];

/** "Why we ask" for a bank question switched on by the readiness check (the AI's own reason belongs to its own wording). */
export const WHY_ASK: Record<CriterionKey, string> = {
  strategic: "Helps us see how it fits the university's priorities.",
  benefit: "Helps us estimate the benefit beyond time saved.",
  complexity: "Helps us judge how hard it would be to build.",
  resources: "Helps us plan who would be needed.",
  speed: "Helps us judge how soon it could help.",
};

export const OUTCOMES = [
  { key: "advance", label: "Advance", verb: "Advance to backlog", tone: "emerald" },
  { key: "more_info", label: "Ask for info", verb: "Ask for more information", tone: "amber" },
  { key: "hold", label: "Hold", verb: "Put on hold", tone: "zinc" },
  { key: "redirect", label: "Redirect", verb: "Redirect to another team", tone: "sky" },
  { key: "reject", label: "Reject", verb: "Reject with reason", tone: "rose" },
] as const;
export type Outcome = (typeof OUTCOMES)[number]["key"];

export const STAGES = [
  { key: "new", label: "New", lane: "main" },
  { key: "more_info", label: "More info", lane: "main" },
  { key: "backlog", label: "Backlog", lane: "main" },
  { key: "in_delivery", label: "In delivery", lane: "main" },
  { key: "testing", label: "Testing", lane: "main" },
  { key: "live", label: "Live", lane: "main" },
  { key: "benefits_review", label: "Benefits review", lane: "main" },
  { key: "closed", label: "Closed", lane: "main" },
  { key: "on_hold", label: "On hold", lane: "side" },
  { key: "redirected", label: "Redirected", lane: "side" },
  { key: "rejected", label: "Rejected", lane: "side" },
] as const;
export type Stage = (typeof STAGES)[number]["key"];

/** Outcomes that can be approved in bulk: "Ask for info" needs its questions reviewed one by one. */
export const BATCH_OUTCOMES: Outcome[] = ["advance", "hold", "redirect", "reject"];

export const OUTCOME_STAGE: Record<Outcome, Stage> = {
  advance: "backlog",
  more_info: "more_info",
  hold: "on_hold",
  redirect: "redirected",
  reject: "rejected",
};

/** Stages at or after which realised (actual) benefits can be recorded. */
export const ACTUAL_BENEFIT_STAGES: Stage[] = ["live", "benefits_review", "closed"];

export const BENEFIT_CATEGORIES = [
  { key: "efficiency", label: "Efficiency", unit: "hours", hint: "Staff time saved (primary measure)" },
  { key: "financial", label: "Financial", unit: "gbp", hint: "Cost avoided or saved per year" },
  { key: "service", label: "Service", unit: "note", hint: "Faster, better experience" },
  { key: "risk", label: "Risk reduction", unit: "note", hint: "Compliance, fewer errors" },
  { key: "data", label: "Data", unit: "note", hint: "Better quality or insight" },
  { key: "strategic", label: "Strategic", unit: "note", hint: "Capability, innovation" },
] as const;
export type BenefitCategory = (typeof BENEFIT_CATEGORIES)[number]["key"];

export const SOLUTION_TYPES = [
  "Workflow automation",
  "AI assistant",
  "Document processing",
  "Reporting & dashboards",
  "Digital app / form",
  "Not an AI problem",
  "Too big for the Foundry",
] as const;

export const FAST_LANE = {
  already_possible: { label: "Already possible", hint: "An existing tool already does this" },
  not_feasible: { label: "Not feasible", hint: "Can't be done, or far too big" },
  duplicate: { label: "Duplicate", hint: "Matches an existing request" },
  wrong_team: { label: "Wrong team", hint: "Belongs with another service" },
} as const;
export type FastLaneCategory = keyof typeof FAST_LANE;

export const BUSINESS_AREAS = [
  "Estates", "Finance", "HR", "IT / Digital", "Legal", "Procurement", "Student Services", "Academic school", "Other",
] as const;

export const ROLES = {
  requester: { label: "Requester", desc: "LSBU staff member" },
  dpm: { label: "Digital Project Manager", desc: "Runs demand, decisions, benefits" },
  engineer: { label: "AI Foundry Engineer", desc: "Technical assessment & delivery" },
  triage: { label: "Triage panel", desc: "Reviews new requests" },
  leadership: { label: "Foundry leadership", desc: "Pipeline & escalated decisions" },
  governance: { label: "Governance", desc: "Finance & Infrastructure Panel" },
  admin: { label: "System admin", desc: "Settings & audit" },
} as const;
export type Role = keyof typeof ROLES;

/** AI features in the intake, switched on or off separately. Each has a plain fallback. */
export type AIFeatures = {
  /** Read the person's writing and fill in what it says (with a quote for each). Off: people fill every blank themselves. */
  readWriting: boolean;
  /** Ask a few follow-up questions where triage would be unsure. Off: the "if needed" bank questions are asked to everyone. */
  followUps: boolean;
  /** After sending, if triage is still unsure, send one round of up to 3 questions without waiting for the team. Questions only, never a decision. */
  clarify: boolean;
};

export type Settings = {
  ai: AIFeatures;
  maxExtraQuestions: number;
  weights: Record<CriterionKey, number>;
  fastLaneThreshold: number;
  stageLabels: Partial<Record<Stage, string>>;
  routes: string[];
};

export const DEFAULT_SETTINGS: Settings = {
  ai: { readWriting: true, followUps: true, clarify: false },
  maxExtraQuestions: 4,
  weights: { benefit: 30, strategic: 25, speed: 20, complexity: 15, resources: 10 },
  fastLaneThreshold: 0.7,
  stageLabels: {},
  routes: ["IT Service Desk", "Digital portfolio team", "Microsoft 365 / Copilot self-help", "Data & Insight team"],
};

export const AI_FEATURES: { key: keyof AIFeatures; name: string; on: string; off: string }[] = [
  { key: "readWriting", name: "Read what people write", on: "Fills in the details their writing already gives, with the words it relied on. People confirm or change them.", off: "People fill in every detail themselves." },
  { key: "followUps", name: "Smart follow-up questions", on: "Asks a few extra questions only where triage would be unsure.", off: "The \"if needed\" questions are asked to everyone." },
  { key: "clarify", name: "Clarifying round after sending", on: "If triage is still unsure after a request is sent, the AI sends one round of up to 3 questions itself. Questions only: never a decision. The team sees it.", off: "Only the team asks for more information." },
];

/** The intake engine's internal level, from the AI switches (0 = no AI, 1 = reads writing, 2 = also follow-ups). */
export function intakeLevel(ai: Pick<AIFeatures, "readWriting" | "followUps">): 0 | 1 | 2 {
  return ai.readWriting ? (ai.followUps ? 2 : 1) : 0;
}

/** Settings saved before the AI switches existed carried a single 0–3 dial. */
export function migrateSettings(stored: Partial<Settings> & { dialLevel?: number }): Settings {
  const { dialLevel, ...rest } = stored;
  const ai = rest.ai ?? (dialLevel == null ? DEFAULT_SETTINGS.ai : { readWriting: dialLevel >= 1, followUps: dialLevel >= 2 });
  return { ...DEFAULT_SETTINGS, ...rest, ai: { ...DEFAULT_SETTINGS.ai, ...ai } };
}
