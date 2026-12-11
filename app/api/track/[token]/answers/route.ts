import { after, NextResponse } from "next/server";
import { answerAsk, getOpportunityByToken, markTriagePending, openAsk } from "@/lib/db";
import { answersToFields, answerText, type AskAnswer } from "@/lib/intake/ask";
import { getDefs } from "@/lib/questions";
import { runTriage } from "@/lib/ai/triage";

// The requester answers a round of questions from their private tracking link.
// Bank answers go into the record and the AI assessment is refreshed; people's own scores are kept.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = getOpportunityByToken(token);
  if (!o) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ask = o.stage === "more_info" ? openAsk(o.id) : null;
  if (!ask) return NextResponse.json({ error: "There are no open questions on this request." }, { status: 409 });
  const body = (await req.json().catch(() => null)) as { answers?: AskAnswer[]; note?: string } | null;
  const answers: AskAnswer[] = ask.questions.map((q) => {
    const a = body?.answers?.find((x) => x?.id === q.id);
    return { id: q.id, value: String(a?.value ?? "").trim().slice(0, 1000) || "Not sure" };
  });
  const note = String(body?.note ?? "").trim().slice(0, 4000);
  const defs = getDefs();
  const summary = [
    ...ask.questions.map((q, i) => `${q.title}\n→ ${answerText(q, answers[i].value, defs)}`),
    ...(note ? [note] : []),
  ].join("\n\n");
  answerAsk(o.id, ask.id, answers, answersToFields(ask.questions, answers, defs), summary, o.requesterName);
  markTriagePending(o.id);
  after(() => runTriage(o.id));
  return NextResponse.json({ ok: true });
}
