import { NextResponse } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { audit, getKV, setKV } from "@/lib/db";
import { governanceFacts, type GovSummary } from "@/lib/governance";
import { governanceNarrative } from "@/lib/ai/triage";
import { fail } from "@/lib/api";

// generate: AI drafts the summary paragraph (DPM/leadership). approve: a person signs it off before governance sees it.
export async function POST(req: Request) {
  const actor = await currentActor();
  if (!can(actor.role, "decide") || !can(actor.role, "governance")) return fail("Only the DPM or Foundry leadership can prepare the report.", 403);
  const { action, text } = ((await req.json().catch(() => ({}))) ?? {}) as { action?: string; text?: string };
  if (action === "generate") {
    const { text: t, meta } = await governanceNarrative(governanceFacts());
    const s: GovSummary = { text: t, model: meta.model, generatedAt: new Date().toISOString(), approvedBy: null, approvedAt: null };
    setKV("gov_summary", s);
    audit(null, actor, "governance.summary_drafted", { model: meta.model });
    return NextResponse.json(s);
  }
  if (action === "approve") {
    const cur = getKV<GovSummary>("gov_summary");
    if (!cur) return fail("Nothing to approve");
    const s: GovSummary = { ...cur, text: String(text ?? cur.text).slice(0, 1500), approvedBy: actor.name, approvedAt: new Date().toISOString() };
    setKV("gov_summary", s);
    audit(null, actor, "governance.summary_approved", { edited: s.text !== cur.text });
    return NextResponse.json(s);
  }
  return fail("Unknown action");
}
