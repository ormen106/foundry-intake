import Link from "next/link";
import { FAST_LANE, STAGES, type FastLaneCategory, type Stage } from "@/lib/config";
import type { Message } from "@/lib/db";
import { QUADRANT_LABEL, type Quadrant } from "@/lib/scoring";

const STAGE_DOT: Record<Stage, string> = {
  new: "bg-indigo-500", more_info: "bg-amber-500", backlog: "bg-sky-500", in_delivery: "bg-violet-500",
  testing: "bg-fuchsia-500", live: "bg-emerald-500", benefits_review: "bg-teal-500", closed: "bg-zinc-400",
  on_hold: "bg-zinc-400", redirected: "bg-cyan-500", rejected: "bg-rose-500",
};
export const stageDot = (s: Stage) => STAGE_DOT[s];

export const stageLabel = (s: Stage, labels?: Partial<Record<Stage, string>>) =>
  labels?.[s] || STAGES.find((x) => x.key === s)?.label || s;

/** Status as a coloured dot plus a word, never colour alone. */
export function StagePill({ stage, labels }: { stage: Stage; labels?: Partial<Record<Stage, string>> }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-ink-soft">
      <span className={`size-1.5 rounded-full ${STAGE_DOT[stage]}`} aria-hidden />
      {stageLabel(stage, labels)}
    </span>
  );
}

/** Marks AI-suggested content. Deliberately small and plain. */
export function AiTag({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <span className={`ai-mark text-[11px] font-medium tracking-wide ${className}`}>AI{children ? <span className="font-normal"> · {children}</span> : null}</span>;
}

export function FastLaneTag({ cat }: { cat: FastLaneCategory }) {
  return <span className="text-[12px] text-ink-soft">Fast lane: {FAST_LANE[cat].label.toLowerCase()}</span>;
}

export function QuadrantTag({ q }: { q: Quadrant | null }) {
  if (!q) return null;
  return <span className="text-[12px] text-muted">{QUADRANT_LABEL[q]}</span>;
}

export function PriorityScore({ value, size = 40 }: { value: number | null; size?: number }) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} title={value == null ? "Not scored" : `Priority ${value} of 100`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-strong)" strokeWidth="2.5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${c * ((value ?? 0) / 100)} ${c}`} />
      </svg>
      <span className="absolute text-[11px] font-semibold tabular-nums">{value ?? "–"}</span>
    </span>
  );
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = s / 60, h = m / 60, d = h / 24;
  if (m < 60) return `${Math.floor(m)}m ago`;
  if (h < 24) return `${Math.floor(h)}h ago`;
  if (d < 30) return `${Math.floor(d)}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
export const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="bg-surface px-5 py-4">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="mt-1 text-[28px] leading-tight font-semibold tabular-nums tracking-tight">{value}</dd>
      {hint && <p className="mt-0.5 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[14px] text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Empty({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="card-flat grid place-items-center px-6 py-14 text-center">
      <p className="font-medium">{title}</p>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </div>
  );
}

export function NoAccess({ need }: { need: string }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">Not available for this role</h1>
      <p className="mt-2 text-sm text-muted">This page requires {need} access. Use the role menu in the header to switch role in this demo.</p>
      <Link href="/" className="btn btn-secondary mt-6">Home</Link>
    </main>
  );
}

const KIND_LABEL: Record<string, string> = {
  advance: "accepted the request", more_info: "asked a question", hold: "put it on hold", redirect: "redirected it",
  reject: "declined it", update: "posted an update", reply: "replied",
};
const PATH_LABEL: Record<string, string> = { ai: "AI draft", ai_edited: "AI draft, edited", ai_steered: "AI draft, steered", ai_auto: "sent automatically" };

export function Thread({ messages, viewer }: { messages: Message[]; viewer: "foundry" | "requester" }) {
  if (!messages.length) return null;
  return (
    <ol className="space-y-4">
      {messages.map((m) => {
        const who = m.role === "foundry" ? (viewer === "foundry" || m.composePath === "ai_auto" ? m.author : "AI Foundry") : viewer === "requester" ? "You" : m.author;
        return (
          <li key={m.id}>
            <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
              <span className="font-medium text-ink">{who}</span>
              <span>{KIND_LABEL[m.kind] ?? m.kind}</span>
              <span>·</span>
              <span>{timeAgo(m.createdAt)}</span>
              {(viewer === "foundry" || m.composePath === "ai_auto") && m.composePath && PATH_LABEL[m.composePath] && <AiTag>{PATH_LABEL[m.composePath].replace("AI draft", "draft").replace(/^draft$/, "draft sent as is")}</AiTag>}
            </p>
            <p className="card-flat mt-1.5 px-4 py-3 text-[14px] leading-relaxed whitespace-pre-line">{m.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
