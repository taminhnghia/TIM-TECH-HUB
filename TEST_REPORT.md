# TEST_REPORT.md — TIM TECH HUB V3.0.0 (Customer Zero)

## Verified Locally (V3.0.0)

- **TypeScript (`tsc --noEmit`)**: Verified via `lint_applet` (PASS).
- **Production build (`vite build`)**: Verified via `compile_applet` (PASS).
- **Vercel serverless import (`VERCEL=1`)**: Verified via `api/index.ts` import check (`vercel-import-ok function`).
- **Smoke & Security Suite (`npm test` / `tsx --test tests/smoke.test.mjs`)**: **13/13 PASS**:
  1. Master seed V3.0.0 (`TIM001`–`TIM044`, 18 AI Agents, Anthropic/OpenAI/Gemini gateways).
  2. Async storage Vercel ephemeral detection & `OptimisticLockError`.
  3. Core Experience Mode API endpoints (`/api/health`, `/api/workflow-states`, `/api/factory/providers`, `/api/adapters/status`, `/api/testing/matrix`, JSON `404`).
  4. **6-state adapter honesty**: key presence → `CONFIGURED` (never `CONNECTED`), `google_ai_studio` → `MANUAL_HANDOFF`.
  5. **HTTP `409` optimistic locking** on stale `x-expected-version` header (`VERSION_CONFLICT`).
  6. **Durable workflow `GATE` & retry cap**: blocks `advance`/`resume` past unapproved `GATE 01` (`409 GATE_APPROVAL_REQUIRED`), stops `retry` at `maxRetries` (`409 RETRY_LIMIT_REACHED`, sets `failed`).
  7. **Production guard**: blocks unauthenticated reads/writes (`401`), blocks `POST /api/reset-demo` unconditionally (`401`/`403`), minimal public `/api/health`.
  8. **Default-deny `filterStoreByProjectScope()`** across project-scoped collections in JWT mode.
  9. **AI Agent self-approval block** (`403`).
  10. **Store sanitization** (never leaks `passcodeHash`/`passcodeSalt`).
  11. **SMP03-UI 8-group navigation invariants**.
  12. **V3.0 Customer Zero P0 fixes**: blueprint promote keeps `GATE_01` `pending` & workflow at `NEEDS_APPROVAL`; approved gates are immutable (`409 IMMUTABLE_APPROVAL`); `action: 'verify'` requires safe HTTPS `evidenceUrl`; iteration steps record `costUsd: null`, `tokens: null`, `costStatus: 'NOT_AVAILABLE'`.
  13. **V3.0 Drive Registry, SOCIVI Orchestrator & Summary**: 3 real TIM Drive/Sheet sources, duplicate Drive ID guard (`409`), SOCIVI `HOLD` guard (`409`), honest Customer Zero summary (`NOT_AVAILABLE` metrics).

## Not Yet Run / External Verification Required

- **Playwright E2E (`playwright.config.ts`, `tests/e2e/smoke.spec.ts`)**: `NOT_RUN` — Chromium binaries are not installed/executed in this sandbox.
- **Live GitHub Actions CI & Vercel URL (`https://tim-tech-hub.vercel.app/`)**: `BLOCKED` — requires pushing V3.0.0 and `package-lock.json` to GitHub first.
- **Live Supabase PostgreSQL & RLS**: `CONFIGURATION_REQUIRED` — requires setting `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- **Google Drive OAuth & SOCIVI API**: `CONFIGURATION_REQUIRED` / `MANUAL_HANDOFF` — Drive Registry & SOCIVI packages currently run as in-memory demo-seeded registries until connected to live APIs/DB.
- **External AI API live probes (OpenAI, Anthropic, OpenAI-compatible)**: `CONFIGURATION_REQUIRED` — only `GEMINI_API_KEY` is present on server; starts as `CONFIGURED` until live-probed.

