import { NextResponse } from "next/server";
import { draftAsk } from "@/lib/ai/ask";
import { guard } from "@/lib/api";

// Draft up to 3 tap-to-answer questions for "Ask for info". A person reviews them before anything is sent.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ctx.params, "decide");
  if ("error" in g) return g.error;
  return NextResponse.json({ questions: await draftAsk(g.opp.id) });
}
