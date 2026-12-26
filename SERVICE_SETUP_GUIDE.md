# SERVICE_SETUP_GUIDE.md — TIM TECH HUB V2.2.0

Centralized service setup is deferred to the final phase; Experience Mode operates safely with zero external paid API keys.

## Standard Adapter Lifecycle

`Discover → Connect → Test → Plan → Approve → Apply → Verify → Rollback → Audit`

## Environment Reference

- Optional AI providers (server-side only): `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL`.
- Optional discovery (read-only recommended): `GITHUB_TOKEN`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`.
- Production database & auth: `APP_MODE=production`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

Never prefix private secrets with `VITE_`, and never store external passwords, OTP codes, or TOTP seeds in the platform.
