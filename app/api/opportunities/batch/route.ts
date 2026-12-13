import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { BATCH_OUTCOMES } from "@/lib/config";
import { decide, getOpportunity, getTriage } from "@/lib/db";
import { fail } from "@/lib/api";

// Batch triage: a person approves the AI's suggested outcome and its draft reply for several
// new requests at once. Each is recorded as that person's decision, exactly as if sent one by one.
export async function POST(req: Request) {
  const actor = await requirePermission("decide");
  if (!actor) return fail("Your role can't do that.", 403);
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(Number).filter(Number.isInteger))].slice(0, 50) : [];
  if (!ids.length) return fail("Pick at least one request.");
  const done: number[] = [];
  const skipped: number[] = [];
  for (const id of ids) {
    const o = getOpportunity(id);
    const t = getTriage(id)?.data;
    if (!o || o.stage !== "new" || o.triageStatus !== "done" || !t || !BATCH_OUTCOMES.includes(t.suggestedOutcome) || !t.draftReply?.trim()) {
      skipped.push(id);
      continue;
    }
    decide(id, {
      outcome: t.suggestedOutcome,
      rationale: `Approved the AI suggestion in batch triage. ${t.outcomeReason}`.trim(),
      reply: t.draftReply,
      composePath: "ai",
      aiSuggested: t.suggestedOutcome,
    }, actor);
    done.push(id);
  }
  return NextResponse.json({ done: done.length, skipped: skipped.length });
}
