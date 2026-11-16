"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CRITERIA, type CriterionKey } from "@/lib/config";
import type { Assessment as A } from "@/lib/db";
import { priority, quadrant, QUADRANT_LABEL } from "@/lib/scoring";

/** Five criteria. The outlined value is the AI's suggestion; the filled value is the score a person set. */
export default function Assessment({ id, rows, weights, canEdit }: {
  id: number; rows: A[]; weights: Record<CriterionKey, number>; canEdit: boolean;
}) {
  const router = useRouter();
  const [local, setLocal] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const eff = Object.fromEntries(rows.map((r) => [r.criterion, local[r.criterion] ?? r.finalScore ?? r.aiScore ?? undefined]).filter(([, v]) => v != null));
  const p = priority(eff, weights);
  const q = quadrant(eff);
  const confirmed = rows.filter((r) => (local[r.criterion] ?? r.finalScore) != null).length;

  async function set(c: CriterionKey, score: number) {
    setLocal((l) => ({ ...l, [c]: score }));
    setSaving(c);
    await fetch(`/api/opportunities/${id}/score`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ criterion: c, score }) });
    setSaving(null);
    router.refresh();
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-6 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">Assessment</h2>
          <p className="text-[12px] text-muted">{confirmed} of 5 confirmed · outlined = AI suggestion, filled = confirmed</p>
        </div>
        <div className="text-right">
          <p className="text-[24px] leading-none font-semibold tabular-nums">{p ?? "–"}<span className="text-[13px] font-normal text-muted"> / 100</span></p>
          <p className="mt-1 text-[12px] text-muted">{q ? QUADRANT_LABEL[q] : "Priority"}</p>
        </div>
      </div>
      <ul className="divide-y divide-line">
        {CRITERIA.map((c) => {
          const r = rows.find((x) => x.criterion === c.key)!;
          const final = local[c.key] ?? r.finalScore;
          return (
            <li key={c.key} className="grid gap-3 px-6 py-4 md:grid-cols-[190px_1fr]">
              <div>
                <p className="text-[13px] font-medium">{c.label}</p>
                <p className="text-[11px] text-muted">{c.inverted ? "1 easy · 5 hard" : "1 low · 5 high"}</p>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => {
                    const isAi = r.aiScore === n;
                    const isFinal = final === n;
                    return (
                      <button key={n} disabled={!canEdit || saving === c.key} onClick={() => set(c.key, n)}
                        title={`${n}: ${c.scale[n - 1]}${isAi ? " (AI suggestion)" : ""}`} aria-label={`${c.label} ${n}: ${c.scale[n - 1]}`} aria-pressed={isFinal}
                        className={`grid h-8 w-10 place-items-center rounded-lg text-[13px] font-medium tabular-nums transition ${
                          isFinal ? "bg-ink text-canvas shadow-[var(--shadow-2)]"
                          : isAi ? "shadow-[inset_0_0_0_1.5px_var(--ai)] ai-mark"
                          : "bg-sunken text-muted hover:text-ink"
                        } ${!canEdit ? "cursor-default" : ""}`}>
                        {n}
                      </button>
                    );
                  })}
                  {final != null && r.aiScore != null && final !== r.aiScore && <span className="ml-2 text-[11px] text-muted">AI suggested {r.aiScore}</span>}
                </div>
                {r.aiReason && (
                  <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
                    <span className="ai-mark font-medium">AI: </span>{r.aiReason}{r.aiQuote && <span className="text-muted"> “{r.aiQuote}”</span>}
                  </p>
                )}
                {final != null && <p className="mt-1 text-[11px] text-muted">{final} = {c.scale[final - 1]}{r.finalBy ? ` · ${r.finalBy}` : ""}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
