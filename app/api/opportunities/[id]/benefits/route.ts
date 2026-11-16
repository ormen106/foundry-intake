import { NextResponse } from "next/server";
import { ACTUAL_BENEFIT_STAGES, BENEFIT_CATEGORIES, type BenefitCategory } from "@/lib/config";
import { addBenefit } from "@/lib/db";
import { fail, guard } from "@/lib/api";

const num = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Math.max(0, Number(v)));

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{ category?: string; kind?: string; hoursMonth?: unknown; gbpYear?: unknown; note?: string }>(req, ctx.params, "deliver");
  if ("error" in g) return g.error;
  const cat = BENEFIT_CATEGORIES.find((c) => c.key === g.body.category)?.key as BenefitCategory | undefined;
  const kind = g.body.kind === "actual" ? "actual" : "estimated";
  if (!cat) return fail("Unknown benefit category");
  // Realised benefits can only be recorded once something is live.
  if (kind === "actual" && !ACTUAL_BENEFIT_STAGES.includes(g.opp.stage)) return fail("Actual benefits can be recorded once the solution is Live.", 409);
  const hoursMonth = num(g.body.hoursMonth), gbpYear = num(g.body.gbpYear);
  const note = String(g.body.note ?? "").trim().slice(0, 300) || null;
  if (hoursMonth == null && gbpYear == null && !note) return fail("Add hours, £ or a note.", 422);
  addBenefit(g.opp.id, { category: cat, kind, hoursMonth, gbpYear, note }, g.actor);
  return NextResponse.json({ ok: true });
}
