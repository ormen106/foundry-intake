// AI evaluation harness. Drives the REAL intake pipeline (processTurn) and
// triage/drafting against labelled cases, then scores the results.
//
//   npm run eval -- baseline      (needs the local models; ~5–10 minutes)
//
// Output: docs/eval/results-<label>.json and docs/eval/summary-<label>.md
/* eslint-disable @typescript-eslint/no-explicit-any */
import "./env";
import fs from "node:fs";
import path from "node:path";
import { CASES, DEFAULT_ANSWERS, type Case } from "./cases";
import { createOpportunity, getTriage, getSettings } from "../../lib/db";
import { initialState, MIN_CONFIDENCE, type IntakeState, type Level } from "../../lib/intake/controller";
import { processTurn } from "../../lib/intake/turn";
import { fieldDef, finalFieldsFor } from "./util";
import { draftReply, runTriage } from "../../lib/ai/triage";
import { aiStatus, fallbacks, usageLog } from "../../lib/ai/provider";
import { PROMPT_VERSION } from "../../lib/ai/interviewer";
import { TRIAGE_PROMPT } from "../../lib/ai/triage";
import { execSync } from "node:child_process";

// Price used to estimate production running cost: Azure OpenAI GPT-4.1 mini, UK South regional deployment,
// USD per 1M tokens, from the Azure Retail Prices API (prices.azure.com), read 6 Dec 2026.
// Token counts come from whichever model ran the eval, so this is an estimate (tokenisers differ slightly).
const PRICE = { model: "Azure OpenAI gpt-4.1-mini (UK South, regional)", inPerM: 0.484, outPerM: 1.936, embedPerM: 0.022 };

const label = process.argv[2] ?? "run";
const outDir = path.join(process.cwd(), "docs", "eval");
fs.mkdirSync(outDir, { recursive: true });

type ExtractionScore = { correct: string[]; wrong: { field: string; got: unknown; want: unknown }[]; missed: string[]; extraAccepted: { field: string; got: unknown }[]; inferred: { field: string; got: unknown }[]; blocked: { field: string; got: unknown; wasRight: boolean | null }[] };

function matches(field: string, got: unknown, want: unknown): boolean {
  if (Array.isArray(want) && field === "tools") return want.every((t) => String(got).toLowerCase().includes(t));
  if (Array.isArray(want)) return Array.isArray(got) && got.length === want.length && want.every((w) => (got as string[]).includes(w));
  if (field === "team") return String(got).toLowerCase().includes(String(want).toLowerCase());
  return got === want;
}

function scoreExtraction(c: Case, s: IntakeState): ExtractionScore {
  const r: ExtractionScore = { correct: [], wrong: [], missed: [], extraAccepted: [], inferred: [], blocked: [] };
  const ai = Object.entries(s.fields).filter(([, v]) => v.source === "ai");
  for (const [k, want] of Object.entries(c.truth)) {
    const fv = s.fields[k];
    const accepted = fv?.source === "ai" && fv.confidence >= MIN_CONFIDENCE;
    if (!accepted) r.missed.push(k);
    else if (matches(k, fv.value, want)) r.correct.push(k);
    else r.wrong.push({ field: k, got: fv.value, want });
  }
  for (const [k, v] of ai) {
    // "outcome" is always shown back as a draft for the requester to rewrite, so it isn't scored as extraction.
    if (k === "outcome") continue;
    const inTruth = k in c.truth;
    if (v.confidence < MIN_CONFIDENCE) r.blocked.push({ field: k, got: v.value, wasRight: inTruth ? matches(k, v.value, c.truth[k]) : null });
    else if (!inTruth && c.acceptable?.[k] !== undefined && matches(k, v.value, c.acceptable[k])) r.inferred.push({ field: k, got: v.value });
    else if (!inTruth) r.extraAccepted.push({ field: k, got: v.value });
  }
  return r;
}

async function intake(c: Case, level: Level) {
  const max = getSettings().maxExtraQuestions;
  let s = initialState(level);
  const answers = { ...DEFAULT_ANSWERS, ...c.answers };
  const timings: number[] = [];
  let firstAnswer: IntakeState | null = null;
  let firstLive = false;
  const t0 = Date.now();
  s = (await processTurn(s, {}, max)).state;
  for (let i = 0; i < 40 && s.pending?.type !== "confirm"; i++) {
    const p = s.pending!;
    const t = Date.now();
    if (p.type === "extra") {
      const e = s.extras[p.index];
      const a = e.type === "choice" ? e.options![0] : e.type === "scale" ? "3" : "Mostly copy and paste between systems; about ten a week.";
      s = (await processTurn(s, { message: a }, max)).state;
    } else if (p.type === "field") {
      const def = fieldDef(p.field)!;
      if (p.field === "problem") { const r = await processTurn(s, { message: c.text }, max); s = r.state; firstLive = r.aiLive; }
      else if (def.kind === "contact") s = (await processTurn(s, { answer: { field: "contact", value: ["Eval Tester", "eval@lsbu.test"] } }, max)).state;
      else if (def.kind === "text") s = (await processTurn(s, { message: String(answers[p.field] ?? "Not sure") }, max)).state;
      else if (def.kind === "date") s = (await processTurn(s, { answer: { field: p.field, value: answers.deadline } }, max)).state;
      else s = (await processTurn(s, { answer: { field: p.field, value: answers[p.field] ?? def.options?.at(-1)?.value ?? "3" } }, max)).state;
      if (p.field === "problem") firstAnswer = structuredClone(s);
    }
    timings.push(Date.now() - t);
  }
  const asked = s.transcript.filter((t) => t.role === "assistant" && (t.field || t.extra)).length;
  return { state: s, firstAnswer: firstAnswer!, firstLive, asked, extras: s.extras, activated: s.activated ?? [], ms: Date.now() - t0, timings, complete: s.pending?.type === "confirm" };
}

const REPLY_CHECKS = (reply: string, first: string) => ({
  addressesRequester: reply.includes(first),
  noInternalScores: !/\b(score|priority|quadrant|\d\s*\/\s*(5|100))\b/i.test(reply),
  noDatePromise: !/\b(by|on) (monday|tuesday|wednesday|thursday|friday|\d{1,2}(st|nd|rd|th)?)\b/i.test(reply),
  sentences: reply.split(/(?<=[.!?])\s+/).filter(Boolean).length,
});

async function main() {
  const status = await aiStatus();
  if (!status.reachable) console.warn("AI server not reachable — results will reflect the SIMULATOR, not the models.");
  const results: any[] = [];
  const only = process.env.EVAL_CASES?.split(",").map((x) => x.trim()).filter(Boolean);
  for (const c of CASES.filter((x) => !only?.length || only.includes(x.id))) {
    const u0 = usageLog.length;
    const f0 = fallbacks.count;
    process.stdout.write(`▸ ${c.id} … `);
    const fixed = await intake(c, 0);
    const adaptive = await intake(c, 2);
    const extraction = scoreExtraction(c, adaptive.firstAnswer);

    const opp = createOpportunity({
      title: c.text.split(/(?<=[.!?])\s/)[0].slice(0, 80),
      fields: { ...finalFieldsFor(adaptive.state.fields), contact: { value: ["Eval Tester", "eval@lsbu.test"], source: "user", confidence: 1 } },
      transcript: adaptive.state.transcript,
      extras: adaptive.state.extras,
      level: 2,
    });
    const tt = Date.now();
    await runTriage(opp.id);
    const triageMs = Date.now() - tt;
    const t = getTriage(opp.id)?.data ?? null;

    let drafting = null;
    if (t) {
      const instruction = t.fastLane ? "Friendly, short, give one concrete next step." : "Thank them, say what happens next, no dates.";
      const td = Date.now();
      const d = await draftReply(opp.id, t.suggestedOutcome, instruction, "");
      drafting = { ms: Date.now() - td, model: d.meta.model, text: d.text, checks: REPLY_CHECKS(d.text, "Eval"), triageDraftChecks: REPLY_CHECKS(t.draftReply, "Eval") };
    }

    // Eval tokens include a second drafted reply, so this slightly overstates what one real request costs.
    const calls = usageLog.slice(u0);
    const tokens = {
      calls: calls.length,
      input: calls.filter((x) => x.tier !== "embed").reduce((a, x) => a + x.inputTokens, 0),
      output: calls.reduce((a, x) => a + x.outputTokens, 0),
      embed: calls.filter((x) => x.tier === "embed").reduce((a, x) => a + x.inputTokens, 0),
    };
    const usd = (tokens.input * PRICE.inPerM + tokens.output * PRICE.outPerM + tokens.embed * PRICE.embedPerM) / 1e6;
    results.push({
      id: c.id, kind: c.kind, text: c.text, heldOut: !!c.heldOut, tokens, usd, simulatorFallbacks: fallbacks.count - f0,
      extraction,
      questions: { fixed: fixed.asked, adaptive: adaptive.asked, saved: fixed.asked - adaptive.asked },
      firstAnswerLive: adaptive.firstLive,
      extras: adaptive.extras.map((e) => ({ question: e.question, reason: e.reason, criterion: e.criterion, type: e.type, options: e.options, source: "ai" })),
      bankFollowUps: adaptive.activated.map((a) => ({ key: a.key, reason: a.reason, question: fieldDef(a.key)?.question })),
      intakeMs: adaptive.ms, turnMs: adaptive.timings, complete: adaptive.complete,
      triage: t && {
        ms: triageMs, suggestedOutcome: t.suggestedOutcome, outcomeOk: c.expect.outcome.includes(t.suggestedOutcome),
        fastLane: t.fastLane, fastLaneOk: (t.fastLane ?? null) === c.expect.fastLane, duplicateOf: t.duplicateOf,
        scores: Object.fromEntries(t.scores.map((s) => [s.criterion, s.score])), solutionType: t.solutionType, reason: t.outcomeReason,
      },
      expect: c.expect,
      drafting,
    });
    console.log(`asked ${fixed.asked}→${adaptive.asked}, extracted ${extraction.correct.length}/${Object.keys(c.truth).length}, triage ${t?.suggestedOutcome}/${t?.fastLane ?? "-"}`);
  }

  const sum = (f: (r: any) => number) => results.reduce((a, r) => a + f(r), 0);
  const truthTotal = sum((r) => r.extraction.correct.length + r.extraction.wrong.length + r.extraction.missed.length);
  const correct = sum((r) => r.extraction.correct.length);
  const wrong = sum((r) => r.extraction.wrong.length);
  const extra = sum((r) => r.extraction.extraAccepted.length);
  const blocked = sum((r) => r.extraction.blocked.length);
  const inferred = sum((r) => r.extraction.inferred.length);
  const withTriage = results.filter((r) => r.triage);
  let commit = "unknown";
  try {
    commit = execSync("git rev-parse --short HEAD").toString().trim();
    if (execSync("git status --porcelain lib scripts").toString().trim()) commit += " (+ uncommitted changes)";
  } catch {}
  const split = (rs: any[]) => {
    const t = rs.filter((r) => r.triage);
    const c = rs.reduce((a, r) => a + r.extraction.correct.length, 0);
    const w = rs.reduce((a, r) => a + r.extraction.wrong.length + r.extraction.extraAccepted.length, 0);
    const truth = rs.reduce((a, r) => a + r.extraction.correct.length + r.extraction.wrong.length + r.extraction.missed.length, 0);
    return {
      cases: rs.length,
      recall: c / Math.max(1, truth),
      precision: c / Math.max(1, c + w),
      outcomeAgreement: t.filter((r) => r.triage.outcomeOk).length / Math.max(1, t.length),
      fastLaneAccuracy: t.filter((r) => r.triage.fastLaneOk).length / Math.max(1, t.length),
    };
  };
  const avg = (f: (r: any) => number) => results.reduce((a, r) => a + f(r), 0) / Math.max(1, results.length);
  const summary = {
    label, at: new Date().toISOString(), models: status,
    provenance: { commit, interviewerPrompt: PROMPT_VERSION, triagePrompt: TRIAGE_PROMPT, node: process.version },
    cases: results.length,
    // Any non-zero value means some answers came from the rule-based simulator, not the model: re-run.
    simulatorFallbacks: results.reduce((a, r) => a + r.simulatorFallbacks, 0),
    tuned: split(results.filter((r) => !r.heldOut)),
    heldOut: split(results.filter((r) => r.heldOut)),
    cost: {
      price: PRICE,
      usdPerCaseAvg: avg((r) => r.usd),
      callsPerCaseAvg: avg((r) => r.tokens.calls),
      inputTokensPerCaseAvg: avg((r) => r.tokens.input),
      outputTokensPerCaseAvg: avg((r) => r.tokens.output),
    },
    extraction: {
      recall: correct / Math.max(1, truthTotal),
      precision: correct / Math.max(1, correct + wrong + extra),
      correct, wrong, extraAccepted: extra, inferredAcceptable: inferred, blockedByRails: blocked,
      firstAnswerLive: results.filter((r) => r.firstAnswerLive).length,
    },
    questions: {
      fixedAvg: sum((r) => r.questions.fixed) / results.length,
      adaptiveAvg: sum((r) => r.questions.adaptive) / results.length,
      extrasTotal: sum((r) => r.extras.length),
      bankFollowUpsTotal: sum((r) => r.bankFollowUps.length),
      followUpsAskingAboutFoundryEffort: results.flatMap((r) => r.extras).filter((e: any) => e.criterion === "resources" || e.criterion === "speed").length,
      followUpsOnVague: results.filter((r) => r.kind === "vague").reduce((a, r) => a + r.extras.length + r.bankFollowUps.length, 0),
      followUpsOnRich: results.filter((r) => r.kind === "rich").reduce((a, r) => a + r.extras.length + r.bankFollowUps.length, 0),
      followUpsOnQuick: results.filter((r) => r.kind === "quick").reduce((a, r) => a + r.extras.length + r.bankFollowUps.length, 0),
    },
    triage: {
      outcomeAgreement: withTriage.filter((r) => r.triage!.outcomeOk).length / Math.max(1, withTriage.length),
      fastLaneAccuracy: withTriage.filter((r) => r.triage!.fastLaneOk).length / Math.max(1, withTriage.length),
      avgMs: withTriage.reduce((a, r) => a + r.triage!.ms, 0) / Math.max(1, withTriage.length),
    },
    drafting: {
      checksPassed: results.filter((r) => r.drafting && r.drafting.checks.addressesRequester && r.drafting.checks.noInternalScores && r.drafting.checks.noDatePromise).length,
      of: results.filter((r) => r.drafting).length,
    },
    latency: {
      intakeTurnMedianMs: median(results.flatMap((r) => r.turnMs.filter((m: number) => m > 50))),
      intakeTurnP90Ms: pct(results.flatMap((r) => r.turnMs.filter((m: number) => m > 50)), 0.9),
    },
  };
  fs.writeFileSync(path.join(outDir, `results-${label}.json`), JSON.stringify({ summary, results }, null, 2));
  fs.writeFileSync(path.join(outDir, `summary-${label}.md`), markdown(summary, results));
  console.log("\n" + JSON.stringify(summary, null, 2));
}

const median = (xs: number[]) => pct(xs, 0.5);
function pct(xs: number[], p: number) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

function markdown(s: any, rs: any[]) {
  const p = (x: number) => `${Math.round(x * 100)}%`;
  let md = `# Evaluation: ${s.label}\n\nRun ${s.at}. ${rs.length} labelled cases.\n\n`;
  md += `**Models:** fast \`${s.models.fast}\`, heavy \`${s.models.heavy}\`, embeddings \`${s.models.embed}\` at \`${s.models.baseUrl}\`  \n`;
  md += `**Code:** commit \`${s.provenance.commit}\`, prompts \`${s.provenance.interviewerPrompt}\` / \`${s.provenance.triagePrompt}\`, Node ${s.provenance.node}  \n`;
  md += `**Live model throughout:** ${s.simulatorFallbacks === 0 ? "yes (0 simulator fallbacks)" : `NO: ${s.simulatorFallbacks} calls fell back to the simulator; treat as invalid`}  \n`;
  md += `**Reproduce:** \`npm run eval -- ${s.label}\` (raw results: \`docs/eval/results-${s.label}.json\`)\n\n`;
  md += `| Split | Cases | Recall | Precision | Triage agreement | Fast-lane accuracy |\n| --- | --- | --- | --- | --- | --- |\n`;
  for (const [k, v] of [["Tuned on", s.tuned], ["Held out", s.heldOut]] as const) {
    if (v.cases) md += `| ${k} | ${v.cases} | ${p(v.recall)} | ${p(v.precision)} | ${p(v.outcomeAgreement)} | ${p(v.fastLaneAccuracy)} |\n`;
  }
  md += `\n**Running cost estimate:** ${s.cost.callsPerCaseAvg.toFixed(1)} AI calls and about ${Math.round(s.cost.inputTokensPerCaseAvg)} input / ${Math.round(s.cost.outputTokensPerCaseAvg)} output tokens per case, `;
  md += `≈ $${s.cost.usdPerCaseAvg.toFixed(4)} per request at ${s.cost.price.model} prices ($${s.cost.price.inPerM} in / $${s.cost.price.outPerM} out per 1M tokens). `;
  md += `1,000 requests ≈ $${(s.cost.usdPerCaseAvg * 1000).toFixed(2)}.\n\n`;
  md += `| Metric | Value |\n| --- | --- |\n`;
  md += `| Extraction recall (truth fields filled correctly from the first answer) | ${p(s.extraction.recall)} |\n`;
  md += `| Extraction precision (accepted values that were right) | ${p(s.extraction.precision)} |\n`;
  md += `| Wrong values accepted | ${s.extraction.wrong} |\n| Unsupported values accepted | ${s.extraction.extraAccepted} |\n| Fair inferences (not stated, but reasonable) | ${s.extraction.inferredAcceptable ?? 0} |\n| Values blocked by the evidence/confidence rails | ${s.extraction.blockedByRails} |\n| First answers processed by the live model | ${s.extraction.firstAnswerLive ?? "–"}/${rs.length} |\n`;
  md += `| Questions asked — fixed form (avg) | ${s.questions.fixedAvg.toFixed(1)} |\n| Questions asked — adaptive (avg) | ${s.questions.adaptiveAvg.toFixed(1)} |\n| Follow-ups: AI-written / from the question bank | ${s.questions.extrasTotal} / ${s.questions.bankFollowUpsTotal ?? 0} |\n| Follow-ups on vague / rich / quick cases | ${s.questions.followUpsOnVague ?? "–"} / ${s.questions.followUpsOnRich ?? "–"} / ${s.questions.followUpsOnQuick ?? "–"} |\n| Follow-ups asking the requester about Foundry effort | ${s.questions.followUpsAskingAboutFoundryEffort ?? "–"} |\n`;
  md += `| Triage outcome agreement with labels | ${p(s.triage.outcomeAgreement)} |\n| Fast-lane classification accuracy | ${p(s.triage.fastLaneAccuracy)} |\n| Triage time (avg) | ${(s.triage.avgMs / 1000).toFixed(1)} s |\n`;
  md += `| Drafted replies passing all checks | ${s.drafting.checksPassed}/${s.drafting.of} |\n| Intake AI turn latency median / p90 | ${(s.latency.intakeTurnMedianMs / 1000).toFixed(1)} s / ${(s.latency.intakeTurnP90Ms / 1000).toFixed(1)} s |\n\n`;
  md += `## Per case\n\n| Case | Type | Held out | Questions fixed → adaptive | Extracted ✓ / ✗ / missed / unsupported | Triage outcome (expected) | Fast lane (expected) |\n| --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const r of rs) {
    md += `| ${r.id} | ${r.kind} | ${r.heldOut ? "yes" : ""} | ${r.questions.fixed} → ${r.questions.adaptive} | ${r.extraction.correct.length} / ${r.extraction.wrong.length} / ${r.extraction.missed.length} / ${r.extraction.extraAccepted.length} | ${r.triage?.suggestedOutcome ?? "–"} ${r.triage?.outcomeOk ? "✓" : "✗"} (${r.expect.outcome.join("/")}) | ${r.triage?.fastLane ?? "none"} ${r.triage?.fastLaneOk ? "✓" : "✗"} (${r.expect.fastLane ?? "none"}) |\n`;
  }
  md += `\n## Adaptive follow-up questions generated\n\n`;
  for (const r of rs) {
    for (const e of r.extras) md += `- **${r.id}** (AI-written ${e.type}, ${e.criterion}): ${e.question} — _${e.reason}_\n`;
    for (const b of r.bankFollowUps ?? []) md += `- **${r.id}** (question bank: ${b.key}): ${b.question} — _${b.reason}_\n`;
  }
  md += `\n## Extraction errors\n\n`;
  for (const r of rs) {
    for (const w of r.extraction.wrong) md += `- ${r.id}: **${w.field}** got \`${JSON.stringify(w.got)}\`, expected \`${JSON.stringify(w.want)}\`\n`;
    for (const x of r.extraction.extraAccepted) md += `- ${r.id}: **${x.field}** accepted \`${JSON.stringify(x.got)}\` though the text doesn't say it\n`;
  }
  md += `\n## Sample drafted replies\n\n`;
  for (const r of rs.filter((r) => r.drafting).slice(0, 6)) md += `**${r.id}** → ${JSON.stringify(r.drafting!.checks)}\n\n> ${r.drafting!.text.replace(/\n+/g, " ")}\n\n`;
  return md;
}

main();
