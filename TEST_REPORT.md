# TEST_REPORT.md — TIM TECH HUB V2.2.0

## Verified Locally (SMP04 V2.2.0)

- **TypeScript (`tsc --noEmit`)**: Verified via `lint_applet`.
- **Production build (`vite build`)**: Verified via `compile_applet`.
- **Smoke & Security Suite (`npm test` / `tsx --test tests/smoke.test.mjs`)**: Covers:
  1. Master seed V2.2.0 (`TIM001`–`TIM044`, 18 AI Agents, Anthropic/OpenAI/Gemini gateways).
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

## Not Yet Run / External Verification Required

- **Playwright E2E (`playwright.config.ts`, `tests/e2e/smoke.spec.ts`)**: `NOT_RUN` — Chromium binaries are not installed/executed in this sandbox.
- **Live GitHub Actions CI & Vercel URL (`https://tim-tech-hub.vercel.app/`)**: `BLOCKED` — requires pushing V2.2.0 and `package-lock.json` to GitHub first.
- **Live Supabase PostgreSQL & RLS**: `NOT_CONFIGURED` — requires setting `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- **External AI API live probes (OpenAI, Anthropic, OpenAI-compatible)**: `NOT_CONFIGURED` — only `GEMINI_API_KEY` is present on server; starts as `CONFIGURED` until live-probed.
