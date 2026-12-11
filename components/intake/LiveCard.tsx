"use client";

import { completeness, isActive, isFilled, MIN_CONFIDENCE, type IntakeState } from "@/lib/intake/controller";
import { displayValue, fieldDef, optionLabel, type FieldDef, type FieldValue } from "@/lib/intake/schema";
import { hoursPerMonth, hoursPerYear, WORK_WEEK_HOURS } from "@/lib/scoring";

const SHOWN = new Set(["problem", "team", "business_area", "source", "frequency", "people", "duration", "outcome", "impact", "tools", "data", "urgency", "deadline", "owner", "contact"]);

/**
 * Request summary, updated as the form is answered.
 * A violet edge marks values the AI filled from the requester's own words. Every item is selectable to change it.
 */
export default function LiveCard({ state, defs, editing, onJump }: { state: IntakeState; defs: FieldDef[]; editing: string | null; onJump: (field: string) => void }) {
  const f = state.fields;
  const pct = completeness(state, defs);
  const asking = editing ?? (state.pending?.type === "field" ? state.pending.field : null);
  const aiCount = Object.values(f).filter((v) => v.source === "ai" && v.confidence >= MIN_CONFIDENCE).length;
  const title = String(f.problem?.value ?? "").split(/(?<=[.!?])\s/)[0];
  // Only show staff time once how often and how long are both known (otherwise it reads as 0).
  const sure = Object.fromEntries(Object.entries(f).filter(([, v]) => v.source !== "ai" || v.confidence >= MIN_CONFIDENCE));
  const known = !!sure.frequency && !!sure.duration;
  const hours = known ? hoursPerMonth(sure) : null;
  const year = known ? hoursPerYear(sure) : null;
  const once = f.frequency?.value === "once";
  const extraFields = defs.filter((d) => !SHOWN.has(d.key) && isActive(d, state));

  const row = (k: string, label: string, body?: React.ReactNode) => (
    <Item key={k} k={k} label={label} fv={f[k]} asking={asking === k} onJump={onJump} filled={!!f[k] && isFilled(fieldDef(k, defs)!, f)}>
      {body ?? (f[k] ? <span className="line-clamp-3">{displayValue(k, f[k], defs)}</span> : null)}
    </Item>
  );

  return (
    <div className="card-lift overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-5">
        <p className="text-[12px] font-medium text-muted">Request summary</p>
        <p className="text-[12px] text-muted tabular-nums">{Math.round(pct * 100)}% complete</p>
      </div>
      <div className="mx-5 mt-2 h-1 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${pct * 100}%` }} /></div>

      <button type="button" onClick={() => onJump("problem")} className={`block w-full px-5 pt-5 text-left ${asking === "problem" ? "opacity-100" : ""}`}>
        {title ? (
          <h2 className="text-[19px] leading-snug font-semibold tracking-tight text-balance">{title.length > 120 ? title.slice(0, 117) + "…" : title}</h2>
        ) : (
          <span className="block space-y-2"><span className="sr-only">Problem: not answered yet</span><span aria-hidden className="skeleton block h-4 w-full rounded" /><span aria-hidden className="skeleton block h-4 w-2/3 rounded" /></span>
        )}
      </button>
      <p className="px-5 pt-2 text-[12px] text-muted">
        {[f.business_area && String(f.business_area.value), f.team && f.team.value !== f.business_area?.value && String(f.team.value), f.source && optionLabel("source", String(f.source.value), defs)].filter(Boolean).join(" · ") || " "}
      </p>

      <div className="mx-5 mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line shadow-[0_0_0_1px_var(--line)]">
        {(["frequency", "people", "duration"] as const).map((k) => (
          <button key={k} type="button" onClick={() => onJump(k)} className={`bg-surface px-3 py-2.5 text-left transition hover:bg-sunken ${f[k]?.source === "ai" ? "ai-field" : ""}`}>
            <span className="block text-[11px] text-ink-soft">{fieldDef(k, defs)!.label}</span>
            {k === "people" && once ? <span className="mt-0.5 block text-[13px] text-faint">n/a</span>
              : f[k] ? <span className="mt-0.5 block text-[13px] font-medium">{displayValue(k, f[k], defs)}</span>
              : <span className={`mt-1.5 block h-3 w-12 rounded ${asking === k ? "shimmer" : "skeleton"}`} />}
          </button>
        ))}
      </div>
      <div className="flex items-start justify-between px-5 pt-3 text-[12px] text-muted">
        <span>Staff time today</span>
        <span className="text-right">
          <span className="block text-[15px] font-semibold text-ink tabular-nums">{year != null ? `${year.toLocaleString("en-GB")} h a year` : once ? "One-off" : "–"}</span>
          {hours != null && <span className="block tabular-nums">{hours} h a month{year != null && year >= WORK_WEEK_HOURS ? ` · about ${Math.round(year / WORK_WEEK_HOURS)} working weeks` : ""}</span>}
        </span>
      </div>

      <div className="mt-3 divide-y divide-line border-t border-line">
        {row("outcome", "Desired outcome")}
        {row("impact", "Expected difference", f.impact ? <Bars n={Number(f.impact.value)} /> : undefined)}
        {row("tools", "Tools and systems")}
        {row("data", "Sensitive data", f.data ? (
          <span>{(f.data.value as string[]).map((d) => optionLabel("data", d, defs)).join(", ")}</span>
        ) : undefined)}
        {row("urgency", "Deadline", f.urgency ? <span>{displayValue("urgency", f.urgency, defs)}{f.deadline ? `, ${displayValue("deadline", f.deadline, defs)}` : ""}</span> : undefined)}
        {row("owner", "Business owner")}
        {extraFields.map((d) => row(d.key, d.label))}
        {state.extras.map((e, i) => (
          <div key={i} className="px-5 py-3 text-[13px]">
            <p className="text-[11px] text-muted">Follow-up: {e.question}</p>
            <p className="mt-0.5">{e.answer ?? <span className="text-faint">Not answered yet</span>}</p>
          </div>
        ))}
      </div>
      <p className="border-t border-line px-5 py-3 text-[11px] text-muted">
        {aiCount > 0 ? <><span className="ai-mark">Violet edge</span> = filled in by AI from your answer ({aiCount}). Select any item to change it.</> : "Select any item to change it."}
      </p>
    </div>
  );
}

function Item({ k, label, fv, asking, filled, onJump, children }: {
  k: string; label: string; fv?: FieldValue; asking: boolean; filled: boolean; onJump: (k: string) => void; children: React.ReactNode;
}) {
  const ai = fv?.source === "ai";
  return (
    <button type="button" onClick={() => onJump(k)}
      title={ai ? `Filled in by AI · ${Math.round(fv!.confidence * 100)}% confidence${fv!.quote ? ` · from “${fv!.quote}”` : ""}` : "Change"}
      className={`block w-full px-5 py-3 text-left text-[13px] transition hover:bg-sunken ${ai && filled ? "ai-field" : ""} ${asking ? "bg-sunken" : ""}`}>
      <span className="flex items-center justify-between text-[11px] text-muted">
        {label}
        {ai && !filled && <span>needs confirming</span>}
      </span>
      <span className={`mt-0.5 block ${ai && !filled ? "text-muted" : ""}`}>
        {fv ? children : <span className={`mt-1 block h-3 w-1/2 rounded ${asking ? "shimmer" : "skeleton"}`} />}
      </span>
    </button>
  );
}

function Bars({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-1" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-1.5 w-5 rounded-full ${i <= n ? "bg-ink" : "bg-line-strong"}`} />)}
      <span className="ml-1.5 text-muted tabular-nums">{n}/5</span>
    </span>
  );
}
