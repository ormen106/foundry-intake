"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CRITERIA } from "@/lib/config";
import type { CustomQuestion, FieldDef, Mode, QuestionBank } from "@/lib/intake/schema";

const MODE_LABEL: Record<Mode, string> = { always: "Always", if_needed: "If needed", later: "After sending", off: "Off" };
const KIND_LABEL: Record<string, string> = { text: "Text", choice: "Choice", multi: "Multi-select", scale: "1–5 scale", date: "Date" };

/**
 * Edit the intake questions. Wording and option labels can change for every
 * question; questions the client brief requires stay on. "If needed" questions
 * are asked only when the readiness check flags their criterion (or when AI is off).
 */
export default function QuestionBankEditor({ base, bank }: { base: FieldDef[]; bank: QuestionBank }) {
  const router = useRouter();
  const [overrides, setOverrides] = useState(bank.overrides);
  const [custom, setCustom] = useState<CustomQuestion[]>(bank.custom);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [draft, setDraft] = useState({ label: "", question: "", kind: "text" as CustomQuestion["kind"], options: "", mode: "if_needed" as Mode, criterion: "benefit" });
  const [state, setState] = useState<string>("");

  const ov = (k: string) => overrides[k] ?? {};
  const set = (k: string, patch: object) => setOverrides((o) => ({ ...o, [k]: { ...o[k], ...patch } }));

  async function save() {
    setState("saving");
    const res = await fetch("/api/questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ overrides, custom }) });
    const data = await res.json().catch(() => ({}));
    setState(res.ok ? "saved" : data.error ?? "Error");
    if (res.ok) router.refresh();
  }

  function addCustom() {
    if (!draft.label.trim() || !draft.question.trim()) return;
    setCustom((c) => [...c, {
      key: "", label: draft.label.trim(), question: draft.question.trim(), kind: draft.kind, mode: draft.mode,
      criterion: draft.criterion as CustomQuestion["criterion"],
      options: draft.kind === "choice" ? draft.options.split("\n").map((x) => x.trim()).filter(Boolean) : undefined,
      scale: draft.kind === "scale" ? { low: "Low", high: "High" } : undefined,
    }]);
    setDraft({ ...draft, label: "", question: "", options: "" });
  }

  const rows = base.filter((d) => d.key !== "contact");
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-6 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">Questions</h2>
          <p className="mt-0.5 max-w-2xl text-[12px] text-muted">
            <b className="font-medium text-ink-soft">Always</b>: asked every time. <b className="font-medium text-ink-soft">If needed</b>: asked only when the readiness check finds its criterion can’t be judged (asked every time when AI is off). <b className="font-medium text-ink-soft">Off</b>: never asked. Questions required by the client brief can be reworded but not switched off.
          </p>
        </div>
        <Link href="/new" className="btn btn-secondary h-8 text-[13px]">Preview form</Link>
      </div>

      <table className="w-full text-[13px]">
        <thead><tr className="border-b border-line bg-sunken text-left text-[11px] text-muted">
          <th className="px-6 py-2 font-normal">Question</th><th className="px-3 py-2 font-normal">Type</th><th className="px-3 py-2 font-normal">Informs</th><th className="px-3 py-2 font-normal">Mode</th><th className="px-6 py-2" />
        </tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((d) => {
            const o = ov(d.key);
            const mode = (o.mode ?? d.mode) as Mode;
            const open = openKey === d.key;
            return [
              <tr key={d.key} className={mode === "off" ? "opacity-50" : ""}>
                <td className="px-6 py-2.5">
                  <p className="font-medium">{o.label || d.label}</p>
                  <p className="text-[12px] text-muted">{o.question || d.question}</p>
                </td>
                <td className="px-3 py-2.5 text-muted">{KIND_LABEL[d.kind]}</td>
                <td className="px-3 py-2.5 text-muted">{d.criterion ? CRITERIA.find((c) => c.key === d.criterion)?.label : "–"}</td>
                <td className="px-3 py-2.5">
                  {d.locked ? <span className="text-muted">{MODE_LABEL[d.mode]} (required)</span> : (
                    <select value={mode} onChange={(e) => set(d.key, { mode: e.target.value })} className="input h-8 w-32 py-0 text-[13px]">
                      {(Object.keys(MODE_LABEL) as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
                    </select>
                  )}
                </td>
                <td className="px-6 py-2.5 text-right"><button onClick={() => setOpenKey(open ? null : d.key)} className="text-[12px] text-muted hover:text-ink">{open ? "Close" : "Edit"}</button></td>
              </tr>,
              open && (
                <tr key={`${d.key}-edit`} className="bg-sunken">
                  <td colSpan={5} className="px-6 py-4">
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="block"><span className="mb-1 block text-[12px] text-muted">Short label</span>
                        <input value={o.label ?? d.label} onChange={(e) => set(d.key, { label: e.target.value })} className="input" /></label>
                      <label className="block"><span className="mb-1 block text-[12px] text-muted">Question</span>
                        <input value={o.question ?? d.question} onChange={(e) => set(d.key, { question: e.target.value })} className="input" /></label>
                      <label className="block md:col-span-2"><span className="mb-1 block text-[12px] text-muted">Help text (optional)</span>
                        <input value={o.help ?? d.help ?? ""} onChange={(e) => set(d.key, { help: e.target.value })} className="input" /></label>
                      {d.options && (
                        <div className="md:col-span-2">
                          <span className="mb-1 block text-[12px] text-muted">Option labels (stored values stay fixed so scoring keeps working)</span>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {d.options.map((op) => (
                              <input key={op.value} value={o.optionLabels?.[op.value] ?? op.label} aria-label={`Label for ${op.value}`}
                                onChange={(e) => set(d.key, { optionLabels: { ...o.optionLabels, [op.value]: e.target.value } })} className="input" />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ),
            ];
          })}
          {custom.map((c, i) => (
            <tr key={`c-${i}`}>
              <td className="px-6 py-2.5"><p className="font-medium">{c.label} <span className="font-normal text-muted">(added by team)</span></p><p className="text-[12px] text-muted">{c.question}{c.options ? ` · ${c.options.join(" / ")}` : ""}</p></td>
              <td className="px-3 py-2.5 text-muted">{KIND_LABEL[c.kind]}</td>
              <td className="px-3 py-2.5 text-muted">{c.criterion ? CRITERIA.find((x) => x.key === c.criterion)?.label : "–"}</td>
              <td className="px-3 py-2.5">
                <select value={c.mode} onChange={(e) => setCustom((xs) => xs.map((x, j) => (j === i ? { ...x, mode: e.target.value as Mode } : x)))} className="input h-8 w-32 py-0 text-[13px]">
                  {(Object.keys(MODE_LABEL) as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
                </select>
              </td>
              <td className="px-6 py-2.5 text-right"><button onClick={() => setCustom((xs) => xs.filter((_, j) => j !== i))} className="text-[12px] text-rose-700 dark:text-rose-400">Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-line bg-sunken px-6 py-4">
        <p className="mb-2 text-[12px] font-medium text-ink-soft">Add a question</p>
        <div className="grid gap-2 md:grid-cols-[160px_1fr_130px_140px_150px]">
          <input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Short label" className="input" />
          <input value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} placeholder="Question wording" className="input" />
          <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as CustomQuestion["kind"] })} className="input"><option value="text">Text</option><option value="choice">Choice</option><option value="scale">1–5 scale</option></select>
          <select value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as Mode })} className="input"><option value="if_needed">If needed</option><option value="always">Always</option><option value="later">After sending</option></select>
          <select value={draft.criterion} onChange={(e) => setDraft({ ...draft, criterion: e.target.value })} className="input">{CRITERIA.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          {draft.kind === "choice" && <textarea value={draft.options} onChange={(e) => setDraft({ ...draft, options: e.target.value })} rows={3} placeholder="One option per line" className="input md:col-span-5" />}
        </div>
        <button onClick={addCustom} className="btn btn-secondary mt-2 h-8 text-[13px]">Add</button>
      </div>

      <div className="flex items-center gap-3 border-t border-line px-6 py-4">
        <button onClick={save} disabled={state === "saving"} className="btn btn-primary">{state === "saving" ? "Saving…" : "Save questions"}</button>
        {state === "saved" && <span className="text-[13px] text-muted">Saved. Changes apply to new requests and are recorded in the audit log.</span>}
        {state && !["saving", "saved"].includes(state) && <span className="text-[13px] text-rose-700">{state}</span>}
      </div>
    </section>
  );
}
