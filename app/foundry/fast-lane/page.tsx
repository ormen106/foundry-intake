import type { Metadata } from "next";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { getFields, getTriage, listOpportunities } from "@/lib/db";
import FastLane, { type FastItem } from "@/components/foundry/FastLane";
import { NoAccess, PageHead, timeAgo } from "@/components/ui";

export const metadata: Metadata = { title: "Fast lane" };

export default async function FastLanePage() {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "decide")) return <NoAccess need="decision-making" />;

  const items: FastItem[] = listOpportunities()
    .filter((o) => o.stage === "new" && o.fastLane && o.triageStatus === "done")
    .sort((a, b) => (b.fastLaneConfidence ?? 0) - (a.fastLaneConfidence ?? 0))
    .map((o) => {
      const t = getTriage(o.id)!.data;
      return {
        id: o.id, ref: o.ref, title: o.title, requester: o.requesterName, area: o.businessArea,
        problem: String(getFields(o.id).problem?.value ?? ""), category: o.fastLane!, confidence: o.fastLaneConfidence ?? 0,
        reason: t.outcomeReason, draft: t.draftReply, age: timeAgo(o.createdAt),
      };
    });

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10">
      <PageHead
        title="Fast lane"
        sub="Requests the triage model classified as answerable without a build: already possible with an existing tool, another team’s responsibility, a duplicate, or not feasible. Each reply is reviewed before it is sent."
      />
      <FastLane items={items} />
    </main>
  );
}
