import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embed, generateText, Output } from "ai";
import type { z } from "zod";

// ONE place that knows which AI is used. Today: local models through Ollama's
// OpenAI-compatible API. Later: point AI_BASE_URL / model names at Azure
// OpenAI (or whatever the Foundry adopts) — nothing else in the app changes.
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

// If the AI server is down, don't make every request wait for a timeout.
let downUntil = 0;
const live = () => aiMode() === "auto" && Date.now() > downUntil;
function noteFailure(e: unknown) {
  const msg = String((e as Error)?.message ?? e);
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
      const { output } = await generateText({
        model: provider.chatModel(MODELS[opts.tier]),
        system: opts.system,
        prompt: opts.prompt,
        output: Output.object({ name: opts.name, schema: opts.schema }),
        temperature: opts.temperature,
        abortSignal: AbortSignal.timeout(opts.tier === "fast" ? 60_000 : 180_000),
        maxRetries: 1,
      });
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
      const { text } = await generateText({
        model: provider.chatModel(MODELS[opts.tier]),
        system: opts.system,
        prompt: opts.prompt,
        abortSignal: AbortSignal.timeout(opts.tier === "fast" ? 60_000 : 180_000),
        maxRetries: 1,
      });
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
      const { embedding } = await embed({
        model: provider.embeddingModel(EMBED_MODEL),
        value,
        abortSignal: AbortSignal.timeout(30_000),
      });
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
      const r = await fetch(`${BASE_URL}/models`, { signal: AbortSignal.timeout(1500), cache: "no-store" });
      reachable = r.ok;
    } catch {}
  }
  return { mode, reachable, baseUrl: BASE_URL, fast: MODELS.fast, heavy: MODELS.heavy, embed: EMBED_MODEL };
}
