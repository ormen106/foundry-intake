import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embed, generateText, Output } from "ai";
import type { z } from "zod";

// ONE place that knows which AI is used: any OpenAI-compatible endpoint.
// Tested with local models (Ollama) and a hosted model (Google Gemini, test
// data only). Production target: Azure OpenAI in UK South — change
// AI_BASE_URL / model names in .env.local; nothing else in the app changes.
//
// AI_MODE: auto (live, falls back to the simulator if unreachable) | mock | off

export type Tier = "fast" | "heavy";
export type AIMeta = { model: string; ms: number; live: boolean };

const BASE_URL = process.env.AI_BASE_URL ?? "http://localhost:11434/v1";
const MODELS: Record<Tier, string> = {
  fast: process.env.AI_FAST_MODEL ?? "gemma4",
  heavy: process.env.AI_HEAVY_MODEL ?? "gpt-oss:20b",
};
const EMBED_MODEL = process.env.AI_EMBED_MODEL ?? "qwen3-embedding";
// Reasoning effort per tier: thinking off keeps interview turns sub-second.
const EFFORT: Record<string, string | undefined> = {
  [MODELS.fast]: process.env.AI_FAST_REASONING ?? "none",
  [MODELS.heavy]: process.env.AI_HEAVY_REASONING ?? "medium",
};

export const aiMode = (): "auto" | "mock" | "off" => {
  const m = process.env.AI_MODE;
  return m === "mock" || m === "off" ? m : "auto";
};
export const aiEnabled = () => aiMode() !== "off";

const provider = createOpenAICompatible({
  name: "local",
  baseURL: BASE_URL,
  apiKey: process.env.AI_API_KEY,
  supportsStructuredOutputs: true,
  transformRequestBody: (body) => {
    const effort = EFFORT[String(body.model)];
    return effort ? { ...body, reasoning_effort: effort } : body;
  },
});

// Some providers (e.g. Groq, Cerebras) have no embeddings API: embeddings can come from another
// OpenAI-compatible endpoint. Unset → the same endpoint as the chat models.
const embedProvider = process.env.AI_EMBED_BASE_URL
  ? createOpenAICompatible({ name: "embed", baseURL: process.env.AI_EMBED_BASE_URL, apiKey: process.env.AI_EMBED_API_KEY })
  : provider;

/** Token use per live call (read by the evaluation to report cost per request). */
export type UsageEntry = { name: string; tier: Tier | "embed"; model: string; inputTokens: number; outputTokens: number; ms: number };
export const usageLog: UsageEntry[] = [];
/** Some providers (e.g. Gemini embeddings) report no token counts: count those as 0, not NaN. */
const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
function logUsage(name: string, tier: Tier | "embed", u: { inputTokens?: number; outputTokens?: number } | undefined, ms: number) {
  usageLog.push({ name, tier, model: tier === "embed" ? EMBED_MODEL : MODELS[tier], inputTokens: num(u?.inputTokens), outputTokens: num(u?.outputTokens), ms });
  if (usageLog.length > 5000) usageLog.shift();
}

// Retries (with the AI SDK's exponential backoff) for rate-limited hosted APIs. Default 1 keeps the app snappy;
// the eval sets AI_MAX_RETRIES higher so a free-tier "Too Many Requests" waits instead of falling back.
const MAX_RETRIES = Math.max(0, Number(process.env.AI_MAX_RETRIES ?? 1));
const TIMEOUT_SCALE = MAX_RETRIES > 1 ? 5 : 1;

/** How often a live call failed and the simulator answered instead (the eval reports this). */
export const fallbacks = { count: 0, last: "" };

// If the AI server is down, don't make every request wait for a timeout.
let downUntil = 0;
const live = () => aiMode() === "auto" && Date.now() > downUntil;
function noteFailure(e: unknown) {
  const msg = String((e as Error)?.message ?? e);
  fallbacks.count++;
  fallbacks.last = msg.slice(0, 200);
  // Only an unreachable server pauses live AI; a slow call (e.g. a model loading) does not.
  if (/ECONNREFUSED|ENOTFOUND|fetch failed/i.test(msg)) downUntil = Date.now() + 30_000;
  console.warn("[ai] falling back to simulator:", msg.slice(0, 200));
}

export async function aiObject<T>(opts: {
  name: string;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  tier: Tier;
  mock: () => T;
  /** 0 for extraction/classification (repeatable); higher for writing. */
  temperature?: number;
}): Promise<{ data: T; meta: AIMeta }> {
  const t = Date.now();
  if (live()) {
    try {
      const { output, usage } = await generateText({
        model: provider.chatModel(MODELS[opts.tier]),
        system: opts.system,
        prompt: opts.prompt,
        output: Output.object({ name: opts.name, schema: opts.schema }),
        temperature: opts.temperature,
        abortSignal: AbortSignal.timeout((opts.tier === "fast" ? 60_000 : 180_000) * TIMEOUT_SCALE),
        maxRetries: MAX_RETRIES,
      });
      logUsage(opts.name, opts.tier, usage, Date.now() - t);
      return { data: output as T, meta: { model: MODELS[opts.tier], ms: Date.now() - t, live: true } };
    } catch (e) {
      noteFailure(e);
    }
  }
  return { data: opts.mock(), meta: { model: "simulator", ms: Date.now() - t, live: false } };
}

export async function aiText(opts: { system: string; prompt: string; tier: Tier; mock: () => string }) {
  const t = Date.now();
  if (live()) {
    try {
      const { text, usage } = await generateText({
        model: provider.chatModel(MODELS[opts.tier]),
        system: opts.system,
        prompt: opts.prompt,
        abortSignal: AbortSignal.timeout((opts.tier === "fast" ? 60_000 : 180_000) * TIMEOUT_SCALE),
        maxRetries: MAX_RETRIES,
      });
      logUsage("text", opts.tier, usage, Date.now() - t);
      if (text.trim()) return { text: text.trim(), meta: { model: MODELS[opts.tier], ms: Date.now() - t, live: true } };
    } catch (e) {
      noteFailure(e);
    }
  }
  return { text: opts.mock(), meta: { model: "simulator", ms: Date.now() - t, live: false } };
}

export async function aiEmbed(value: string, mock: () => number[]): Promise<{ vector: number[]; model: string }> {
  if (live()) {
    try {
      const t = Date.now();
      const { embedding, usage } = await embed({
        model: embedProvider.embeddingModel(EMBED_MODEL),
        value,
        abortSignal: AbortSignal.timeout(30_000),
      });
      logUsage("embed", "embed", { inputTokens: usage?.tokens }, Date.now() - t);
      return { vector: embedding, model: EMBED_MODEL };
    } catch (e) {
      noteFailure(e);
    }
  }
  return { vector: mock(), model: "simulator-bow" };
}

export async function aiStatus() {
  const mode = aiMode();
  let reachable = false;
  if (mode === "auto") {
    try {
      const r = await fetch(`${BASE_URL}/models`, {
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
        headers: process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : undefined,
      });
      reachable = r.ok;
    } catch {}
  }
  return { mode, reachable, baseUrl: BASE_URL, fast: MODELS.fast, heavy: MODELS.heavy, embed: EMBED_MODEL };
}
