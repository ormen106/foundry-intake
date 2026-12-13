#!/usr/bin/env bash
# Vercel build: seed the demo database with the simulator, fold the WAL into
# the main file so a single data/demo.db ships with the functions, then build.
set -euo pipefail
# With the shared Turso database the data lives there (seed it with scripts/seed-remote.sh), so skip the file.
if [ -n "${TURSO_DATABASE_URL:-}" ]; then exec npx next build; fi
rm -f data/demo.db data/demo.db-wal data/demo.db-shm
AI_MODE=mock DATABASE_PATH=./data/demo.db npm run seed
node -e "const D=require('better-sqlite3');const d=new D('data/demo.db');d.pragma('wal_checkpoint(TRUNCATE)');d.pragma('journal_mode = DELETE');d.close()"
rm -f data/demo.db-wal data/demo.db-shm
npx next build
