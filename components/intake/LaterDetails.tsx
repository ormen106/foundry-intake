"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Fields } from "@/lib/intake/schema";
import FieldEditor, { type EditorQ } from "./FieldEditor";

/**
 * Details the team needs only if a request goes ahead (business owner, where the idea came
 * from, a deadline date…). Asked after sending, one at a time, and never required to send.
 */
export default function LaterDetails({ token, qs, fields, persona, compact }: {
  token: string; qs: EditorQ[]; fields: Fields; persona: { name: string; email: string }; compact?: boolean;
}) {
  const router = useRouter();
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  if (hidden || !qs.length) return null;
  const q = qs[i];

  async function answer(value: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/track/${token}/details`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field: q.id, value }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't save that. Try again.");
    next();
  }
  function next() {
    if (i + 1 < qs.length) setI(i + 1);
    else { setHidden(true); router.refresh(); }
  }

  return (
    <section className={`card-lift animate-rise p-5 ${compact ? "mt-8" : "mt-10"}`} aria-label="A few details for the team">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[12px] font-medium text-muted">While you&apos;re here · {i + 1} of {qs.length}</p>
        <button onClick={() => setHidden(true)} className="text-[12px] text-muted hover:text-ink">Later</button>
      </div>
      <h2 className="mt-1 text-[20px] leading-snug font-semibold tracking-tight text-balance">{q.title}</h2>
      {q.help && <p className="mt-1 text-[13px] text-muted">{q.help}</p>}
      <div className="mt-4">
        <FieldEditor key={q.id} q={q} fv={fields[q.id]} fields={fields} busy={busy} persona={persona} onAnswer={answer} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-[12px] text-rose-700 dark:text-rose-400">{error}</span>
        <button onClick={next} disabled={busy} className="text-[12px] text-muted hover:text-ink">Skip</button>
      </div>
      <p className="mt-3 border-t border-line pt-3 text-[12px] text-muted">Optional now. The team needs these only if your request goes ahead.</p>
    </section>
  );
}
