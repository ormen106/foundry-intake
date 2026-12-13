#!/usr/bin/env bash
# Reset the shared live database (Turso) to the demo data. Needs TURSO_DATABASE_URL and
# TURSO_AUTH_TOKEN, e.g. from `vercel env pull .env.turso` then `set -a; . ./.env.turso; set +a`.
set -euo pipefail
: "${TURSO_DATABASE_URL:?set TURSO_DATABASE_URL}"
AI_MODE=mock npm run seed
