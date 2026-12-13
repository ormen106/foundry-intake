import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { STAGES } from "@/lib/config";
import { getSettings, getTriage, supporterCounts } from "@/lib/db";
import { metrics } from "@/lib/metrics";
import { BarList } from "@/components/charts";
import OppRow from "@/components/foundry/OppRow";
import { NoAccess, PageHead, Stat } from "@/components/ui";

export const metadata: Metadata = { title: "Overview" };

export default async function Overview() {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "foundry")) return <NoAccess need="Foundry team" />;
  const m = metrics();
  const labels = getSettings().stageLabels;
  const joined = supporterCounts();
  const top = m.opps.filter((o) => o.stage === "new").sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1)).slice(0, 6);
  const pct = (x: number | null) => (x == null ? "–" : `${Math.round(x * 100)}%`);

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10">
      <PageHead title="Overview" sub="Demand, decisions and delivery across the Foundry pipeline.">
        <div className="flex gap-2">
          {m.fastLaneReady > 0 && <Link href="/foundry/fast-lane" className="btn btn-secondary">Fast lane ({m.fastLaneReady})</Link>}
          <Link href="/foundry/inbox" className="btn btn-primary">Open inbox</Link>
        </div>
      </PageHead>

      <dl className="card mt-8 grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4">
        <Stat label="Awaiting decision" value={m.needsDecision} hint={m.oldestWaitingDays ? `Oldest waiting ${m.oldestWaitingDays} days` : "None waiting"} />
        <Stat label="Median days to decision" value={m.medianDaysToDecision == null ? "–" : m.medianDaysToDecision.toFixed(1)} hint="Submission to first decision" />
        <Stat label="In delivery" value={m.inDelivery} hint={`${m.blocked} blocked`} />
        <Stat label="Staff hours per month" value={Math.round(m.benefits.bestHours)} hint={`${Math.round(m.benefits.actHours)} realised, rest estimated`} />
      </dl>
      <dl className="card mt-3 grid grid-cols-1 gap-px overflow-hidden bg-line sm:grid-cols-3">
        <Stat label="Decisions matching the AI suggestion" value={pct(m.aiAgreement)} hint={`${m.aiDecisions} decisions with a suggestion`} />
        <Stat label="Replies that started from an AI draft" value={pct(m.aiDraftShare)} hint="Sent as is, edited or steered" />
        <Stat label="New requests, last 30 days" value={m.submitted30} hint={`${m.awaitingRequester} awaiting requester · ${m.delivered} delivered`} />
      </dl>

      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold">Highest priority, awaiting decision</h2>
            <Link href="/foundry/inbox" className="text-[13px] text-muted hover:text-ink">All</Link>
          </div>
          <ul className="card divide-y divide-line overflow-hidden">
            {top.length ? top.map((o) => <OppRow key={o.id} o={o} suggestion={getTriage(o.id)?.data.suggestedOutcome} joined={joined.get(o.id)} />) : <li className="p-6 text-sm text-muted">No requests awaiting a decision.</li>}
          </ul>
        </section>
        <div className="space-y-6">
          <section className="card p-6">
            <h2 className="text-[15px] font-semibold">Opportunities by stage</h2>
            <p className="mb-4 text-[12px] text-muted">Count</p>
            <BarList rows={STAGES.filter((s) => m.byStage[s.key]).map((s) => ({ label: labels[s.key] || s.label, value: m.byStage[s.key] }))} />
          </section>
          <section className="card p-6">
            <h2 className="text-[15px] font-semibold">Staff hours per month by area</h2>
            <p className="mb-4 text-[12px] text-muted">Accepted work; realised where measured, otherwise estimated</p>
            <BarList unit=" h" rows={m.byArea.filter((a) => a.bestHours > 0).map((a) => ({ label: a.area, value: Math.round(a.bestHours), hint: `${Math.round(a.actHours)} h realised` }))} empty="No accepted work yet" />
          </section>
        </div>
      </div>
    </main>
  );
}
