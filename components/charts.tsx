// Small, dependency-free charts. Colours come from the validated reference
// palette via CSS variables, with selected dark-mode steps (globals.css).
// Text stays in ink tokens; colour marks identity only. Every mark has a tooltip.

type Row = { label: string; value: number; hint?: string };

/** Ranked horizontal bars, one series (the title names it, so no legend). */
export function BarList({ rows, unit = "", empty = "No data yet" }: { rows: Row[]; unit?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="group relative grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-[13px]">
          <span className="truncate text-ink-soft">{r.label}</span>
          <span className="relative h-4">
            <span className="absolute inset-y-0 left-0 rounded-r-[4px] transition-opacity group-hover:opacity-80" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: "var(--series-a)" }} />
          </span>
          <span className="w-14 text-right font-medium tabular-nums">{r.value.toLocaleString("en-GB")}{unit}</span>
          <span role="tooltip" className="card-lift pointer-events-none absolute -top-9 left-[150px] z-10 hidden px-2.5 py-1.5 text-[12px] whitespace-nowrap group-hover:block">
            {r.label}: {r.value.toLocaleString("en-GB")}{unit}{r.hint ? ` · ${r.hint}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Two series per row (estimated vs realised). Legend always shown. */
export function PairedBars({ rows, unit = "", labels = ["Estimated", "Realised"] }: {
  rows: { label: string; a: number; b: number }[]; unit?: string; labels?: [string, string];
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]));
  const fmt = (n: number) => `${unit === "£" ? "£" : ""}${Math.round(n).toLocaleString("en-GB")}${unit && unit !== "£" ? unit : ""}`;
  const color = { a: "var(--series-a)", b: "var(--series-b)" };
  return (
    <div>
      <div className="mb-3 flex gap-4 text-[12px] text-muted" aria-label="Legend">
        {(["a", "b"] as const).map((k, i) => (
          <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: color[k] }} />{labels[i]}</span>
        ))}
      </div>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(90px,130px)_1fr] items-center gap-3 text-[13px]">
            <span className="truncate text-ink-soft">{r.label}</span>
            <span className="space-y-[2px]">
              {(["a", "b"] as const).map((k) => {
                const v = r[k];
                return (
                  <span key={k} className="group relative flex items-center gap-2">
                    <span className="h-2.5 rounded-r-[4px]" style={{ width: `${Math.max(v ? 2 : 0, (v / max) * 85)}%`, background: color[k] }} />
                    <span className="text-[11px] text-muted tabular-nums">{fmt(v)}</span>
                    <span role="tooltip" className="card-lift pointer-events-none absolute -top-8 left-0 z-10 hidden px-2.5 py-1 text-[12px] whitespace-nowrap group-hover:block">
                      {r.label} · {labels[k === "a" ? 0 : 1]}: {fmt(v)}
                    </span>
                  </span>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
