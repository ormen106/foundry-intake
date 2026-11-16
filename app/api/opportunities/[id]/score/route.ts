import { NextResponse } from "next/server";
import { CRITERIA, type CriterionKey } from "@/lib/config";
import { setFinalScore } from "@/lib/db";
import { fail, guard } from "@/lib/api";

// A person sets the final score for one criterion (the AI's suggestion is kept alongside).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{ criterion?: string; score?: number }>(req, ctx.params, "assess");
  if ("error" in g) return g.error;
  const c = CRITERIA.find((x) => x.key === g.body.criterion);
  const score = Math.round(Number(g.body.score));
  if (!c || !(score >= 1 && score <= 5)) return fail("Score must be 1–5 for a known criterion");
  setFinalScore(g.opp.id, c.key as CriterionKey, score, g.actor);
  return NextResponse.json({ ok: true });
}
