import { NextResponse } from "next/server";
import { STAGES, type Stage } from "@/lib/config";
import { getFields, getReadiness, moveStage } from "@/lib/db";
import { fail, guard } from "@/lib/api";
import { involvesPersonalData, missingFor } from "@/lib/readiness";

const LIVE_NOTE = "Good news — your solution is now live. We'll check in over the next few weeks to measure the difference it makes.";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{ stage?: string; notify?: boolean }>(req, ctx.params, "deliver");
  if ("error" in g) return g.error;
  const stage = STAGES.find((s) => s.key === g.body.stage)?.key as Stage | undefined;
  if (!stage) return fail("Unknown stage");
  // Client rule (16 Nov): no build without a named owner, tester and data check; nothing live without acceptance.
  const missing = missingFor(stage, getReadiness(g.opp.id), involvesPersonalData(getFields(g.opp.id)));
  if (missing.length) {
    return NextResponse.json({ error: `Not ready for this stage. Still needed: ${missing.map((m) => m.label.toLowerCase()).join("; ")}.`, missing }, { status: 409 });
  }
  // Moving to Live notifies the requester (the person moving the card is the human approval).
  moveStage(g.opp.id, stage, g.actor, stage === "live" && g.body.notify !== false ? LIVE_NOTE : undefined);
  return NextResponse.json({ ok: true });
}
