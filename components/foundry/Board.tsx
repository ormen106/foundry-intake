"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Stage } from "@/lib/config";
import { stageDot } from "@/components/ui";

export type Card = {
  id: number; ref: string; title: string; owner: string | null; priority: number | null; blocked: boolean;
  blockedReason: string | null; stage: Stage; age: number; area: string; quadrant: string | null;
};
type Col = { key: Stage; label: string };

/** Kanban: drag a card to move it (or use its stage menu). Every move is audited. */
export default function Board({ cards: initial, main, side, canMove }: { cards: Card[]; main: Col[]; side: Col[]; canMove: boolean }) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [over, setOver] = useState<Stage | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);

  async function move(id: number, stage: Stage) {
    const card = cards.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    if (stage === "live" && !confirm(`Move ${card.ref} to Live? The requester will be notified.`)) return;
    setNotice(null);
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage, age: 0 } : c)));
    const res = await fetch(`/api/opportunities/${id}/stage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage }) });
    if (!res.ok) {
      // Refused (e.g. no business owner or DPIA yet): put the card back and say why.
      setCards((cs) => cs.map((c) => (c.id === id ? card : c)));
      setNotice({ id, text: `${card.ref}: ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? "move refused"}` });
    }
    router.refresh();
  }

  const column = (col: Col, compact = false) => {
    const list = cards.filter((c) => c.stage === col.key).sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1));
    return (
      <section key={col.key}
        onDragOver={(e) => { if (canMove) { e.preventDefault(); setOver(col.key); } }}
        onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
        onDrop={(e) => { e.preventDefault(); setOver(null); if (drag != null) void move(drag, col.key); }}
        className={`flex min-w-[250px] flex-col rounded-2xl p-2 transition ${over === col.key ? "bg-sunken shadow-[inset_0_0_0_1px_var(--line-strong)]" : "bg-sunken/60"} ${compact ? "" : "min-h-[420px]"}`}>
        <h2 className="flex items-center justify-between px-2 pt-1 pb-2 text-[12px] font-medium text-ink-soft">
          <span className="flex items-center gap-2"><span className={`size-1.5 rounded-full ${stageDot(col.key)}`} />{col.label}</span>
          <span className="text-muted tabular-nums">{list.length}</span>
        </h2>
        <ul className="space-y-2">
          {list.map((c) => (
            <li key={c.id} draggable={canMove} onDragStart={() => setDrag(c.id)} onDragEnd={() => setDrag(null)}
              className={`group rounded-xl bg-surface p-3 shadow-[var(--shadow-1)] transition hover:shadow-[var(--shadow-2)] ${canMove ? "cursor-grab active:cursor-grabbing" : ""} ${drag === c.id ? "opacity-50" : ""}`}>
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span className="font-mono">{c.ref}</span>
                <span className="tabular-nums">{c.priority ?? "–"}</span>
              </div>
              <Link href={`/foundry/o/${c.id}`} className="mt-1 line-clamp-2 block text-[13px] leading-snug font-medium hover:underline">{c.title}</Link>
              {c.blocked && <p className="mt-2 text-[11px] text-rose-700 dark:text-rose-400">Blocked: {c.blockedReason ?? "–"}</p>}
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted">
                <span className="truncate">{c.owner ?? "No owner"} · {c.area}</span>
                <span className={`tabular-nums ${c.age >= 14 ? "text-amber-700 dark:text-amber-400" : ""}`}>{c.age}d</span>
              </div>
              {canMove && (
                <select aria-label={`Move ${c.ref}`} value={c.stage} onChange={(e) => move(c.id, e.target.value as Stage)}
                  className="mt-2 hidden h-7 w-full rounded-md bg-sunken px-1.5 text-[11px] text-ink-soft group-focus-within:block group-hover:block">
                  {[...main, ...side].map((s) => <option key={s.key} value={s.key}>Move to {s.label}</option>)}
                </select>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div>
      <p role="alert" className={notice ? "well mb-4 px-4 py-3 text-[13px]" : "sr-only"}>
        {notice && <>{notice.text} <Link href={`/foundry/o/${notice.id}`} className="underline underline-offset-2">Open it to complete the checklist</Link></>}
      </p>
      <div className="-mx-6 overflow-x-auto px-6 pb-4"><div className="flex gap-3">{main.map((c) => column(c))}</div></div>
      <h3 className="mt-6 mb-3 text-[12px] text-muted">Side lanes</h3>
      <div className="grid gap-3 md:grid-cols-3">{side.map((c) => column(c, true))}</div>
    </div>
  );
}
