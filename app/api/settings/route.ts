import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { CRITERIA, type Settings } from "@/lib/config";
import { getSettings, saveSettings } from "@/lib/db";
import { fail } from "@/lib/api";

export async function POST(req: Request) {
  const actor = await requirePermission("admin");
  if (!actor) return fail("Only system admins can change settings.", 403);
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Partial<Settings>;
  const cur = getSettings();
  const next: Settings = {
    ...cur,
    ai: {
      readWriting: typeof b.ai?.readWriting === "boolean" ? b.ai.readWriting : cur.ai.readWriting,
      followUps: typeof b.ai?.followUps === "boolean" ? b.ai.followUps : cur.ai.followUps,
      clarify: typeof b.ai?.clarify === "boolean" ? b.ai.clarify : cur.ai.clarify,
    },
    maxExtraQuestions: Math.max(0, Math.min(6, Math.round(Number(b.maxExtraQuestions ?? cur.maxExtraQuestions)))),
    fastLaneThreshold: Math.max(0.3, Math.min(0.99, Number(b.fastLaneThreshold ?? cur.fastLaneThreshold))),
    weights: Object.fromEntries(CRITERIA.map((c) => [c.key, Math.max(0, Math.min(100, Math.round(Number(b.weights?.[c.key] ?? cur.weights[c.key]))))])) as Settings["weights"],
    routes: Array.isArray(b.routes) ? b.routes.map((r) => String(r).trim().slice(0, 80)).filter(Boolean).slice(0, 12) : cur.routes,
    stageLabels: typeof b.stageLabels === "object" && b.stageLabels ? Object.fromEntries(Object.entries(b.stageLabels).map(([k, v]) => [k, String(v).slice(0, 40)]).filter(([, v]) => v)) : cur.stageLabels,
  };
  if (Object.values(next.weights).every((w) => w === 0)) return fail("At least one weight must be above zero.");
  saveSettings(next, actor);
  return NextResponse.json({ ok: true });
}
