import { NextResponse } from "next/server";
import { getSettings } from "@/lib/db";
import { initialState, type IntakeState, type Level } from "@/lib/intake/controller";
import { processTurn, type TurnInput } from "@/lib/intake/turn";
import { aiEnabled } from "@/lib/ai/provider";

// One conversational step. Stateless: the client holds the IntakeState and
// sends it back each turn; the server applies the input and returns the next one.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { state?: IntakeState | null; input?: TurnInput; level?: number } | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const settings = getSettings();

  let state = body.state;
  if (!state) {
    const lvl = Number.isInteger(body.level) && body.level! >= 0 && body.level! <= 3 ? (body.level as Level) : settings.dialLevel;
    state = initialState(aiEnabled() ? lvl : 0);
  }
  if (!Array.isArray(state.transcript) || typeof state.fields !== "object") {
    return NextResponse.json({ error: "Invalid state" }, { status: 400 });
  }
  // Keep payloads bounded.
  if (state.transcript.length > 80) return NextResponse.json({ error: "Conversation too long" }, { status: 413 });
  if (body.input?.message) body.input.message = String(body.input.message).slice(0, 3000);

  const result = await processTurn(state, body.input ?? {}, settings.maxExtraQuestions);
  return NextResponse.json(result);
}
