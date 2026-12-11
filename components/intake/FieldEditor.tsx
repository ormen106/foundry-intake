"use client";

import { useEffect, useState } from "react";
import { MIN_CONFIDENCE } from "@/lib/intake/controller";
import type { FieldDef, FieldValue, Fields, Option } from "@/lib/intake/schema";
import AmountInput from "./AmountInput";

const KEYS = "ABCDEFGHIJ";

/** One question on the canvas, from the bank or written by the AI. */
export type EditorQ = {
  id: string;
  title: string;
  kind: FieldDef["kind"];
  help?: string;
  options?: Option[];
  exclusive?: string[];
  scale?: { low: string; high: string };
  placeholder?: string;
  allowUnsure?: boolean;
  amount?: boolean;
};

/** The control for one question: chips, a number, a scale, a date, text or contact details. */
export default function FieldEditor({ q, fv, fields, busy, persona, onAnswer }: {
  q: EditorQ; fv?: FieldValue; fields: Fields; busy: boolean; persona: { name: string; email: string }; onAnswer: (v: unknown) => void;
}) {
  // Low-confidence AI guesses never pre-select a choice or scale; text drafts are shown for editing.
  const current = fv && (fv.source !== "ai" || fv.confidence >= MIN_CONFIDENCE || q.kind === "text") ? fv.value : undefined;
  const [text, setText] = useState(typeof current === "string" && q.kind === "text" && current !== "Not sure" ? current : "");
  const [multi, setMulti] = useState<string[]>(Array.isArray(current) ? current : []);
  const [date, setDate] = useState(typeof current === "string" && q.kind === "date" ? current : "");
  const [name, setName] = useState(Array.isArray(current) ? current[0] : persona.name);
  const [email, setEmail] = useState(Array.isArray(current) ? current[1] : persona.email);

  function toggle(v: string) {
    setMulti((m) => (m.includes(v) ? m.filter((x) => x !== v) : q.exclusive?.includes(v) ? [v] : [...m.filter((x) => !q.exclusive?.includes(x)), v]));
  }

  // Letters pick options, numbers pick a scale point, when no text box has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy || (e.target as HTMLElement).closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (q.kind === "scale" && /^[1-5]$/.test(e.key)) onAnswer(e.key);
      if ((q.kind === "choice" || q.kind === "multi") && q.options && !q.amount) {
        const o = q.options[KEYS.indexOf(e.key.toUpperCase())];
        if (!o) return;
        if (q.kind === "choice") onAnswer(o.value);
        else toggle(o.value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const option = (on: boolean) =>
    `group flex items-center gap-3 rounded-xl px-4 py-3 text-left text-[15px] transition disabled:opacity-60 ${on ? "bg-surface shadow-[0_0_0_2px_var(--ink),var(--shadow-2)]" : "bg-surface shadow-[var(--shadow-1)] hover:shadow-[0_0_0_1px_var(--line-strong),var(--shadow-1)]"}`;
  const key = (on: boolean) => `grid size-6 shrink-0 place-items-center rounded-md font-mono text-[11px] ${on ? "bg-ink text-canvas" : "bg-sunken text-muted"}`;

  if (q.amount) return <AmountInput q={q} fields={fields} current={current !== undefined ? fv : undefined} busy={busy} onAnswer={onAnswer} />;

  if (q.kind === "text") {
    return (
      <div>
        <div className="card-flat p-1.5 focus-within:shadow-[0_0_0_1px_var(--accent),0_0_0_4px_rgb(67_56_202/0.14)]">
          <textarea autoFocus rows={3} value={text} disabled={busy} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !e.shiftKey) && text.trim()) { e.preventDefault(); onAnswer(text.trim()); } }}
            placeholder={q.placeholder ?? "Type your answer"} aria-label={q.title}
            className="w-full resize-none bg-transparent px-3 py-2 text-[16px] leading-relaxed outline-none placeholder:text-faint" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button disabled={busy || !text.trim()} onClick={() => onAnswer(text.trim())} className="btn btn-primary">Continue</button>
          <span className="hidden text-[12px] text-faint sm:inline">Enter · Shift+Enter for a new line</span>
          {q.allowUnsure && !busy && <button onClick={() => onAnswer("Not sure")} className="btn btn-ghost">Not sure</button>}
        </div>
      </div>
    );
  }

  if (q.kind === "choice") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {q.options!.map((o, i) => (
          <button key={o.value} disabled={busy} onClick={() => onAnswer(o.value)} className={option(current === o.value)} aria-pressed={current === o.value}>
            <span className={key(current === o.value)}>{KEYS[i]}</span>{o.label}
          </button>
        ))}
      </div>
    );
  }

  if (q.kind === "multi") {
    return (
      <div>
        <div className="grid gap-2 sm:grid-cols-2">
          {q.options!.map((o, i) => {
            const on = multi.includes(o.value);
            return (
              <button key={o.value} aria-pressed={on} onClick={() => toggle(o.value)} className={option(on)}>
                <span className={key(on)}>{on ? "✓" : KEYS[i]}</span>{o.label}
              </button>
            );
          })}
        </div>
        <button disabled={busy || !multi.length} onClick={() => onAnswer(multi)} className="btn btn-primary mt-4">Continue</button>
      </div>
    );
  }

  if (q.kind === "scale") {
    return (
      <div className="max-w-lg">
        <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label={q.title}>
          {[1, 2, 3, 4, 5].map((n) => {
            const on = current === String(n);
            return (
              <button key={n} role="radio" aria-checked={on} disabled={busy} onClick={() => onAnswer(String(n))}
                className={`h-14 rounded-xl text-[20px] font-semibold tabular-nums transition ${on ? "bg-ink text-canvas shadow-[var(--shadow-2)]" : "bg-surface shadow-[var(--shadow-1)] hover:shadow-[0_0_0_1px_var(--line-strong),var(--shadow-1)]"}`}>
                {n}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between text-[12px] text-muted">
          <span>1 · {q.scale?.low}</span><span>{q.scale?.high} · 5</span>
        </div>
      </div>
    );
  }

  if (q.kind === "date") {
    return (
      <div className="flex flex-wrap gap-3">
        <input type="date" autoFocus value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} aria-label={q.title} className="input h-11 max-w-xs text-[15px]" />
        <button disabled={busy || !date} onClick={() => onAnswer(date)} className="btn btn-primary">Continue</button>
      </div>
    );
  }

  // contact
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="mb-1.5 block text-[13px] text-muted">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="input h-11 text-[15px]" /></label>
        <label className="block"><span className="mb-1.5 block text-[13px] text-muted">Work email</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" type="email" className="input h-11 text-[15px]" /></label>
      </div>
      <button disabled={busy || !name.trim() || !email.trim()} onClick={() => onAnswer([name.trim(), email.trim()])} className="btn btn-primary mt-4">Save</button>
    </div>
  );
}
