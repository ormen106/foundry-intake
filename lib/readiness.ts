// Go-live controls the client asked for (answers of 16 Nov 2026, themes 4 and 5):
// - "Before the engineer starts work, we would expect the record to show ... the named business owner
//   and tester, and any data or access checks needed."
// - "Nothing goes live without a named person in the business who owns it, has tested it and knows
//   where to go for support."
// - "data protection checks where personal data is involved" must not be skipped.
// Pure functions so the rules are unit-tested and shared by the API (enforcement) and the UI (checklist).

import { STAGES, type Stage } from "./config";
import type { Fields } from "./intake/schema";

export type DpiaStatus = "required" | "done" | "not_needed";

export type Readiness = {
  businessOwner: string | null;
  tester: string | null;
  support: string | null;
  dpiaStatus: DpiaStatus | null;
  dpiaNote: string | null;
  acceptedBy: string | null;
  acceptedAt: string | null;
};

export const EMPTY_READINESS: Readiness = {
  businessOwner: null, tester: null, support: null, dpiaStatus: null, dpiaNote: null, acceptedBy: null, acceptedAt: null,
};

/** Answers to the intake's "Sensitive data" question that mean a data protection check is needed. */
const PERSONAL = new Set(["staff", "students", "financial", "unsure"]);

/** True when the requester said the idea touches staff, student or financial data, or wasn't sure. */
export function involvesPersonalData(fields: Fields): boolean {
  const v = fields.data?.value;
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return list.some((x) => PERSONAL.has(String(x)));
}

const order = (s: Stage) => STAGES.findIndex((x) => x.key === s);
const BUILD = order("in_delivery");
const LIVE = order("live");

export type Check = { key: string; label: string; ok: boolean; gate: "build" | "live" };

/** The checklist for an opportunity, in the order a person would complete it. */
export function checklist(r: Readiness, personal: boolean): Check[] {
  const dpiaOk = r.dpiaStatus === "done" || (r.dpiaStatus === "not_needed" && !!r.dpiaNote?.trim());
  return [
    { key: "businessOwner", label: "Named business owner", ok: !!r.businessOwner?.trim(), gate: "build" },
    { key: "tester", label: "Named tester in the business", ok: !!r.tester?.trim(), gate: "build" },
    ...(personal
      ? [{ key: "dpia", label: "Data protection check (DPIA) done, or recorded as not needed with a reason", ok: dpiaOk, gate: "build" as const }]
      : []),
    { key: "support", label: "Support route agreed (who users contact)", ok: !!r.support?.trim(), gate: "live" },
    { key: "accepted", label: "Business owner has tested it and accepted it", ok: !!r.acceptedAt, gate: "live" },
  ];
}

/** What is missing before an opportunity may move to `to`. Empty = allowed. Side lanes are never gated. */
export function missingFor(to: Stage, r: Readiness, personal: boolean): Check[] {
  const i = order(to);
  if (STAGES[i]?.lane !== "main" || i < BUILD) return [];
  return checklist(r, personal).filter((c) => !c.ok && (c.gate === "build" || i >= LIVE));
}
