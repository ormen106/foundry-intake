// Runs once when the server starts. Warms the local fast model so the first
// intake turn doesn't wait for it to load into memory.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.AI_MODE === "mock" || process.env.AI_MODE === "off") return;
  const base = (process.env.AI_BASE_URL ?? "http://localhost:11434/v1").replace(/\/v1\/?$/, "");
  const model = process.env.AI_FAST_MODEL ?? "gemma4";
  fetch(`${base}/api/generate`, {
    method: "POST",
    body: JSON.stringify({ model, prompt: "", keep_alive: "30m" }),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => {});
}
