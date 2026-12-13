import { NextResponse } from "next/server";
import { OUTCOMES, type Outcome } from "@/lib/config";
import { addAsk, decide, getTriage } from "@/lib/db";
import { cleanAsk } from "@/lib/intake/ask";
import { getDefs } from "@/lib/questions";
import { fail, guard } from "@/lib/api";

const PATHS = ["ai", "ai_edited", "ai_steered", "manual"];

// The ONLY way a decision reaches a requester: a person, an outcome, a reason, and a reply they approved.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{ outcome?: string; rationale?: string; reply?: string; composePath?: string; redirectTo?: string; questions?: unknown }>(req, ctx.params, "decide");
  if ("error" in g) return g.error;
  const outcome = OUTCOMES.find((o) => o.key === g.body.outcome)?.key as Outcome | undefined;
  const rationale = String(g.body.rationale ?? "").trim().slice(0, 2000);
  const reply = String(g.body.reply ?? "").trim().slice(0, 4000);
  if (!outcome) return fail("Pick an outcome");
  if (!rationale) return fail("Record the reason for this decision (internal).", 422);
  if (!reply) return fail("Write or approve the reply to the requester.", 422);
  if (["rejected", "closed"].includes(g.opp.stage)) return fail("This request is already closed.", 409);
  decide(g.opp.id, {
    outcome, rationale, reply,
    composePath: PATHS.includes(String(g.body.composePath)) ? String(g.body.composePath) : "manual",
    redirectTo: g.body.redirectTo ? String(g.body.redirectTo).slice(0, 120) : undefined,
    aiSuggested: getTriage(g.opp.id)?.data.suggestedOutcome ?? null,
  }, g.actor);
  // "Ask for info" can carry tap-to-answer questions; their answers return to the record.
  const questions = outcome === "more_info" ? cleanAsk(g.body.questions, getDefs()) : [];
  if (questions.length) addAsk(g.opp.id, questions, g.actor.name);
  return NextResponse.json({ ok: true });
}
