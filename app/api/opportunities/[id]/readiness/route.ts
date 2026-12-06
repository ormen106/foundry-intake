import { NextResponse } from "next/server";
import { getReadiness, updateReadiness } from "@/lib/db";
import { fail, guard } from "@/lib/api";
import type { DpiaStatus } from "@/lib/readiness";

const DPIA: DpiaStatus[] = ["required", "done", "not_needed"];
const text = (v: unknown, max = 160) => (v === undefined ? undefined : v ? String(v).trim().slice(0, max) || null : null);

/** Business owner, tester, support route, DPIA status, and the owner's acceptance. Every change is audited. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{
    businessOwner?: string | null; tester?: string | null; support?: string | null;
    dpiaStatus?: string | null; dpiaNote?: string | null; accept?: boolean;
  }>(req, ctx.params, "deliver");
  if ("error" in g) return g.error;
  const b = g.body;
  if (b.dpiaStatus != null && !DPIA.includes(b.dpiaStatus as DpiaStatus)) return fail("Unknown DPIA status");
  if (b.accept === true) {
    const r = getReadiness(g.opp.id);
    if (!r.businessOwner || !r.tester) return fail("Name the business owner and tester before recording acceptance.");
  }
  updateReadiness(g.opp.id, {
    businessOwner: text(b.businessOwner), tester: text(b.tester), support: text(b.support, 300),
    dpiaStatus: b.dpiaStatus === undefined ? undefined : (b.dpiaStatus as DpiaStatus | null),
    dpiaNote: text(b.dpiaNote, 300), accept: b.accept,
  }, g.actor);
  return NextResponse.json({ ok: true, readiness: getReadiness(g.opp.id) });
}
