# VERCEL_DEPLOYMENT_GUIDE.md

## Root Causes Fixed in V2.0.0

1. Missing `vercel.json` and `api/` serverless entry point (Express previously only ran via `app.listen(3000)`).
2. Local filesystem writes (`data/tim-tech-hub.json`) attempted on Vercel's read-only serverless runtime.
3. Missing Vite dynamic import guard (`api/index.ts` no longer loads Vite dev server in production).
4. Missing `GET /api/projects`, `GET /api/services`, and explicit JSON `404` catch-all for `/api/*`.
5. Missing React `ErrorBoundary` for graceful UI failure recovery.

## Deployment Configuration

- `vercel.json`:
  - `buildCommand`: `npm run build`
  - `outputDirectory`: `dist`
  - Rewrites `/api/(.*)` → `/api/index`
  - Rewrites non-API routes `/((?!api/).*)` → `/index.html`
- `api/index.ts`:
  - Exports the single Express app instance from `server.ts` (`app.listen()` is skipped automatically when `VERCEL` env var is set).

## Environment Variables on Vercel (Optional for Experience Mode)

- Experience Mode works with zero env vars (uses honest ephemeral serverless memory and shows an amber notice until Supabase is configured).
- For live Gemini AI features: add `GEMINI_API_KEY` (server-side only, never `VITE_`).
- For private/84+ GitHub Auto Discovery: add `GITHUB_TOKEN` (read-only recommended).
- For Vercel project discovery: add `VERCEL_TOKEN` (optional `VERCEL_TEAM_ID`).
- For persistent PostgreSQL & Production Auth: run `supabase/migrations/0001_tim_tech_hub_schema.sql`, then set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `APP_MODE=production`.

## Post-Deploy Verification Checklist

After pushing to GitHub and deploying on Vercel, verify:
1. `GET /api/health` → HTTP `200` JSON with `ok: true`, `schemaVersion: "2.0.0"`, `persistenceMode`.
2. `GET /api/projects` → HTTP `200` JSON (`total: 44`).
3. `GET /api/services` → HTTP `200` JSON.
4. `GET /api/does-not-exist` → HTTP `404` **JSON** (never HTML).
5. `/` loads the UI cleanly with assets under `/src/assets/images/` and zero console 404 errors.
