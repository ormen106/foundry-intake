"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BENEFIT_CATEGORIES, type BenefitCategory } from "@/lib/config";
import type { Benefit } from "@/lib/db";

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/** Estimated vs actual, per category. The latest row of each kind counts, so nothing is double counted. */
export default function Benefits({ id, rows, canActual, canEdit }: { id: number; rows: Benefit[]; canActual: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ category: "efficiency" as BenefitCategory, kind: canActual ? "actual" : "estimated", hoursMonth: "", gbpYear: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const latest = (cat: BenefitCategory, kind: string) => rows.filter((r) => r.category === cat && r.kind === kind).at(-1);

  async function add() {
    setError(null);
    const res = await fetch(`/api/opportunities/${id}/benefits`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "Couldn't save");
    setOpen(false);
    setForm((f) => ({ ...f, hoursMonth: "", gbpYear: "", note: "" }));
    router.refresh();
  }

  const fmt = (b?: Benefit) =>
    !b ? <span className="text-faint">–</span> : (
      <span className="block">
        {b.hoursMonth != null && <span className="font-medium tabular-nums">{b.hoursMonth} h / month</span>}
        {b.gbpYear != null && <span className="font-medium tabular-nums">{gbp(b.gbpYear)} / year</span>}
        {b.note && <span className="block text-[12px] text-muted">{b.note}</span>}
        <span className="mt-0.5 block text-[11px] text-faint">{b.recordedBy === "AI" ? <span className="ai-mark">AI estimate</span> : b.recordedBy}</span>
      </span>
    );

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-6 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">Benefits</h2>
          <p className="text-[12px] text-muted">Six categories. Actual values can be recorded once the solution is live.</p>
        </div>
        {canEdit && <button onClick={() => setOpen((o) => !o)} className="btn btn-secondary h-8 text-[13px]">{open ? "Cancel" : "Record benefit"}</button>}
      </div>
      {open && (
        <div className="grid gap-2 border-b border-line bg-sunken px-6 py-4 sm:grid-cols-6">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as BenefitCategory })} className="input sm:col-span-2">
            {BENEFIT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="input">
            <option value="estimated">Estimated</option>
            <option value="actual" disabled={!canActual}>Actual{!canActual ? " (once live)" : ""}</option>
          </select>
          <input value={form.hoursMonth} onChange={(e) => setForm({ ...form, hoursMonth: e.target.value })} placeholder="Hours / month" inputMode="decimal" className="input" />
          <input value={form.gbpYear} onChange={(e) => setForm({ ...form, gbpYear: e.target.value })} placeholder="£ / year" inputMode="decimal" className="input" />
          <button onClick={add} className="btn btn-primary">Save</button>
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="How was it measured?" className="input sm:col-span-6" />
          {error && <p className="text-sm text-rose-600 dark:text-rose-400 sm:col-span-6">{error}</p>}
        </div>
      )}
      <table className="w-full text-[13px]">
        <thead><tr className="text-left text-[11px] text-muted"><th className="px-6 py-2 font-normal">Category</th><th className="px-3 py-2 font-normal">Estimated</th><th className="px-3 py-2 font-normal">Actual</th></tr></thead>
        <tbody className="divide-y divide-line">
          {BENEFIT_CATEGORIES.map((c) => (
            <tr key={c.key} className="align-top">
              <td className="px-6 py-3"><span className="font-medium">{c.label}</span><span className="block text-[11px] text-muted">{c.hint}</span></td>
              <td className="px-3 py-3">{fmt(latest(c.key, "estimated"))}</td>
              <td className="px-3 py-3">{fmt(latest(c.key, "actual"))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
