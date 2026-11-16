import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { currentActor } from "@/lib/auth";
import { getMessages, listByRequester } from "@/lib/db";
import { requesterStatus } from "@/lib/requester";
import { PageHead, stageDot, timeAgo } from "@/components/ui";

export const metadata: Metadata = { title: "My requests" };

export default async function Me() {
  await connection();
  const actor = await currentActor();
  const mine = listByRequester(actor.email);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <PageHead title="My requests" sub={`Requests submitted by ${actor.name}.`}>
        <Link href="/new" className="btn btn-primary">New request</Link>
      </PageHead>
      {mine.length ? (
        <ul className="card mt-8 divide-y divide-line overflow-hidden">
          {mine.map((o) => {
            const s = requesterStatus(o.stage);
            const last = getMessages(o.id).at(-1);
            return (
              <li key={o.id}>
                <Link href={`/track/${o.token}`} className="block px-5 py-4 transition hover:bg-sunken">
                  <div className="flex items-center justify-between gap-4 text-[12px] text-muted">
                    <span className="font-mono">{o.ref} · {timeAgo(o.createdAt)}</span>
                    <span className={`flex items-center gap-1.5 ${o.stage === "more_info" ? "font-medium text-ink" : ""}`}><span className={`size-1.5 rounded-full ${stageDot(o.stage)}`} />{o.stage === "more_info" ? "Question for you" : s.label}</span>
                  </div>
                  <p className="mt-1 text-[15px] font-medium">{o.title}</p>
                  {last && <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{last.role === "foundry" ? "Foundry: " : "You: "}{last.body}</p>}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card-flat mt-8 px-6 py-12 text-center">
          <p className="font-medium">No requests yet</p>
          <p className="mt-1 text-[13px] text-muted">Describe a task that is manual, repetitive or error-prone. It takes two to three minutes.</p>
        </div>
      )}
    </main>
  );
}
