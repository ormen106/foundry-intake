import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFields, getMessages, getOpportunityByToken, openAsk } from "@/lib/db";
import { laterMissing } from "@/lib/intake/ask";
import AskRound from "@/components/intake/AskRound";
import { editorQFor } from "@/lib/intake/editor";
import LaterDetails from "@/components/intake/LaterDetails";
import { displayValue } from "@/lib/intake/schema";
import { getDefs } from "@/lib/questions";
import { REQUESTER_STEPS, requesterStatus } from "@/lib/requester";
import ReplyBox from "@/components/ReplyBox";
import { Thread } from "@/components/ui";

export const metadata: Metadata = { title: "Your request", robots: { index: false } };

export default async function Track({ params }: PageProps<"/track/[token]">) {
  await connection();
  const { token } = await params;
  const o = getOpportunityByToken(token);
  if (!o) notFound();
  const s = requesterStatus(o.stage);
  const messages = getMessages(o.id);
  const f = getFields(o.id);
  const defs = getDefs();
  const offTrack = ["on_hold", "redirected", "rejected"].includes(o.stage);
  const ask = o.stage === "more_info" ? openAsk(o.id) : null;
  const persona = { name: o.requesterName, email: o.requesterEmail };

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <p className="font-mono text-[12px] text-muted">{o.ref}</p>
      <h1 className="mt-1.5 text-[30px] leading-tight font-semibold tracking-tight">{s.title}</h1>
      <p className="mt-2 text-[15px] text-muted">{s.sub}</p>

      <ol className="mt-8 grid grid-cols-4 gap-2" aria-label="Progress">
        {REQUESTER_STEPS.map((label, i) => {
          const done = i < s.step;
          return (
            <li key={label} aria-current={i === s.step - 1 ? "step" : undefined}>
              <div className={`h-1 rounded-full ${done ? (offTrack && i === 1 ? "bg-faint" : "bg-ink") : "bg-line-strong"}`} />
              <p className={`mt-2 text-[12px] ${done ? "text-ink" : "text-muted"}`}>{offTrack && i === 1 ? s.label : label}</p>
            </li>
          );
        })}
      </ol>

      {(messages.length > 0 || o.stage === "more_info") && (
        <section className="mt-10 space-y-5">
          <h2 className="text-[15px] font-semibold">Messages</h2>
          <Thread messages={messages} viewer="requester" />
          {o.stage === "more_info" && (ask ? (
            <>
              <AskRound token={token} questions={ask.questions} byAi={ask.byAi} fields={f} persona={persona} />
              <details className="text-[13px]"><summary className="cursor-pointer text-muted hover:text-ink">Or write a reply instead</summary><div className="mt-3"><ReplyBox token={token} /></div></details>
            </>
          ) : <ReplyBox token={token} />)}
        </section>
      )}

      {!ask && !["redirected", "rejected", "closed"].includes(o.stage) && (
        <LaterDetails token={token} qs={laterMissing(f, defs).map(editorQFor)} fields={f} persona={persona} />
      )}

      <details className="card group mt-10">
        <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 text-[14px] font-medium">
          Your submission
          <span className="text-muted transition group-open:rotate-45" aria-hidden>+</span>
        </summary>
        <dl className="grid border-t border-line sm:grid-cols-2">
          {defs.filter((d) => d.kind !== "contact" && f[d.key]).map((d) => (
            <div key={d.key} className={`border-b border-line px-6 py-3 ${["problem", "outcome"].includes(d.key) ? "sm:col-span-2" : "sm:odd:border-r"}`}>
              <dt className="text-[11px] text-muted">{d.label}</dt>
              <dd className="mt-0.5 text-[13px] whitespace-pre-line">{displayValue(d.key, f[d.key], defs)}</dd>
            </div>
          ))}
        </dl>
      </details>
      <p className="mt-6 text-[12px] text-muted">This page is private to you. Keep the link to check progress.</p>
    </main>
  );
}
