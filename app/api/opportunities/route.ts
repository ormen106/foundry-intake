import { after, NextResponse } from "next/server";
import { createOpportunity } from "@/lib/db";
import { finalFields, isComplete, type IntakeState } from "@/lib/intake/controller";
import { bandFor, cleanAmount } from "@/lib/intake/amount";
import { cleanValue, fieldDef, type Fields } from "@/lib/intake/schema";
import { runTriage } from "@/lib/ai/triage";

// Submit a completed intake. Triage runs in the background AFTER the response,
// so the requester never waits for the AI.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { state?: IntakeState } | null;
  const s = body?.state;
  if (!s?.fields) return NextResponse.json({ error: "Missing intake" }, { status: 400 });

  // Re-validate every value server-side; never trust the client's state.
  const fields: Fields = {};
  for (const [k, v] of Object.entries(finalFields(s.fields))) {
    const def = fieldDef(k);
    // An exact amount wins over the client's band: the band is recomputed from it.
    const amount = def && v.amount ? cleanAmount(k, v.amount) : null;
    const clean = def ? (amount ? bandFor(k, amount) : cleanValue(def, v.value)) : null;
    if (def && clean != null) {
      fields[k] = {
        value: clean,
        ...(amount ? { amount } : {}),
        source: v.source === "ai" ? "ai" : v.source === "confirmed" ? "confirmed" : "user",
        confidence: Math.max(0, Math.min(1, Number(v.confidence) || 0)),
        quote: v.quote ? String(v.quote).slice(0, 200) : undefined,
      };
    }
  }
  if (!isComplete({ ...s, fields })) return NextResponse.json({ error: "Some required details are missing." }, { status: 422 });

  const problem = String(fields.problem.value);
  const first = problem.split(/(?<=[.!?])\s/)[0];
  const opp = createOpportunity({
    title: first.length > 80 ? first.slice(0, 77).trimEnd() + "…" : first,
    fields,
    transcript: (s.transcript ?? []).slice(0, 80).map((t) => ({ ...t, text: String(t.text).slice(0, 3000) })),
    extras: (s.extras ?? []).slice(0, 10),
    level: Math.max(0, Math.min(3, Number(s.level) || 0)),
  });
  after(() => runTriage(opp.id));
  return NextResponse.json({ ref: opp.ref, token: opp.token }, { status: 201 });
}
