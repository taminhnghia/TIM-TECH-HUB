# DATABASE_SCHEMA.md

Migration file: `supabase/migrations/0001_tim_tech_hub_schema.sql`

## Normalized Tables

- `tim_hub_snapshots` — Progressive migration snapshot table (service-role RLS only).
- `project_groups` — Portfolio groupings (8 seeded groups).
- `projects` — Master & dynamic projects (`TIM001`–`TIM044`, `NEEDS_REVIEW` default, soft delete `is_deleted`/`deleted_at`, optimistic lock `version`).
- `repositories` — GitHub Auto Discovery records (uncapped pagination).
- `project_repository_links` — Rule-based & Owner-reviewed mappings.
- `deployments` & `domains` — Vercel/Cloudflare deployment & DNS metadata.
- `services` & `project_services` — Service registry & shared/dedicated isolation mapping.
- `env_vars` — Metadata references only (no plaintext secrets).
- `knowledge_base`, `prompts`, `workflows`, `approvals`, `approval_gates`, `ai_tasks`, `test_runs` — AI Software Factory persistence.
- `audit_logs` — Append-only audit trail.

## Security Policy

All tables enable Row Level Security (`ENABLE ROW LEVEL SECURITY`). Privileged mutations check `auth.jwt() -> 'app_metadata' ->> 'role'` (server-controlled claim, never user-editable metadata). `owner_only` approval gates restrict write actions strictly to `owner`.
