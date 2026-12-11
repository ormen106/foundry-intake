"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { completeness, MIN_CONFIDENCE, type IntakeState } from "@/lib/intake/controller";
import { AMOUNT_SPEC, amountFromBand, amountText, bandFor, cleanAmount, hasAmount, UNIT_LABEL, type AmountUnit } from "@/lib/intake/amount";
import { displayValue, fieldDef, type FieldDef, type Fields, type Option } from "@/lib/intake/schema";
import { hoursPerYear, WORK_WEEK_HOURS } from "@/lib/scoring";
import type { TurnInput } from "@/lib/intake/turn";
import LiveCard from "./LiveCard";

const STORE = "foundry-intake-v4";
const KEYS = "ABCDEFGHIJ";
type Persona = { name: string; email: string };

function loadDraft(): IntakeState | null {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as IntakeState) : null;
  } catch {
    return null;
  }
}

/** A question as rendered: from the bank, or an AI-written follow-up. */
type Q = {
  id: string; title: string; help?: string; kind: FieldDef["kind"]; options?: Option[]; exclusive?: string[];
  scale?: { low: string; high: string }; placeholder?: string; allowUnsure?: boolean; followUp?: string; section: string;
  /** Answered as a number and a unit ("3 times a week") rather than a band. */
  amount?: boolean;
};

function questionFor(s: IntakeState, editing: string | null, defs: FieldDef[]): Q | null {
  const p = s.pending;
  const key = editing ?? (p?.type === "field" ? p.field : null);
  if (key) {
    const d = fieldDef(key, defs)!;
    return {
      id: d.key, title: (!editing && s.prompt) || d.question, help: d.help, kind: d.kind, options: d.options, exclusive: d.exclusive,
      scale: d.scale, placeholder: d.placeholder, allowUnsure: d.kind === "text" && !["problem", "outcome", "team"].includes(d.key),
      followUp: editing ? undefined : s.activated?.find((a) => a.key === d.key)?.reason, section: d.label,
      amount: hasAmount(d.key),
    };
  }
  if (p?.type === "extra") {
    const e = s.extras[p.index];
    return {
      id: `extra-${p.index}`, title: e.question, kind: e.type === "choice" ? "choice" : e.type === "scale" ? "scale" : "text",
      options: e.options?.map((o) => ({ value: o, label: o })), scale: e.scale, allowUnsure: true, followUp: e.reason, section: "Follow-up",
    };
  }
  return null;
}

export default function Intake({ persona, level, defs }: { persona: Persona; level: number; defs: FieldDef[] }) {
  const [s, setS] = useState<IntakeState | null>(() => {
    const d = loadDraft();
    return d && d.level === level ? d : null;
  });
  const [history, setHistory] = useState<IntakeState[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<false | "reading" | "saving">(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: string; token: string } | null>(null);
  const started = useRef(false);

  const send = useCallback(
    async (input: TurnInput, opts: { fresh?: boolean } = {}) => {
      setBusy(input.message && level >= 1 ? "reading" : "saving");
      setError(null);
      try {
        const res = await fetch("/api/intake/turn", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: opts.fresh ? null : s, input, level }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Something went wrong");
        if (s && !opts.fresh && !input.silent) setHistory((h) => [...h, s]);
        setS(data.state);
        setEditing(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setBusy(false);
      }
    },
    [s, level],
  );

  // Start a new form (deferred so it isn't a synchronous state update in the effect).
  useEffect(() => {
    if (s || started.current) return;
    const t = setTimeout(() => { started.current = true; void send({}, { fresh: true }); }, 0);
    return () => clearTimeout(t);
  }, [s, send]);

  useEffect(() => {
    if (s && !done) try { sessionStorage.setItem(STORE, JSON.stringify(s)); } catch {}
  }, [s, done]);

  async function submit() {
    setBusy("saving");
    setError(null);
    const res = await fetch("/api/opportunities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: s }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't submit. Please try again.");
    try { sessionStorage.removeItem(STORE); } catch {}
    setDone(data);
  }

  function back() {
    if (editing) return setEditing(null);
    const prev = history.at(-1);
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setS(prev);
  }

  if (done) return <Done code={done.ref} token={done.token} />;

  const q = s ? questionFor(s, editing, defs) : null;
  const pct = s ? completeness(s, defs) : 0;
  const isConfirm = s?.pending?.type === "confirm" && !editing;
  const learned = !editing ? s?.learned ?? [] : [];
  const step = s?.transcript.filter((t) => t.role === "assistant").length ?? 1;

  function answer(value: unknown) {
    if (!q) return;
    if (editing) return void send({ answer: { field: q.id, value }, silent: true });
    if (q.id.startsWith("extra-") || q.kind === "text") return void send({ message: String(value) });
    void send({ answer: { field: q.id, value } });
  }

  return (
    <main className="flex flex-1 flex-col">
      <div className="h-[3px] w-full bg-line" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Form progress">
        <div className="h-full bg-ink transition-[width] duration-500 ease-out" style={{ width: `${Math.max(2, pct * 100)}%` }} />
      </div>

      <div className="mx-auto grid w-full max-w-[1320px] flex-1 gap-10 px-6 py-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16 lg:py-16">
        <section className="flex min-h-[60vh] flex-col" aria-live="polite">
          <div className="mb-8 flex items-center gap-3 text-[12px] text-muted">
            <span className="tabular-nums">{isConfirm ? "Review" : `Question ${step}`}</span>
            <span aria-hidden>·</span>
            <span>{isConfirm ? "All questions answered" : editing ? `Editing: ${q?.section}` : q?.section}</span>
            {busy === "reading" && <span className="ml-auto flex items-center gap-2"><span className="spinner" /> Reading your answer</span>}
          </div>

          {learned.length > 0 && (
            <div className="well animate-rise mb-8 px-4 py-3 text-[13px] text-ink-soft">
              <span className="ai-mark font-medium">Filled in from your answer: </span>
              {learned.map((k) => `${fieldDef(k, defs)?.label} (${displayValue(k, s!.fields[k], defs)})`).join(", ")}.
              <span className="text-muted"> You can change any of these in the summary.</span>
            </div>
          )}

          {isConfirm ? (
            <div key="confirm" className="animate-rise">
              <h1 className="max-w-3xl text-[40px] leading-[1.1] font-semibold tracking-tight text-balance sm:text-[52px]">Review and submit</h1>
              <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-muted">
                Check the summary. Select any item to change it. A member of the Foundry team reviews every request before anything is decided.
              </p>
              {error && <p className="mt-4 text-sm text-rose-700 dark:text-rose-400">{error}</p>}
              <div className="mt-10 flex flex-wrap items-center gap-3">
                <button onClick={submit} disabled={!!busy} className="btn btn-primary btn-lg">{busy ? "Submitting…" : "Submit request"}</button>
                <button onClick={back} className="btn btn-ghost">Back</button>
              </div>
            </div>
          ) : q ? (
            <QuestionView key={q.id + step + (editing ?? "")} q={q} s={s!} busy={busy} persona={persona} onAnswer={answer} />
          ) : (
            <div className="shimmer h-24 w-2/3 rounded-xl" />
          )}

          {!isConfirm && (
            <div className="mt-auto flex items-center justify-between pt-12 text-sm">
              <button onClick={back} disabled={!history.length && !editing} className="btn btn-ghost disabled:invisible">
                {editing ? "Cancel" : "Back"}
              </button>
              {error && <span className="text-rose-700 dark:text-rose-400">{error}</span>}
              <span className="text-[12px] text-muted tabular-nums lg:hidden">{Math.round(pct * 100)}% complete</span>
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          {s && <LiveCard state={s} defs={defs} editing={editing} onJump={(k) => !busy && setEditing(k)} />}
        </aside>
      </div>
    </main>
  );
}

function QuestionView({ q, s, busy, persona, onAnswer }: {
  q: Q; s: IntakeState; busy: false | "reading" | "saving"; persona: Persona; onAnswer: (v: unknown) => void;
}) {
  // Low-confidence AI guesses never pre-select a choice or scale; text drafts are shown for editing.
  const fv = s.fields[q.id];
  const current = fv && (fv.source !== "ai" || fv.confidence >= MIN_CONFIDENCE || q.kind === "text") ? fv.value : undefined;
  const [text, setText] = useState(typeof current === "string" && q.kind === "text" ? current : "");
  const [multi, setMulti] = useState<string[]>(Array.isArray(current) ? current : []);
  const [date, setDate] = useState(typeof current === "string" && q.kind === "date" ? current : "");
  const [name, setName] = useState(Array.isArray(current) ? current[0] : persona.name);
  const [email, setEmail] = useState(Array.isArray(current) ? current[1] : persona.email);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy || (e.target as HTMLElement).closest("input, textarea, select") || e.metaKey || e.ctrlKey) return;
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

  function toggle(v: string) {
    setMulti((m) => (m.includes(v) ? m.filter((x) => x !== v) : q.exclusive?.includes(v) ? [v] : [...m.filter((x) => !q.exclusive?.includes(x)), v]));
  }

  const option = (on: boolean) =>
    `group flex items-center gap-4 rounded-xl px-4 py-3.5 text-left text-[16px] transition ${on ? "bg-surface shadow-[0_0_0_2px_var(--ink),var(--shadow-2)]" : "bg-surface shadow-[var(--shadow-1)] hover:shadow-[0_0_0_1px_var(--line-strong),var(--shadow-2)]"}`;
  const key = (on: boolean) => `grid size-6 shrink-0 place-items-center rounded-md font-mono text-[11px] ${on ? "bg-ink text-canvas" : "bg-sunken text-muted"}`;

  return (
    <div className="animate-rise">
      {q.followUp && <p className="mb-3 text-[13px] text-muted"><span className="ai-mark font-medium">Follow-up question.</span> {q.followUp}</p>}
      <h1 className="max-w-4xl text-[40px] leading-[1.1] font-semibold tracking-tight text-balance sm:text-[52px]">{q.title}</h1>
      {q.help && <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-muted">{q.help}</p>}
      {q.kind === "text" && s.fields[q.id]?.source === "ai" && (
        <p className="mt-4 text-[13px] text-muted"><span className="ai-mark font-medium">Suggested from your earlier answer.</span> Keep it or rewrite it in your own words.</p>
      )}

      <div className="mt-10 max-w-3xl">
        {q.kind === "text" && (
          <div>
            <div className="card-flat p-1.5 focus-within:shadow-[0_0_0_1px_var(--accent),0_0_0_4px_rgb(67_56_202/0.14)]">
              <textarea autoFocus rows={q.id === "problem" || q.id === "outcome" ? 5 : 3} value={text} disabled={!!busy}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) onAnswer(text.trim()); }}
                placeholder={q.placeholder ?? "Type your answer"} aria-label={q.title}
                className="w-full resize-none bg-transparent px-3 py-2.5 text-[17px] leading-relaxed outline-none placeholder:text-faint" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button disabled={!!busy || !text.trim()} onClick={() => onAnswer(text.trim())} className="btn btn-primary btn-lg">
                {busy === "reading" ? <><span className="spinner" /> Reading</> : "Continue"}
              </button>
              <span className="hidden text-[12px] text-faint sm:inline">⌘ Enter</span>
              {q.allowUnsure && !busy && <button onClick={() => onAnswer("Not sure")} className="btn btn-ghost">Not sure</button>}
            </div>
          </div>
        )}

        {q.amount && <AmountInput q={q} fields={s.fields} current={fv && (fv.source !== "ai" || fv.confidence >= MIN_CONFIDENCE) ? fv : undefined} busy={busy} onAnswer={onAnswer} />}

        {q.kind === "choice" && !q.amount && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {q.options!.map((o, i) => (
              <button key={o.value} disabled={!!busy} onClick={() => onAnswer(o.value)} className={option(current === o.value)}>
                <span className={key(current === o.value)}>{KEYS[i]}</span>{o.label}
              </button>
            ))}
          </div>
        )}

        {q.kind === "multi" && (
          <div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {q.options!.map((o, i) => {
                const on = multi.includes(o.value);
                return (
                  <button key={o.value} aria-pressed={on} onClick={() => toggle(o.value)} className={option(on)}>
                    <span className={key(on)}>{on ? "✓" : KEYS[i]}</span>{o.label}
                  </button>
                );
              })}
            </div>
            <button disabled={!!busy || !multi.length} onClick={() => onAnswer(multi)} className="btn btn-primary btn-lg mt-6">Continue</button>
          </div>
        )}

        {q.kind === "scale" && (
          <div className="max-w-xl">
            <div className="grid grid-cols-5 gap-2.5" role="radiogroup" aria-label={q.title}>
              {[1, 2, 3, 4, 5].map((n) => {
                const on = current === String(n);
                return (
                  <button key={n} role="radio" aria-checked={on} disabled={!!busy} onClick={() => onAnswer(String(n))}
                    className={`aspect-[4/3] rounded-xl text-[22px] font-semibold tabular-nums transition ${on ? "bg-ink text-canvas shadow-[var(--shadow-2)]" : "bg-surface shadow-[var(--shadow-1)] hover:shadow-[0_0_0_1px_var(--line-strong),var(--shadow-2)]"}`}>
                    {n}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex justify-between text-[13px] text-muted">
              <span>1 · {q.scale?.low}</span><span>{q.scale?.high} · 5</span>
            </div>
          </div>
        )}

        {q.kind === "date" && (
          <div className="flex flex-wrap gap-3">
            <input type="date" autoFocus value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} aria-label={q.title} className="input h-12 max-w-xs text-[16px]" />
            <button disabled={!!busy || !date} onClick={() => onAnswer(date)} className="btn btn-primary btn-lg">Continue</button>
          </div>
        )}

        {q.kind === "contact" && (
          <div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="mb-1.5 block text-[13px] text-muted">Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="input h-12 text-[16px]" /></label>
              <label className="block"><span className="mb-1.5 block text-[13px] text-muted">Work email</span>
                <input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" type="email" className="input h-12 text-[16px]" /></label>
            </div>
            <button disabled={!!busy || !name.trim() || !email.trim()} onClick={() => onAnswer([name.trim(), email.trim()])} className="btn btn-primary btn-lg mt-6">Continue</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Done({ code, token }: { code: string; token: string }) {
  const [copied, setCopied] = useState(false);
  const path = `/track/${token}`;
  return (
    <div className="flex flex-1 items-center px-6 py-16">
      <div className="animate-rise mx-auto w-full max-w-2xl">
        <p className="text-[13px] text-muted">Reference <span className="font-mono text-ink">{code}</span></p>
        <h1 className="mt-2 text-[40px] leading-tight font-semibold tracking-tight">Request submitted</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-muted">A member of the Foundry team will review it, usually within a few working days.</p>
        <ol className="card mt-8 divide-y divide-line">
          {[["Assessment", "The request is scored against the Foundry’s five criteria. AI prepares a first draft for the team."], ["Decision", "A team member decides and replies with the reason."], ["Updates", "Follow progress, and answer any questions, from your tracking page."]].map(([t, d], i) => (
            <li key={t} className="flex gap-4 px-5 py-4 text-[14px]">
              <span className="font-mono text-[12px] text-muted">0{i + 1}</span>
              <span><span className="font-medium">{t}.</span> <span className="text-muted">{d}</span></span>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Link href={path} className="btn btn-primary">Open tracking page</Link>
          <button onClick={async () => { await navigator.clipboard.writeText(location.origin + path); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="btn btn-secondary">{copied ? "Link copied" : "Copy link"}</button>
        </div>
      </div>
    </div>
  );
}

/** How often / how many / how long, as a number and a unit, with a live "hours a year" line. */
function AmountInput({ q, fields, current, busy, onAnswer }: {
  q: Q; fields: Fields; current?: Fields[string]; busy: false | "reading" | "saving"; onAnswer: (v: unknown) => void;
}) {
  const key = q.id;
  const spec = AMOUNT_SPEC[key];
  const start = current?.amount ?? (typeof current?.value === "string" ? amountFromBand(key, current.value) : null);
  const [n, setN] = useState(start ? String(start.n) : "");
  const [unit, setUnit] = useState<AmountUnit>(start?.unit ?? (key === "frequency" ? "per_week" : key === "duration" ? "hours" : "people"));
  const amount = cleanAmount(key, { n, unit });

  // What the answer means across the team, before it is sent.
  const preview: Fields = amount ? { ...fields, [key]: { value: bandFor(key, amount), amount, source: "user", confidence: 1 } } : fields;
  const year = amount && preview.frequency && preview.duration ? hoursPerYear(preview) : null;

  const go = () => amount && onAnswer({ amount });
  const chip = (on: boolean) =>
    `rounded-lg px-3.5 py-2 text-[15px] transition ${on ? "bg-ink text-canvas shadow-[var(--shadow-2)]" : "bg-surface shadow-[var(--shadow-1)] hover:shadow-[0_0_0_1px_var(--line-strong),var(--shadow-1)]"}`;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 text-[20px]">
        <input type="number" inputMode="decimal" autoFocus min={key === "people" ? 1 : 0.5} max={spec.max} step={key === "people" ? 1 : 0.5}
          value={n} disabled={!!busy} onChange={(e) => setN(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") go(); }}
          aria-label={`${q.title} (number)`}
          className="input h-14 !w-28 flex-none text-center text-[24px] font-semibold tabular-nums" />
        {key === "frequency" && <span className="text-ink-soft">{Number(n) === 1 ? "time" : "times"}</span>}
        {spec.units.length > 1 ? (
          <div role="radiogroup" aria-label="Unit" className="flex flex-wrap gap-2">
            {spec.units.map((u) => (
              <button key={u} type="button" role="radio" aria-checked={unit === u} disabled={!!busy} onClick={() => setUnit(u)} className={chip(unit === u)}>
                {UNIT_LABEL[u]}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-ink-soft">{Number(n) === 1 ? "person" : "people"}</span>
        )}
        {key === "duration" && <span className="text-ink-soft">each time</span>}
      </div>

      <p className="mt-4 min-h-[24px] text-[15px] text-muted" aria-live="polite">
        {amount && year != null && year > 0 ? (
          <>
            {amountText(key, amount)} · <span className="font-semibold text-ink">about {year.toLocaleString("en-GB")} hours a year</span>
            {year >= WORK_WEEK_HOURS ? <> across the team, roughly {Math.round(year / WORK_WEEK_HOURS)} working {Math.round(year / WORK_WEEK_HOURS) === 1 ? "week" : "weeks"}</> : " across the team"}
          </>
        ) : amount ? amountText(key, amount) : n ? "Enter a number above zero." : " "}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button disabled={!!busy || !amount} onClick={go} className="btn btn-primary btn-lg">Continue</button>
        <span className="hidden text-[12px] text-faint sm:inline">Enter</span>
        {key === "frequency" && !busy && <button onClick={() => onAnswer("once")} className="btn btn-ghost">It&apos;s a one-off</button>}
        {key === "people" && !busy && <button onClick={() => onAnswer({ amount: { n: 1, unit: "people" } })} className="btn btn-ghost">Just me</button>}
      </div>
    </div>
  );
}
