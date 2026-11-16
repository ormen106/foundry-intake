import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { getMessages, getTriage, listOpportunities, type Opportunity } from "@/lib/db";
import OppRow from "@/components/foundry/OppRow";
import { Empty, NoAccess, PageHead } from "@/components/ui";

export const metadata: Metadata = { title: "Inbox" };

const TABS = [
  { key: "decide", label: "Awaiting decision", test: (o: Opportunity) => o.stage === "new" },
  { key: "waiting", label: "Awaiting requester", test: (o: Opportunity) => o.stage === "more_info" },
  { key: "hold", label: "On hold", test: (o: Opportunity) => o.stage === "on_hold" },
  { key: "all", label: "All", test: () => true },
];

export default async function Inbox({ searchParams }: PageProps<"/foundry/inbox">) {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "foundry")) return <NoAccess need="Foundry team" />;
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const sort = sp.sort === "recent" ? "recent" : "priority";
  const all = listOpportunities();
  let rows = all.filter(tab.test);
  if (sort === "priority") rows = [...rows].sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1));
  const fast = all.filter((o) => o.stage === "new" && o.fastLane).length;

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10">
      <PageHead title="Inbox" sub="Requests sorted by priority score (0–100, from the five criteria and the weights set in Admin).">
        {fast > 0 && <Link href="/foundry/fast-lane" className="btn btn-secondary">Fast lane ({fast})</Link>}
      </PageHead>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex rounded-lg bg-sunken p-0.5 text-[13px]" aria-label="Filter">
          {TABS.map((t) => {
            const n = all.filter(t.test).length;
            const on = t.key === tab.key;
            return (
              <Link key={t.key} href={`/foundry/inbox?tab=${t.key}&sort=${sort}`} aria-current={on ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 whitespace-nowrap transition ${on ? "bg-surface font-medium text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink"}`}>
                {t.label} <span className="text-muted tabular-nums">{n}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 text-[12px] text-muted">
          Sort
          {(["priority", "recent"] as const).map((k) => (
            <Link key={k} href={`/foundry/inbox?tab=${tab.key}&sort=${k}`} className={`capitalize ${sort === k ? "font-medium text-ink" : "hover:text-ink"}`}>{k}</Link>
          ))}
        </div>
      </div>

      <div className="mt-4">
        {rows.length ? (
          <ul className="card divide-y divide-line overflow-hidden">
            {rows.map((o) => <OppRow key={o.id} o={o} suggestion={getTriage(o.id)?.data.suggestedOutcome} replied={o.stage === "new" && getMessages(o.id).at(-1)?.role === "requester"} />)}
          </ul>
        ) : (
          <Empty title="No requests in this view" />
        )}
      </div>
    </main>
  );
}
