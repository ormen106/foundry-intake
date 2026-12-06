// Imported FIRST by the eval runner.
// 1. Load .env.local (as the app does), so the eval uses the same AI the app uses.
// 2. Use a throwaway database (one per run label, so two runs can go side by side)
//    so evaluation never touches the demo data.
import fs from "node:fs";
import path from "node:path";

const envFile = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
// Hosted free tiers rate-limit: wait and retry rather than silently falling back to the simulator.
process.env.AI_MAX_RETRIES ??= "6";

const label = (process.argv[2] ?? "run").replace(/[^a-z0-9_-]/gi, "_");
const p = path.join(process.cwd(), "data", `eval-${label}.db`);
for (const f of [p, `${p}-wal`, `${p}-shm`]) fs.rmSync(f, { force: true });
process.env.DATABASE_PATH = p;
