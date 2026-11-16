import type { Metadata } from "next";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { STAGES } from "@/lib/config";
import { getSettings, listOpportunities } from "@/lib/db";
import Board, { type Card } from "@/components/foundry/Board";
import { daysSince, NoAccess, PageHead } from "@/components/ui";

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
  const blocked = opps.filter((o) => o.blocked).length;
  const noOwner = opps.filter((o) => ["backlog", "in_delivery", "testing"].includes(o.stage) && !o.owner).length;

  return (
    <main className="mx-auto w-full max-w-[1600px] flex-1 px-6 py-10">
      <PageHead title="Pipeline" sub="Every opportunity with its stage, owner and time in stage. Drag a card to move it; each move is recorded in the audit trail.">
        <div className="flex gap-2 text-sm">
          <span className="text-muted">{blocked} blocked · {noOwner} without an owner</span>
        </div>
      </PageHead>
      <div className="mt-8">
        <Board cards={cards} main={STAGES.filter((s) => s.lane === "main").map(col)} side={STAGES.filter((s) => s.lane === "side").map(col)} canMove={can(actor.role, "deliver")} />
      </div>
    </main>
  );
}
