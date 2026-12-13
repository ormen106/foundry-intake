import "server-only";
import { cosineSimilarity } from "ai";
import { z } from "zod";
import {
  CRITERIA, FAST_LANE, OUTCOMES, SOLUTION_TYPES,
  type BenefitCategory, type CriterionKey, type FastLaneCategory, type Outcome,
} from "../config";
import {
  allEmbeddings, getFields, getIntakeLog, getOpportunity, getSettings, listOpportunities,
  listAsks, markTriageFailed, refOf, saveEmbedding, saveTriage, type TriageInput,
} from "../db";
import { maybeClarify } from "./ask";
import { displayValue, type Fields } from "../intake/schema";
import { getDefs } from "../questions";
import { HOURLY_COST_GBP, hoursPerMonth } from "../scoring";
import { aiEmbed, aiEnabled, aiObject, aiText } from "./provider";
import { mockEmbed, mockReply, mockTriage } from "./mock";

export const TRIAGE_PROMPT = "triage-v4";

const REPLY_RULES =
  "Reply rules: plain British English, warm and specific, 2–4 sentences, addressed to the requester by first name. " +
  "Never mention scores, priorities or internal process. Never promise dates. Always give a next step, or for a no, a useful alternative.";

const brief = (f: Fields, extras: { q: string; a: string }[], defs = getDefs()) =>
  defs.filter((d) => d.kind !== "contact" && f[d.key])
    .map((d) => `${d.label}: ${displayValue(d.key, f[d.key], defs)}`)
    .concat(extras.map((e) => `Follow-up — ${e.q} → ${e.a}`))
    .join("\n");

const scaleText = () =>
  CRITERIA.map((c) => `${c.key} (${c.label}${c.inverted ? ", 5 = hardest/most" : ""}): ${c.scale.map((s, i) => `${i + 1}=${s}`).join("; ")}`).join("\n");

const triageSchema = z.object({
  title: z.string().describe("Neutral title naming the problem only, max 70 characters, e.g. 'Automate HR training record entry'. No words like duplicate/request/urgent."),
  summary: z.string().describe("ONE neutral third-person sentence for the Foundry team: the problem and who it affects. Not addressed to the requester."),
  solutionType: z.enum(SOLUTION_TYPES),
  scores: z.array(
    z.object({
      criterion: z.enum(CRITERIA.map((c) => c.key) as [CriterionKey, ...CriterionKey[]]),
      score: z.number().int().describe("1 to 5"),
      reason: z.string().describe("One short sentence"),
      quote: z.string().describe("Words from the request this is based on, or empty"),
    }),
  ),
  suggestedOutcome: z.enum(OUTCOMES.map((o) => o.key) as [Outcome, ...Outcome[]]),
  outcomeReason: z.string(),
  fastLane: z.enum(["none", ...(Object.keys(FAST_LANE) as FastLaneCategory[])]),
  fastLaneConfidence: z.number().describe("0 to 1"),
  howTo: z.string().describe("If already_possible: how to do it with existing tools. Else empty."),
  redirectTo: z.string().describe("If redirecting: which team. Else empty."),
  notes: z.object({ service: z.string(), risk: z.string(), data: z.string(), strategic: z.string() }),
  draftReply: z.string(),
});

/** The words a request is compared on: the problem and the desired outcome. */
export const similarText = (f: Fields) => `${f.problem?.value ?? ""}\n${f.outcome?.value ?? ""}`;

/**
 * The most similar open request, by meaning (embeddings; a bag-of-words simulator when AI is unavailable).
 * Used by triage to flag duplicates, and by the intake to offer "join it" before sending.
 */
export async function findSimilar(text: string, excludeId?: number) {
  const { vector, model } = await aiEmbed(text, () => mockEmbed(text));
  const open = new Set(listOpportunities().filter((o) => !["closed", "rejected"].includes(o.stage) && o.id !== excludeId).map((o) => o.id));
  // Requests stored under another embedding model (e.g. demo data seeded with the simulator,
  // then searched with the live model) can't be compared: embed them now with this model.
  const have = new Set(allEmbeddings(model).map((e) => e.id));
  const missing = [...open].filter((id) => !have.has(id)).slice(0, 40);
  await Promise.all(missing.map(async (id) => {
    const t = similarText(getFields(id));
    const e = await aiEmbed(t, () => mockEmbed(t));
    if (e.model === model) saveEmbedding(id, e.vector, model);
  }));
  const threshold = model.startsWith("simulator") ? 0.55 : 0.82;
  const best = allEmbeddings(model)
    .filter((e) => open.has(e.id) && e.vector.length === vector.length)
    .map((e) => ({ id: e.id, sim: cosineSimilarity(vector, e.vector) }))
    .sort((a, b) => b.sim - a.sim)[0];
  return { match: best && best.sim >= threshold ? best : null, vector, model };
}

/** Runs after submission (in the background). Never sends anything: it only prepares suggestions. */
export async function runTriage(id: number, at?: string) {
  const opp = getOpportunity(id);
  if (!opp) return;
  if (!aiEnabled()) return markTriageFailed(id, "AI is switched off — assess manually.");
  try {
    const settings = getSettings();
    const f = getFields(id);
    const log = getIntakeLog(id);
    const extras: { q: string; a: string }[] = [];
    log.forEach((t, i) => {
      if (t.extra && log[i + 1]?.role === "user") extras.push({ q: t.text, a: log[i + 1].text });
    });
    // Answers to questions written for this request after sending (bank answers are already in the record).
    for (const a of listAsks(id)) for (const q of a.questions) {
      const ans = a.answers?.find((x) => x.id === q.id);
      if (!q.key && ans) extras.push({ q: q.title, a: ans.value });
    }
    const hours = hoursPerMonth(f);

    // Duplicate check via embeddings.
    const { match, vector, model: embedModel } = await findSimilar(similarText(f), id);
    saveEmbedding(id, vector, embedModel);
    const duplicateOf = match?.id ?? null;

    const t0 = Date.now();
    const first = opp.requesterName.split(" ")[0];
    const { data, meta } = await aiObject({
      name: "triage",
      tier: "heavy",
      temperature: 0.2,
      schema: triageSchema,
      system:
        "You are the triage copilot for the AI Foundry at London South Bank University (a UK university). The Foundry delivers many SMALL " +
        "automation and AI improvements quickly (Power Platform, Copilot, SharePoint, small AI assistants). You SUGGEST; humans decide. Be realistic and concise.\n" +
        `Score ALL five criteria 1–5 using these anchored scales, each with a one-sentence reason:\n${scaleText()}\n` +
        "Choose suggestedOutcome with these rules:\n" +
        "- advance: a clear problem with real time savings that the Foundry could build in weeks (this is the usual outcome for good requests).\n" +
        "- more_info: ONLY when the problem statement doesn't say what the task actually is, or the answers contradict each other. " +
        "If the task, how often it happens, who does it, how long it takes and the desired outcome are all given, do NOT choose more_info — details can be clarified later.\n" +
        "- hold: worthwhile but low value for the effort right now.\n" +
        "- redirect: belongs with another team, OR an existing tool already does it (then explain how in howTo).\n" +
        "- reject: impossible, or far too big for the Foundry.\n" +
        "solutionType must match: use 'Not an AI problem' ONLY when an existing tool already solves it.\n" +
        "Fast lane: 'already_possible' if an existing tool already solves it with no build — e.g. merging spreadsheets or removing duplicates " +
        "(Excel Remove Duplicates, Power Query), lookups (XLOOKUP), mail merge, a simple Microsoft Form, a Teams channel, an Outlook rule, or a feature the named system already has. " +
        "One person spending under an hour a month on a spreadsheet task is almost always 'already_possible' (outcome redirect, with how-to). " +
        "But when many staff or students hit the problem many times a day, it is a Foundry opportunity (advance), even if a partial workaround exists. " +
        "'not_feasible' if impossible or far too big for a small Foundry project (e.g. replacing a whole core university system, or a multi-year programme). " +
        "'wrong_team' ONLY for IT faults, hardware, access, passwords or VPN, or work that clearly belongs to another named service. Otherwise 'none'.\n" +
        "notes: the EXPECTED BENEFIT in each category in under 12 words (e.g. service: 'Faster replies to students'), or an empty string. Never put risks or team names there.\n" +
        `Redirect options: ${settings.routes.join(", ")}.\n${REPLY_RULES} The draft reply MUST match suggestedOutcome.`,
      prompt:
        `Requester first name: ${first}\nEstimated staff time today: ${hours != null ? `${hours} hours/month` : "one-off"}\n` +
        (duplicateOf ? `Possible duplicate of ${refOf(duplicateOf)}: ${getOpportunity(duplicateOf)?.title}\n` : "") +
        `\nRequest:\n${brief(f, extras)}\n\nWrite the draft reply for the outcome you suggest.`,
      mock: () => {
        const m = mockTriage(f, hours);
        const title = String(f.problem?.value ?? "Untitled").split(/(?<=[.!?])\s/)[0].slice(0, 70);
        return {
          title,
          summary: `${f.team?.value ?? "A team"} spends time on: ${String(f.problem?.value ?? "").slice(0, 120)}`,
          solutionType: m.solutionType as (typeof SOLUTION_TYPES)[number],
          scores: m.scores,
          suggestedOutcome: m.outcome,
          outcomeReason: m.outcomeReason,
          fastLane: (m.fastLane ?? "none") as FastLaneCategory | "none",
          fastLaneConfidence: m.fastLaneConfidence,
          howTo: m.howTo,
          redirectTo: m.fastLane === "wrong_team" ? settings.routes[0] : m.fastLane === "already_possible" ? settings.routes[2] ?? "" : "",
          notes: m.notes,
          draftReply: mockReply(m.outcome, opp.requesterName, title, m.howTo),
        };
      },
    });

    // Clamp and complete AI output; code (not AI) owns the maths.
    const scores = CRITERIA.map((c) => {
      const s = data.scores.find((x) => x.criterion === c.key);
      return { criterion: c.key, score: Math.max(1, Math.min(5, Math.round(s?.score ?? 3))), reason: s?.reason ?? "", quote: s?.quote ?? "" };
    });
    let fastLane: FastLaneCategory | null = data.fastLane === "none" ? null : data.fastLane;
    let fastLaneConfidence = Math.max(0, Math.min(1, data.fastLaneConfidence));
    let draftReply = data.draftReply;
    let outcomeReason = data.outcomeReason + (data.redirectTo ? ` → ${data.redirectTo}` : "");
    // Consistency rules (code, not prompt): the fast-lane flag must agree with the suggested outcome.
    // Found in the Dec 2026 eval: "redirect to IT Service Desk" with no flag; "advance" while flagged "already possible".
    if (data.suggestedOutcome === "advance") fastLane = null;
    else if (data.suggestedOutcome === "redirect" && !fastLane) fastLane = data.howTo.trim() ? "already_possible" : "wrong_team";
    // A near-identical open request (embeddings) is stronger evidence than the model's category.
    if (duplicateOf && fastLane !== "wrong_team") fastLane = null;
    if (!fastLane && duplicateOf) {
      outcomeReason = `Very similar to ${refOf(duplicateOf)} (${Math.round(match!.sim * 100)}% match) — link them rather than build twice.`;
      fastLane = "duplicate";
      fastLaneConfidence = Math.min(0.95, match!.sim);
      draftReply = `Hi ${first}, thanks for this. A very similar request is already with us (${refOf(duplicateOf)}), so we've linked yours to it and will keep you updated as that progresses.`;
    }
    if (fastLane && fastLaneConfidence < settings.fastLaneThreshold) fastLane = null;

    const saved = hours != null ? Math.round(hours * 0.7) : null; // assume ~70% of the effort can be automated
    const benefits: TriageInput["benefits"] = [];
    if (saved) {
      benefits.push({ category: "efficiency", hoursMonth: saved, gbpYear: null, note: "≈70% of current staff time, from intake answers" });
      benefits.push({ category: "financial", hoursMonth: null, gbpYear: saved * 12 * HOURLY_COST_GBP, note: `Staff time at £${HOURLY_COST_GBP}/h (cost avoidance)` });
    }
    for (const k of ["service", "risk", "data", "strategic"] as BenefitCategory[]) {
      const note = data.notes[k as keyof typeof data.notes]?.trim();
      if (note) benefits.push({ category: k, hoursMonth: null, gbpYear: null, note });
    }

    saveTriage(
      id,
      {
        title: data.title.slice(0, 90) || opp.title,
        summary: data.summary,
        solutionType: data.solutionType,
        scores,
        suggestedOutcome: duplicateOf && fastLane === "duplicate" ? "hold" : data.suggestedOutcome,
        outcomeReason,
        fastLane,
        fastLaneConfidence,
        benefits,
        draftReply,
        duplicateOf,
      },
      { model: meta.model, promptVersion: TRIAGE_PROMPT, ms: Date.now() - t0 },
      at,
    );
    if (settings.ai.clarify) await maybeClarify(id, data.suggestedOutcome, fastLane).catch((e) => console.error("[clarify]", e));
  } catch (e) {
    console.error("[triage]", e);
    markTriageFailed(id, String((e as Error).message ?? e));
  }
}

/** "Steer": a person picks the outcome and gives a one-line instruction; the AI writes the full reply. */
export async function draftReply(id: number, outcome: Outcome, instruction: string, current: string) {
  const opp = getOpportunity(id)!;
  const f = getFields(id);
  return aiText({
    tier: "fast",
    system: `You write replies from LSBU's AI Foundry to staff who submitted an idea. ${REPLY_RULES} Output only the reply text.`,
    prompt:
      `Requester: ${opp.requesterName}\nRequest title: ${opp.title}\nRequest:\n${brief(f, [])}\n\n` +
      `Decision: ${OUTCOMES.find((o) => o.key === outcome)?.verb}\nInstruction from the Foundry team member: ${instruction || "(none)"}\n` +
      (current ? `Previous draft (improve on it, follow the instruction):\n${current}` : ""),
    mock: () => mockReply(outcome, opp.requesterName, opp.title, instruction ? `${instruction.replace(/\.$/, "")}.` : ""),
  });
}

export async function governanceNarrative(facts: string) {
  return aiText({
    tier: "heavy",
    system:
      "You write a short, factual summary paragraph (max 90 words) for a university Finance & Infrastructure Panel about the AI Foundry pipeline and benefits. " +
      "Use only the numbers given. Distinguish estimated from realised benefits. No hype.",
    prompt: facts,
    mock: () => `This period the Foundry pipeline holds the figures below. ${facts.split("\n").slice(0, 3).join(" ")} Realised benefits are reported separately from estimates and are not double counted.`,
  });
}
