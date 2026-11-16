import "server-only";
import { metrics } from "./metrics";

export type GovSummary = { text: string; model: string; generatedAt: string; approvedBy: string | null; approvedAt: string | null };

/** The only numbers the AI may use when drafting the governance paragraph. */
export function governanceFacts() {
  const m = metrics();
  return [
    `Opportunities on record: ${m.opps.length}; ${m.submitted30} new in the last 30 days.`,
    `Awaiting a decision: ${m.needsDecision}; in delivery: ${m.inDelivery} (${m.blocked} blocked); delivered: ${m.delivered}.`,
    `Median days from submission to decision: ${m.medianDaysToDecision?.toFixed(1) ?? "n/a"}.`,
    `Staff time: ${Math.round(m.benefits.actHours)} hours/month realised; ${Math.round(m.benefits.estHours)} hours/month estimated for accepted work.`,
    `Financial: £${Math.round(m.benefits.actGbp).toLocaleString("en-GB")}/year realised; £${Math.round(m.benefits.estGbp).toLocaleString("en-GB")}/year estimated.`,
    `Largest areas by hours: ${m.byArea.slice(0, 3).map((a) => `${a.area} (${Math.round(a.bestHours)} h)`).join(", ") || "none yet"}.`,
  ].join("\n");
}
