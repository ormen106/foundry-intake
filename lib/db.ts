import "server-only";
import Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  CRITERIA, DEFAULT_SETTINGS, migrateSettings, OUTCOME_STAGE,
  type BenefitCategory, type CriterionKey, type FastLaneCategory, type Outcome, type Role, type Settings, type Stage,
} from "./config";
import type { FieldValue, Fields } from "./intake/schema";
import type { AskAnswer, AskQ } from "./intake/ask";
import type { Extra, Turn } from "./intake/controller";
import { priority, quadrant, type Quadrant, type Scores } from "./scoring";
import { EMPTY_READINESS, type DpiaStatus, type Readiness } from "./readiness";

export type Actor = { name: string; role: Role };

export type Opportunity = {
  id: number;
  ref: string;
  token: string;
  title: string;
  summary: string | null;
  businessArea: string;
  team: string;
  source: string;
  requesterName: string;
  requesterEmail: string;
  stage: Stage;
  owner: string | null;
  blocked: boolean;
  blockedReason: string | null;
  priority: number | null;
  quadrant: Quadrant | null;
  solutionType: string | null;
  triageStatus: "pending" | "done" | "failed";
  fastLane: FastLaneCategory | null;
  fastLaneConfidence: number | null;
  duplicateOf: number | null;
  intakeLevel: number;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
};

export type Assessment = {
  criterion: CriterionKey;
  aiScore: number | null;
  aiReason: string | null;
  aiQuote: string | null;
  finalScore: number | null;
  finalBy: string | null;
  finalAt: string | null;
};

export type Message = {
  id: number;
  role: "foundry" | "requester";
  kind: string;
  body: string;
  composePath: string | null;
  author: string;
  createdAt: string;
};

export type Decision = {
  id: number;
  outcome: Outcome;
  rationale: string;
  decidedBy: string;
  role: string;
  aiSuggested: string | null;
  createdAt: string;
};

export type Benefit = {
  id: number;
  opportunityId: number;
  category: BenefitCategory;
  kind: "estimated" | "actual";
  hoursMonth: number | null;
  gbpYear: number | null;
  note: string | null;
  recordedBy: string;
  createdAt: string;
};

export type AuditEvent = {
  id: number;
  opportunityId: number | null;
  actor: string;
  role: string;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export type TriageRecord = {
  json: Record<string, unknown>;
  model: string;
  promptVersion: string;
  ms: number;
  createdAt: string;
};

// Where the data lives:
// - Live (Vercel): one shared libSQL database (Turso), so every server instance sees
//   the same requests. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.
// - Local: a SQLite file in data/.
// Without the Turso variables on Vercel, the build-time seed (data/demo.db) is copied
// to /tmp per instance: each instance then has its own copy (Troy's B03/B05/B06/B11/B17/B18).
const SEED_DB = path.join(process.cwd(), "data", "demo.db");
const DB_PATH =
  process.env.DATABASE_PATH ??
  (process.env.VERCEL
    ? process.env.NEXT_PHASE === "phase-production-build" ? SEED_DB : path.join("/tmp", "foundry.db")
    : path.join(process.cwd(), "data", "foundry.db"));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS opportunities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT,
  business_area TEXT NOT NULL,
  team TEXT NOT NULL,
  source TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'new',
  owner TEXT,
  blocked INTEGER NOT NULL DEFAULT 0,
  blocked_reason TEXT,
  priority INTEGER,
  quadrant TEXT,
  solution_type TEXT,
  triage_status TEXT NOT NULL DEFAULT 'pending',
  fast_lane TEXT,
  fast_lane_confidence REAL,
  duplicate_of INTEGER,
  intake_level INTEGER NOT NULL DEFAULT 2,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  stage_changed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS field_values (
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  source TEXT NOT NULL,
  confidence REAL NOT NULL,
  quote TEXT,
  amount TEXT,
  PRIMARY KEY (opportunity_id, key)
);
CREATE TABLE IF NOT EXISTS intake_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  field TEXT,
  reason TEXT,
  extra INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ai_triage (
  opportunity_id INTEGER PRIMARY KEY REFERENCES opportunities(id) ON DELETE CASCADE,
  json TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assessments (
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  criterion TEXT NOT NULL,
  ai_score INTEGER,
  ai_reason TEXT,
  ai_quote TEXT,
  final_score INTEGER,
  final_by TEXT,
  final_at TEXT,
  PRIMARY KEY (opportunity_id, criterion)
);
CREATE TABLE IF NOT EXISTS decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL,
  rationale TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  role TEXT NOT NULL,
  ai_suggested TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  compose_path TEXT,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS benefits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  kind TEXT NOT NULL,
  hours_month REAL,
  gbp_year REAL,
  note TEXT,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS embeddings (
  opportunity_id INTEGER PRIMARY KEY REFERENCES opportunities(id) ON DELETE CASCADE,
  vector TEXT NOT NULL,
  model TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS readiness (
  opportunity_id INTEGER PRIMARY KEY REFERENCES opportunities(id) ON DELETE CASCADE,
  business_owner TEXT,
  tester TEXT,
  support TEXT,
  dpia_status TEXT,
  dpia_note TEXT,
  accepted_by TEXT,
  accepted_at TEXT
);
CREATE TABLE IF NOT EXISTS supporters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  team TEXT NOT NULL,
  business_area TEXT,
  hours_per_year INTEGER,
  fields TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS asks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  by_ai INTEGER NOT NULL DEFAULT 0,
  questions TEXT NOT NULL,
  answers TEXT,
  created_at TEXT NOT NULL,
  answered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_asks ON asks(opportunity_id);
CREATE INDEX IF NOT EXISTS idx_msg ON messages(opportunity_id);
CREATE INDEX IF NOT EXISTS idx_supporters ON supporters(opportunity_id);
CREATE INDEX IF NOT EXISTS idx_audit ON audit(opportunity_id);
CREATE INDEX IF NOT EXISTS idx_benefits ON benefits(opportunity_id);
`;

const REMOTE_URL = process.env.TURSO_DATABASE_URL;
const REMOTE_TOKEN = process.env.TURSO_AUTH_TOKEN;

function open(): Database.Database {
  if (REMOTE_URL) {
    // libsql has the same synchronous API as better-sqlite3, so the queries below are unchanged.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Libsql = require("libsql") as new (url: string, opts: { authToken?: string }) => Database.Database;
    const d = normalised(new Libsql(REMOTE_URL, { authToken: REMOTE_TOKEN }));
    d.exec("PRAGMA foreign_keys = ON");
    return migrate(d);
  }
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (process.env.VERCEL && !fs.existsSync(DB_PATH) && fs.existsSync(SEED_DB)) fs.copyFileSync(SEED_DB, DB_PATH);
  const d = new Database(DB_PATH);
  d.pragma("journal_mode = WAL");
  d.pragma("foreign_keys = ON");
  return migrate(d);
}

/**
 * Remote rows differ from local ones in two ways: Turso stores keyword column names in
 * upper case (KEY, ACTION), and every row carries a _metadata field. Undo both, so rows
 * look exactly as they do from a local SQLite file.
 */
function normalised(d: Database.Database): Database.Database {
  const fix = (r: unknown) => {
    if (!r || typeof r !== "object") return r;
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (k !== "_metadata") o[/[a-z]/.test(k) ? k : k.toLowerCase()] = v;
    return o;
  };
  const prepare = d.prepare.bind(d);
  d.prepare = ((sql: string) => {
    const st = prepare(sql);
    const get = st.get.bind(st), all = st.all.bind(st);
    st.get = ((...a: unknown[]) => fix(get(...a))) as typeof st.get;
    st.all = ((...a: unknown[]) => all(...a).map(fix)) as typeof st.all;
    return st;
  }) as typeof d.prepare;
  return d;
}

function migrate(d: Database.Database) {
  // v1 prototype tables are replaced by the v2 model.
  const old = d.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='requests'`).get();
  if (old) d.exec(`DROP TABLE IF EXISTS messages; DROP TABLE IF EXISTS requests;`);
  d.exec(SCHEMA);
  // Exact amounts (how often / how many / how long) were added after launch.
  const cols = d.prepare(`PRAGMA table_info(field_values)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === "amount")) d.exec(`ALTER TABLE field_values ADD COLUMN amount TEXT`);
  return d;
}

const g = globalThis as unknown as { __foundryDb2?: Database.Database };
export const db = (g.__foundryDb2 ??= open());

const now = () => new Date().toISOString();

// ---------- row mapping ----------

type OppRow = {
  id: number; token: string; title: string; summary: string | null; business_area: string; team: string;
  source: string; requester_name: string; requester_email: string; stage: Stage; owner: string | null;
  blocked: number; blocked_reason: string | null; priority: number | null; quadrant: Quadrant | null;
  solution_type: string | null; triage_status: Opportunity["triageStatus"]; fast_lane: FastLaneCategory | null;
  fast_lane_confidence: number | null; duplicate_of: number | null; intake_level: number;
  created_at: string; updated_at: string; stage_changed_at: string;
};

export const refOf = (id: number) => `FND-${1000 + id}`;

const toOpp = (r: OppRow): Opportunity => ({
  id: r.id, ref: refOf(r.id), token: r.token, title: r.title, summary: r.summary,
  businessArea: r.business_area, team: r.team, source: r.source,
  requesterName: r.requester_name, requesterEmail: r.requester_email,
  stage: r.stage, owner: r.owner, blocked: !!r.blocked, blockedReason: r.blocked_reason,
  priority: r.priority, quadrant: r.quadrant, solutionType: r.solution_type,
  triageStatus: r.triage_status, fastLane: r.fast_lane, fastLaneConfidence: r.fast_lane_confidence,
  duplicateOf: r.duplicate_of, intakeLevel: r.intake_level,
  createdAt: r.created_at, updatedAt: r.updated_at, stageChangedAt: r.stage_changed_at,
});

// ---------- settings ----------

export function getSettings(): Settings {
  const r = db.prepare(`SELECT value FROM settings WHERE key='app'`).get() as { value: string } | undefined;
  return r ? migrateSettings(JSON.parse(r.value)) : DEFAULT_SETTINGS;
}

export const saveSettings = db.transaction((s: Settings, actor: Actor) => {
  db.prepare(`INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
    JSON.stringify(s),
  );
  audit(null, actor, "settings.updated", { ai: s.ai, maxExtraQuestions: s.maxExtraQuestions, weights: s.weights });
  // Weights changed → priorities change everywhere.
  for (const { id } of db.prepare(`SELECT id FROM opportunities`).all() as { id: number }[]) recomputePriority(id, s);
});

export function getKV<T>(key: string): T | null {
  const r = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return r ? (JSON.parse(r.value) as T) : null;
}
export function setKV(key: string, value: unknown) {
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
    key, JSON.stringify(value),
  );
}

// ---------- audit ----------

export function audit(opportunityId: number | null, actor: Actor, action: string, detail: Record<string, unknown> = {}, at?: string) {
  db.prepare(`INSERT INTO audit (opportunity_id, actor, role, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    opportunityId, actor.name, actor.role, action, JSON.stringify(detail), at ?? now(),
  );
}

export function listAudit(opts: { opportunityId?: number; limit?: number } = {}): AuditEvent[] {
  const rows = (opts.opportunityId
    ? db.prepare(`SELECT * FROM audit WHERE opportunity_id = ? ORDER BY id DESC LIMIT ?`).all(opts.opportunityId, opts.limit ?? 200)
    : db.prepare(`SELECT * FROM audit ORDER BY id DESC LIMIT ?`).all(opts.limit ?? 300)) as {
    id: number; opportunity_id: number | null; actor: string; role: string; action: string; detail: string; created_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id, opportunityId: r.opportunity_id, actor: r.actor, role: r.role, action: r.action,
    detail: JSON.parse(r.detail), createdAt: r.created_at,
  }));
}

// ---------- opportunities ----------

export type NewOpportunity = {
  title: string;
  fields: Fields;
  transcript: Turn[];
  extras: Extra[];
  level: number;
  createdAt?: string;
};

export const createOpportunity = db.transaction((o: NewOpportunity): Opportunity => {
  const at = o.createdAt ?? now();
  const f = o.fields;
  const contact = (f.contact?.value as string[]) ?? ["Unknown", "unknown@lsbu.test"];
  const info = db
    .prepare(
      `INSERT INTO opportunities (token, title, business_area, team, source, requester_name, requester_email, intake_level, created_at, updated_at, stage_changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomBytes(12).toString("base64url"), o.title, String(f.business_area?.value ?? "Other"), String(f.team?.value ?? ""),
      String(f.source?.value ?? "individual"), contact[0], contact[1], o.level, at, at, at,
    );
  const id = Number(info.lastInsertRowid);
  const fv = db.prepare(`INSERT INTO field_values (opportunity_id, key, value, source, confidence, quote, amount) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  for (const [k, v] of Object.entries(f)) fv.run(id, k, JSON.stringify(v.value), v.source, v.confidence, v.quote ?? null, v.amount ? JSON.stringify(v.amount) : null);
  const tl = db.prepare(`INSERT INTO intake_log (opportunity_id, role, text, field, reason, extra) VALUES (?, ?, ?, ?, ?, ?)`);
  for (const t of o.transcript) tl.run(id, t.role, t.text, t.field ?? null, t.reason ?? null, t.extra ? 1 : 0);
  audit(id, { name: contact[0], role: "requester" }, "opportunity.submitted", {
    level: o.level,
    aiFilled: Object.values(f).filter((v) => v.source === "ai").length,
    extraQuestions: o.extras.length,
  }, at);
  return getOpportunity(id)!;
});

export function getOpportunity(id: number): Opportunity | null {
  const r = db.prepare(`SELECT * FROM opportunities WHERE id = ?`).get(id) as OppRow | undefined;
  return r ? toOpp(r) : null;
}
export function getOpportunityByToken(token: string): Opportunity | null {
  const r = db.prepare(`SELECT * FROM opportunities WHERE token = ?`).get(token) as OppRow | undefined;
  return r ? toOpp(r) : null;
}
export function listOpportunities(): Opportunity[] {
  return (db.prepare(`SELECT * FROM opportunities ORDER BY updated_at DESC`).all() as OppRow[]).map(toOpp);
}
export function listByRequester(email: string): Opportunity[] {
  return (db.prepare(`SELECT * FROM opportunities WHERE lower(requester_email) = lower(?) ORDER BY created_at DESC`).all(email) as OppRow[]).map(toOpp);
}

export function getFields(id: number): Fields {
  const rows = db.prepare(`SELECT * FROM field_values WHERE opportunity_id = ?`).all(id) as {
    key: string; value: string; source: "user" | "ai" | "confirmed"; confidence: number; quote: string | null; amount: string | null;
  }[];
  return Object.fromEntries(rows.map((r) => [r.key, {
    value: JSON.parse(r.value), source: r.source, confidence: r.confidence, quote: r.quote ?? undefined,
    amount: r.amount ? JSON.parse(r.amount) : undefined,
  }]));
}

export function getIntakeLog(id: number): Turn[] {
  return (db.prepare(`SELECT * FROM intake_log WHERE opportunity_id = ? ORDER BY id`).all(id) as {
    role: Turn["role"]; text: string; field: string | null; reason: string | null; extra: number;
  }[]).map((r) => ({ role: r.role, text: r.text, field: r.field ?? undefined, reason: r.reason ?? undefined, extra: !!r.extra }));
}

// ---------- AI triage ----------

export type TriageInput = {
  title: string;
  summary: string;
  solutionType: string;
  scores: { criterion: CriterionKey; score: number; reason: string; quote: string }[];
  suggestedOutcome: Outcome;
  outcomeReason: string;
  fastLane: FastLaneCategory | null;
  fastLaneConfidence: number;
  benefits: { category: BenefitCategory; hoursMonth: number | null; gbpYear: number | null; note: string }[];
  draftReply: string;
  duplicateOf: number | null;
};

export const saveTriage = db.transaction(
  (id: number, t: TriageInput, meta: { model: string; promptVersion: string; ms: number }, at?: string) => {
    const ts = at ?? now();
    db.prepare(`INSERT OR REPLACE INTO ai_triage (opportunity_id, json, model, prompt_version, ms, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
      id, JSON.stringify(t), meta.model, meta.promptVersion, meta.ms, ts,
    );
    const up = db.prepare(
      `INSERT INTO assessments (opportunity_id, criterion, ai_score, ai_reason, ai_quote) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(opportunity_id, criterion) DO UPDATE SET ai_score = excluded.ai_score, ai_reason = excluded.ai_reason, ai_quote = excluded.ai_quote`,
    );
    for (const s of t.scores) up.run(id, s.criterion, s.score, s.reason, s.quote);
    // AI estimates replace earlier AI estimates; human-entered rows are kept.
    db.prepare(`DELETE FROM benefits WHERE opportunity_id = ? AND kind = 'estimated' AND recorded_by = 'AI'`).run(id);
    const b = db.prepare(
      `INSERT INTO benefits (opportunity_id, category, kind, hours_month, gbp_year, note, recorded_by, created_at) VALUES (?, ?, 'estimated', ?, ?, ?, 'AI', ?)`,
    );
    for (const x of t.benefits) b.run(id, x.category, x.hoursMonth, x.gbpYear, x.note, ts);
    db.prepare(
      `UPDATE opportunities SET title = ?, summary = ?, solution_type = ?, fast_lane = ?, fast_lane_confidence = ?, duplicate_of = ?, triage_status = 'done', updated_at = ? WHERE id = ?`,
    ).run(t.title, t.summary, t.solutionType, t.fastLane, t.fastLane ? t.fastLaneConfidence : null, t.duplicateOf, ts, id);
    recomputePriority(id);
    audit(id, { name: "AI triage", role: "admin" }, "ai.triaged", {
      model: meta.model, ms: meta.ms, suggestedOutcome: t.suggestedOutcome, fastLane: t.fastLane,
    }, ts);
  },
);

export function markTriageFailed(id: number, error: string) {
  db.prepare(`UPDATE opportunities SET triage_status = 'failed' WHERE id = ?`).run(id);
  audit(id, { name: "AI triage", role: "admin" }, "ai.failed", { error: error.slice(0, 300) });
}
export function markTriagePending(id: number) {
  db.prepare(`UPDATE opportunities SET triage_status = 'pending' WHERE id = ?`).run(id);
}

export function getTriage(id: number): (TriageRecord & { data: TriageInput }) | null {
  const r = db.prepare(`SELECT * FROM ai_triage WHERE opportunity_id = ?`).get(id) as
    | { json: string; model: string; prompt_version: string; ms: number; created_at: string }
    | undefined;
  if (!r) return null;
  const data = JSON.parse(r.json) as TriageInput;
  return { json: data as unknown as Record<string, unknown>, data, model: r.model, promptVersion: r.prompt_version, ms: r.ms, createdAt: r.created_at };
}

export function getAssessments(id: number): Assessment[] {
  const rows = db.prepare(`SELECT * FROM assessments WHERE opportunity_id = ?`).all(id) as {
    criterion: CriterionKey; ai_score: number | null; ai_reason: string | null; ai_quote: string | null;
    final_score: number | null; final_by: string | null; final_at: string | null;
  }[];
  return CRITERIA.map((c) => {
    const r = rows.find((x) => x.criterion === c.key);
    return {
      criterion: c.key, aiScore: r?.ai_score ?? null, aiReason: r?.ai_reason ?? null, aiQuote: r?.ai_quote ?? null,
      finalScore: r?.final_score ?? null, finalBy: r?.final_by ?? null, finalAt: r?.final_at ?? null,
    };
  });
}

export const effectiveScores = (a: Assessment[]): Scores =>
  Object.fromEntries(a.map((x) => [x.criterion, x.finalScore ?? x.aiScore ?? undefined]).filter(([, v]) => v != null));

function recomputePriority(id: number, s: Settings = getSettings()) {
  const scores = effectiveScores(getAssessments(id));
  db.prepare(`UPDATE opportunities SET priority = ?, quadrant = ? WHERE id = ?`).run(priority(scores, s.weights), quadrant(scores), id);
}

export const setFinalScore = db.transaction((id: number, criterion: CriterionKey, score: number, actor: Actor) => {
  const prev = getAssessments(id).find((a) => a.criterion === criterion);
  db.prepare(
    `INSERT INTO assessments (opportunity_id, criterion, final_score, final_by, final_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(opportunity_id, criterion) DO UPDATE SET final_score = excluded.final_score, final_by = excluded.final_by, final_at = excluded.final_at`,
  ).run(id, criterion, score, actor.name, now());
  recomputePriority(id);
  db.prepare(`UPDATE opportunities SET updated_at = ? WHERE id = ?`).run(now(), id);
  audit(id, actor, "assessment.scored", { criterion, ai: prev?.aiScore ?? null, from: prev?.finalScore ?? null, to: score });
});

// ---------- decisions, messages ----------

export function getDecisions(id: number): Decision[] {
  return (db.prepare(`SELECT * FROM decisions WHERE opportunity_id = ? ORDER BY id`).all(id) as {
    id: number; outcome: Outcome; rationale: string; decided_by: string; role: string; ai_suggested: string | null; created_at: string;
  }[]).map((r) => ({ id: r.id, outcome: r.outcome, rationale: r.rationale, decidedBy: r.decided_by, role: r.role, aiSuggested: r.ai_suggested, createdAt: r.created_at }));
}

export function getMessages(id: number): Message[] {
  return (db.prepare(`SELECT * FROM messages WHERE opportunity_id = ? ORDER BY id`).all(id) as {
    id: number; role: Message["role"]; kind: string; body: string; compose_path: string | null; author: string; created_at: string;
  }[]).map((r) => ({ id: r.id, role: r.role, kind: r.kind, body: r.body, composePath: r.compose_path, author: r.author, createdAt: r.created_at }));
}

/** The only path by which a decision reaches a requester: a person, an outcome, a reason, a reply. */
export const decide = db.transaction(
  (id: number, d: { outcome: Outcome; rationale: string; reply: string; composePath: string; redirectTo?: string; aiSuggested?: string | null }, actor: Actor, at?: string) => {
    const ts = at ?? now();
    const prev = getOpportunity(id)!;
    db.prepare(`INSERT INTO decisions (opportunity_id, outcome, rationale, decided_by, role, ai_suggested, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      id, d.outcome, d.rationale, actor.name, actor.role, d.aiSuggested ?? null, ts,
    );
    db.prepare(`INSERT INTO messages (opportunity_id, role, kind, body, compose_path, author, created_at) VALUES (?, 'foundry', ?, ?, ?, ?, ?)`).run(
      id, d.outcome, d.reply, d.composePath, actor.name, ts,
    );
    const stage = OUTCOME_STAGE[d.outcome];
    // Once a person has decided, the request leaves the fast lane.
    db.prepare(`UPDATE opportunities SET stage = ?, stage_changed_at = ?, updated_at = ?, fast_lane = NULL WHERE id = ?`).run(stage, ts, ts, id);
    audit(id, actor, "decision.made", {
      outcome: d.outcome, aiSuggested: d.aiSuggested ?? null, agreedWithAI: d.aiSuggested ? d.aiSuggested === d.outcome : null,
      composePath: d.composePath, from: prev.stage, to: stage, redirectTo: d.redirectTo ?? null, rationale: d.rationale,
    }, ts);
  },
);

export function allDecisions(): (Decision & { opportunityId: number })[] {
  return (db.prepare(`SELECT * FROM decisions ORDER BY id`).all() as {
    id: number; opportunity_id: number; outcome: Outcome; rationale: string; decided_by: string; role: string; ai_suggested: string | null; created_at: string;
  }[]).map((r) => ({ id: r.id, opportunityId: r.opportunity_id, outcome: r.outcome, rationale: r.rationale, decidedBy: r.decided_by, role: r.role, aiSuggested: r.ai_suggested, createdAt: r.created_at }));
}

export function allMessagePaths(): { composePath: string | null }[] {
  return db.prepare(`SELECT compose_path composePath FROM messages WHERE role = 'foundry' AND kind != 'update'`).all() as { composePath: string | null }[];
}

export const requesterReply = db.transaction((id: number, body: string, name: string) => {
  const ts = now();
  db.prepare(`INSERT INTO messages (opportunity_id, role, kind, body, compose_path, author, created_at) VALUES (?, 'requester', 'reply', ?, NULL, ?, ?)`).run(
    id, body, name, ts,
  );
  // Back to the Foundry's queue.
  db.prepare(`UPDATE opportunities SET stage = 'new', stage_changed_at = ?, updated_at = ? WHERE id = ?`).run(ts, ts, id);
  audit(id, { name, role: "requester" }, "requester.replied", {});
});

export const moveStage = db.transaction((id: number, stage: Stage, actor: Actor, notify?: string, at?: string) => {
  const prev = getOpportunity(id)!;
  if (prev.stage === stage) return;
  const ts = at ?? now();
  db.prepare(`UPDATE opportunities SET stage = ?, stage_changed_at = ?, updated_at = ? WHERE id = ?`).run(stage, ts, ts, id);
  if (notify) {
    db.prepare(`INSERT INTO messages (opportunity_id, role, kind, body, compose_path, author, created_at) VALUES (?, 'foundry', 'update', ?, 'manual', ?, ?)`).run(
      id, notify, actor.name, ts,
    );
  }
  audit(id, actor, "stage.moved", { from: prev.stage, to: stage, notified: !!notify }, ts);
});

export const updateDelivery = db.transaction(
  (id: number, p: { owner?: string | null; blocked?: boolean; blockedReason?: string | null }, actor: Actor) => {
    const prev = getOpportunity(id)!;
    const owner = p.owner !== undefined ? p.owner : prev.owner;
    const blocked = p.blocked !== undefined ? p.blocked : prev.blocked;
    const reason = blocked ? (p.blockedReason ?? prev.blockedReason) : null;
    db.prepare(`UPDATE opportunities SET owner = ?, blocked = ?, blocked_reason = ?, updated_at = ? WHERE id = ?`).run(
      owner, blocked ? 1 : 0, reason, now(), id,
    );
    audit(id, actor, "delivery.updated", { owner, blocked, blockedReason: reason });
  },
);

// ---------- go-live readiness (business owner, tester, DPIA, acceptance) ----------

export function getReadiness(id: number): Readiness {
  const r = db.prepare(`SELECT * FROM readiness WHERE opportunity_id = ?`).get(id) as {
    business_owner: string | null; tester: string | null; support: string | null; dpia_status: DpiaStatus | null;
    dpia_note: string | null; accepted_by: string | null; accepted_at: string | null;
  } | undefined;
  return r ? {
    businessOwner: r.business_owner, tester: r.tester, support: r.support, dpiaStatus: r.dpia_status,
    dpiaNote: r.dpia_note, acceptedBy: r.accepted_by, acceptedAt: r.accepted_at,
  } : EMPTY_READINESS;
}

export function listReadiness(): Map<number, Readiness> {
  const ids = db.prepare(`SELECT opportunity_id FROM readiness`).all() as { opportunity_id: number }[];
  return new Map(ids.map(({ opportunity_id }) => [opportunity_id, getReadiness(opportunity_id)]));
}

/** Update readiness fields. Changing the owner or tester clears any earlier acceptance. */
export const updateReadiness = db.transaction(
  (id: number, p: Partial<Omit<Readiness, "acceptedBy" | "acceptedAt">> & { accept?: boolean }, actor: Actor, at?: string) => {
    const prev = getReadiness(id);
    const next: Readiness = { ...prev, ...Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== undefined && k !== "accept")) };
    if (next.businessOwner !== prev.businessOwner || next.tester !== prev.tester) { next.acceptedBy = null; next.acceptedAt = null; }
    if (p.accept === true) { next.acceptedBy = next.businessOwner; next.acceptedAt = at ?? now(); }
    if (p.accept === false) { next.acceptedBy = null; next.acceptedAt = null; }
    db.prepare(
      `INSERT INTO readiness (opportunity_id, business_owner, tester, support, dpia_status, dpia_note, accepted_by, accepted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(opportunity_id) DO UPDATE SET business_owner = excluded.business_owner, tester = excluded.tester,
         support = excluded.support, dpia_status = excluded.dpia_status, dpia_note = excluded.dpia_note,
         accepted_by = excluded.accepted_by, accepted_at = excluded.accepted_at`,
    ).run(id, next.businessOwner, next.tester, next.support, next.dpiaStatus, next.dpiaNote, next.acceptedBy, next.acceptedAt);
    const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== prev[k as keyof Readiness]));
    if (Object.keys(changed).length) audit(id, actor, "readiness.updated", changed, at);
  },
);

// ---------- benefits ----------

type BenefitRowDb = {
  id: number; opportunity_id: number; category: BenefitCategory; kind: Benefit["kind"]; hours_month: number | null;
  gbp_year: number | null; note: string | null; recorded_by: string; created_at: string;
};
const toBenefit = (r: BenefitRowDb): Benefit => ({
  id: r.id, opportunityId: r.opportunity_id, category: r.category, kind: r.kind, hoursMonth: r.hours_month,
  gbpYear: r.gbp_year, note: r.note, recordedBy: r.recorded_by, createdAt: r.created_at,
});

export function getBenefits(id: number): Benefit[] {
  return (db.prepare(`SELECT * FROM benefits WHERE opportunity_id = ? ORDER BY id`).all(id) as BenefitRowDb[]).map(toBenefit);
}
export function allBenefits(): Benefit[] {
  return (db.prepare(`SELECT * FROM benefits ORDER BY id`).all() as BenefitRowDb[]).map(toBenefit);
}

export const addBenefit = db.transaction(
  (id: number, b: { category: BenefitCategory; kind: "estimated" | "actual"; hoursMonth: number | null; gbpYear: number | null; note: string | null }, actor: Actor, at?: string) => {
    const ts = at ?? now();
    db.prepare(`INSERT INTO benefits (opportunity_id, category, kind, hours_month, gbp_year, note, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, b.category, b.kind, b.hoursMonth, b.gbpYear, b.note, actor.name, ts,
    );
    audit(id, actor, "benefit.recorded", { ...b }, ts);
  },
);

// ---------- question rounds after sending ----------

export type Ask = {
  id: number; author: string; byAi: boolean; questions: AskQ[]; answers: AskAnswer[] | null; createdAt: string; answeredAt: string | null;
};
type AskRow = { id: number; author: string; by_ai: number; questions: string; answers: string | null; created_at: string; answered_at: string | null };
const toAsk = (r: AskRow): Ask => ({
  id: r.id, author: r.author, byAi: !!r.by_ai, questions: JSON.parse(r.questions), answers: r.answers ? JSON.parse(r.answers) : null,
  createdAt: r.created_at, answeredAt: r.answered_at,
});

export function listAsks(id: number): Ask[] {
  return (db.prepare(`SELECT * FROM asks WHERE opportunity_id = ? ORDER BY id`).all(id) as AskRow[]).map(toAsk);
}
export const openAsk = (id: number) => listAsks(id).filter((a) => !a.answers).at(-1) ?? null;

/** Attach questions to the "more information" message just sent by the team. */
export function addAsk(id: number, questions: AskQ[], author: string, byAi = false, at?: string) {
  db.prepare(`INSERT INTO asks (opportunity_id, author, by_ai, questions, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    id, author, byAi ? 1 : 0, JSON.stringify(questions), at ?? now(),
  );
}

/** The AI's own clarifying round (admin switch): questions only, never a decision. */
export const aiAsk = db.transaction((id: number, questions: AskQ[], body: string) => {
  const ts = now();
  db.prepare(`INSERT INTO messages (opportunity_id, role, kind, body, compose_path, author, created_at) VALUES (?, 'foundry', 'more_info', ?, 'ai_auto', 'AI assistant', ?)`).run(id, body, ts);
  addAsk(id, questions, "AI assistant", true, ts);
  db.prepare(`UPDATE opportunities SET stage = 'more_info', stage_changed_at = ?, updated_at = ? WHERE id = ?`).run(ts, ts, id);
  audit(id, { name: "AI assistant", role: "ai" as Actor["role"] }, "ai.clarify", { questions: questions.map((q) => q.title) }, ts);
});

/** Store or replace one value in a submitted request (answers given after sending). */
export function setField(id: number, key: string, v: FieldValue) {
  db.prepare(`DELETE FROM field_values WHERE opportunity_id = ? AND key = ?`).run(id, key);
  db.prepare(`INSERT INTO field_values (opportunity_id, key, value, source, confidence, quote, amount) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    id, key, JSON.stringify(v.value), v.source, v.confidence, v.quote ?? null, v.amount ? JSON.stringify(v.amount) : null,
  );
}

/** A later detail (owner, source, deadline…) given from the tracking page. */
export const addDetail = db.transaction((id: number, key: string, v: FieldValue, name: string) => {
  setField(id, key, v);
  db.prepare(`UPDATE opportunities SET updated_at = ? WHERE id = ?`).run(now(), id);
  // The request row keeps its own copy of where the idea came from.
  if (key === "source") db.prepare(`UPDATE opportunities SET source = ? WHERE id = ?`).run(String(v.value), id);
  audit(id, { name, role: "requester" }, "detail.added", { field: key });
});

/** The requester answers a round: bank answers go into the record, a summary into the thread, and the request returns to the queue. */
export const answerAsk = db.transaction((id: number, askId: number, answers: AskAnswer[], fields: Fields, summary: string, name: string) => {
  const ts = now();
  db.prepare(`UPDATE asks SET answers = ?, answered_at = ? WHERE id = ? AND opportunity_id = ?`).run(JSON.stringify(answers), ts, askId, id);
  for (const [k, v] of Object.entries(fields)) setField(id, k, v);
  db.prepare(`INSERT INTO messages (opportunity_id, role, kind, body, compose_path, author, created_at) VALUES (?, 'requester', 'reply', ?, NULL, ?, ?)`).run(id, summary, name, ts);
  db.prepare(`UPDATE opportunities SET stage = 'new', stage_changed_at = ?, updated_at = ? WHERE id = ?`).run(ts, ts, id);
  audit(id, { name, role: "requester" }, "requester.answered", { questions: answers.length, intoRecord: Object.keys(fields) }, ts);
});

// ---------- supporters (people who joined a similar request instead of sending their own) ----------

export type Supporter = {
  id: number; name: string; email: string; team: string; businessArea: string | null;
  hoursPerYear: number | null; fields: Fields; createdAt: string;
};

export const addSupporter = db.transaction(
  (id: number, s: { name: string; email: string; team: string; businessArea?: string; hoursPerYear: number | null; fields: Fields }) => {
    const at = now();
    db.prepare(
      `INSERT INTO supporters (opportunity_id, name, email, team, business_area, hours_per_year, fields, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, s.name, s.email, s.team, s.businessArea ?? null, s.hoursPerYear, JSON.stringify(s.fields), at);
    db.prepare(`UPDATE opportunities SET updated_at = ? WHERE id = ?`).run(at, id);
    audit(id, { name: s.name, role: "requester" }, "opportunity.joined", { team: s.team, hoursPerYear: s.hoursPerYear }, at);
  },
);

export function listSupporters(id: number): Supporter[] {
  return (db.prepare(`SELECT * FROM supporters WHERE opportunity_id = ? ORDER BY id`).all(id) as {
    id: number; name: string; email: string; team: string; business_area: string | null; hours_per_year: number | null; fields: string; created_at: string;
  }[]).map((r) => ({
    id: r.id, name: r.name, email: r.email, team: r.team, businessArea: r.business_area,
    hoursPerYear: r.hours_per_year, fields: JSON.parse(r.fields), createdAt: r.created_at,
  }));
}

/** Requests this person joined instead of sending their own, newest first, with when they joined. */
export function listJoinedBy(email: string): (Opportunity & { joinedAt: string })[] {
  return (db.prepare(
    `SELECT o.*, max(s.created_at) joined_at FROM supporters s JOIN opportunities o ON o.id = s.opportunity_id
     WHERE lower(s.email) = lower(?) GROUP BY o.id ORDER BY joined_at DESC`,
  ).all(email) as (OppRow & { joined_at: string })[]).map((r) => ({ ...toOpp(r), joinedAt: r.joined_at }));
}

/** How many people joined each request. */
export function supporterCounts(): Map<number, number> {
  const rows = db.prepare(`SELECT opportunity_id id, count(*) n FROM supporters GROUP BY opportunity_id`).all() as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}

// ---------- embeddings ----------

export function saveEmbedding(id: number, vector: number[], model: string) {
  db.prepare(`INSERT OR REPLACE INTO embeddings (opportunity_id, vector, model) VALUES (?, ?, ?)`).run(id, JSON.stringify(vector), model);
}
export function allEmbeddings(model: string): { id: number; vector: number[] }[] {
  return (db.prepare(`SELECT opportunity_id id, vector FROM embeddings WHERE model = ?`).all(model) as { id: number; vector: string }[]).map((r) => ({
    id: r.id, vector: JSON.parse(r.vector),
  }));
}

export function resetAll() {
  db.exec(`DELETE FROM audit; DELETE FROM benefits; DELETE FROM messages; DELETE FROM decisions; DELETE FROM assessments;
           DELETE FROM ai_triage; DELETE FROM intake_log; DELETE FROM field_values; DELETE FROM embeddings;
           DELETE FROM readiness; DELETE FROM supporters; DELETE FROM asks; DELETE FROM opportunities; DELETE FROM settings; DELETE FROM sqlite_sequence;`);
}
