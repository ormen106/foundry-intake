"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AI_FEATURES, CRITERIA, STAGES, type Settings } from "@/lib/config";

/** Intake AI features, scoring weights and other settings. Set by the Foundry team, never by requesters. */
export default function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [routes, setRoutes] = useState(initial.routes.join("\n"));
  const [state, setState] = useState<string>("idle");
  const total = Object.values(s.weights).reduce((a, b) => a + b, 0);

  async function save() {
    setState("saving");
    const res = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...s, routes: routes.split("\n") }) });
    const data = await res.json().catch(() => ({}));
    setState(res.ok ? "saved" : data.error ?? "Error");
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-6">
      <section className="card p-6">
        <h2 className="text-[15px] font-semibold">Intake: AI features</h2>
        <p className="mt-0.5 max-w-2xl text-[12px] text-muted">Switch each one on or off. With a feature off, the form still works: people answer those parts themselves.</p>
        <div className="mt-4 grid gap-2.5 md:grid-cols-2">
          {AI_FEATURES.map((f) => {
            const on = s.ai[f.key];
            return (
              <label key={f.key} className={`flex cursor-pointer items-start gap-3 rounded-xl p-4 transition ${on ? "bg-surface shadow-[0_0_0_2px_var(--ink),var(--shadow-2)]" : "bg-surface shadow-[var(--shadow-1)]"}`}>
                <input type="checkbox" role="switch" checked={on} onChange={(e) => setS({ ...s, ai: { ...s.ai, [f.key]: e.target.checked } })} className="mt-1 size-4 accent-[var(--ink)]" />
                <span>
                  <span className="block text-[14px] font-semibold">{f.name}</span>
                  <span className="mt-1 block text-[12px] leading-relaxed text-muted">{on ? f.on : f.off}</span>
                </span>
              </label>
            );
          })}
        </div>
        <label className="mt-5 flex flex-wrap items-center gap-3 text-[13px]">
          Most follow-up questions per request
          <input type="range" min={0} max={6} value={s.maxExtraQuestions} disabled={!s.ai.followUps} onChange={(e) => setS({ ...s, maxExtraQuestions: Number(e.target.value) })} />
          <span className="font-semibold tabular-nums">{s.maxExtraQuestions}</span>
        </label>
        <p className="mt-3 text-[12px] text-muted"><Link href="/new" className="underline-offset-2 hover:text-ink hover:underline">Try the form</Link> (save first to see changes).</p>
      </section>

      <section className="card p-6">
        <h2 className="text-[15px] font-semibold">Scoring weights</h2>
        <p className="mt-0.5 max-w-2xl text-[12px] text-muted">How the five criteria combine into the 0–100 priority. Complexity and resources count in reverse (easier scores higher). Saving re-scores every opportunity.</p>
        <div className="mt-4 space-y-2.5">
          {CRITERIA.map((c) => (
            <label key={c.key} className="grid grid-cols-[170px_1fr_48px] items-center gap-4 text-[13px]">
              <span>{c.label}</span>
              <input type="range" min={0} max={50} value={s.weights[c.key]} onChange={(e) => setS({ ...s, weights: { ...s.weights, [c.key]: Number(e.target.value) } })} />
              <span className="text-right tabular-nums">{total ? Math.round((s.weights[c.key] / total) * 100) : 0}%</span>
            </label>
          ))}
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-[15px] font-semibold">Redirect destinations</h2>
          <p className="mt-0.5 text-[12px] text-muted">One per line. Offered when a request is redirected.</p>
          <textarea value={routes} onChange={(e) => setRoutes(e.target.value)} rows={5} className="input mt-3" />
          <label className="mt-4 flex flex-wrap items-center gap-3 text-[13px]">
            Fast-lane confidence threshold
            <input type="range" min={50} max={95} value={Math.round(s.fastLaneThreshold * 100)} onChange={(e) => setS({ ...s, fastLaneThreshold: Number(e.target.value) / 100 })} />
            <span className="font-semibold tabular-nums">{Math.round(s.fastLaneThreshold * 100)}%</span>
          </label>
        </div>
        <div className="card p-6">
          <h2 className="text-[15px] font-semibold">Stage names</h2>
          <p className="mt-0.5 text-[12px] text-muted">Rename pipeline stages to match your process.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {STAGES.map((st) => (
              <input key={st.key} value={s.stageLabels[st.key] ?? ""} placeholder={st.label} aria-label={`Name for ${st.label}`}
                onChange={(e) => setS({ ...s, stageLabels: { ...s.stageLabels, [st.key]: e.target.value } })} className="input h-9" />
            ))}
          </div>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={state === "saving"} className="btn btn-primary">{state === "saving" ? "Saving…" : "Save settings"}</button>
        {state === "saved" && <span className="text-[13px] text-muted">Saved and recorded in the audit log.</span>}
        {!["idle", "saving", "saved"].includes(state) && <span className="text-[13px] text-rose-700">{state}</span>}
      </div>
    </div>
  );
}
