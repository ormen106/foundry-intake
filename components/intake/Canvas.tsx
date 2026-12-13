"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { hasAmount } from "@/lib/intake/amount";
import { followUpsUsed, isComplete, MIN_CONFIDENCE, missingFields, type IntakeState } from "@/lib/intake/controller";
import type { CanvasInput } from "@/lib/intake/canvas";
import { laterMissing } from "@/lib/intake/ask";
import { fieldDef, type FieldDef, type Fields } from "@/lib/intake/schema";
import { sentence } from "@/lib/intake/sentence";
import { stripFor } from "@/lib/intake/strip";
import { hoursPerYear, WORK_WEEK_HOURS } from "@/lib/scoring";
import { editorQFor } from "@/lib/intake/editor";
import FieldEditor, { type EditorQ } from "./FieldEditor";
import LaterDetails from "./LaterDetails";
import LiveCard from "./LiveCard";
import ProcessStrip from "./ProcessStrip";

const STORE = "foundry-canvas-v1";
const READ_AFTER_MS = 1400;
type Persona = { name: string; email: string };
type Busy = false | "reading" | "saving" | "checking" | "sending";
type Similar = { id: number; ref: string; title: string; team: string; businessArea: string };

function loadDraft(): IntakeState | null {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as IntakeState) : null;
  } catch {
    return null;
  }
}

const fmt = (n: number) => n.toLocaleString("en-GB");

/** The question for a field or an AI follow-up, ready for the editor. */
function editorFor(id: string, s: IntakeState, defs: FieldDef[]): (EditorQ & { reason?: string }) | null {
  if (id.startsWith("extra-")) {
    const e = s.extras[Number(id.slice(6))];
    if (!e) return null;
    return {
      id, title: e.question, kind: e.type === "choice" ? "choice" : e.type === "scale" ? "scale" : "text",
      options: e.options?.map((o) => ({ value: o, label: o })), scale: e.scale, allowUnsure: true, reason: e.reason,
    };
  }
  const d = fieldDef(id, defs);
  if (!d) return null;
  return {
    id: d.key, title: d.question, kind: d.kind, help: d.help, options: d.options, exclusive: d.exclusive, scale: d.scale,
    placeholder: d.placeholder, allowUnsure: d.kind === "text" && !["problem", "outcome", "team"].includes(d.key),
    amount: hasAmount(d.key), reason: s.activated?.find((a) => a.key === d.key)?.reason,
  };
}

/**
 * The intake canvas: write first, then fill the gaps in any order.
 * The sentence reads the record back in plain English; tinted blanks were filled
 * by the AI from the person's own words and can be kept or changed.
 */
export default function Canvas({ persona, defs }: { persona: Persona; defs: FieldDef[] }) {
  const [s, setS] = useState<IntakeState | null>(() => loadDraft());
  const [draft, setDraft] = useState(() => String(loadDraft()?.fields.problem?.value ?? ""));
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: string; token?: string; title?: string; joined?: boolean; year: number | null; later?: { qs: EditorQ[]; fields: Fields } } | null>(null);
  const [similar, setSimilar] = useState<Similar | null>(null);
  const [separate, setSeparate] = useState(false);
  const [editingContact, setEditingContact] = useState(false);

  // Changes are applied one at a time, each to the latest draft, so a slow read never loses an answer.
  const stateRef = useRef<IntakeState | null>(s);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const sentText = useRef(String(s?.fields.problem?.value ?? ""));

  const send = useCallback((input: CanvasInput | null, mode: Busy = "saving") => {
    queue.current = queue.current.then(async () => {
      setBusy(mode);
      setError(null);
      try {
        const res = await fetch("/api/intake/canvas", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: stateRef.current, input }),
        });
        const data = await res.json().catch(() => ({ error: "Couldn't reach the Foundry just now." }));
        if (!res.ok || !data.state) throw new Error(data.error ?? "Something went wrong.");
        stateRef.current = data.state;
        setS(data.state);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setBusy(false);
      }
    });
    return queue.current;
  }, []);

  // A fresh draft.
  useEffect(() => {
    if (!stateRef.current) void send(null);
  }, [send]);

  useEffect(() => {
    if (s && !done) try { sessionStorage.setItem(STORE, JSON.stringify(s)); } catch {}
  }, [s, done]);

  // Read the writing a moment after the person stops typing.
  const read = useCallback(() => {
    const text = draft.trim();
    if (text === sentText.current) return;
    sentText.current = text;
    // If the read failed, let the next pause or blur try again.
    void send({ kind: "write", text }, "reading").then(() => {
      if (String(stateRef.current?.fields.problem?.value ?? "") !== text) sentText.current = "";
    });
  }, [draft, send]);
  useEffect(() => {
    if (draft.trim().length < 20) return;
    const t = setTimeout(read, READ_AFTER_MS);
    return () => clearTimeout(t);
  }, [draft, read]);

  const fields = s?.fields ?? {};
  const hasProblem = !!fields.problem;
  const shapeDef = fieldDef("shape", defs);
  const missing = s ? missingFields(s, defs) : [];
  const gaps = [
    ...(hasProblem && shapeDef && shapeDef.mode !== "off" && !fields.shape ? ["shape"] : []),
    ...missing.filter((d) => d.key !== "problem").map((d) => d.key),
  ];
  const openExtra = s?.extras.findIndex((e) => e.answer === undefined) ?? -1;
  const next = gaps[0] ?? (openExtra >= 0 ? `extra-${openExtra}` : null);
  const active = editingContact ? "contact" : selected ?? (hasProblem ? next : null);
  const q = s && active ? editorFor(active, s, defs) : null;
  // Staff time counts only values that are really filled in (not low-confidence guesses).
  const sure = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.source !== "ai" || v.confidence >= MIN_CONFIDENCE));
  const year = sure.frequency && sure.duration ? hoursPerYear(sure) : null;
  const allIn = hasProblem && !gaps.length && openExtra < 0;
  const checking = s && allIn && s.level >= 2 && s.readiness !== "ready";
  const ready = allIn && !checking;

  // Once every detail is in, ask (once per change) whether triage needs anything else.
  const asked = useRef("");
  useEffect(() => {
    if (!s || !checking || busy) return;
    const key = `${s.extras.length}:${s.activated?.length ?? 0}:${followUpsUsed(s)}`;
    if (asked.current === key) return;
    asked.current = key;
    void send({ kind: "followUp" }, "checking");
  }, [s, checking, busy, send]);

  // When everything is in, look once for a very similar request already with the Foundry.
  const similarKey = ready ? `${fields.problem?.value ?? ""}|${fields.outcome?.value ?? ""}` : "";
  const checkedFor = useRef("");
  useEffect(() => {
    if (!similarKey || checkedFor.current === similarKey) return;
    checkedFor.current = similarKey;
    const { problem, outcome } = stateRef.current?.fields ?? {};
    fetch("/api/intake/similar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: { problem, outcome } }) })
      .then((r) => r.json())
      .then((d: { match: Similar | null }) => { setSimilar(d.match ?? null); setSeparate(false); })
      .catch(() => setSimilar(null));
  }, [similarKey]);

  /** Make sure the reply-to details are in the draft (the signed-in person, unless changed). */
  async function withContact() {
    if (!stateRef.current?.fields.contact) await send({ kind: "answer", field: "contact", value: [persona.name, persona.email] });
    await queue.current;
    return stateRef.current;
  }

  async function join() {
    if (!similar) return;
    setBusy("sending");
    const state = await withContact();
    setBusy("sending");
    const res = await fetch("/api/intake/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state, id: similar.id }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't join. You can send yours separately.");
    try { sessionStorage.removeItem(STORE); } catch {}
    setDone({ ref: data.ref, title: data.title, joined: true, year: state ? hoursPerYear(state.fields) : null });
  }

  function answer(value: unknown) {
    if (!q) return;
    setSelected(null);
    setEditingContact(false);
    if (q.id.startsWith("extra-")) return void send({ kind: "extra", index: Number(q.id.slice(6)), answer: String(value) });
    void send({ kind: "answer", field: q.id, value });
  }

  async function submit() {
    if (!s) return;
    setBusy("sending");
    const state = await withContact();
    if (!state || !isComplete(state, defs)) return setError("A detail is missing. Check the summary.");
    setBusy("sending");
    const res = await fetch("/api/opportunities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't send. Please try again.");
    try { sessionStorage.removeItem(STORE); } catch {}
    setDone({ ...data, year: hoursPerYear(state.fields), later: { qs: laterMissing(state.fields, defs).map(editorQFor), fields: state.fields } });
  }

  function startOver() {
    try { sessionStorage.removeItem(STORE); } catch {}
    stateRef.current = null;
    sentText.current = "";
    setDraft("");
    setSelected(null);
    setS(null);
    void send(null);
  }

  if (done) return <Done code={done.ref} token={done.token} title={done.title} joined={done.joined} name={persona.name} year={done.year} later={done.later} persona={persona} />;

  const aiOn = (s?.level ?? 0) >= 1;
  const learned = (s?.learned ?? []).filter((k) => fields[k]);
  const pieces = sentence(fields, defs);
  const strip = stripFor(fields, defs);
  const left = gaps.length + (openExtra >= 0 ? 1 : 0);
  const contact = fields.contact?.value as string[] | undefined;

  return (
    <main className="flex flex-1 flex-col">
      <div className="mx-auto grid w-full max-w-[1320px] flex-1 gap-10 px-6 py-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-14 lg:py-14">
        <section className="flex min-w-0 flex-col" aria-label="Your request">
          <h1 className="max-w-3xl text-[36px] leading-[1.1] font-semibold tracking-tight text-balance sm:text-[46px]">What&apos;s the task that eats your time?</h1>
          <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted">
            {aiOn
              ? "Write it however you like: what happens, who does it, how often, what goes wrong. We'll pick out the details as you go."
              : "Write it however you like: what happens, who does it and what goes wrong. You'll fill in the details next."}
          </p>

          {/* 1. The writing box */}
          <div className="card-flat mt-6 p-1.5 focus-within:shadow-[0_0_0_1px_var(--accent),0_0_0_4px_rgb(67_56_202/0.14)]">
            <textarea autoFocus={!hasProblem} rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={read}
              placeholder="e.g. Every Monday three of us copy enrolment numbers from four spreadsheets into one report. It takes most of the morning and we often get typos."
              aria-label="Describe the task" maxLength={3000}
              className="w-full resize-none bg-transparent px-3 py-2.5 text-[17px] leading-relaxed outline-none placeholder:text-faint" />
          </div>
          <p className="mt-2 flex min-h-[20px] flex-wrap items-center gap-2 text-[13px] text-muted" aria-live="polite">
            {error && !ready ? <span className="text-rose-700 dark:text-rose-400">{error} Your writing is kept; try again in a moment.</span>
              : busy === "reading" ? <><span className="spinner" /> Reading what you wrote…</>
              : learned.length ? <><span className="ai-mark font-medium">Picked up from your writing:</span> {learned.map((k) => fieldDef(k, defs)?.label).join(", ")}. Keep or change them below.</>
              : !hasProblem && draft.trim().length > 0 && draft.trim().length < 20 ? "Keep going: a sentence or two is plenty."
              : "Please don't include real names or personal data."}
          </p>

          {/* 2. The live sentence */}
          {hasProblem && (
            <div className="card animate-rise mt-6 p-5">
              <p className="text-[12px] font-medium text-muted">Here&apos;s what we have</p>
              <p className="mt-2 text-[20px] leading-[1.9] text-balance">
                {pieces.map((p, i) => p.kind === "text" ? <span key={i}>{p.text}</span> : (
                  <Blank key={i} text={p.text} placeholder={p.placeholder} fv={fields[p.field]}
                    active={active === p.field} disabled={busy === "sending"}
                    onOpen={() => { setEditingContact(false); setSelected(p.field); }}
                    onKeep={() => void send({ kind: "confirm", field: p.field })} />
                ))}
              </p>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-[14px] text-muted" aria-live="polite">
                {year != null && year > 0 ? (
                  <>
                    <span className="text-[17px] font-semibold text-ink tabular-nums">About {fmt(year)} hours a year</span>
                    {year >= WORK_WEEK_HOURS && <span>roughly {Math.round(year / WORK_WEEK_HOURS)} working {Math.round(year / WORK_WEEK_HOURS) === 1 ? "week" : "weeks"} of staff time</span>}
                  </>
                ) : fields.frequency?.value === "once" ? "A one-off task." : "Fill in how often and how long to see the time it takes."}
              </p>
              {strip && <ProcessStrip strip={strip} year={year} />}
            </div>
          )}

          {/* 3. The current question */}
          {hasProblem && q && (
            <div key={q.id} className="animate-rise mt-6">
              <div className="mb-2 flex flex-wrap items-center gap-3 text-[12px] text-muted">
                {selected || editingContact ? <span>Changing: {fieldDef(q.id, defs)?.label ?? "follow-up"}</span>
                  : q.reason ? <span>A quick follow-up</span>
                  : <span className="tabular-nums">{left === 1 ? "Last detail" : `${left} details to go`}</span>}
                {(selected || editingContact) && <button onClick={() => { setSelected(null); setEditingContact(false); }} className="underline-offset-2 hover:text-ink hover:underline">Done</button>}
              </div>
              {q.reason && <p className="mb-2 text-[13px] text-muted"><span className="ai-mark font-medium">Why we ask:</span> {q.reason}</p>}
              <h2 className="text-[24px] leading-snug font-semibold tracking-tight text-balance">{q.title}</h2>
              {q.help && <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-muted">{q.help}</p>}
              <div className="mt-4 max-w-3xl">
                <FieldEditor key={q.id + (fields[q.id]?.source ?? "")} q={q} fv={fields[q.id]} fields={fields} busy={!!busy} persona={persona} onAnswer={answer} />
              </div>
              {fields[q.id]?.source === "ai" && fields[q.id].confidence >= MIN_CONFIDENCE && (
                <button onClick={() => { setSelected(null); void send({ kind: "confirm", field: q.id }); }} className="btn btn-ghost mt-3">Keep the suggested answer</button>
              )}
              {q.id.startsWith("extra-") && !busy && <button onClick={() => answer("Skipped")} className="btn btn-ghost mt-3">Skip</button>}
            </div>
          )}

          {/* 4. Follow-up check, then send */}
          {checking && !q && (
            <p className="mt-6 flex items-center gap-2 text-[14px] text-muted"><span className="spinner" /> Checking whether the Foundry needs anything else…</p>
          )}
          {ready && !q && similar && !separate && (
            <div className="card-lift animate-rise mt-6 p-5">
              <p className="text-[12px] font-medium text-muted">Something similar is already with the Foundry</p>
              <h2 className="mt-1 text-[20px] leading-snug font-semibold tracking-tight text-balance">{similar.title}</h2>
              <p className="mt-1 text-[13px] text-muted"><span className="font-mono">{similar.ref}</span> · raised by {similar.team || similar.businessArea}</p>
              <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink-soft">
                Joining adds your team and your {year != null && year > 0 ? <span className="font-semibold text-ink">{fmt(year)} hours a year</span> : "time"} to it. One request backed by several teams usually moves faster than separate ones.
              </p>
              {error && <p className="mt-3 text-sm text-rose-700 dark:text-rose-400">{error}</p>}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button onClick={join} disabled={!!busy} className="btn btn-primary btn-lg">{busy === "sending" ? "Joining…" : "Join it"}</button>
                <button onClick={() => setSeparate(true)} disabled={!!busy} className="btn btn-secondary">Send mine separately</button>
              </div>
            </div>
          )}
          {ready && !q && (!similar || separate) && (
            <div className="card-lift animate-rise mt-6 p-5">
              <h2 className="text-[22px] font-semibold tracking-tight">Ready to send</h2>
              <p className="mt-1 text-[14px] text-muted">
                We&apos;ll reply to <span className="text-ink">{contact?.[0] ?? persona.name}</span> at <span className="text-ink">{contact?.[1] ?? persona.email}</span>.{" "}
                <button onClick={() => setEditingContact(true)} className="underline underline-offset-2 hover:text-ink">Change</button>
              </p>
              {error && <p className="mt-3 text-sm text-rose-700 dark:text-rose-400">{error}</p>}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button onClick={submit} disabled={!!busy} className="btn btn-primary btn-lg">{busy === "sending" ? "Sending…" : "Send it to the Foundry"}</button>
                <span className="text-[12px] text-muted">A person reads every request before anything is decided.</span>
              </div>
            </div>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-12 text-sm">
            {hasProblem ? <button onClick={startOver} disabled={!!busy} className="btn btn-ghost">Start again</button> : <span />}
          </div>
        </section>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          {s && <LiveCard state={s} defs={defs} editing={active} onJump={(k) => { if (busy === "sending") return; if (k === "problem") return; setEditingContact(k === "contact"); setSelected(k === "contact" ? null : k); }} />}
        </aside>
      </div>
    </main>
  );
}

/** A blank in the sentence: empty, filled by the person, or suggested by the AI. */
function Blank({ text, placeholder, fv, active, disabled, onOpen, onKeep }: {
  text: string | null; placeholder: string; fv?: IntakeState["fields"][string];
  active: boolean; disabled: boolean; onOpen: () => void; onKeep: () => void;
}) {
  const suggested = fv?.source === "ai" && fv.confidence >= MIN_CONFIDENCE && !!text;
  const empty = !text || (fv?.source === "ai" && fv.confidence < MIN_CONFIDENCE);
  const base = "rounded-md px-1.5 py-0.5 transition focus-visible:outline-2 focus-visible:outline-offset-2";
  const look = empty
    ? `border border-dashed text-muted ${active ? "border-ink text-ink shimmer" : "border-line-strong hover:border-ink"}`
    : suggested ? `ai-field ${active ? "shadow-[0_0_0_2px_var(--ai)]" : ""}`
    : `font-semibold underline decoration-line-strong decoration-2 underline-offset-[6px] hover:decoration-ink ${active ? "decoration-ink" : ""}`;
  return (
    <span className="whitespace-nowrap">
      <button type="button" disabled={disabled} onClick={onOpen} className={`${base} ${look}`}
        title={suggested && fv?.quote ? `Suggested from “${fv.quote}”. Select to change.` : "Select to change"}
        aria-label={empty ? `${placeholder}: not answered yet` : `${text}. ${suggested ? "Suggested by AI. " : ""}Select to change.`}>
        {empty ? placeholder : text}
      </button>
      {suggested && (
        <button type="button" disabled={disabled} onClick={onKeep} aria-label={`Keep: ${text}`} title="Keep this"
          className="ml-0.5 inline-grid size-6 place-items-center rounded-full align-middle text-[12px] text-[var(--ai)] hover:bg-[var(--ai-soft)]">✓</button>
      )}
    </span>
  );
}

function Done({ code, token, title, joined, name, year, later, persona }: {
  code: string; token?: string; title?: string; joined?: boolean; name: string; year: number | null;
  later?: { qs: EditorQ[]; fields: Fields }; persona: Persona;
}) {
  const [copied, setCopied] = useState(false);
  const path = `/track/${token}`;
  const first = name.split(" ")[0];
  return (
    <div className="flex flex-1 items-center px-6 py-16">
      <div className="animate-rise mx-auto w-full max-w-2xl">
        <p className="text-[13px] text-muted">Reference <span className="font-mono text-ink">{code}</span></p>
        <h1 className="mt-2 text-[40px] leading-tight font-semibold tracking-tight">Thanks, {first}.</h1>
        {joined ? (
          <>
            <p className="mt-3 text-[17px] leading-relaxed text-muted">
              You&apos;ve joined <span className="text-ink">{title}</span>.{" "}
              {year != null && year > 0 ? <>Your team&apos;s <span className="font-semibold text-ink">{fmt(year)} hours a year</span> now count towards it, </> : "Your team now counts towards it, "}
              and the Foundry team can see it affects you too.
            </p>
            <div className="mt-8 flex flex-wrap gap-2"><a href="/new" className="btn btn-primary">Send another</a><Link href="/me" className="btn btn-ghost">My requests</Link></div>
          </>
        ) : <>
        <p className="mt-3 text-[17px] leading-relaxed text-muted">
          {year != null && year > 0
            ? <>That&apos;s about <span className="font-semibold text-ink">{fmt(year)} hours a year</span> we&apos;d love to give back to your team. </>
            : null}
          A member of the Foundry team will read it and reply, usually within a few working days.
        </p>
        <ol className="card mt-8 divide-y divide-line">
          {[["First look", "The request is scored against the Foundry’s five criteria. AI prepares a draft for the team."], ["Decision", "A team member decides and replies with the reason."], ["Updates", "Follow progress, and answer any questions, from your tracking page."]].map(([t, d], i) => (
            <li key={t} className="flex gap-4 px-5 py-4 text-[14px]">
              <span className="font-mono text-[12px] text-muted">0{i + 1}</span>
              <span><span className="font-medium">{t}.</span> <span className="text-muted">{d}</span></span>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Link href={path} className="btn btn-primary">Open tracking page</Link>
          <button onClick={async () => { await navigator.clipboard.writeText(location.origin + path); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="btn btn-secondary">{copied ? "Link copied" : "Copy link"}</button>
          <a href="/new" className="btn btn-ghost">Send another</a>
        </div>
        {token && later && <LaterDetails token={token} qs={later.qs} fields={later.fields} persona={persona} compact />}
        </>}
      </div>
    </div>
  );
}
