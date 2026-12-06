// "What is stuck or waiting, and for how long" (client answers, 16 Nov, theme 7), and a request sent
// back for more information "should not quietly sit there forever" (theme 4.4).
// Pure: one reason per opportunity (the most pressing), with who it is waiting on.

import type { Stage } from "./config";
import type { Readiness } from "./readiness";

export type WaitingOn = "requester" | "foundry" | "business" | "dependency";
export type StuckItem = { id: number; waitingOn: WaitingOn; reason: string; days: number };

export type StuckInput = {
  id: number; stage: Stage; owner: string | null; blocked: boolean; blockedReason: string | null;
  triageStatus: "pending" | "done" | "failed"; daysInStage: number; readiness: Readiness;
};

/** Days after which an item counts as waiting too long. */
export const LIMITS = { requester: 7, decision: 5, stage: 14 } as const;

const ACTIVE: Stage[] = ["backlog", "in_delivery", "testing"];

export function stuckReason(o: StuckInput): StuckItem | null {
  const d = o.daysInStage;
  const item = (waitingOn: WaitingOn, reason: string): StuckItem => ({ id: o.id, waitingOn, reason, days: d });
  if (o.blocked) return item("dependency", `Blocked: ${o.blockedReason ?? "no reason given"}`);
  if (o.stage === "more_info" && d >= LIMITS.requester) return item("requester", `Sent back for more information ${d} days ago with no reply. Chase or close it.`);
  if (o.stage === "new" && o.triageStatus !== "pending" && d >= LIMITS.decision) return item("foundry", `Awaiting a triage decision for ${d} days`);
  if (ACTIVE.includes(o.stage) && !o.owner) return item("foundry", "No delivery owner");
  if (o.stage === "backlog" && (!o.readiness.businessOwner || !o.readiness.tester) && d >= LIMITS.stage) {
    return item("business", "Can't start the build: no named business owner or tester");
  }
  if (o.stage === "testing" && !o.readiness.acceptedAt && d >= LIMITS.stage) return item("business", `In testing ${d} days; the business owner hasn't accepted it yet`);
  if (ACTIVE.includes(o.stage) && d >= LIMITS.stage) return item("foundry", `No movement for ${d} days`);
  return null;
}

export function stuckList(items: StuckInput[]): StuckItem[] {
  return items.map(stuckReason).filter((x): x is StuckItem => !!x).sort((a, b) => b.days - a.days);
}
