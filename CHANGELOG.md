# CHANGELOG.md

## V3.1.0 (2026-12-26) — SMP05 Autonomous AI Software Factory & Enterprise Operations

### Persistence & Database
- **Moved Drive Registry & SOCIVI into Persistent `HubStore`**: Eliminated module-level RAM arrays (`let driveRegistry`, `let sociviPackages`); all Drive mappings, SOCIVI packages, Automated Fix runs, and Factory Execution Logs now persist inside `HubStore` with async `persistOrRespond()` and HTTP `409 VERSION_CONFLICT` optimistic locking.
- **Incremental Supabase Migration (`supabase/migrations/0002_smp05_persistent_operations.sql`)**: Added non-destructive tables with RLS, unique constraints, indexes, and optimistic lock `version` columns for `drive_registry`, `socivi_packages`, `automated_fix_runs`, `factory_execution_logs`, and `approval_gate_history`.
- **Append-Only Gate History**: Every decision on `POST /api/factory/gates/:id/decide` appends an immutable record to `gate.decisionHistory` and `store.factoryExecutionLogs`.

### Security & Factory Execution
- **SSRF Guard (`validatePublicHttpsTarget`)**: Blocks `http://`, `localhost`, `127.*`, `10.*`, `172.16-31.*`, `192.168.*`, `169.254.*`, `::1`, embedded URL credentials, and metadata hosts across deployment probes, Drive mappings, Fix Engine evidence URLs, and SOCIVI permalinks.
- **Automated Fix Engine (`POST /api/factory/fix-runs`)**: Deterministic build/CI log classifier (`TS_ERROR`, `PEER_DEP_CONFLICT`, `MISSING_DEPENDENCY`, `ENV_MISSING`, `ESLINT_ERROR`, `BUILD_TIMEOUT`, `SECURITY_ALERT`) producing honest `MANUAL_HANDOFF` remediation plans with `costStatus: 'NOT_AVAILABLE'` and secret-leak rejection.
- **Prompt Version Diff & Owner Approval (`POST /api/factory/prompts/:id/approve`)**: Line-by-line diff viewer inside `FactoryView.tsx` with Owner-only approval (blocks AI Agent `403`).
- **Deployment HTTPS Probe & Names-Only Env Checklist**: Added `POST /api/smp05/deployments/probe` and `GET /api/smp05/env-checklist` (returns ONLY key names & presence flags, never secret values) with Markdown export inside Vercel Deployment Center.
- **SOCIVI Controls**: Added `PATCH /api/v3/socivi/packages/:id` for Owner HOLD/Approve Dry-Run transitions and strict `PUBLISHED_VERIFIED` evidence validation (`postId` + public HTTPS `permalink`).

## V3.0.0 (2026-12-26) — Customer Zero | One Command to Verified Production

### P0 Defects Fixed
- **Blueprint Promote (`server.ts`)**: Removed automatic `GATE_01` approval on `/api/factory/blueprints/:id/promote`. Promotion now links `projectId`, `workflowId`, `revision`, and `sha256` `revisionHash`, leaves `GATE_01` `pending`, and pauses the workflow at step 1 (`NEEDS_APPROVAL`).
- **Revision-Bound Immutable Approvals**: Replaced simple gate lookup with `checkGateApproval()` verifying `gateCode`, `projectId`, `workflowId`, `revision`/`revisionHash`, and non-AI human approver (`409 STALE_GATE_APPROVAL` on mismatch). Approved gates are now immutable (`409 IMMUTABLE_APPROVAL`).
- **No Fake Completion by Step Index**: Reaching the last workflow step now sets `awaiting_verification` (`WAITING`), requiring explicit `action: 'verify'` with a valid HTTPS `evidenceUrl` (CI run / PR / Preview URL) before marking `VERIFIED` / `COMPLETED`.
- **Honest Iteration Telemetry**: Removed hardcoded fake `costUsd: 2.4` and `tokens: 79200` from `/api/factory/iterations/:id/step`; records `null` with `costStatus: 'NOT_AVAILABLE'` unless real telemetry is provided.

### Added
- **Customer Zero Home (`OverviewView.tsx`)**: Added 5-pillar V3 quick bar (`Tổng quan` / `Dự án` / `Công việc AI` / `Nội dung & truyền thông` / `Cấu hình quản trị`), prompt copy `"Bạn muốn xây dựng/vận hành dự án gì?"`, and live computed workflow bucket counts (`GET /api/v3/customer-zero/summary`).
- **Project Drive Registry (`DriveRegistryView.tsx`, `/api/v3/drive-registry`)**: Mapped TIM's 3 real Google Drive/Sheets URLs, 8 logical folders (`01 Research & Blueprint` → `08 Content Social`), and duplicate-ID protection (`409 DUPLICATE_DRIVE_MAPPING`).
- **SOCIVI Orchestrator (`SociviOrchestratorView.tsx`, `/api/v3/socivi`)**: Orchestrator-only contract for pilot **ROAR P11** (`RWA001` locked reference, `RWA002`, `RWM012`), `2–5` slots/day ICT, Dot `150/day` render quota (reserving `150` separately for TIM), `HOLD` guard (`409 PACKAGE_ON_HOLD`), and duplicate `contentCode + revision` block (`409`).
- **Brand Assets**: Added vector `/public/logo.svg`, `/public/favicon.svg`, `/public/site.webmanifest`, Owner avatar, and OpenGraph thumbnail metadata.

## V2.2.0 (2026-12-26) — SMP04 Autonomous Software Factory & Production Readiness

### Security & Access Control
- **Default-Deny Project Scope (`auth.ts`)**: `hasProjectAccess()` now denies non-owner/admin actors in `supabase_jwt` / Production mode when `app_metadata.allowed_projects` is missing/empty. Added `filterStoreByProjectScope()` covering all 20 project-scoped collections (including `repositories`, `deployments`, `prompts`, `durableWorkflows`, `approvals`, `approvalGates`, `aiTasks`, and `auditLogs`) and wired it into `GET /api/store`.
- **Production Demo Reset Guard**: `POST /api/reset-demo` now unconditionally returns HTTP `403` (`DEMO_RESET_FORBIDDEN_IN_PROD`) when `APP_MODE=production`.

### Persistence Engine
- **Async Confirmed Writes & HTTP `409 Conflict` (`server.ts`)**: Added `persistOrRespond()` with snapshot rollback and optimistic locking check middleware reading `x-expected-version` / `If-Match`. Critical mutations (`POST /api/projects`, `POST /api/factory/workflows`, `POST /api/factory/workflows/:id/action`, `POST /api/factory/gates/:id/decide`, `POST /api/reset-demo`) now `await` storage persistence before returning HTTP 2xx, return `409 VERSION_CONFLICT` and reload latest state on stale writes, and return `503` if persistence fails.

### Governance & Honest Integrations
- **Backend `GATE 01`–`04` & Retry-Limit Enforcement**: `POST /api/factory/workflows/:id/action` blocks `advance` / `resume` past any unapproved `GATE` step with HTTP `409` (`GATE_APPROVAL_REQUIRED`) and caps `retry` at `maxRetries` (marks workflow `failed`, returns `409 RETRY_LIMIT_REACHED`).
- **6-State External Adapter Honesty (`aiGateway.ts`)**: `NOT_CONFIGURED | CONFIGURED | CONNECTED | DISCONNECTED | ERROR | MANUAL_HANDOFF`. API key presence yields `CONFIGURED` (never `CONNECTED`) until a live probe succeeds; `google_ai_studio` reports `MANUAL_HANDOFF`. Added `GET /api/adapters/status`.
- **Honest Testing Matrix & Playwright Scaffold**: Added `GET /api/testing/matrix`, `playwright.config.ts`, and `tests/e2e/smoke.spec.ts` (Desktop `1280×720` & Mobile `390×844`). Playwright browser runs are honestly marked `NOT_RUN` until Chromium runs in CI/local.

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
