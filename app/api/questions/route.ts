import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { CRITERIA, type CriterionKey } from "@/lib/config";
import { BASE_FIELDS, slug, type CustomQuestion, type Mode, type QuestionBank, type QuestionOverride } from "@/lib/intake/schema";
import { saveBank } from "@/lib/questions";
import { fail } from "@/lib/api";

const MODES: Mode[] = ["always", "if_needed", "later", "off"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const crit = (v: unknown) => (CRITERIA.some((c) => c.key === v) ? (v as CriterionKey) : undefined);

// Save the team's question bank edits (admin only). Option VALUES of base
// fields are fixed because scoring uses them; only their labels can change.
export async function POST(req: Request) {
  const actor = await requirePermission("admin");
  if (!actor) return fail("Only system admins can edit questions.", 403);
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Partial<QuestionBank>;

  const overrides: Record<string, QuestionOverride> = {};
  for (const [key, o] of Object.entries(b.overrides ?? {})) {
    const base = BASE_FIELDS.find((f) => f.key === key);
    if (!base || key === "contact" || !o || typeof o !== "object") continue;
    const clean: QuestionOverride = {};
    const q = str(o.question, 200), h = str(o.help, 300), l = str(o.label, 40);
    if (q && q !== base.question) clean.question = q;
    if (h !== undefined && h !== (base.help ?? "")) clean.help = h;
    if (l && l !== base.label) clean.label = l;
    if (!base.locked && o.mode && MODES.includes(o.mode) && o.mode !== base.mode) clean.mode = o.mode;
    if (o.optionLabels && base.options) {
      const ol: Record<string, string> = {};
      for (const op of base.options) {
        const v = str(o.optionLabels[op.value], 60);
        if (v && v !== op.label) ol[op.value] = v;
      }
      if (Object.keys(ol).length) clean.optionLabels = ol;
    }
    if (Object.keys(clean).length) overrides[key] = clean;
  }

  const custom: CustomQuestion[] = [];
  const keys = new Set(BASE_FIELDS.map((f) => f.key));
  for (const c of (b.custom ?? []).slice(0, 12)) {
    const label = str(c?.label, 40), question = str(c?.question, 200);
    if (!label || !question || !["text", "choice", "scale"].includes(c.kind)) continue;
    const key = c.key && /^custom_[a-z0-9_]{1,40}$/.test(c.key) ? c.key : `custom_${slug(label)}`;
    if (keys.has(key)) continue;
    keys.add(key);
    const options = c.kind === "choice" ? (c.options ?? []).map((x) => str(x, 60)).filter((x): x is string => !!x).slice(0, 8) : undefined;
    if (c.kind === "choice" && (!options || options.length < 2)) return fail(`“${label}” needs at least two options.`, 422);
    custom.push({
      key, label, question, help: str(c.help, 300) || undefined, kind: c.kind,
      options, scale: c.kind === "scale" ? { low: str(c.scale?.low, 30) || "Low", high: str(c.scale?.high, 30) || "High" } : undefined,
      mode: MODES.includes(c.mode) ? c.mode : "always", criterion: crit(c.criterion),
    });
  }

  saveBank({ overrides, custom }, actor);
  return NextResponse.json({ ok: true });
}
