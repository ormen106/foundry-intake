import { after, NextResponse } from "next/server";
import { audit, markTriagePending } from "@/lib/db";
import { runTriage } from "@/lib/ai/triage";
import { guard } from "@/lib/api";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ctx.params, "assess");
  if ("error" in g) return g.error;
  markTriagePending(g.opp.id);
  audit(g.opp.id, g.actor, "ai.retriage_requested");
  after(() => runTriage(g.opp.id));
  return NextResponse.json({ ok: true });
}
