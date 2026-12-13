// The simulator: deterministic, rule-based stand-ins for every AI call.
// Used when no AI server is reachable (or AI_MODE=mock), so the prototype
// always works on any laptop. It is deliberately simple and keyword-based.
import type { CriterionKey, FastLaneCategory, Outcome } from "../config";
import type { Fields } from "../intake/schema";
import { fieldDef } from "../intake/schema";
import type { Extracted, ReadinessResult } from "./interviewer";

const lower = (s: string) => s.toLowerCase();

const TOOLS = [
  "Excel", "SharePoint", "Outlook", "email", "Teams", "Power BI", "Power Automate", "Forms", "Word", "PDF",
  "iTrent", "Agresso", "Unit4", "SITS", "Moodle", "Salesforce", "Jira", "CRM", "Access", "Google Sheets", "paper",
];
const AREAS: [RegExp, string][] = [
  [/estates|building|room booking|maintenance|facilities/, "Estates"],
  [/finance|invoice|budget|purchase order|payment|expenses/, "Finance"],
  [/\bhr\b|human resources|recruit|payroll|timesheet|onboarding|training record/, "HR"],
  [/\bit\b|digital|laptop|password|service desk/, "IT / Digital"],
  [/legal|contract|compliance|gdpr|foi\b/, "Legal"],
  [/procure|supplier|tender|vendor/, "Procurement"],
  [/student|enrol|admission|applicant|resit|timetabl/, "Student Services"],
  [/module|lecturer|school of|marking|examiner|academic/, "Academic school"],
];

export function mockExtract(message: string, target: string | null): Extracted[] {
  const m = lower(message);
  const out: Extracted[] = [];
  // Quote the words around what matched (like a model would), short enough for the grounding rails.
  const around = (re: RegExp) => {
    const words = message.split(/\s+/);
    const i = words.findIndex((_, n) => re.test(lower(words.slice(n, n + 4).join(" "))));
    return i < 0 ? message.split(/\s+/).slice(0, 8).join(" ") : words.slice(Math.max(0, i - 2), i + 7).join(" ");
  };
  const add = (field: string, value: string, confidence = 0.75, quote?: RegExp | string) =>
    out.push({ field, value, confidence, quote: typeof quote === "string" ? quote : around(quote ?? /./) });

  if (/several times a day|many times a day|all day long|constantly/.test(m)) add("frequency", "several_day", 0.75, /several times a day|many times a day|all day long|constantly/);
  else if (/\bdaily\b|every day|each day/.test(m)) add("frequency", "daily", 0.75, /\bdaily\b|every day|each day/);
  else if (/weekly|every (week|mon(?!th)|tue|wed|thu|fri)|each week|monday|friday/.test(m)) add("frequency", "weekly", 0.75, /weekly|every (week|mon(?!th)|tue|wed|thu|fri)|each week|monday|friday/);
  else if (/monthly|every month|each month|month[- ]end/.test(m)) add("frequency", "monthly", 0.75, /monthly|every month|each month|month[- ]end/);
  else if (/one[- ]off|just once|single time/.test(m)) add("frequency", "once", 0.75, /one[- ]off|just once|single time/);

  const ppl = m.match(/(\d+)\s*(people|of us|staff|admins?|colleagues|members|person)/) ?? m.match(/team of (\d+)/);
  if (/just me|only me|on my own|by myself/.test(m)) add("people", "1", 0.75, /just me|only me|on my own|by myself/);
  else if (ppl) {
    const n = Number(ppl[1]);
    add("people", n <= 1 ? "1" : n <= 5 ? "2-5" : n <= 20 ? "6-20" : "20+", 0.75, new RegExp(ppl[1]));
  }

  const hrs = m.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?)\b/);
  const mins = m.match(/(\d+)\s*(minutes|mins)\b/);
  if (/half a day|all morning|all afternoon|whole day|full day/.test(m)) add("duration", "day", 0.75, /half a day|all morning|all afternoon|whole day|full day/);
  else if (hrs) add("duration", Number(hrs[1]) >= 4 ? "day" : Number(hrs[1]) >= 1 ? "1-4h" : "15-60", 0.75, /hours?|hrs?/);
  else if (mins) add("duration", Number(mins[1]) < 15 ? "lt15" : Number(mins[1]) <= 60 ? "15-60" : "1-4h", 0.75, /minutes|mins/);

  const tools = TOOLS.filter((t) => new RegExp(`\\b${t.toLowerCase()}\\b`).test(m));
  if (tools.length) add("tools", tools.join(", "), 0.8, tools.join(", "));

  const data: string[] = [];
  if (/salary|payroll|staff record|timesheet|sickness|appraisal|training record/.test(m)) data.push("staff");
  if (/student|applicant|enrol|resit|marks?\b|grades?/.test(m)) data.push("students");
  if (/invoice|budget|payment|finance|purchase order|expenses/.test(m)) data.push("financial");
  if (/no personal|nothing sensitive|no sensitive|anonymous|no data/.test(m)) add("data", "none", 0.8);
  else if (data.length) add("data", data.join(","), 0.6, /salary|payroll|staff|timesheet|sickness|appraisal|training record|student|applicant|enrol|resit|marks?\b|grades?|invoice|budget|payment|finance|purchase order|expenses/);

  const area = AREAS.find(([re]) => re.test(m));
  if (area) add("business_area", area[1], 0.65, area[0]);

  const team = message.match(/\b(?:in|from|the)\s+([A-Z][\w&]+(?:\s[A-Z][\w&]+)?)\s+(?:team|department|office)/);
  if (team) add("team", `${team[1]} team`, 0.8, team[0]);

  if (/urgent|asap|as soon as possible/.test(m)) add("urgency", "soon", 0.7);
  if (/no rush|not urgent|whenever/.test(m)) add("urgency", "none", 0.8);
  if (/hackathon/.test(m)) add("source", "hackathon", 0.9);
  else if (/workshop/.test(m)) add("source", "workshop", 0.85);

  // Choice targets: map free text onto an option label if it matches.
  const def = target ? fieldDef(target) : undefined;
  if (def?.options && !out.some((o) => o.field === target)) {
    const hit = def.options.find((o) => m.includes(o.label.toLowerCase()) || m === o.value);
    if (hit) add(def.key, hit.value, 0.9);
  }
  return out;
}

export function mockPhrase(target: string, acknowledged: string[]): string {
  const def = fieldDef(target)!;
  const ack = acknowledged.length ? `Got it — ${acknowledged.slice(0, 3).join(", ").toLowerCase()}. ` : "";
  return ack + def.question;
}

export function mockReadiness(fields: Fields, asked: number): ReadinessResult {
  const v = (k: string) => String(fields[k]?.value ?? "").toLowerCase();
  const checks: (Omit<ReadinessResult, "ready"> & { weak: boolean })[] = [
    {
      criterion: "complexity",
      weak: !/csv|export|api|power/.test(v("tools")),
      question: "Can the data be exported from those systems?",
      reason: "Needed to judge complexity: exports make automation much simpler.",
      type: "choice",
      options: ["Yes, to Excel or CSV", "Only by copy and paste", "Not sure"],
      scaleLow: "", scaleHigh: "",
    },
    {
      criterion: "benefit",
      weak: !/\d|hour|error|mistake/.test(v("outcome")),
      question: "How many mistakes or re-works does this cause today?",
      reason: "Needed to estimate benefit beyond time saved.",
      type: "scale",
      options: [],
      scaleLow: "Almost none", scaleHigh: "Constantly",
    },
    {
      criterion: "strategic",
      weak: !/student|dean|strategy|compliance|audit/.test(v("problem") + v("outcome")),
      question: "Who feels the effect of this problem most?",
      reason: "Needed to judge strategic alignment.",
      type: "choice",
      options: ["Students", "Staff in my team", "Other departments", "Senior leadership"],
      scaleLow: "", scaleHigh: "",
    },
  ];
  const weak = checks.filter((c) => c.weak)[asked];
  if (!weak) return { ready: true, criterion: "benefit", question: "", reason: "", type: "text", options: [], scaleLow: "", scaleHigh: "" };
  const { weak: _w, ...rest } = weak;
  void _w;
  return { ready: false, ...rest };
}

// ---------- triage ----------

const FAST: [RegExp, FastLaneCategory, number, string][] = [
  [/vlookup|pivot table|conditional formatting|mail merge|merge (two|the|several) (sheets|spreadsheets|lists)|remove duplicates|sort and filter|xlookup/, "already_possible", 0.88,
    "Excel can already do this: use Power Query (Data → Get Data) to combine the sheets, or XLOOKUP to match rows."],
  [/password|laptop|printer|wi-?fi|account locked|monitor|vpn|can'?t log ?in/, "wrong_team", 0.92, ""],
  [/replace (the )?(whole|entire)|brand new .*system|new student records system|predict .* perfectly/, "not_feasible", 0.82, ""],
];

export function mockTriage(fields: Fields, hours: number | null) {
  const text = lower(Object.values(fields).map((f) => (Array.isArray(f.value) ? f.value.join(" ") : f.value)).join(" "));
  const data = (fields.data?.value as string[] | undefined) ?? [];
  const tools = String(fields.tools?.value ?? "").split(/,|and/).filter((t) => t.trim().length > 1);

  const benefit = hours == null ? 2 : hours < 5 ? 2 : hours < 20 ? 3 : hours < 60 ? 4 : 5;
  let complexity = 2 + (tools.length >= 2 ? 1 : 0) + (data.some((d) => d !== "none") ? 1 : 0) + (/integrat|api|replace/.test(text) ? 1 : 0);
  complexity = Math.min(5, complexity);
  const resources = Math.min(5, Math.max(1, complexity - (hours != null && hours > 40 ? 0 : 1) + (/replace|new system/.test(text) ? 2 : 0)));
  const speed = Math.max(1, Math.min(5, 6 - complexity + (fields.urgency?.value === "deadline" ? 0 : 0)));
  const strategic = /student|compliance|audit|dean|strategy/.test(text) ? 4 : 3;

  const fast = FAST.find(([re]) => re.test(text));
  const scores: { criterion: CriterionKey; score: number; reason: string; quote: string }[] = [
    { criterion: "strategic", score: strategic, reason: strategic >= 4 ? "Touches students or compliance, which are university priorities." : "Operational improvement for one team.", quote: String(fields.outcome?.value ?? "").slice(0, 90) },
    { criterion: "benefit", score: benefit, reason: hours != null ? `About ${hours} staff hours a month today.` : "One-off task, so benefit is limited.", quote: String(fields.frequency?.value ?? "") },
    { criterion: "complexity", score: complexity, reason: `${tools.length || "Unknown"} system(s)${data.some((d) => d !== "none") ? " and sensitive data" : ""}.`, quote: String(fields.tools?.value ?? "").slice(0, 90) },
    { criterion: "resources", score: resources, reason: resources <= 2 ? "Days of Foundry time, not weeks." : "Likely needs a full sprint or more.", quote: "" },
    { criterion: "speed", score: speed, reason: speed >= 4 ? "Value could land within a couple of weeks." : "Value will take a while to show.", quote: "" },
  ];

  let outcome: Outcome = "advance";
  let outcomeReason = "Clear problem, measurable time saving, manageable effort.";
  if (fast) {
    outcome = fast[1] === "wrong_team" || fast[1] === "already_possible" ? "redirect" : "reject";
    outcomeReason = fast[1] === "not_feasible" ? "Far larger than a Foundry sprint." : "Can be resolved without a Foundry build.";
  } else if (/not sure|unsure|don'?t know/.test(String(fields.tools?.value ?? "") + String(fields.outcome?.value ?? ""))) {
    outcome = "more_info";
    outcomeReason = "Key details (systems or outcome) are unclear.";
  } else if (benefit <= 2 && complexity >= 4) {
    outcome = "hold";
    outcomeReason = "Low benefit for the effort right now.";
  }

  return {
    solutionType: fast?.[1] === "already_possible" ? "Not an AI problem" : fast?.[1] === "not_feasible" ? "Too big for the Foundry"
      : /report|dashboard/.test(text) ? "Reporting & dashboards" : /pdf|document|form|invoice/.test(text) ? "Document processing"
      : /question|ask|faq|enquir/.test(text) ? "AI assistant" : "Workflow automation",
    scores,
    outcome,
    outcomeReason,
    fastLane: fast ? fast[1] : null,
    fastLaneConfidence: fast ? fast[2] : 0,
    howTo: fast?.[3] ?? "",
    notes: {
      service: /student|customer|response|wait/.test(text) ? "Faster responses for the people affected." : "",
      risk: /error|mistake|typo|compliance|audit/.test(text) ? "Fewer manual errors and a clearer audit trail." : "",
      data: /report|data|dashboard|spreadsheet/.test(text) ? "One reliable source instead of scattered spreadsheets." : "",
      strategic: "Builds the Foundry's reusable automation patterns.",
    },
  };
}

export function mockReply(outcome: Outcome, name: string, title: string, extra: string): string {
  const first = name.split(" ")[0] || "there";
  const lines: Record<Outcome, string> = {
    advance: `Hi ${first}, thanks for sending "${title}". It's a great fit for the AI Foundry and we've added it to our backlog. We'll be in touch shortly to book a short kickoff.`,
    more_info: `Hi ${first}, thanks for "${title}". Before we can assess it, could you tell us a little more? ${extra || "In particular, which systems hold the data and roughly how long the task takes each time."}`,
    hold: `Hi ${first}, thanks for "${title}". We've reviewed it and are pausing it for now, as other requests offer more benefit this quarter. We'll revisit it at our next review.`,
    redirect: `Hi ${first}, thanks for "${title}". ${extra || "This is best handled by another team, so we've passed it on and they'll pick it up from here."}`,
    reject: `Hi ${first}, thanks for "${title}". We've looked at it carefully and it isn't something the Foundry can take on. ${extra || "It's significantly larger than our short sprints are designed for."}`,
  };
  return lines[outcome];
}

/** Bag-of-words hashed embedding: crude, but makes duplicate detection demoable offline. */
export function mockEmbed(text: string): number[] {
  const v = new Array(256).fill(0);
  // Filler words carry no meaning for "is this the same task?", so they don't count.
  const stop = new Set([
    "the", "and", "a", "to", "of", "in", "we", "it", "is", "for", "on", "our", "this", "that", "with", "every", "into", "from",
    "keep", "keeps", "because", "get", "gets", "getting", "got", "live", "different", "places", "about", "takes", "take", "are", "have", "has",
  ]);
  for (let w of lower(text).match(/[a-z]{3,}/g) ?? []) {
    if (stop.has(w)) continue;
    w = w.replace(/(ings?|ed|es|s)$/, ""); // light stemming: missing / missed / misses → miss
    let h = 0;
    for (const c of w.slice(0, 6)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % 256] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
