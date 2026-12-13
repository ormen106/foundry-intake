"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GovSummary as S } from "@/lib/governance";

/** AI drafts the narrative from computed figures only; a named person approves it before the panel sees it. */
export default function GovSummary({ summary, canPrepare }: { summary: S | null; canPrepare: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(summary?.text ?? "");
  const [busy, setBusy] = useState(false);
  const approved = !!summary?.approvedBy && text === summary.text;

  async function act(action: "generate" | "approve") {
    setBusy(true);
    const res = await fetch("/api/governance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, text }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && action === "generate") setText(data.text);
    router.refresh();
  }

  if (!canPrepare) {
    return summary?.approvedBy ? (
      <section className="card p-6">
        <p className="text-[15px] leading-relaxed">{summary.text}</p>
        <p className="mt-3 text-[12px] text-muted">Approved by {summary.approvedBy}. Drafted with AI from the figures below.</p>
      </section>
    ) : (
      <section className="card-flat p-6 text-[13px] text-muted">The summary for this period has not been approved yet. The Digital Project Manager drafts it with AI and approves it; it appears here once approved.</section>
    );
  }

  return (
    <section className={`card p-6 ${!approved && summary ? "ai-field" : ""}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium">
          Summary
          <span className="ml-2 font-normal text-muted">
            {!summary ? "not drafted" : approved ? `approved by ${summary.approvedBy}` : "AI draft, not yet approved"}
          </span>
        </p>
        <div className="no-print flex gap-2">
          <button onClick={() => act("generate")} disabled={busy} className="btn btn-secondary h-8 text-[13px]">{busy ? <span className="spinner" /> : summary ? "Redraft" : "Draft with AI"}</button>
          {summary && <button onClick={() => act("approve")} disabled={busy || !text.trim() || approved} className="btn btn-primary h-8 text-[13px]">Approve</button>}
        </div>
      </div>
      {summary ? (
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none" />
      ) : (
        <p className="text-[13px] text-muted">The AI drafts a short paragraph from the figures on this page. The panel only sees it after a named person approves it.</p>
      )}
    </section>
  );
}
