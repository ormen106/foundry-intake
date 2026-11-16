import { NextResponse } from "next/server";
import { OUTCOMES, type Outcome } from "@/lib/config";
import { audit } from "@/lib/db";
import { draftReply } from "@/lib/ai/triage";
import { fail, guard } from "@/lib/api";

// "Steer": pick an outcome + a one-line instruction; the AI writes the full reply. Nothing is sent.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{ outcome?: string; instruction?: string; current?: string }>(req, ctx.params, "decide");
  if ("error" in g) return g.error;
  const outcome = OUTCOMES.find((o) => o.key === g.body.outcome)?.key as Outcome | undefined;
  if (!outcome) return fail("Pick an outcome");
  const instruction = String(g.body.instruction ?? "").slice(0, 500);
  const { text, meta } = await draftReply(g.opp.id, outcome, instruction, String(g.body.current ?? "").slice(0, 4000));
  audit(g.opp.id, g.actor, "ai.reply_steered", { outcome, instruction, model: meta.model, ms: meta.ms });
  return NextResponse.json({ text, model: meta.model, live: meta.live });
}
