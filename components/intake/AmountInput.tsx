"use client";

import { useState } from "react";
import { AMOUNT_SPEC, amountFromBand, amountText, bandFor, cleanAmount, UNIT_LABEL, type AmountUnit } from "@/lib/intake/amount";
import type { Fields } from "@/lib/intake/schema";
import { hoursPerYear, WORK_WEEK_HOURS } from "@/lib/scoring";

/** How often / how many / how long, as a number and a unit, with a live "hours a year" line. */
export default function AmountInput({ q, fields, current, busy, onAnswer }: {
  q: { id: string; title: string }; fields: Fields; current?: Fields[string]; busy: boolean; onAnswer: (v: unknown) => void;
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
