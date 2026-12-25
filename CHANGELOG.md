# CHANGELOG.md

## V2.1.0 (2026-12-25)

### Fixed
- **Critical CI Dependency Recovery**: Upgraded `esbuild` from `^0.25.0` to `^0.28.0` to resolve the `vite@8.4.6` / `tsx@4.23.16` `ERESOLVE` peer conflict (no `--force` / `--legacy-peer-deps`). Generated valid `package-lock.json`, pinned Node `>=22.0.0`, and switched `.github/workflows/ci.yml` to strict `npm ci`.
- **Production Security Hardening**: Protected ALL non-health reads (`/api/store`, `/api/projects`, `/api/services`, `/api/runtime`, `/api/factory/providers`) in `supabase_jwt` / `production` mode (HTTP `401` when unauthenticated). Restricted public unauthenticated `GET /api/health` to `{ ok, status, version }`. Blocked AI agents (`ai_agent`) from self-approving governance gates (`403`). Added scoped cross-project access checks (`hasProjectAccess`).

### Added
- Async `StorageAdapter` (`storage.ts`) with atomic temp-rename writes locally, optimistic locking (`OptimisticLockError`), remote-existence check before seeding Supabase, and fail-closed HTTP `503` when production DB is unavailable.
- Unified server-side Multi-AI Provider Gateway (`aiGateway.ts`) supporting Gemini, OpenAI, Anthropic, and OpenAI-compatible providers with honest `NOT_CONFIGURED` status, timeout, bounded retry, token usage, cost estimates, and budget cap checks.
- Canonical 16-state durable workflow endpoint (`GET /api/workflow-states`) and provider status/probe endpoints (`GET /api/factory/providers`, `POST /api/factory/providers/:id/probe`).
- Compact single-viewport desktop layout, collapsible desktop sidebar icon rail (`localStorage` preference), inline homepage One Command quick-launch bar, and dedicated **Mobile Bottom Navigation Bar** (`Tổng quan`, `Dự án`, `Factory`, `Duyệt`, `Thêm`).
- Updated `TEST_REPORT.md`, `AI_WORKFLOW_GUIDE.md`, `SERVICE_SETUP_GUIDE.md`, and `.env.example`.

## V2.0.0 (2026-12-25)
- Added `vercel.json`, `api/index.ts`, initial `storage.ts` & `auth.ts`, `ErrorBoundary`, `supabase/migrations/0001_tim_tech_hub_schema.sql`, Anthropic gateway slot, 18 AI agent roles, CI workflow, and smoke tests.
