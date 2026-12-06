"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { checklist, type Readiness as R } from "@/lib/readiness";
import { timeAgo } from "@/components/ui";

/**
 * Go-live readiness: the client's "nothing goes live without a named person in the business who owns it,
 * has tested it and knows where to go for support", plus the data protection check. The stage API
 * enforces the same checklist, so this panel explains why a move is refused.
 */
export default function Readiness({ id, value, personal, canEdit, suggestedOwner }: { id: number; value: R; personal: boolean; canEdit: boolean; suggestedOwner?: string | null }) {
  const router = useRouter();
  const [f, setF] = useState({
    businessOwner: value.businessOwner ?? suggestedOwner ?? "", tester: value.tester ?? "", support: value.support ?? "",
    dpiaStatus: value.dpiaStatus ?? (personal ? "required" : ""), dpiaNote: value.dpiaNote ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const checks = checklist(value, personal);
  const dirty = f.businessOwner !== (value.businessOwner ?? "") || f.tester !== (value.tester ?? "") || f.support !== (value.support ?? "")
    || f.dpiaStatus !== (value.dpiaStatus ?? (personal ? "required" : "")) || f.dpiaNote !== (value.dpiaNote ?? "");

  async function post(body: object) {
    setBusy(true); setMsg(null);
    const res = await fetch(`/api/opportunities/${id}/readiness`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!res.ok) { setMsg(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Could not save."); return; }
    setMsg("Saved.");
    router.refresh();
  }

  const label = "mb-1.5 block text-[12px] text-muted";
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <section className="card p-5" aria-labelledby={`ready-${id}`}>
      <h2 id={`ready-${id}`} className="text-[15px] font-semibold">Ready to build and go live?</h2>
      <p className="mt-1 text-[12px] text-muted">The pipeline won&apos;t move this to In delivery or Live until these are done.</p>
      <ul className="mt-3 space-y-1.5 text-[13px]">
        {checks.map((c) => (
          <li key={c.key} className="flex gap-2">
            <span aria-hidden className={c.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}>{c.ok ? "✓" : "○"}</span>
            <span><span className="sr-only">{c.ok ? "Done: " : "Missing: "}</span>{c.label}
              <span className="text-[11px] text-muted"> · {c.ok ? "done" : `needed before ${c.gate === "build" ? "build" : "live"}`}</span></span>
          </li>
        ))}
      </ul>
      {personal && <p className="well mt-3 px-3 py-2 text-[12px]">The requester said this involves staff, student or financial data (or wasn&apos;t sure), so a data protection check is required.</p>}

      {canEdit && (
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void post({ ...f, dpiaStatus: f.dpiaStatus || null }); }}>
          <label className="block"><span className={label}>Business owner (in the requester&apos;s area)</span>
            <input value={f.businessOwner} onChange={set("businessOwner")} placeholder="e.g. HR Operations Manager" className="input" />
            {!value.businessOwner && suggestedOwner && <span className="mt-1 block text-[11px] text-muted">Suggested from the requester&apos;s answer. Confirm with them, then save.</span>}</label>
          <label className="block"><span className={label}>Tester in the business</span>
            <input value={f.tester} onChange={set("tester")} placeholder="Who will test it before go-live" className="input" /></label>
          <label className="block"><span className={label}>Support route</span>
            <input value={f.support} onChange={set("support")} placeholder="e.g. IT Service Desk, category 'Foundry'" className="input" /></label>
          <label className="block"><span className={label}>Data protection check (DPIA)</span>
            <select value={f.dpiaStatus} onChange={set("dpiaStatus")} className="input">
              {!personal && <option value="">Not applicable</option>}
              <option value="required">Required, not done yet</option>
              <option value="done">Done</option>
              <option value="not_needed">Not needed (give a reason)</option>
            </select></label>
          {(f.dpiaStatus === "not_needed" || f.dpiaStatus === "done") && (
            <label className="block"><span className={label}>{f.dpiaStatus === "done" ? "Reference or note" : "Reason it isn't needed"}</span>
              <input value={f.dpiaNote} onChange={set("dpiaNote")} className="input" required={f.dpiaStatus === "not_needed"} /></label>
          )}
          {dirty && <button disabled={busy} className="btn btn-secondary">Save</button>}
        </form>
      )}

      <div className="well mt-4 p-3 text-[13px]">
        {value.acceptedAt ? (
          <p>Accepted by <span className="font-medium">{value.acceptedBy}</span> {timeAgo(value.acceptedAt)}.
            {canEdit && <button disabled={busy} onClick={() => post({ accept: false })} className="ml-2 text-[12px] text-muted underline">Undo</button>}</p>
        ) : canEdit ? (
          <button disabled={busy || !value.businessOwner || !value.tester} onClick={() => post({ accept: true })} className="btn btn-secondary w-full">
            Record that the business owner has tested and accepted it
          </button>
        ) : <p className="text-muted">Not yet accepted by the business owner.</p>}
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-4 text-[12px] text-muted">{msg}</p>
    </section>
  );
}
