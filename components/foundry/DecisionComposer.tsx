"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { OUTCOMES, type Outcome } from "@/lib/config";

type Path = "ai" | "ai_edited" | "ai_steered" | "manual";

/**
 * Decide and reply. The reply can be the AI draft (as is or edited), an AI
 * rewrite following a one-line instruction ("steer"), or written by hand.
 * Nothing is sent until a person presses the button.
 */
export default function DecisionComposer({ id, suggested, suggestedReason, draft, routes }: {
  id: number; suggested: Outcome | null; suggestedReason: string | null; draft: string | null; routes: string[];
}) {
  const router = useRouter();
  const [outcome, setOutcome] = useState<Outcome>(suggested ?? "advance");
  const [mode, setMode] = useState<"ai" | "steer" | "manual">(draft ? "ai" : "manual");
  const [reply, setReply] = useState(draft ?? "");
  const [path, setPath] = useState<Path>(draft ? "ai" : "manual");
  const [instruction, setInstruction] = useState("");
  const [rationale, setRationale] = useState(suggestedReason ?? "");
  const [redirectTo, setRedirectTo] = useState(routes[0] ?? "");
  const [busy, setBusy] = useState<false | "drafting" | "sending">(false);
  const [error, setError] = useState<string | null>(null);
  const stale = mode === "ai" && draft && outcome !== suggested;

  async function steer() {
    setBusy("drafting");
    setError(null);
    const res = await fetch(`/api/opportunities/${id}/draft`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, instruction: outcome === "redirect" && redirectTo ? `${instruction} Redirect to: ${redirectTo}.` : instruction, current: reply }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't draft a reply");
    setReply(data.text);
    setPath("ai_steered");
  }

  async function send() {
    setBusy("sending");
    setError(null);
    const res = await fetch(`/api/opportunities/${id}/decide`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, rationale, reply, composePath: path, redirectTo: outcome === "redirect" ? redirectTo : undefined }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't send");
    router.refresh();
  }

  const label = "mb-1.5 block text-[12px] text-muted";
  return (
    <section className="card-lift overflow-hidden">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[15px] font-semibold">Decision</h2>
        {suggested && <p className="mt-0.5 text-[12px] text-muted">AI suggestion: <span className="text-ink-soft">{OUTCOMES.find((o) => o.key === suggested)?.label}</span></p>}
      </div>
      <div className="space-y-4 p-5">
        <div>
          <span className={label}>Outcome</span>
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-sunken p-1">
            {OUTCOMES.map((o) => (
              <button key={o.key} onClick={() => setOutcome(o.key)} aria-pressed={outcome === o.key}
                className={`rounded-lg px-1 py-1.5 text-[12px] transition ${outcome === o.key ? "bg-surface font-medium text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink"}`}>
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {outcome === "redirect" && (
          <label className="block"><span className={label}>Redirect to</span>
            <select value={redirectTo} onChange={(e) => setRedirectTo(e.target.value)} className="input">{routes.map((r) => <option key={r}>{r}</option>)}</select>
          </label>
        )}

        <label className="block"><span className={label}>Reason (internal, kept in the audit trail)</span>
          <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} rows={2} className="input resize-none" />
        </label>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[12px] text-muted">Reply to requester</span>
            <div className="flex rounded-lg bg-sunken p-0.5 text-[11px]">
              {([["ai", "AI draft"], ["steer", "Steer"], ["manual", "Write"]] as const).map(([m, l]) => (
                <button key={m} disabled={m === "ai" && !draft} aria-pressed={mode === m}
                  onClick={() => { setMode(m); if (m === "manual") { setReply(""); setPath("manual"); } if (m === "ai" && draft) { setReply(draft); setPath("ai"); } }}
                  className={`rounded-md px-2.5 py-1 transition disabled:opacity-30 ${mode === m ? "bg-surface font-medium text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink"}`}>{l}</button>
              ))}
            </div>
          </div>
          {mode === "steer" && (
            <div className="mb-2 flex gap-2">
              <input value={instruction} onChange={(e) => setInstruction(e.target.value)} onKeyDown={(e) => e.key === "Enter" && steer()}
                placeholder="Instruction, e.g. polite no; point them to Power Query" className="input min-w-0 flex-1" />
              <button onClick={steer} disabled={!!busy} className="btn btn-secondary shrink-0">{busy === "drafting" ? <span className="spinner" /> : reply ? "Rewrite" : "Draft"}</button>
            </div>
          )}
          <textarea value={reply} rows={7} placeholder={mode === "manual" ? "Write the reply" : ""}
            onChange={(e) => { setReply(e.target.value); if (path === "ai") setPath("ai_edited"); }}
            className={`input resize-none leading-relaxed ${path !== "manual" ? "ai-field" : ""} ${busy === "drafting" ? "opacity-60" : ""}`} />
          <p className="mt-1.5 text-[11px] text-muted">
            {path === "ai" ? "AI draft, unedited" : path === "ai_edited" ? "AI draft, edited by you" : path === "ai_steered" ? "AI rewrite from your instruction" : "Written by you"}
            {stale && <span className="text-amber-700 dark:text-amber-400"> · this draft was written for “{OUTCOMES.find((o) => o.key === suggested)?.label}”; steer it to match</span>}
          </p>
        </div>

        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <button onClick={send} disabled={!!busy || !reply.trim() || !rationale.trim()} className="btn btn-primary w-full">
          {busy === "sending" ? "Sending…" : `${OUTCOMES.find((o) => o.key === outcome)?.verb} and send reply`}
        </button>
        <p className="text-center text-[11px] text-muted">Recorded with your name, the reason, and whether it matched the AI suggestion.</p>
      </div>
    </section>
  );
}
