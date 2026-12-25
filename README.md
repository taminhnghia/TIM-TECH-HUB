# TIM TECH HUB (V2.0.0)

Centralized Technology Operating System, AI Software Factory (TH01–TH100+), and Master Project Portfolio (`TIM001`–`TIM044`).

## Runtime Modes

- **Experience Mode (default)**: Safe isolated demo environment (`APP_MODE=experience`). Works with zero external paid API keys. Role switching previews RBAC only inside the demo store and cannot mutate external services.
- **Production Mode (`APP_MODE=production`)**: Requires Supabase Auth + PostgreSQL (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). Client-supplied role headers (`x-tim-role`, `x-tim-actor`) are ignored; all mutations require a verified Bearer JWT.

## Local Development

```bash
npm install
npm run dev
```

Runs Vite + Express API on `http://localhost:3000`.

## Verification

```bash
npm run lint
npm run build
npm test
```

## Documentation

- `ARCHITECTURE.md` — Runtime, storage adapters, and AI Software Factory layout.
- `SECURITY.md` — Authentication boundaries, secret hygiene, and production rules.
- `VERCEL_DEPLOYMENT_GUIDE.md` — How `vercel.json` + `api/index.ts` deploy safely on Vercel.
- `DATABASE_SCHEMA.md` — Normalized PostgreSQL schema and RLS overview (`supabase/migrations/0001_tim_tech_hub_schema.sql`).
- `MODULE_MATRIX.md` — Module status overview (TH01–TH100+).
- `CHANGELOG.md` — Version history (`1.4.0` → `2.0.0`).
