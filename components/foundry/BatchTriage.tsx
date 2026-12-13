"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { OUTCOMES, type Outcome } from "@/lib/config";

export type BatchRow = {
  id: number; ref: string; title: string; sentence: string; year: number | null; priority: number | null;
  suggestion: Outcome | null; reason: string; eligible: boolean; pending: boolean;
};

const label = (o: Outcome | null) => OUTCOMES.find((x) => x.key === o)?.label ?? "–";

/**
 * Batch triage: new requests as one-line sentences with the time they cost and the AI's
 * suggested outcome. A person ticks the straightforward ones and approves them together;
 * each is recorded as their own decision, with the AI's draft reply sent unedited.
 */
export default function BatchTriage({ rows }: { rows: BatchRow[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const eligible = rows.filter((r) => r.eligible);
  const groups = [...new Set(eligible.map((r) => r.suggestion))];
  const chosen = rows.filter((r) => picked.has(r.id));

  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pickAll = (o: Outcome | null) => setPicked(new Set(eligible.filter((r) => r.suggestion === o).map((r) => r.id)));

  async function approve() {
    setBusy(true);
    const res = await fetch("/api/opportunities/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...picked] }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setConfirming(false);
    if (!res.ok) return setResult(data.error ?? "Couldn't approve them.");
    setResult(`${data.done} decided and replied to${data.skipped ? `; ${data.skipped} skipped because they changed meanwhile` : ""}.`);
    setPicked(new Set());
    router.refresh();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
        <span>Select all the AI suggests to</span>
        {groups.map((g) => (
          <button key={g ?? "none"} onClick={() => pickAll(g)} className="rounded-md bg-sunken px-2 py-1 text-ink-soft hover:text-ink">
            {label(g).toLowerCase()} ({eligible.filter((r) => r.suggestion === g).length})
          </button>
        ))}
        {picked.size > 0 && <button onClick={() => setPicked(new Set())} className="hover:text-ink">Clear</button>}
      </div>

      <ul className="card mt-3 divide-y divide-line overflow-hidden">
        {rows.map((r) => (
          <li key={r.id} className={`flex items-start gap-3 px-4 py-3 ${picked.has(r.id) ? "bg-sunken" : ""}`}>
            <input type="checkbox" checked={picked.has(r.id)} disabled={!r.eligible} onChange={() => toggle(r.id)}
              aria-label={`Select ${r.ref}`} className="mt-1 size-4 accent-[var(--ink)] disabled:opacity-30" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] leading-snug"><span className="text-ink">{r.sentence}</span></p>
              <p className="mt-0.5 truncate text-[12px] text-muted">
                <Link href={`/foundry/o/${r.id}`} className="font-mono hover:text-ink">{r.ref}</Link> · {r.title}
                {r.reason && <> · <span className="text-ink-soft">{r.reason}</span></>}
              </p>
            </div>
            <div className="w-24 shrink-0 text-right text-[12px] tabular-nums text-muted">
              {r.year != null ? `${r.year.toLocaleString("en-GB")} h/yr` : "one-off"}
              {r.priority != null && <span className="block">priority {r.priority}</span>}
            </div>
            <div className="w-32 shrink-0 text-right text-[12px]">
              {r.pending ? <span className="text-muted">Assessing…</span>
                : r.suggestion ? <span className="ai-mark font-medium">{label(r.suggestion)}</span> : <span className="text-muted">No AI suggestion</span>}
              {!r.eligible && !r.pending && <Link href={`/foundry/o/${r.id}`} className="block text-muted hover:text-ink">{r.suggestion === "more_info" ? "Open to pick questions" : "Open to decide"}</Link>}
            </div>
          </li>
        ))}
      </ul>

      <div className="sticky bottom-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 shadow-[var(--shadow-2)]">
        <p className="text-[13px] text-muted" role="status">
          {result ?? (picked.size ? `${picked.size} selected: ${[...new Set(chosen.map((r) => label(r.suggestion).toLowerCase()))].join(", ")}` : "Tick the requests whose AI suggestion you agree with.")}
        </p>
        {confirming ? (
          <div className="flex items-center gap-2">
            <span className="text-[13px]">Send {picked.size} {picked.size === 1 ? "reply" : "replies"} (the AI drafts, unedited) and record the decisions in your name?</span>
            <button onClick={approve} disabled={busy} className="btn btn-primary h-9">{busy ? "Sending…" : "Yes, send"}</button>
            <button onClick={() => setConfirming(false)} disabled={busy} className="btn btn-ghost h-9">Cancel</button>
          </div>
        ) : (
          <button onClick={() => setConfirming(true)} disabled={!picked.size} className="btn btn-primary h-9">Approve {picked.size || ""} AI {picked.size === 1 ? "suggestion" : "suggestions"}</button>
        )}
      </div>
    </div>
  );
}
