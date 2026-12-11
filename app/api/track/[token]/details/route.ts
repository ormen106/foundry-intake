import { NextResponse } from "next/server";
import { addDetail, getFields, getOpportunityByToken } from "@/lib/db";
import { condOk, cleanValue, fieldDef } from "@/lib/intake/schema";
import { getDefs } from "@/lib/questions";

// A detail asked after sending (business owner, where the idea came from, deadline date…), from the tracking link.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = getOpportunityByToken(token);
  if (!o) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (["rejected", "redirected", "closed"].includes(o.stage)) return NextResponse.json({ error: "This request is closed." }, { status: 409 });
  const body = (await req.json().catch(() => null)) as { field?: string; value?: unknown } | null;
  const d = body?.field ? fieldDef(body.field, getDefs()) : undefined;
  if (!d || d.mode !== "later" || !condOk(d.when, getFields(o.id))) return NextResponse.json({ error: "Unknown detail." }, { status: 400 });
  const v = cleanValue(d, body?.value);
  if (v == null) return NextResponse.json({ error: "That answer isn't valid." }, { status: 422 });
  addDetail(o.id, d.key, { value: v, source: "user", confidence: 1 }, o.requesterName);
  return NextResponse.json({ ok: true });
}
