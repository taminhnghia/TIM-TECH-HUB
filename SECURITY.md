# SECURITY.md — TIM TECH HUB V2.0.0

## Verified Safeguards

1. **No client-header privilege escalation in Production**:
   - When `APP_MODE=production` (or when Supabase Auth is configured without `ALLOW_DEMO_ROLE_PREVIEW=true`), the server verifies `Authorization: Bearer <jwt>` against Supabase `/auth/v1/user`.
   - `x-tim-role` and `x-tim-actor` headers are completely ignored in `supabase_jwt` mode.
   - Unauthenticated state-changing requests fail closed with HTTP `401`.
2. **Isolated Experience Mode**:
   - When running in default Experience Mode (`experience_demo_isolated`), role switching previews RBAC strictly inside the isolated demo dataset.
   - External real-world mutations remain disabled (`externalMutationsDisabled: true`).
3. **Secret & Credential Boundaries**:
   - API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`) remain strictly server-side in `process.env`.
   - Never stored in `localStorage`, never prefixed with `VITE_`, and never returned by `/api/store` or `/api/runtime`.
   - `ownerIdentity.passcodeHash` and `passcodeSalt` are stripped before sending `/api/store`.
   - Secret regex guard rejects accidental plaintext API keys/private keys pasted into Knowledge Base or env metadata notes.
   - Platform never collects external passwords, OTP codes, or TOTP seeds.
4. **Transport & API Hardening**:
   - Security headers enabled (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security` in HTTPS/prod).
   - Per-IP in-memory rate limiting across read, write, and AI routes.
   - Safe JSON error handler prevents stack trace leakage.
   - Unknown `/api/*` routes return JSON `404`, never HTML.
5. **Database RLS**:
   - `supabase/migrations/0001_tim_tech_hub_schema.sql` enables Row Level Security on all tables, enforces `app_metadata.role` checks, protects `owner_only` approval gates, and keeps `audit_logs` append-only.
