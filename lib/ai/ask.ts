import "server-only";
import { aiAsk, getFields, getIntakeLog, getOpportunity, listAsks } from "../db";
import { pickBankQuestion } from "../intake/controller";
import { bankAsk, MAX_ASK_QUESTIONS, type AskQ } from "../intake/ask";
import { getDefs } from "../questions";
import { WHY_ASK } from "../config";
import { readiness } from "./interviewer";
import { aiEnabled } from "./provider";

/**
 * Draft a round of up to 3 questions for a submitted request: the criteria triage
 * can't judge yet, using the team's own bank questions first (those for this kind
 * of task before general ones), and AI-written ones otherwise. People review them before sending.
 */
export async function draftAsk(id: number, budgetMs = 25_000): Promise<AskQ[]> {
  const stopAt = Date.now() + budgetMs;
  const f = getFields(id);
  const defs = getDefs();
  // Everything already asked, at intake or in earlier rounds, so nothing is repeated.
  const log = getIntakeLog(id);
  const asked: { question: string; answer?: string }[] = [];
  log.forEach((t, i) => { if (t.extra) asked.push({ question: t.text, answer: log[i + 1]?.role === "user" ? log[i + 1].text : undefined }); });
  const activated: { key: string; reason: string }[] = defs.filter((d) => d.mode === "if_needed" && f[d.key]).map((d) => ({ key: d.key, reason: "" }));
  for (const a of listAsks(id)) for (const q of a.questions) {
    if (q.key) activated.push({ key: q.key, reason: "" });
    else asked.push({ question: q.title, answer: a.answers?.find((x) => x.id === q.id)?.value });
  }

  const out: AskQ[] = [];
  let timedOut = !aiEnabled();
  for (let i = 0; i < MAX_ASK_QUESTIONS && !timedOut; i++) {
    // A slow or struggling AI provider must not keep the team waiting: return what we have.
    const left = stopAt - Date.now();
    const r = left > 0 ? await Promise.race([readiness(f, asked, defs, activated), new Promise<null>((ok) => setTimeout(() => ok(null), left))]) : null;
    if (!r) { timedOut = true; break; }
    const { result } = r;
    if (result.ready || result.criterion === "resources" || result.criterion === "speed") break;
    const reason = result.reason.trim() || `Needed to judge ${result.criterion}.`;
    const bank = pickBankQuestion({ level: 2, fields: f, activated }, result.criterion, defs);
    const q = bank ? bankAsk(bank, WHY_ASK[result.criterion]) : null;
    if (q) {
      out.push(q);
      activated.push({ key: bank!.key, reason });
      continue;
    }
    const title = result.question.replace(/\s*\((choice|scale|text)[^)]*\)\s*$/i, "").trim();
    if (!title || out.some((x) => x.title === title)) break;
    const options = (result.options ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 5);
    const kind = result.type === "choice" && options.length >= 2 ? "choice" : result.type === "scale" ? "scale" : "text";
    out.push({
      id: `q${out.length + 1}`, title, kind, reason,
      options: kind === "choice" ? options.map((o) => ({ value: o, label: o })) : undefined,
      scale: kind === "scale" ? { low: result.scaleLow || "Not at all", high: result.scaleHigh || "Very much" } : undefined,
    });
    asked.push({ question: title });
  }
  // No AI (switched off, or too slow): the team's own unanswered bank questions, this kind of task's first.
  if (timedOut && !out.length) {
    for (const c of ["complexity", "benefit", "strategic"] as const) {
      const d = pickBankQuestion({ level: 2, fields: f, activated }, c, defs);
      const q = d && bankAsk(d);
      if (q) { out.push({ ...q, reason: WHY_ASK[c] }); activated.push({ key: d.key, reason: "" }); }
    }
  }
  return out;
}

/**
 * The AI's own clarifying round (admin switch, off by default): after triage, if it is
 * still unsure, send one round of questions. Never twice, never with a decision,
 * and not for requests that are going elsewhere anyway.
 */
export async function maybeClarify(id: number, suggested: string, fastLane: string | null) {
  const o = getOpportunity(id);
  if (!o || o.stage !== "new" || listAsks(id).length) return;
  if (["reject", "redirect"].includes(suggested) || fastLane) return;
  const qs = await draftAsk(id, 90_000);
  if (!qs.length) return;
  const first = o.requesterName.split(" ")[0];
  aiAsk(id, qs, `Hi ${first}, thanks for your request. Before the team looks at it, ${qs.length === 1 ? "one quick question" : `${qs.length} quick questions`} would help us assess it properly. You can answer below; it takes under a minute.\n\n(Sent automatically by the Foundry's AI assistant. A person still makes every decision.)`);
}
