import { NextResponse } from "next/server";
import { getSettings } from "@/lib/db";
import type { IntakeState } from "@/lib/intake/controller";
import { newCanvas, processCanvas, type CanvasInput } from "@/lib/intake/canvas";
import { getDefs } from "@/lib/questions";

const KINDS = new Set(["write", "answer", "confirm", "extra", "followUp"]);

// One change on the intake canvas. Stateless: the browser holds the draft and
// sends it back with each change; the server applies it and returns the draft.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { state?: IntakeState | null; input?: CanvasInput } | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const settings = getSettings();
  const state = body.state ?? newCanvas(settings.ai);
  if (!Array.isArray(state.transcript) || typeof state.fields !== "object" || !state.fields) {
    return NextResponse.json({ error: "Invalid state" }, { status: 400 });
  }
  if (state.transcript.length > 80) return NextResponse.json({ error: "Draft too long" }, { status: 413 });
  const input = body.input;
  if (!input) return NextResponse.json({ state });
  if (!KINDS.has(input.kind)) return NextResponse.json({ error: "Unknown change" }, { status: 400 });
  const result = await processCanvas(state, input, { ai: settings.ai, maxFollowUps: settings.maxExtraQuestions }, getDefs());
  return NextResponse.json(result);
}
