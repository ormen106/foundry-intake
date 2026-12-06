import type { Metadata } from "next";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { STAGES } from "@/lib/config";
import Link from "next/link";
import { getSettings, listOpportunities, listReadiness } from "@/lib/db";
import { EMPTY_READINESS } from "@/lib/readiness";
import { stuckList, type WaitingOn } from "@/lib/stuck";
import Board, { type Card } from "@/components/foundry/Board";
import { daysSince, NoAccess, PageHead } from "@/components/ui";

const WAITING: Record<WaitingOn, string> = { requester: "Requester", foundry: "Foundry", business: "Business owner", dependency: "Dependency" };

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "foundry")) return <NoAccess need="Foundry team" />;
  const labels = getSettings().stageLabels;
  const col = (s: (typeof STAGES)[number]) => ({ key: s.key, label: labels[s.key] || s.label });
  const opps = listOpportunities();
  const cards: Card[] = opps.map((o) => ({
    id: o.id, ref: o.ref, title: o.title, owner: o.owner, priority: o.priority, blocked: o.blocked, blockedReason: o.blockedReason,
    stage: o.stage, age: daysSince(o.stageChangedAt), area: o.businessArea, quadrant: o.quadrant,
  }));
  const ready = listReadiness();
  const byId = new Map(opps.map((o) => [o.id, o]));
  const stuck = stuckList(opps.map((o) => ({ ...o, daysInStage: daysSince(o.stageChangedAt), readiness: ready.get(o.id) ?? EMPTY_READINESS })));
  const blocked = opps.filter((o) => o.blocked).length;
  const noOwner = opps.filter((o) => ["backlog", "in_delivery", "testing"].includes(o.stage) && !o.owner).length;

  return (
    <main className="mx-auto w-full max-w-[1600px] flex-1 px-6 py-10">
      <PageHead title="Pipeline" sub="Every opportunity with its stage, owner and time in stage. Drag a card to move it; each move is recorded in the audit trail.">
        <div className="flex gap-2 text-sm">
          <span className="text-muted">{stuck.length} stuck or waiting · {blocked} blocked · {noOwner} without an owner</span>
        </div>
      </PageHead>
      <section className="card mt-8 p-5" aria-labelledby="stuck-h">
        <h2 id="stuck-h" className="text-[15px] font-semibold">Stuck or waiting <span className="text-muted tabular-nums">({stuck.length})</span></h2>
        <p className="mt-1 text-[12px] text-muted">Blocked work, requests waiting on the requester for a week or more, decisions waiting five days, and active work with no movement for two weeks.</p>
        {stuck.length ? (
          <table className="mt-3 w-full text-left text-[13px]">
            <thead className="text-[12px] text-muted"><tr><th className="py-1.5 pr-3 font-normal">Request</th><th className="py-1.5 pr-3 font-normal">Waiting on</th><th className="py-1.5 pr-3 font-normal">Why</th><th className="py-1.5 text-right font-normal">Days</th></tr></thead>
            <tbody>
              {stuck.map((x) => {
                const o = byId.get(x.id)!;
                return (
                  <tr key={x.id} className="border-t border-line align-top">
                    <td className="py-2 pr-3"><Link href={`/foundry/o/${o.id}`} className="font-medium hover:underline"><span className="font-mono text-muted">{o.ref}</span> {o.title}</Link></td>
                    <td className="py-2 pr-3 whitespace-nowrap">{WAITING[x.waitingOn]}</td>
                    <td className="py-2 pr-3 text-ink-soft">{x.reason}</td>
                    <td className="py-2 text-right tabular-nums">{x.days}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="mt-3 text-[13px] text-muted">Nothing is stuck.</p>}
      </section>
      <div className="mt-8">
        <Board cards={cards} main={STAGES.filter((s) => s.lane === "main").map(col)} side={STAGES.filter((s) => s.lane === "side").map(col)} canMove={can(actor.role, "deliver")} />
      </div>
    </main>
  );
}
