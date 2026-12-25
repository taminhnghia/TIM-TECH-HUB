# CHANGELOG.md

## V2.0.0 (2026-12-25)

### Added
- `vercel.json` and `api/index.ts` for Vercel serverless deployment.
- `storage.ts` storage adapter supporting `local_json`, `experience_ephemeral` (no FS writes on Vercel), and `supabase_postgres` (REST snapshot sync).
- `auth.ts` production JWT verification (locks out `x-tim-role`/`x-tim-actor` spoofing in production), security headers middleware, and per-IP rate limiting.
- `GET /api/projects`, `GET /api/services`, `GET /api/runtime`, JSON `404` catch-all for `/api/*`, and safe JSON error handler.
- `src/components/ErrorBoundary.tsx` for recoverable UI error handling.
- Anthropic Claude API gateway slot (`gw-anthropic`, honest `not_connected`) and 2 additional agent roles (`agt-release`, `agt-compliance` → 18 total roles).
- `supabase/migrations/0001_tim_tech_hub_schema.sql` with RLS, indexes, soft deletes, optimistic locking, and append-only audit logs.
- `.github/workflows/ci.yml` and `tests/smoke.test.mjs` (`npm test`).
- Documentation: `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `VERCEL_DEPLOYMENT_GUIDE.md`, `DATABASE_SCHEMA.md`, `MODULE_MATRIX.md`.

### Changed
- Refactored `server.ts` to export `app` without unconditionally calling `app.listen()` or loading Vite on Vercel.
- Updated `src/App.tsx` to label demo role preview honestly and display an ephemeral storage notice when running on Vercel without Supabase DB.
- Bumped `package.json` and store `schemaVersion` from `1.4.0` to `2.0.0`.
