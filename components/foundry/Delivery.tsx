"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { STAGES, type Stage } from "@/lib/config";

/** Stage, owner and blocked flag. Moving to Live notifies the requester. */
export default function Delivery({ id, stage, owner, blocked, blockedReason, labels }: {
  id: number; stage: Stage; owner: string | null; blocked: boolean; blockedReason: string | null; labels: Partial<Record<Stage, string>>;
}) {
  const router = useRouter();
  const [o, setO] = useState(owner ?? "");
  const [reason, setReason] = useState(blockedReason ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(path: string, body: object) {
    setBusy(true); setError(null);
    const res = await fetch(`/api/opportunities/${id}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!res.ok) setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't work.");
    router.refresh();
  }

  const label = "mb-1.5 block text-[12px] text-muted";
  return (
    <section className="card p-5">
      <h2 className="text-[15px] font-semibold">Delivery</h2>
      <label className="mt-4 block"><span className={label}>Stage</span>
        <select value={stage} disabled={busy} onChange={(e) => post("stage", { stage: e.target.value })} className="input">
          {STAGES.map((s) => <option key={s.key} value={s.key}>{labels[s.key] || s.label}{s.lane === "side" ? " (side lane)" : ""}</option>)}
        </select>
        {stage !== "live" && <span className="mt-1 block text-[11px] text-muted">Moving to Live sends the requester an update.</span>}
        {error && <span role="alert" className="mt-2 block text-[12px] text-rose-700 dark:text-rose-400">{error}</span>}
      </label>
      <label className="mt-3 block"><span className={label}>Delivery owner (Foundry)</span>
        <div className="flex gap-2">
          <input value={o} onChange={(e) => setO(e.target.value)} placeholder="Engineer or project manager" className="input min-w-0 flex-1" />
          {o !== (owner ?? "") && <button disabled={busy} onClick={() => post("delivery", { owner: o })} className="btn btn-secondary">Save</button>}
        </div>
      </label>
      <div className="well mt-3 p-3">
        <label className="flex items-center justify-between text-[13px]">
          <span>{blocked ? "Blocked" : "Not blocked"}</span>
          <input type="checkbox" checked={blocked} disabled={busy} onChange={(e) => post("delivery", { blocked: e.target.checked, blockedReason: reason || "Waiting on a dependency" })} className="size-4" />
        </label>
        {blocked && (
          <div className="mt-2 flex gap-2">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What is blocking it?" className="input h-9 min-w-0 flex-1 text-[13px]" />
            {reason !== (blockedReason ?? "") && <button onClick={() => post("delivery", { blocked: true, blockedReason: reason })} className="btn btn-secondary h-9">Save</button>}
          </div>
        )}
      </div>
    </section>
  );
}
