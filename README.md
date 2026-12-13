# AI Foundry Opportunity Hub

> **Prototype, generated with Claude Code.** Test data only. Not connected to any LSBU system.

A web app for LSBU's AI Foundry. It manages many small automation and AI opportunities quickly, end to end:

**intake → triage → decision → delivery → benefits → governance report**

| Page | Who | What |
| --- | --- | --- |
| `/` | Everyone | Landing page |
| `/new` | Staff | **Writing canvas.** People describe the task in their own words; the AI fills a live sentence ("3 people in Registry spend 3 hours moving information between systems every week, using Excel") with tinted blanks they keep or change. Exact numbers for how often, how many and how long; a process strip (today / if it were fixed); questions for the kind of task; a few follow-ups only where triage would be unsure; and an offer to **join a similar request** instead of sending a duplicate. |
| `/me`, `/track/<token>` | Staff | Your requests and their status. Answer the Foundry's questions by tapping, and add the details asked after sending (business owner, idea source, deadline date). |
| `/foundry` | Foundry team | Overview: KPIs, AI agreement rate, top of the inbox, charts |
| `/foundry/inbox` | Foundry team | Requests by priority, with the AI's suggested outcome. **Batch** view: one sentence per request with hours a year; approve several AI suggestions at once. |
| `/foundry/o/<id>` | Foundry team | Brief, 5-criteria assessment (AI suggestion vs your score), decision with **Use / Steer / Write** reply ("Ask for info" carries up to 3 AI-drafted, tap-to-answer questions), teams who joined it, delivery, benefits, audit trail |
| `/foundry/fast-lane` | DPM / triage | Quick answers ("Excel already does this", wrong team, duplicate, not feasible). The AI drafts; you approve each one (keyboard: J/K, A, S, E, X). |
| `/foundry/pipeline` | Foundry team | Kanban with owners, blocked flags and ages |
| `/governance` | Governance, DPM, leadership | One printable page for the Finance & Infrastructure Panel. The AI-drafted summary must be approved by a person. |
| `/admin` | System admin | AI feature switches, **question bank editor** (modes: always, if needed, after sending, off), scoring weights, redirect destinations, stage names, AI status, audit log |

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

**No models? It still works.** If the AI server can't be reached, a built-in rule-based simulator takes over. Set `AI_MODE=mock` to force it, or `AI_MODE=off` to switch AI off entirely (people fill every blank themselves and the team's own bank questions are used). See `.env.example` for how to point the app at Azure OpenAI or another provider. Only `lib/ai/provider.ts` knows which AI is used.

## Quality

```bash
npm test          # 70 unit tests: intake controller and canvas, grounding rails, amounts, task kinds, question rounds, question bank, scoring, benefit totals, validation
npm run eval -- mylabel   # AI evaluation against 20 labelled cases (12 tuned + 8 held out); uses whatever AI .env.local points at
EVAL_CASES=excel-merge,vpn-problem npm run eval -- quick   # run only some cases
npm run lint
npx next build
```

Light and dark themes follow the system setting; the header toggle overrides it.

## AI switches (Admin)

Each AI feature can be switched off on its own; the form still works without it.

| Switch | On | Off |
| --- | --- | --- |
| Read what people write | Fills the details their writing already gives, with the words it relied on | People fill every blank |
| Smart follow-up questions | Asks a few questions only where triage would be unsure (up to the limit set) | The "if needed" questions are asked to everyone |
| Clarifying round after sending (off by default) | If triage is still unsure, the AI sends one round of up to 3 questions itself, labelled as automatic. Never a decision. | Only the team asks for more information |

## Deploying the demo

The demo runs on Vercel with a seeded database and the simulator AI (`scripts/vercel-build.sh`). Deploy from a clean export of a committed branch, so local work and the ignored `dist/` folder are not uploaded:

```bash
D=$(mktemp -d) && git archive <branch> | tar -x -C "$D" && mkdir "$D/.vercel" && cp .vercel/project.json "$D/.vercel/"
cd "$D" && vercel deploy --prod
```

The database starts fresh on each cold start: demo changes don't persist.

## Not production-ready (by design)

- **No real sign-in:** the role switcher is a demo stand-in for Entra SSO.
- **SQLite file database:** use Postgres or Dataverse for anything shared.
- **No email notifications:** requesters see updates on their tracking page only.
- **Local AI models:** a real deployment would use an institution-approved provider (e.g. Azure OpenAI).
