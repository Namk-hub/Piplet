# Piplet Architecture

A readable map of the repo — what every folder and file owns, how data moves end-to-end, and how to test each piece individually.

## High-Level Data Flow

```mermaid
flowchart LR
    HN["HN Algolia API"] --> Run["pipeline/run.ts"]
    RSS["4 RSS/Atom Feeds"] --> Run
    Run -->|"normalizeUrl + upsert"| DB[("Postgres + pgvector")]
    Run -->|"unsummarized rows"| Enrich["lib/enrich.ts"]
    Enrich -->|"if snippet < 200 words"| Web["Fetch + Readability/JSDOM"]
    Enrich -->|"strict JSON (+1 retry)"| LLM["lib/llm.ts (Gemini / Ollama)"]
    Enrich -->|"768-d unit vector"| Embed["lib/embeddings.ts (Gemini)"]
    Enrich -->|"atomic transaction"| DB
    DB --> API["app/api/* (Next.js Route Handlers)"]
    API --> UI["app/page.tsx (TODO)"]
```

## Directory Layout

```text
db/                       Database layer (DDL, migration, seeding)
├── schema.sql            Tables (sources, articles, sightings, summaries, topics, article_topics) + HNSW index
├── migrate.ts            Runs schema.sql against DATABASE_URL
└── seed.ts               Idempotently seeds initial sources and fixed topics

lib/                      Shared infrastructure & domain logic
├── db.ts                 Shared pg Pool + typed query() helper
├── http.ts               postJsonWithRetry() (timeouts, exponential backoff + jitter), HttpError, sleep()
├── url.ts                normalizeUrl() for cross-source deduplication
├── llm.ts                Provider switch (gemini | ollama) behind generate(prompt)
├── embeddings.ts         Gemini gemini-embedding-001 -> validated, L2-normalized 768-d vectors
├── enrich.ts             Extract text -> LLM JSON summary/topics -> embed -> transactional save
└── queries.ts            Shared SQL projections, parameterized filters, row mappers for API routes

pipeline/                 Standalone CLI ingestion & enrichment pipeline
├── run.ts                Orchestrator: collect -> normalize/upsert -> enrich pending -> close pool
└── collectors/
    ├── types.ts          RawItem contract returned by every collector
    ├── feeds.ts          Declarative list of RSS/Atom feeds
    ├── hn.ts             Hacker News Algolia collector (>30 pts, last 48h)
    └── rss.ts            Concurrent RSS/Atom parser (per-feed isolation, >= year 2000, max 50 items/feed)

app/                      Next.js 16 App Router
├── api/
│   ├── feed/route.ts     GET /api/feed    — paginated feed with source/topic/summarized filters & sort
│   ├── search/route.ts   GET /api/search  — hybrid pgvector + ILIKE search (keyword fallback)
│   ├── sources/route.ts  GET /api/sources — sources with distinct article counts
│   └── trends/route.ts   GET /api/trends  — trending topics & stories over a time window
├── layout.tsx            Root layout (starter placeholder — UI not built yet)
├── page.tsx              Home page (starter placeholder — UI not built yet)
└── globals.css           Tailwind v4 stylesheet

tests/                    All test suites (offline unit + live smoke)
├── unit/                 Offline unit tests (*.test.ts, no DB/network)
│   ├── url.test.ts       lib/url.ts
│   ├── http.test.ts      lib/http.ts
│   ├── embeddings.test.ts lib/embeddings.ts
│   ├── enrich.test.ts    lib/enrich.ts (pure parsing & validation helpers)
│   ├── queries.test.ts   lib/queries.ts
│   └── rss.test.ts       pipeline/collectors/rss.ts (date floor, sorting, cap)
└── smoke/                Live per-file smoke checks (*.smoke.ts, real DB/APIs)
    ├── db.smoke.ts       DB connection, pgvector check, table & enrichment counts
    ├── hn.smoke.ts       Live test of pipeline/collectors/hn.ts
    ├── rss.smoke.ts      Live test of pipeline/collectors/rss.ts
    ├── extract.smoke.ts  Live test of Readability/JSDOM extraction in lib/enrich.ts
    ├── llm.smoke.ts      Live test of lib/llm.ts (configured LLM_PROVIDER)
    ├── embeddings.smoke.ts Live test of lib/embeddings.ts (Gemini 768-d embedding)
    └── api.smoke.ts      Live check of all 4 /api/* endpoints against a running server
```

## Environment Variables

| Variable | Required | Default | Used by |
|---|---|---|---|
| `DATABASE_URL` | Yes | — | `lib/db.ts`, `db/*`, `pipeline/run.ts`, `app/api/*` |
| `GEMINI_API_KEY` | Yes (for embeddings & Gemini LLM) | — | `lib/embeddings.ts`, `lib/llm.ts` |
| `LLM_PROVIDER` | No | `gemini` | `lib/llm.ts` (`gemini` or `ollama`) |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | `lib/llm.ts` |
| `OLLAMA_URL` | No | `http://localhost:11434` | `lib/llm.ts` (uses `gemma4:e2b`) |
| `ENRICH_LIMIT` | No | `30` | `pipeline/run.ts` |
| `ENRICH_DELAY_MS` | No | `500` | `pipeline/run.ts` |

## Commands Cheat Sheet

```bash
# Offline unit tests (fast, no network/DB)
npm test

# Static checks
npm run lint
npx tsc --noEmit

# Database setup
npm run db:migrate
npm run db:seed

# Per-file live smoke checks
npm run smoke:db
npm run smoke:hn
npm run smoke:rss
npm run smoke:extract
npm run smoke:llm
npm run smoke:embeddings
npm run smoke:api        # requires `npm run dev` (or set API_BASE_URL)

# Full ingestion + enrichment run
npm run pipeline:run
```

## Automation (GitHub Actions)

[`.github/workflows/pipeline.yml`](.github/workflows/pipeline.yml) runs `npm run pipeline:run` automatically every 8 hours (`0 */8 * * *`) with `ENRICH_LIMIT=15` and `ENRICH_DELAY_MS=1500` (and supports manual runs via **Actions → Ingestion & Enrichment Pipeline → Run workflow**).

Required GitHub repository secrets (**Settings → Secrets and variables → Actions → Secrets**):
- `DATABASE_URL` — Neon Postgres connection string (prefer `?sslmode=verify-full`)
- `GEMINI_API_KEY` — Gemini API key

Optional GitHub repository variable (**Variables** tab):
- `GEMINI_MODEL` — defaults to `gemini-3.5-flash-lite`
