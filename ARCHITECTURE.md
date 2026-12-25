# ARCHITECTURE.md — TIM TECH HUB V2.0.0

## High-Level Layers

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 + Recharts, wrapped in `ErrorBoundary`.
  - Preserves all 100 modules (TH01–TH100+), Master Project Portfolio (`TIM001`–`TIM044`), AI Software Factory, Identity & Auto Config, and Control Centers.
- **API Layer (`server.ts`, `api/index.ts`)**:
  - Dual-runtime Express server: runs with Vite middleware locally (`npm run dev`) or as a Vercel Node Serverless Function (`api/index.ts`).
  - Dynamic `import('vite')` executes only during local development so serverless cold starts stay lean.
- **Security & Auth Layer (`auth.ts`)**:
  - Security headers middleware, per-IP rate limiting (read/write/AI buckets), fail-closed Supabase JWT verification when `APP_MODE=production`, isolated Experience Demo mode otherwise.
- **Storage Adapter (`storage.ts`)**:
  - `local_json`: `data/tim-tech-hub.json` (local dev only; guarded against writes when `VERCEL=1`).
  - `experience_ephemeral`: in-memory serverless store on Vercel when no database is configured (explicitly reported as ephemeral).
  - `supabase_postgres`: REST snapshot adapter ready for Supabase PostgreSQL (`tim_hub_snapshots`) alongside full normalized DDL in `supabase/migrations/0001_tim_tech_hub_schema.sql`.
- **Multi-AI Gateway & 18-Role Factory**:
  - `gw-gemini` (`gemini-helium` server-side via `@google/genai` when `GEMINI_API_KEY` is configured).
  - `gw-openai` (`OPENAI_API_KEY` server check, honest `not_connected` if absent).
  - `gw-anthropic` (`ANTHROPIC_API_KEY` server check, honest `not_connected` if absent).
  - `gw-aistudio` (transparent manual handoff).
  - `gw-coding-agent` (honest `not_connected` until GitHub App worker connected).
  - 18 Factory Agent roles (16 prior roles + `Release Manager Agent` + `Compliance & Audit Agent`).
