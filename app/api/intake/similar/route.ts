import { NextResponse } from "next/server";
import { getOpportunity } from "@/lib/db";
import { findSimilar, similarText } from "@/lib/ai/triage";
import type { Fields } from "@/lib/intake/schema";

// Before sending: is something very similar already with the Foundry?
// Shows only the other request's neutral title, team and area: never its requester or their words.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { fields?: Fields } | null;
  const problem = String(body?.fields?.problem?.value ?? "").trim();
  if (problem.length < 20) return NextResponse.json({ match: null });
  const outcome = String(body?.fields?.outcome?.value ?? "").slice(0, 2000);
  const { match } = await findSimilar(similarText({ problem: { value: problem.slice(0, 3000), source: "user", confidence: 1 }, outcome: { value: outcome, source: "user", confidence: 1 } }));
  const o = match ? getOpportunity(match.id) : null;
  // Titles are only neutral once triage has rewritten them.
  if (!o || o.triageStatus !== "done") return NextResponse.json({ match: null });
  return NextResponse.json({ match: { id: o.id, ref: o.ref, title: o.title, team: o.team, businessArea: o.businessArea } });
}
