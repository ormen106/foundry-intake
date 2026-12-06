"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FAST_LANE, OUTCOMES, type FastLaneCategory, type Outcome } from "@/lib/config";

export type FastItem = {
  id: number; ref: string; title: string; requester: string; area: string; problem: string;
  category: FastLaneCategory; confidence: number; reason: string; draft: string; age: string;
};

/** Each category maps to one of the five decision outcomes. */
const OUTCOME_FOR: Record<FastLaneCategory, Outcome> = {
  already_possible: "redirect", wrong_team: "redirect", not_feasible: "reject", duplicate: "hold",
};

/**
 * Requests the triage model classified as answerable without a build.
 * Each reply is sent only after a person approves it.
 * Keys: J/K move · A approve and send · S steer · E edit · X open full triage.
 */
export default function FastLane({ items: initial }: { items: FastItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [i, setI] = useState(0);
  const [replies, setReplies] = useState<Record<number, { text: string; path: string }>>(() =>
    Object.fromEntries(initial.map((x) => [x.id, { text: x.draft, path: "ai" }])),
  );
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState<false | "send" | "steer">(false);
  const [sent, setSent] = useState(0);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const steerRef = useRef<HTMLInputElement>(null);
  const cur = items[Math.min(i, items.length - 1)];

  async function approve() {
    if (!cur || busy) return;
    setBusy("send");
    const r = replies[cur.id];
    const res = await fetch(`/api/opportunities/${cur.id}/decide`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome: OUTCOME_FOR[cur.category], rationale: `Fast lane (${FAST_LANE[cur.category].label}): ${cur.reason}`, reply: r.text, composePath: r.path }),
    });
    setBusy(false);
    if (!res.ok) return;
    setItems((xs) => xs.filter((x) => x.id !== cur.id));
    setSent((n) => n + 1);
    setInstruction("");
    router.refresh();
  }

  async function steer() {
    if (!cur || busy) return;
    setBusy("steer");
    const res = await fetch(`/api/opportunities/${cur.id}/draft`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome: OUTCOME_FOR[cur.category], instruction, current: replies[cur.id].text }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) setReplies((r) => ({ ...r, [cur.id]: { text: data.text, path: "ai_steered" } }));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea") || e.metaKey || e.ctrlKey) {
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === "j") setI((v) => Math.min(items.length - 1, v + 1));
      else if (e.key === "k") setI((v) => Math.max(0, v - 1));
      else if (e.key === "a") void approve();
      else if (e.key === "s") { e.preventDefault(); steerRef.current?.focus(); }
      else if (e.key === "e") { e.preventDefault(); replyRef.current?.focus(); }
      else if (e.key === "x" && cur) router.push(`/foundry/o/${cur.id}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!cur)
    return (
      <div className="card-flat mt-6 max-w-xl px-8 py-10">
        <p className="text-[16px] font-medium">Nothing in the fast lane</p>
        <p className="mt-1 text-[13px] text-muted">{sent ? `${sent} repl${sent > 1 ? "ies" : "y"} sent in this session, each approved by you.` : "No requests are currently classified for a quick response."}</p>
        <Link href="/foundry/inbox" className="btn btn-secondary mt-5">Back to inbox</Link>
      </div>
    );

  const r = replies[cur.id];
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <ul className="card-flat divide-y divide-line self-start overflow-hidden" aria-label="Queue">
        {items.map((x, n) => (
          <li key={x.id}>
            <button onClick={() => setI(n)} className={`w-full px-4 py-3 text-left transition ${x.id === cur.id ? "bg-sunken" : "hover:bg-sunken/60"}`}>
              <p className="flex items-center justify-between text-[11px] text-muted"><span className="font-mono">{x.ref}</span><span>{x.age}</span></p>
              <p className="mt-0.5 line-clamp-2 text-[13px] font-medium">{x.title}</p>
              <p className="mt-1 text-[12px] text-muted">{FAST_LANE[x.category].label} · {Math.round(x.confidence * 100)}%</p>
            </button>
          </li>
        ))}
      </ul>

      <div key={cur.id} className="card-lift animate-rise overflow-hidden">
        <div className="border-b border-line p-6">
          <p className="text-[12px] text-muted"><span className="font-mono">{cur.ref}</span> · {cur.area} · {cur.requester}</p>
          <h2 className="mt-1.5 text-[20px] leading-snug font-semibold tracking-tight">{cur.title}</h2>
          <p className="well mt-4 p-4 text-[13px] leading-relaxed text-ink-soft">{cur.problem}</p>
          <dl className="mt-4 grid grid-cols-[120px_1fr] gap-y-1.5 text-[13px]">
            <dt className="text-muted">Classification</dt><dd><span className="ai-mark">AI</span> · {FAST_LANE[cur.category].label} ({Math.round(cur.confidence * 100)}% confidence)</dd>
            <dt className="text-muted">Proposed outcome</dt><dd>{OUTCOMES.find((o) => o.key === OUTCOME_FOR[cur.category])?.label}</dd>
            <dt className="text-muted">Reason</dt><dd className="text-ink-soft">{cur.reason}</dd>
          </dl>
        </div>
        <div className="space-y-3 p-6">
          <div className="flex items-center justify-between text-[12px] text-muted">
            <span>Reply to {cur.requester.split(" ")[0]}</span>
            <span>{r.path === "ai" ? "AI draft, unedited" : r.path === "ai_edited" ? "AI draft, edited" : "AI rewrite from your instruction"}</span>
          </div>
          <textarea ref={replyRef} value={r.text} rows={6} aria-label={`Reply to ${cur.requester}`}
            onChange={(e) => setReplies((x) => ({ ...x, [cur.id]: { text: e.target.value, path: r.path === "ai" ? "ai_edited" : r.path } }))}
            className={`input ai-field resize-none text-[14px] leading-relaxed ${busy === "steer" ? "opacity-60" : ""}`} />
          <div className="flex gap-2">
            <input ref={steerRef} value={instruction} aria-label="Instruction for an AI rewrite of the reply" onChange={(e) => setInstruction(e.target.value)} onKeyDown={(e) => e.key === "Enter" && steer()}
              placeholder="Instruction for a rewrite, e.g. mention the Power Query guide" className="input min-w-0 flex-1" />
            <button onClick={steer} disabled={!!busy} className="btn btn-secondary">{busy === "steer" ? <span className="spinner" /> : "Rewrite"}</button>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button onClick={approve} disabled={!!busy || !r.text.trim()} className="btn btn-primary">
              {busy === "send" ? "Sending…" : "Approve and send"} <kbd className="rounded bg-canvas/15 px-1.5 font-mono text-[10px]">A</kbd>
            </button>
            <Link href={`/foundry/o/${cur.id}`} className="btn btn-ghost">Full assessment <kbd className="font-mono text-[10px]">X</kbd></Link>
            <span className="ml-auto hidden text-[11px] text-faint sm:block">J/K move · S steer · E edit</span>
          </div>
        </div>
      </div>
    </div>
  );
}
