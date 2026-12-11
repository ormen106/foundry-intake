// Runs the AI evaluation against several hosted providers, one after another, and writes a comparison.
//
//   1. Put the API keys you have in .env.providers (see .env.providers.example). Any you leave out are skipped.
//   2. npm run eval:providers                 (all providers with a key)
//      npm run eval:providers -- groq mistral (just these)
//
// Output: docs/eval/summary-<prefix>-<provider>.md per provider, and docs/eval/compare-<prefix>.md.
// Each run uses its own throwaway database, so nothing touches the demo data.
/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const envFile = path.join(root, ".env.providers");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const PREFIX = (process.env.EVAL_PREFIX || "providers").replace(/[^a-z0-9_-]/gi, "_");

type Preset = { name: string; key: string; baseUrl: string; fast: string; heavy: string; embed?: string; fastReasoning?: string; heavyReasoning?: string; signup: string };

// Model names change over time: each one is checked against the provider's live model list before running,
// and can be overridden in .env.providers (e.g. GROQ_FAST_MODEL=...).
const PRESETS: Record<string, Preset> = {
  gemini: { name: "Google Gemini", key: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", fast: "gemini-3.1-flash-lite", heavy: "gemini-3.5-flash-lite", embed: "gemini-embedding-001", signup: "aistudio.google.com → Get API key" },
  groq: { name: "Groq", key: "GROQ_API_KEY", baseUrl: "https://api.groq.com/openai/v1", fast: "openai/gpt-oss-20b", heavy: "openai/gpt-oss-120b", fastReasoning: "low", heavyReasoning: "medium", signup: "console.groq.com → API Keys" },
  mistral: { name: "Mistral", key: "MISTRAL_API_KEY", baseUrl: "https://api.mistral.ai/v1", fast: "mistral-small-latest", heavy: "mistral-medium-latest", embed: "mistral-embed", signup: "console.mistral.ai → API keys (free Experiment plan)" },
  cerebras: { name: "Cerebras", key: "CEREBRAS_API_KEY", baseUrl: "https://api.cerebras.ai/v1", fast: "llama3.1-8b", heavy: "gpt-oss-120b", heavyReasoning: "medium", signup: "cloud.cerebras.ai → API Keys" },
  openrouter: { name: "OpenRouter (free models)", key: "OPENROUTER_API_KEY", baseUrl: "https://openrouter.ai/api/v1", fast: "openai/gpt-oss-20b:free", heavy: "openai/gpt-oss-120b:free", signup: "openrouter.ai → Keys" },
};

const env = (k: string) => process.env[k]?.trim() || "";
const pick = process.argv.slice(2).map((x) => x.toLowerCase());
const chosen = Object.entries(PRESETS).filter(([id, p]) => (pick.length ? pick.includes(id) : true) && env(p.key));

if (!chosen.length) {
  console.log("No API keys found. Put at least one in .env.providers:\n");
  for (const p of Object.values(PRESETS)) console.log(`  ${p.key}=...    # ${p.name}: ${p.signup}`);
  process.exit(1);
}

// Embeddings for providers without their own: borrow Gemini's or Mistral's if that key is present.
const embedFallback = env("GEMINI_API_KEY") ? PRESETS.gemini : env("MISTRAL_API_KEY") ? PRESETS.mistral : null;

async function models(p: Preset): Promise<string[] | null> {
  try {
    const r = await fetch(`${p.baseUrl}/models`, { headers: { Authorization: `Bearer ${env(p.key)}` }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const j: any = await r.json();
    return (j.data ?? j.models ?? []).map((m: any) => String(m.id ?? m.name).replace(/^models\//, ""));
  } catch {
    return null;
  }
}

async function main() {
const rows: any[] = [];
for (const [id, p] of chosen) {
  const up = id.toUpperCase();
  const fast = env(`${up}_FAST_MODEL`) || p.fast;
  const heavy = env(`${up}_HEAVY_MODEL`) || p.heavy;
  console.log(`\n=== ${p.name}: ${fast} / ${heavy} ===`);
  const list = await models(p);
  if (!list) {
    console.log(`  Couldn't list models: check ${p.key}. Skipping.`);
    rows.push({ id, name: p.name, skipped: "key rejected or provider unreachable" });
    continue;
  }
  const missing = [fast, heavy].filter((m) => !list.includes(m));
  if (missing.length) {
    console.log(`  Not offered any more: ${missing.join(", ")}. Some it does offer:\n    ${list.slice(0, 25).join("\n    ")}`);
    console.log(`  Set ${up}_FAST_MODEL / ${up}_HEAVY_MODEL in .env.providers and run again. Skipping.`);
    rows.push({ id, name: p.name, skipped: `model not found: ${missing.join(", ")}` });
    continue;
  }
  const e = p.embed ? p : embedFallback;
  const label = `${PREFIX}-${id}`;
  const runEnv: NodeJS.ProcessEnv = {
    ...process.env,
    AI_MODE: "auto",
    AI_BASE_URL: p.baseUrl,
    AI_API_KEY: env(p.key),
    AI_FAST_MODEL: fast,
    AI_HEAVY_MODEL: heavy,
    AI_FAST_REASONING: p.fastReasoning ?? "",
    AI_HEAVY_REASONING: p.heavyReasoning ?? "",
    AI_EMBED_MODEL: e?.embed ?? "none",
    AI_MAX_RETRIES: "6",
  };
  if (e && e !== p) Object.assign(runEnv, { AI_EMBED_BASE_URL: e.baseUrl, AI_EMBED_API_KEY: env(e.key) });
  else Object.assign(runEnv, { AI_EMBED_BASE_URL: "", AI_EMBED_API_KEY: "" });
  const started = Date.now();
  const r = spawnSync("npx", ["tsx", "--conditions=react-server", "scripts/eval/run.ts", label], { stdio: "inherit", env: runEnv, cwd: root });
  const file = path.join(root, "docs", "eval", `results-${label}.json`);
  if (r.status !== 0 || !fs.existsSync(file)) {
    rows.push({ id, name: p.name, skipped: "evaluation crashed (see the output above)" });
    continue;
  }
  const s = JSON.parse(fs.readFileSync(file, "utf8")).summary;
  rows.push({ id, name: p.name, fast, heavy, embed: e ? `${e.embed} (${e.name})` : "simulator", s, minutes: (Date.now() - started) / 60000 });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
let md = `# AI evaluation: provider comparison (${PREFIX})\n\nRun ${new Date().toISOString()}. Same 20 labelled test requests for every provider; the **held-out** columns are the 8 cases never used while tuning the prompts. Cost is what the same token counts would cost on Azure OpenAI gpt-4.1-mini (UK South), the production target, so providers compare on quality, not on their own prices.\n\n`;
md += "| Provider | Models (fast / heavy) | Valid run | Held-out recall | Held-out precision | Held-out triage agreement | Held-out fast lane | All-case triage agreement | Cost per 1,000 requests | Run time |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
for (const x of rows) {
  if (x.skipped) {
    md += `| ${x.name} | – | skipped: ${x.skipped} | | | | | | | |\n`;
    continue;
  }
  const s = x.s;
  const all = (s.tuned.outcomeAgreement * s.tuned.cases + s.heldOut.outcomeAgreement * s.heldOut.cases) / s.cases;
  md += `| ${x.name} | ${x.fast} / ${x.heavy} | ${s.simulatorFallbacks === 0 ? "yes" : `no: ${s.simulatorFallbacks} simulator fallbacks`} | ${pct(s.heldOut.recall)} | ${pct(s.heldOut.precision)} | ${pct(s.heldOut.outcomeAgreement)} | ${pct(s.heldOut.fastLaneAccuracy)} | ${pct(all)} | $${(s.cost.usdPerCaseAvg * 1000).toFixed(2)} | ${x.minutes.toFixed(0)} min |\n`;
}
md += `\nA run is only valid if every answer came from the provider's model (0 simulator fallbacks). Embeddings (duplicate detection): ${rows.filter((x) => x.embed).map((x) => `${x.name} → ${x.embed}`).join("; ") || "none"}.\n\nPer-provider detail: \`docs/eval/summary-${PREFIX}-<provider>.md\`.\n`;
const out = path.join(root, "docs", "eval", `compare-${PREFIX}.md`);
fs.writeFileSync(out, md);
console.log(`\n${md}\nWritten: ${path.relative(root, out)}`);
}

main();
