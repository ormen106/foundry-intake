import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { ACTUAL_BENEFIT_STAGES, FAST_LANE, OUTCOMES } from "@/lib/config";
import {
  getAssessments, getBenefits, getDecisions, getFields, getIntakeLog, getMessages, getOpportunity, getReadiness, getSettings, getTriage, listAudit, listSupporters, refOf,
} from "@/lib/db";
import { getDefs } from "@/lib/questions";
import { hoursPerYear, QUADRANT_LABEL } from "@/lib/scoring";
import Assessment from "@/components/foundry/Assessment";
import Benefits from "@/components/foundry/Benefits";
import Brief from "@/components/foundry/Brief";
import Supporters from "@/components/foundry/Supporters";
import DecisionComposer from "@/components/foundry/DecisionComposer";
import Delivery from "@/components/foundry/Delivery";
import Readiness from "@/components/foundry/Readiness";
import { involvesPersonalData } from "@/lib/readiness";
import TriagePoll, { RetriageButton } from "@/components/foundry/TriagePoll";
import { NoAccess, StagePill, Thread, timeAgo } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/foundry/o/[id]">) {
  return { title: refOf(Number((await params).id)) };
}

const ACTION_LABEL: Record<string, string> = {
  "opportunity.submitted": "Submitted", "ai.triaged": "AI assessment completed", "ai.failed": "AI assessment unavailable",
  "ai.retriage_requested": "AI assessment re-run", "ai.reply_steered": "Steered an AI reply", "assessment.scored": "Set a score",
  "decision.made": "Decided", "requester.replied": "Requester replied", "stage.moved": "Moved stage",
  "delivery.updated": "Updated delivery", "benefit.recorded": "Recorded a benefit", "readiness.updated": "Updated go-live readiness",
};

export default async function OpportunityPage({ params }: PageProps<"/foundry/o/[id]">) {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "foundry")) return <NoAccess need="Foundry team" />;
  const o = getOpportunity(Number((await params).id));
  if (!o) notFound();

  const settings = getSettings();
  const triage = getTriage(o.id);
  const decisions = getDecisions(o.id);
  const messages = getMessages(o.id);
  const audit = listAudit({ opportunityId: o.id });
  const canDecide = can(actor.role, "decide") && ["new", "more_info", "on_hold"].includes(o.stage);
  const awaitingRequester = o.stage === "more_info";
  const dup = o.duplicateOf ? getOpportunity(o.duplicateOf) : null;
  const lastDecision = decisions.at(-1);
  const fields = getFields(o.id);
  const personal = involvesPersonalData(fields);
  const ownerAnswer = String(fields.owner?.value ?? "").trim();
  const suggestedOwner = ownerAnswer && !/^(not sure|unsure|me|myself|none|no|i don'?t know)$/i.test(ownerAnswer) ? ownerAnswer : null;
  const showReadiness = !["new", "more_info", "on_hold", "redirected", "rejected"].includes(o.stage);
  const meta = [o.businessArea, o.requesterName, `submitted ${timeAgo(o.createdAt)}`, o.solutionType && `likely: ${o.solutionType.toLowerCase()}`, o.quadrant && QUADRANT_LABEL[o.quadrant], o.fastLane && `fast lane: ${FAST_LANE[o.fastLane].label.toLowerCase()}`].filter(Boolean);

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
      <Link href="/foundry/inbox" className="text-[13px] text-muted hover:text-ink">Inbox</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-4xl">
          <p className="flex items-center gap-3 text-[12px] text-muted"><span className="font-mono">{o.ref}</span><StagePill stage={o.stage} labels={settings.stageLabels} />{o.blocked && <span className="text-rose-700 dark:text-rose-400">Blocked</span>}</p>
          <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-tight text-balance">{o.title}</h1>
          <p className="mt-2 text-[13px] text-muted">{meta.join(" · ")}</p>
          {o.summary && <p className="mt-3 text-[14px] leading-relaxed text-ink-soft"><span className="ai-mark font-medium">AI summary: </span>{o.summary}</p>}
        </div>
        {triage && can(actor.role, "assess") && <RetriageButton id={o.id} />}
      </div>

      {dup && (
        <p className="well mt-6 px-4 py-3 text-[13px]">
          <span className="ai-mark font-medium">Possible duplicate</span> of <Link href={`/foundry/o/${dup.id}`} className="font-medium underline underline-offset-2">{dup.ref}: {dup.title}</Link>
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          {o.triageStatus === "pending" && <TriagePoll />}
          {o.triageStatus === "failed" && <div className="card-flat px-5 py-4 text-[13px] text-muted">No AI assessment for this request (AI switched off or unavailable). Score it manually.</div>}
          <Assessment id={o.id} rows={getAssessments(o.id)} weights={settings.weights} canEdit={can(actor.role, "assess")} />
          <Brief fields={fields} log={getIntakeLog(o.id)} defs={getDefs()} />
          <Supporters rows={listSupporters(o.id)} ownHours={hoursPerYear(fields)} defs={getDefs()} />
          <Benefits id={o.id} rows={getBenefits(o.id)} canActual={ACTUAL_BENEFIT_STAGES.includes(o.stage)} canEdit={can(actor.role, "deliver")} />
          <section className="card p-6">
            <h2 className="mb-4 text-[15px] font-semibold">Messages</h2>
            {messages.length ? <Thread messages={messages} viewer="foundry" /> : <p className="text-[13px] text-muted">No replies sent yet.</p>}
          </section>
          <section className="card p-6">
            <h2 className="mb-4 text-[15px] font-semibold">Audit trail</h2>
            <ol className="space-y-2 text-[13px]">
              {audit.map((a) => (
                <li key={a.id} className="grid grid-cols-[72px_1fr] gap-3">
                  <span className="text-[12px] text-muted tabular-nums">{timeAgo(a.createdAt)}</span>
                  <span><span className="font-medium">{a.actor}</span> <span className="text-muted">{ACTION_LABEL[a.action] ?? a.action}</span> <AuditDetail action={a.action} d={a.detail} /></span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          {canDecide && !awaitingRequester ? (
            <DecisionComposer key={`${triage?.createdAt ?? "none"}-${o.stage}`} id={o.id}
              suggested={triage?.data.suggestedOutcome ?? null} suggestedReason={triage?.data.outcomeReason ?? null}
              draft={triage?.data.draftReply ?? null} routes={settings.routes} />
          ) : (
            <section className="card p-5 text-[13px]">
              <h2 className="text-[15px] font-semibold">Decision</h2>
              {awaitingRequester ? <p className="mt-2 text-muted">Waiting for the requester to answer. The request returns to the inbox when they reply.</p>
                : lastDecision ? (
                  <div className="mt-2 space-y-1">
                    <p><span className="font-medium">{OUTCOMES.find((x) => x.key === lastDecision.outcome)?.label}</span> by {lastDecision.decidedBy}, {timeAgo(lastDecision.createdAt)}</p>
                    <p className="text-muted">{lastDecision.rationale}</p>
                    {lastDecision.aiSuggested && <p className="text-[12px] text-muted">AI suggested {OUTCOMES.find((x) => x.key === lastDecision.aiSuggested)?.label.toLowerCase()} ({lastDecision.aiSuggested === lastDecision.outcome ? "matched" : "overridden"})</p>}
                  </div>
                ) : <p className="mt-2 text-muted">This role can view but not decide.</p>}
            </section>
          )}
          {can(actor.role, "deliver") && <Delivery id={o.id} stage={o.stage} owner={o.owner} blocked={o.blocked} blockedReason={o.blockedReason} labels={settings.stageLabels} />}
          {showReadiness && <Readiness key={o.updatedAt} id={o.id} value={getReadiness(o.id)} personal={personal} canEdit={can(actor.role, "deliver")} suggestedOwner={suggestedOwner} />}
          <section className="card p-5 text-[13px]">
            <p className="text-[12px] text-muted">Requester</p>
            <p className="mt-1 font-medium">{o.requesterName}</p>
            <p className="text-muted">{o.team} · {o.businessArea}</p>
            <a href={`mailto:${o.requesterEmail}?subject=${encodeURIComponent(`${o.ref}: ${o.title}`)}`} className="mt-1 block truncate text-accent hover:underline">{o.requesterEmail}</a>
            {triage && <p className="mt-3 border-t border-line pt-3 text-[11px] text-muted">Assessment: {triage.model} · {Math.round(triage.ms / 1000)} s · prompt {triage.promptVersion}</p>}
          </section>
        </aside>
      </div>
    </main>
  );
}

function AuditDetail({ action, d }: { action: string; d: Record<string, unknown> }) {
  const t = "text-[12px] text-muted";
  if (action === "assessment.scored") return <span className={t}>{String(d.criterion)} = {String(d.to)} (AI: {String(d.ai ?? "–")})</span>;
  if (action === "decision.made") return <span className={t}>{String(d.outcome)}; {d.agreedWithAI === null ? "no AI suggestion" : d.agreedWithAI ? "matched AI" : `AI suggested ${String(d.aiSuggested)}`}; reply: {String(d.composePath).replace("_", " ")}</span>;
  if (action === "stage.moved") return <span className={t}>{String(d.from)} → {String(d.to)}</span>;
  if (action === "ai.triaged") return <span className={t}>{String(d.model)}, {Math.round(Number(d.ms) / 1000)} s, suggested {String(d.suggestedOutcome)}</span>;
  if (action === "opportunity.submitted") return <span className={t}>AI level {String(d.level)}; {String(d.aiFilled)} fields filled by AI; {String(d.extraQuestions)} follow-ups</span>;
  if (action === "benefit.recorded") return <span className={t}>{String(d.kind)} {String(d.category)}</span>;
  return null;
}
