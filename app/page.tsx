import Link from "next/link";

const STEPS = [
  { t: "Describe the problem", d: "Write it in your own words. We pick out the details as you go and only ask about what’s missing. If a similar request already exists, you can join it." },
  { t: "Assessment and decision", d: "The Foundry team scores the request against five criteria and replies with a decision and the reason for it." },
  { t: "Progress and results", d: "A private link shows the status of your request, from decision through delivery." },
];

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto w-full max-w-5xl px-6 pt-20 pb-14 lg:pt-28">
        <p className="text-[13px] text-muted">LSBU Digital · AI Foundry</p>
        <h1 className="mt-3 max-w-3xl text-[44px] leading-[1.05] font-semibold tracking-tight text-balance sm:text-[60px]">
          Submit a process that could work better
        </h1>
        <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-muted">
          Tell the AI Foundry about a task that is manual, repetitive or error-prone. You don’t need to know what the solution is. Most requests take two to three minutes.
        </p>
        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link href="/new" className="btn btn-primary btn-lg">Start a request</Link>
          <Link href="/me" className="btn btn-secondary btn-lg">View my requests</Link>
        </div>
      </section>

      <section className="mx-auto w-full max-w-5xl px-6 pb-24">
        <ol className="card grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
          {STEPS.map((s, i) => (
            <li key={s.t} className="p-6">
              <p className="font-mono text-[12px] text-muted">0{i + 1}</p>
              <p className="mt-3 text-[15px] font-semibold">{s.t}</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-muted">
          AI is used to read your answers and to prepare drafts for the Foundry team. It does not make decisions or reply to you; a member of the team does. Please don’t include personal or confidential data.
        </p>
      </section>
    </main>
  );
}
