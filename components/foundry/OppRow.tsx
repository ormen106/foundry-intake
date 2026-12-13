import Link from "next/link";
import { FAST_LANE, OUTCOMES, type Outcome } from "@/lib/config";
import type { Opportunity } from "@/lib/db";
import { QUADRANT_LABEL } from "@/lib/scoring";
import { daysSince, PriorityScore, StagePill, timeAgo } from "@/components/ui";

export default function OppRow({ o, suggestion, replied, aiAsked, joined = 0 }: { o: Opportunity; suggestion?: Outcome | null; replied?: boolean; aiAsked?: boolean; joined?: number }) {
  const age = daysSince(o.stageChangedAt);
  const meta = [o.ref, o.businessArea, o.requesterName, o.quadrant && QUADRANT_LABEL[o.quadrant], o.fastLane && `Fast lane: ${FAST_LANE[o.fastLane].label.toLowerCase()}`].filter(Boolean);
  return (
    <li>
      <Link href={`/foundry/o/${o.id}`} className="group flex items-center gap-4 px-4 py-3 transition hover:bg-sunken">
        <PriorityScore value={o.priority} size={36} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[14px] font-medium sm:line-clamp-1">
            {o.title}
            {replied && <span className="ml-2 text-[12px] font-normal text-accent">Reply received</span>}
            {aiAsked && <span className="ai-mark ml-2 text-[12px] font-normal">AI asked questions</span>}
            {joined > 0 && <span className="ml-2 text-[12px] font-normal text-accent">+{joined} joined</span>}
            {o.blocked && <span className="ml-2 text-[12px] font-normal text-rose-700 dark:text-rose-400">Blocked</span>}
          </p>
          <p className="mt-0.5 truncate text-[12px] text-muted">{meta.join(" · ")}</p>
        </div>
        <div className="hidden w-36 text-right text-[12px] text-muted md:block">
          {o.triageStatus === "pending" ? "Assessing…" : suggestion ? <>AI suggests <span className="text-ink-soft">{OUTCOMES.find((x) => x.key === suggestion)?.label.toLowerCase()}</span></> : null}
        </div>
        <div className="w-24 shrink-0 text-right sm:w-28">
          <StagePill stage={o.stage} />
          <p className={`mt-0.5 text-[12px] tabular-nums ${age >= 5 && ["new", "more_info"].includes(o.stage) ? "text-amber-700 dark:text-amber-400" : "text-muted"}`}>{timeAgo(o.stageChangedAt)}</p>
        </div>
      </Link>
    </li>
  );
}
