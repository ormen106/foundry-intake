import { displayValue, type FieldDef } from "@/lib/intake/schema";
import type { Supporter } from "@/lib/db";

/** Teams who joined this request at intake instead of sending their own, with the time it costs them. */
export default function Supporters({ rows, ownHours, defs }: { rows: Supporter[]; ownHours: number | null; defs: FieldDef[] }) {
  if (!rows.length) return null;
  const total = (ownHours ?? 0) + rows.reduce((a, r) => a + (r.hoursPerYear ?? 0), 0);
  const teams = new Set(rows.map((r) => r.team.toLowerCase())).size + 1;
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 pt-5">
        <h2 className="text-[15px] font-semibold">Also affects {rows.length === 1 ? "1 more team" : `${rows.length} more teams`}</h2>
        {total > 0 && <p className="text-[13px] text-muted">About <span className="font-semibold text-ink tabular-nums">{total.toLocaleString("en-GB")} h a year</span> across {teams} teams</p>}
      </div>
      <p className="px-6 pt-1 text-[12px] text-muted">They joined this request at intake instead of sending their own. Consider this when scoring benefit.</p>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {rows.map((r) => (
          <li key={r.id} className="px-6 py-3 text-[13px]">
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">{r.team}{r.businessArea ? <span className="text-muted"> · {r.businessArea}</span> : null}</span>
              <span className="text-muted tabular-nums">{r.hoursPerYear != null ? `${r.hoursPerYear.toLocaleString("en-GB")} h a year` : "one-off"}</span>
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              {["people", "duration", "frequency"].filter((k) => r.fields[k]).map((k) => displayValue(k, r.fields[k], defs)).join(" · ")}
              {" · "}{r.name}
            </p>
            {r.fields.problem && <p className="mt-1.5 line-clamp-3 text-ink-soft">“{String(r.fields.problem.value)}”</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
