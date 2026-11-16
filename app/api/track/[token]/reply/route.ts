import { NextResponse } from "next/server";
import { getOpportunityByToken, requesterReply } from "@/lib/db";

// Requester answers the Foundry's question from their private tracking link.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = getOpportunityByToken(token);
  if (!o) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (o.stage !== "more_info") return NextResponse.json({ error: "There's no open question on this request." }, { status: 409 });
  const body = (await req.json().catch(() => null)) as { message?: string } | null;
  const message = String(body?.message ?? "").trim().slice(0, 4000);
  if (!message) return NextResponse.json({ error: "Write a reply first." }, { status: 422 });
  requesterReply(o.id, message, o.requesterName);
  return NextResponse.json({ ok: true });
}
