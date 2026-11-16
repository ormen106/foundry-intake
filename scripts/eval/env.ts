// Imported FIRST by the eval runner: use a throwaway database so evaluation
// never touches the demo data.
import fs from "node:fs";
import path from "node:path";

const p = path.join(process.cwd(), "data", "eval.db");
for (const f of [p, `${p}-wal`, `${p}-shm`]) fs.rmSync(f, { force: true });
process.env.DATABASE_PATH = p;
