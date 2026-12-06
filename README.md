# AI Foundry Opportunity Hub

> **Prototype, generated with Claude Code.** Test data only. Not connected to any LSBU system.

A web app for LSBU's AI Foundry. It manages many small automation and AI opportunities quickly, end to end:

**intake → triage → decision → delivery → benefits → governance report**

| Page | Who | What |
| --- | --- | --- |
| `/` | Everyone | Landing page |
| `/new` | Staff | **Hybrid intake.** One big question at a time (text, multiple choice, 1–5 scale). AI reads each answer, fills the live opportunity card, skips what it already knows and, when triage would be unsure, adds up to 3 extra questions. |
| `/me`, `/track/<token>` | Staff | Your requests, their status, and replies to the Foundry's questions |
| `/foundry` | Foundry team | Overview: KPIs, AI agreement rate, top of the inbox, charts |
| `/foundry/inbox` | Foundry team | Requests by priority, with the AI's suggested outcome |
| `/foundry/o/<id>` | Foundry team | Brief, 5-criteria assessment (AI suggestion vs your score), decision with **Use / Steer / Write** reply, delivery, benefits, audit trail |
| `/foundry/fast-lane` | DPM / triage | Quick answers ("Excel already does this", wrong team, duplicate, not feasible). The AI drafts; you approve each one (keyboard: J/K, A, S, E, X). |
| `/foundry/pipeline` | Foundry team | Kanban with owners, blocked flags and ages |
| `/governance` | Governance, DPM, leadership | One printable page for the Finance & Infrastructure Panel. The AI-drafted summary must be approved by a person. |
| `/admin` | System admin | AI level, **question bank editor**, scoring weights, redirect destinations, stage names, AI status, audit log |

The **role switcher** (top right) stands in for Microsoft Entra sign-in in this demo.

## Run it

You need Node 22+.

```bash
npm install
npm run seed      # loads ~20 demo opportunities (wipes the local DB). Run with the dev server STOPPED.
npm run dev       # http://localhost:3000
```

### AI: swappable (local, hosted test model, or Azure OpenAI)

Any OpenAI-compatible endpoint works; set it in `.env.local` (see `.env.example`). Tested with:
- **Local (Ollama)**, below: nothing leaves the laptop.
- **Google Gemini API** (hosted, faster): `AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, plus `AI_API_KEY` and Gemini model names. **Invented test data only.**
- **Azure OpenAI** (production target): see `.env.example`.

### Local models

By default the app talks to **Ollama** on `http://localhost:11434` using an OpenAI-compatible API:

| Tier | Default model | Used for |
| --- | --- | --- |
| fast | `gemma4` (reasoning off, sub-second) | reading answers, wording questions, adaptive questions, steering replies |
| heavy | `gpt-oss:20b` (reasoning medium) | triage assessment, governance summary |
| embeddings | `qwen3-embedding` | duplicate detection |

```bash
ollama pull gemma4 && ollama pull gpt-oss:20b && ollama pull qwen3-embedding
```

**No models? It still works.** If the AI server can't be reached, a built-in rule-based simulator takes over. Set `AI_MODE=mock` to force it, or `AI_MODE=off` to switch AI off entirely (the intake becomes a plain step-by-step form). See `.env.example` for how to point the app at Azure OpenAI or another provider. Only `lib/ai/provider.ts` knows which AI is used.

## Quality

```bash
npm test          # 35 unit tests: intake controller, grounding rails, question bank, scoring, benefit totals, validation
npm run eval -- mylabel   # AI evaluation against 20 labelled cases (12 tuned + 8 held out); uses whatever AI .env.local points at
EVAL_CASES=excel-merge,vpn-problem npm run eval -- quick   # run only some cases
npm run lint
npx next build
```

Light and dark themes follow the system setting; the header toggle overrides it.

Manual end-to-end checks are recorded in [`docs/TEST-LOG.md`](docs/TEST-LOG.md).

## Read next

- [`docs/HOW-IT-WORKS.md`](docs/HOW-IT-WORKS.md): plain-English walkthrough of every module, for anyone asked to explain it
- [`docs/SUMMARY.md`](docs/SUMMARY.md): what it is, in one page
- [`docs/AI-DESIGN.md`](docs/AI-DESIGN.md): how the AI is used, its guardrails and limitations
- [`docs/EVALUATION.md`](docs/EVALUATION.md): measured AI performance, before and after fixes
- [`docs/OVERVIEW-AMENDMENTS.md`](docs/OVERVIEW-AMENDMENTS.md): suggested changes to the team's Project Overview

## Not production-ready (by design)

- **No real sign-in:** the role switcher is a demo stand-in for Entra SSO.
- **SQLite file database:** use Postgres or Dataverse for anything shared.
- **No email notifications:** requesters see updates on their tracking page only.
- **Local AI models:** a real deployment would use an institution-approved provider (e.g. Azure OpenAI).
