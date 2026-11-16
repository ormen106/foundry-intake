import { NextResponse } from "next/server";
import { updateDelivery } from "@/lib/db";
import { guard } from "@/lib/api";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard<{ owner?: string | null; blocked?: boolean; blockedReason?: string | null }>(req, ctx.params, "deliver");
  if ("error" in g) return g.error;
  const b = g.body;
  updateDelivery(g.opp.id, {
    owner: b.owner === undefined ? undefined : b.owner ? String(b.owner).slice(0, 120) : null,
    blocked: b.blocked === undefined ? undefined : !!b.blocked,
    blockedReason: b.blockedReason ? String(b.blockedReason).slice(0, 300) : null,
  }, g.actor);
  return NextResponse.json({ ok: true });
}
