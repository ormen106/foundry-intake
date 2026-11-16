import type { Metadata } from "next";
import { connection } from "next/server";
import { can, currentActor } from "@/lib/auth";
import { getKV, getSettings } from "@/lib/db";
import { metrics } from "@/lib/metrics";
import { PairedBars } from "@/components/charts";
import GovSummary from "@/components/GovSummary";
import PrintButton from "@/components/PrintButton";
import { NoAccess, Stat, stageLabel } from "@/components/ui";
import type { GovSummary as S } from "@/lib/governance";
import type { Stage } from "@/lib/config";

export const metadata: Metadata = { title: "Governance report" };

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

export default async function Governance() {
  await connection();
  const actor = await currentActor();
  if (!can(actor.role, "governance")) return <NoAccess need="governance" />;
  const m = metrics();
  const labels = getSettings().stageLabels;
  const delivered = m.opps.filter((o) => ["live", "benefits_review", "closed"].includes(o.stage));
  const period = new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const pipeline: Stage[] = ["new", "more_info", "backlog", "in_delivery", "testing", "live", "benefits_review", "closed", "on_hold"];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 print:py-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">Finance &amp; Infrastructure Panel · {period}</p>
          <h1 className="mt-1.5 text-[28px] font-semibold tracking-tight">AI Foundry pipeline and benefits</h1>
        </div>
        <PrintButton />
      </div>

      <div className="mt-8">
        <GovSummary summary={getKV<S>("gov_summary")} canPrepare={can(actor.role, "decide")} />
      </div>

      <dl className="card mt-6 grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4">
        <Stat label="Staff hours per month, realised" value={Math.round(m.benefits.actHours)} hint={`${Math.round(m.benefits.estHours)} estimated in pipeline`} />
        <Stat label="£ per year, realised" value={gbp(m.benefits.actGbp)} hint={`${gbp(m.benefits.estGbp)} estimated`} />
        <Stat label="Delivered" value={m.delivered} hint={`${m.inDelivery} in delivery · ${m.blocked} blocked`} />
        <Stat label="Median days to decision" value={m.medianDaysToDecision?.toFixed(1) ?? "–"} hint={`${m.needsDecision} awaiting decision`} />
      </dl>
      <p className="mt-2 text-xs text-muted">Totals use the realised figure where one has been measured and the estimate otherwise, never both. Estimates count only once work is accepted.</p>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section className="card p-6">
          <h2 className="text-[15px] font-semibold">Staff hours per month by business area</h2>
          <p className="mb-4 text-xs text-muted">Estimated vs realised, accepted work only</p>
          <PairedBars unit=" h" rows={m.byArea.filter((a) => a.estHours || a.actHours).map((a) => ({ label: a.area, a: a.estHours, b: a.actHours }))} />
        </section>
        <section className="card p-6">
          <h2 className="text-[15px] font-semibold">Pipeline</h2>
          <p className="mb-4 text-xs text-muted">Opportunities at each stage</p>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {pipeline.map((s) => (
                <tr key={s}><td className="py-1.5 text-ink-soft">{stageLabel(s, labels)}</td><td className="py-1.5 text-right font-medium tabular-nums">{m.byStage[s]}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="card mt-6 overflow-hidden">
        <h2 className="px-6 pt-5 text-[15px] font-semibold">Benefits by category</h2>
        <p className="px-6 pb-3 text-xs text-muted">The six Foundry categories. Staff time is the primary measure, then financial.</p>
        <table className="w-full text-sm">
          <thead><tr className="border-y border-line bg-sunken text-left text-[11px] text-muted">
            <th className="px-6 py-2 font-medium">Category</th><th className="px-3 py-2 text-right font-medium">Estimated</th><th className="px-3 py-2 text-right font-medium">Realised</th><th className="px-6 py-2 text-right font-medium">Opportunities</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {m.byCategory.map((c) => (
              <tr key={c.key}>
                <td className="px-6 py-2.5 font-medium">{c.label}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{c.key === "efficiency" ? `${Math.round(c.estHours)} h/mo` : c.key === "financial" ? gbp(c.estGbp) : "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{c.key === "efficiency" ? `${Math.round(c.actHours)} h/mo` : c.key === "financial" ? gbp(c.actGbp) : "—"}</td>
                <td className="px-6 py-2.5 text-right text-muted tabular-nums">{c.key === "efficiency" || c.key === "financial" ? "" : `${c.mentions} with a qualitative benefit`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card mt-6 p-6">
        <h2 className="text-[15px] font-semibold">Recently delivered</h2>
        <ul className="mt-3 divide-y divide-line text-sm">
          {delivered.length ? delivered.slice(0, 6).map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-4 py-2.5">
              <span><span className="font-mono text-xs text-muted">{o.ref}</span> · {o.title}</span>
              <span className="shrink-0 text-xs text-muted">{o.businessArea}</span>
            </li>
          )) : <li className="py-3 text-muted">Nothing delivered yet this period.</li>}
        </ul>
      </section>
      <p className="mt-6 text-center text-xs text-muted">Prototype, test data. Generated {new Date().toLocaleDateString("en-GB")}</p>
    </main>
  );
}
