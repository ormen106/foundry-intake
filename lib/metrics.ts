import "server-only";
import { BENEFIT_CATEGORIES, STAGES, type Stage } from "./config";
import { allBenefits, allDecisions, allMessagePaths, listOpportunities } from "./db";
import { rollup } from "./scoring";

const DAY = 864e5;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Everything the dashboards show, computed in one place from the database. */
export function metrics() {
  const opps = listOpportunities();
  const decisions = allDecisions();
  const benefits = allBenefits();
  const byStage = Object.fromEntries(STAGES.map((s) => [s.key, 0])) as Record<Stage, number>;
  for (const o of opps) byStage[o.stage]++;

  // Time from submission to first decision.
  const first = new Map<number, string>();
  for (const d of decisions) if (!first.has(d.opportunityId)) first.set(d.opportunityId, d.createdAt);
  const created = new Map(opps.map((o) => [o.id, o.createdAt]));
  const daysToDecision = [...first.entries()].map(([id, at]) => (Date.parse(at) - Date.parse(created.get(id)!)) / DAY).filter((x) => x >= 0);

  // How often people agreed with the AI's suggested outcome.
  const withAi = decisions.filter((d) => d.aiSuggested);
  const agreed = withAi.filter((d) => d.aiSuggested === d.outcome).length;
  const paths = allMessagePaths();
  const aiDrafted = paths.filter((p) => p.composePath && p.composePath !== "manual").length;

  // Benefits: rolling totals without double counting, overall / by category / by area.
  const rows = benefits.map((b) => ({ opportunityId: b.opportunityId, category: b.category, kind: b.kind, hoursMonth: b.hoursMonth, gbpYear: b.gbpYear }));
  const delivered = new Set(opps.filter((o) => ["live", "benefits_review", "closed"].includes(o.stage)).map((o) => o.id));
  const pipelineIds = new Set(opps.filter((o) => ["backlog", "in_delivery", "testing", "live", "benefits_review", "closed"].includes(o.stage)).map((o) => o.id));
  const committed = rows.filter((r) => pipelineIds.has(r.opportunityId)); // only count accepted work
  const total = rollup(committed);
  const byCategory = BENEFIT_CATEGORIES.map((c) => {
    const r = rollup(committed.filter((x) => x.category === c.key));
    const notes = benefits.filter((b) => b.category === c.key && pipelineIds.has(b.opportunityId) && b.note && b.hoursMonth == null && b.gbpYear == null);
    return { key: c.key, label: c.label, ...r, mentions: new Set(notes.map((n) => n.opportunityId)).size };
  });
  const areaOf = new Map(opps.map((o) => [o.id, o.businessArea]));
  const areas = [...new Set(opps.map((o) => o.businessArea))];
  const byArea = areas
    .map((a) => {
      const r = rollup(committed.filter((x) => areaOf.get(x.opportunityId) === a));
      return { area: a, estHours: r.estHours, actHours: r.actHours, bestHours: r.bestHours, count: opps.filter((o) => o.businessArea === a).length };
    })
    .sort((x, y) => y.bestHours - x.bestHours);

  const now = Date.now();
  return {
    opps,
    byStage,
    needsDecision: byStage.new,
    awaitingRequester: byStage.more_info,
    inDelivery: byStage.in_delivery + byStage.testing,
    blocked: opps.filter((o) => o.blocked).length,
    delivered: delivered.size,
    fastLaneReady: opps.filter((o) => o.stage === "new" && o.fastLane).length,
    submitted30: opps.filter((o) => now - Date.parse(o.createdAt) < 30 * DAY).length,
    oldestWaitingDays: Math.max(0, ...opps.filter((o) => o.stage === "new").map((o) => Math.floor((now - Date.parse(o.stageChangedAt)) / DAY))),
    medianDaysToDecision: median(daysToDecision),
    aiAgreement: withAi.length ? agreed / withAi.length : null,
    aiDecisions: withAi.length,
    aiDraftShare: paths.length ? aiDrafted / paths.length : null,
    benefits: total,
    byCategory,
    byArea,
  };
}
