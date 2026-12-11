"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AskAnswer, AskQ } from "@/lib/intake/ask";
import type { Fields } from "@/lib/intake/schema";
import FieldEditor, { type EditorQ } from "./FieldEditor";

const toEditor = (q: AskQ): EditorQ => ({ id: q.id, title: q.title, kind: q.kind, options: q.options, scale: q.scale, allowUnsure: true });

/** A round of questions from the Foundry, answered by tapping, one at a time; then one send. */
export default function AskRound({ token, questions, byAi, fields, persona }: {
  token: string; questions: AskQ[]; byAi: boolean; fields: Fields; persona: { name: string; email: string };
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<AskAnswer[]>([]);
  const [i, setI] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = questions[i];
  const label = (a: AskAnswer) => {
    const qq = questions.find((x) => x.id === a.id);
    return qq?.options?.find((o) => o.value === a.value)?.label ?? (qq?.kind === "scale" && /^[1-5]$/.test(a.value) ? `${a.value} / 5` : a.value);
  };

  function answer(v: unknown) {
    setAnswers((xs) => [...xs.filter((x) => x.id !== q.id), { id: q.id, value: Array.isArray(v) ? v.join(", ") : String(v) }]);
    setI(i + 1);
  }

  async function send() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/track/${token}/answers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers, note }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't send your answers. Try again.");
    router.refresh();
  }

  return (
    <div className="card-lift animate-rise p-5">
      <div className="flex items-center gap-1.5" aria-hidden>
        {questions.map((x, n) => <span key={x.id} className={`h-1 flex-1 rounded-full ${n < i ? "bg-ink" : n === i ? "bg-line-strong" : "bg-sunken"}`} />)}
      </div>
      {q ? (
        <>
          <p className="mt-4 text-[12px] font-medium text-muted">Question {i + 1} of {questions.length}{byAi && " · from the AI assistant"}</p>
          <h3 className="mt-1 text-[20px] leading-snug font-semibold tracking-tight text-balance">{q.title}</h3>
          {q.reason && <p className="mt-1 text-[13px] text-muted">Why we ask: {q.reason}</p>}
          <div className="mt-4">
            <FieldEditor key={q.id} q={toEditor(q)} fv={q.key ? fields[q.key] : undefined} fields={fields} busy={busy} persona={persona} onAnswer={answer} />
          </div>
          {i > 0 && <button onClick={() => setI(i - 1)} className="mt-3 text-[12px] text-muted hover:text-ink">Back</button>}
        </>
      ) : (
        <>
          <h3 className="mt-4 text-[20px] font-semibold tracking-tight">Thanks, that&apos;s everything.</h3>
          <ul className="mt-3 space-y-1.5 text-[13px]">
            {questions.map((x, n) => {
              const a = answers.find((y) => y.id === x.id);
              return (
                <li key={x.id} className="flex flex-wrap justify-between gap-2">
                  <span className="text-muted">{x.title}</span>
                  <button onClick={() => setI(n)} className="font-medium underline-offset-2 hover:underline">{a ? label(a) : "Not answered"}</button>
                </li>
              );
            })}
          </ul>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-[12px] text-muted">Anything else to add? (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input resize-none" />
          </label>
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-[12px] text-rose-700 dark:text-rose-400">{error}</span>
            <button onClick={send} disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send answers"}</button>
          </div>
        </>
      )}
    </div>
  );
}
