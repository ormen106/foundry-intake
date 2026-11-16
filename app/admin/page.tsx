import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { getSettings, listAudit, refOf } from "@/lib/db";
import { aiStatus } from "@/lib/ai/provider";
import { BASE_FIELDS } from "@/lib/intake/schema";
import { getBank } from "@/lib/questions";
import QuestionBankEditor from "@/components/QuestionBankEditor";
import SettingsForm from "@/components/SettingsForm";
import { NoAccess, PageHead, timeAgo } from "@/components/ui";

export const metadata: Metadata = { title: "Admin" };

export default async function Admin() {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "admin")) return <NoAccess need="system admin" />;
  const ai = await aiStatus();
  const log = listAudit({ limit: 60 });
  const status = ai.mode === "off" ? "Switched off" : ai.mode === "mock" ? "Simulator (rule-based)" : ai.reachable ? "Connected" : "Unreachable, using simulator";

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <PageHead title="Admin" sub="Settings that change how intake, scoring and the pipeline behave. Every change is recorded in the audit log." />

      <section className="card mt-8 p-6">
        <h2 className="text-[15px] font-semibold">AI provider</h2>
        <dl className="mt-3 grid gap-x-8 gap-y-1.5 text-[13px] sm:grid-cols-[140px_1fr]">
          <dt className="text-muted">Status</dt><dd className="flex items-center gap-2"><span className={`size-1.5 rounded-full ${ai.mode !== "auto" ? "bg-zinc-400" : ai.reachable ? "bg-emerald-500" : "bg-amber-500"}`} />{status}</dd>
          <dt className="text-muted">Endpoint</dt><dd className="font-mono text-[12px]">{ai.baseUrl}</dd>
          <dt className="text-muted">Fast model</dt><dd className="font-mono text-[12px]">{ai.fast}</dd>
          <dt className="text-muted">Assessment model</dt><dd className="font-mono text-[12px]">{ai.heavy}</dd>
          <dt className="text-muted">Embeddings</dt><dd className="font-mono text-[12px]">{ai.embed}</dd>
        </dl>
        <p className="mt-3 text-[12px] text-muted">Change provider with environment variables (AI_BASE_URL, AI_*_MODEL, AI_MODE). No code changes are needed.</p>
      </section>

      <div className="mt-6"><SettingsForm initial={getSettings()} /></div>
      <div className="mt-6"><QuestionBankEditor base={BASE_FIELDS} bank={getBank()} /></div>

      <section className="card mt-6 overflow-hidden">
        <h2 className="px-6 pt-5 pb-3 text-[15px] font-semibold">Audit log</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="border-y border-line bg-sunken text-left text-[11px] text-muted">
              <th className="px-6 py-2 font-normal">When</th><th className="px-3 py-2 font-normal">Who</th><th className="px-3 py-2 font-normal">Action</th><th className="px-3 py-2 font-normal">Item</th><th className="px-6 py-2 font-normal">Detail</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {log.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="px-6 py-2 whitespace-nowrap text-muted">{timeAgo(a.createdAt)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{a.actor}<span className="block text-[11px] text-muted">{a.role}</span></td>
                  <td className="px-3 py-2 font-mono text-[12px]">{a.action}</td>
                  <td className="px-3 py-2">{a.opportunityId ? <Link href={`/foundry/o/${a.opportunityId}`} className="font-mono text-[12px] hover:underline">{refOf(a.opportunityId)}</Link> : "–"}</td>
                  <td className="max-w-md truncate px-6 py-2 font-mono text-[11px] text-muted" title={JSON.stringify(a.detail)}>{JSON.stringify(a.detail)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
