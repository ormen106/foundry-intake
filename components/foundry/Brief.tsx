import type { Turn } from "@/lib/intake/controller";
import { displayValue, type FieldDef, type Fields } from "@/lib/intake/schema";
import { hoursPerMonth } from "@/lib/scoring";
import { AiTag } from "@/components/ui";

const LEAD = new Set(["problem", "outcome", "contact"]);

/** The submission as a readable brief. A violet edge marks values the AI extracted (the requester confirmed them on submit). */
export default function Brief({ fields, log, defs }: { fields: Fields; log: Turn[]; defs: FieldDef[] }) {
  const hours = hoursPerMonth(fields);
  const followUps: { q: string; a: string; why?: string }[] = [];
  log.forEach((t, i) => {
    if (t.role === "assistant" && t.extra && log[i + 1]?.role === "user") followUps.push({ q: t.text, a: log[i + 1].text, why: t.reason });
  });
  const facts = defs.filter((d) => !LEAD.has(d.key) && fields[d.key]);
  const ai = (k: string) => fields[k]?.source === "ai";

  return (
    <section className="card overflow-hidden">
      <div className="space-y-5 p-6">
        <div>
          <h3 className="text-[12px] text-muted">Problem</h3>
          <p className="mt-1 text-[16px] leading-relaxed text-pretty whitespace-pre-line">{String(fields.problem?.value ?? "")}</p>
        </div>
        <div>
          <h3 className="text-[12px] text-muted">Desired outcome</h3>
          <p className="mt-1 text-[14px] leading-relaxed text-ink-soft whitespace-pre-line">{String(fields.outcome?.value ?? "")}</p>
        </div>
        {hours != null && <p className="text-[13px] text-muted">Estimated staff time today: <span className="font-semibold text-ink tabular-nums">{hours} h / month</span></p>}
      </div>
      <dl className="grid border-t border-line sm:grid-cols-2">
        {facts.map((d) => (
          <div key={d.key} className={`border-b border-line px-6 py-3 sm:odd:border-r ${ai(d.key) ? "ai-field" : ""}`} title={fields[d.key].quote ? `From: “${fields[d.key].quote}”` : undefined}>
            <dt className="flex items-center gap-2 text-[11px] text-muted">{d.label}{ai(d.key) && <AiTag>{Math.round(fields[d.key].confidence * 100)}%</AiTag>}</dt>
            <dd className="mt-0.5 text-[13px]">{displayValue(d.key, fields[d.key], defs)}</dd>
          </div>
        ))}
      </dl>
      {followUps.length > 0 && (
        <div className="px-6 py-4">
          <h3 className="text-[12px] text-muted">Follow-up questions asked at intake</h3>
          <ul className="mt-2 space-y-2.5">
            {followUps.map((e, i) => (
              <li key={i} className="text-[13px]">
                <p className="text-ink-soft">{e.q} {e.why && <span className="text-muted">({e.why.replace(/\.$/, "")})</span>}</p>
                <p className="font-medium">{e.a}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
