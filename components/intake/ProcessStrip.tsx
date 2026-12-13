"use client";

import { useState } from "react";
import type { Strip, StripBox } from "@/lib/intake/strip";

/** The task drawn as three boxes, with a "today / if it were fixed" switch once the outcome is known. */
export default function ProcessStrip({ strip, year }: { strip: Strip; year: number | null }) {
  const [view, setView] = useState<"today" | "fixed">("today");
  const showFixed = view === "fixed" && strip.fixed;
  const boxes = showFixed ? strip.fixed! : strip.today;

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-muted">{showFixed ? "If it were fixed" : "How it works today"}</p>
        {strip.fixed && (
          <div role="radiogroup" aria-label="Show the task" className="flex rounded-lg bg-sunken p-0.5 text-[12px]">
            {(["today", "fixed"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                className={`rounded-md px-2.5 py-1 transition ${view === v ? "bg-surface text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink"}`}>
                {v === "today" ? "Today" : "If it were fixed"}
              </button>
            ))}
          </div>
        )}
      </div>
      <ol key={view} className="mt-3 grid grid-cols-[1fr_auto_1.3fr_auto_1fr] items-stretch gap-1.5" aria-label={showFixed ? "The task if it were fixed" : "The task today"}>
        {boxes.map((b, i) => (
          <Item key={i} b={b} i={i} last={i === boxes.length - 1} />
        ))}
      </ol>
      {showFixed && year != null && year > 0 && (
        <p className="animate-rise mt-3 text-[13px] text-muted">Up to <span className="font-semibold text-ink tabular-nums">{year.toLocaleString("en-GB")} hours a year</span> back for your team.</p>
      )}
    </div>
  );
}

function Item({ b, i, last }: { b: StripBox; i: number; last: boolean }) {
  const look = b.automated
    ? "bg-[var(--ai-soft)] shadow-[0_0_0_1.5px_var(--ai)]"
    : b.manual ? "bg-surface shadow-[0_0_0_1.5px_var(--ink)]"
    : "bg-sunken";
  return (
    <>
      <li className={`animate-rise flex min-w-0 flex-col justify-center rounded-xl px-3 py-2.5 ${look}`} style={{ animationDelay: `${i * 90}ms` }}>
        <span className="flex items-center gap-1.5">
          {b.manual && <span className="rounded bg-ink px-1.5 py-px text-[10px] font-medium tracking-wide text-canvas uppercase">By hand</span>}
          {b.automated && <span className="rounded px-1.5 py-px text-[10px] font-medium tracking-wide text-[var(--ai)] uppercase shadow-[inset_0_0_0_1px_var(--ai)]">Automated</span>}
        </span>
        <span className="mt-1 text-[14px] leading-snug font-semibold text-balance">{b.label}</span>
        {b.sub && <span className="mt-0.5 text-[12px] leading-snug text-muted">{b.sub}</span>}
        {b.warn && (
          <span className="mt-1.5 flex items-center gap-1.5 text-[12px] text-amber-700 dark:text-amber-400">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />{b.warn}
          </span>
        )}
      </li>
      {!last && <li aria-hidden className="flex items-center text-faint">→</li>}
    </>
  );
}
