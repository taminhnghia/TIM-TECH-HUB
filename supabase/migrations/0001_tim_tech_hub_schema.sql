-- ============================================================================
-- TIM TECH HUB V2.0.0 — Supabase PostgreSQL Schema & RLS Migration
-- Baseline: schema 1.4.0 -> 2.0.0
-- Security: Row Level Security enabled on all tables.
-- Soft delete & optimistic locking (`version`) included for core records.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 0. Snapshot table used by the V2.0.0 REST adapter during progressive migration
create table if not exists public.tim_hub_snapshots (
  id text primary key,
  schema_version text not null default '2.0.0',
  payload jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.tim_hub_snapshots enable row level security;

create policy "tim_hub_snapshots_service_role_only"
  on public.tim_hub_snapshots
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- 1. Project Groups
create table if not exists public.project_groups (
  id text primary key,
  name text not null,
  description text default '',
  color text default '#1D4ED8',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Projects (TIM001–TIM044 + dynamic projects)
create table if not exists public.projects (
  id text primary key,
  code text not null unique,
  name text not null,
  description text default '',
  category text default 'Platform',
  classification text not null default 'needs_review',
  group_id text references public.project_groups(id) on delete set null,
  status text not null default 'NEEDS_REVIEW',
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  priority text not null default 'medium',
  environment text not null default 'development',
  repository_url text default '',
  production_url text default '',
  monthly_cost_usd numeric(12,2) not null default 0,
  favorite boolean not null default false,
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_status on public.projects(status) where is_deleted = false;
create index if not exists idx_projects_group_id on public.projects(group_id);
create index if not exists idx_projects_classification on public.projects(classification);

-- 3. Repositories (GitHub Auto Discovery — uncapped pagination)
create table if not exists public.repositories (
  id text primary key,
  provider text not null default 'github',
  owner text not null,
  name text not null,
  full_name text not null unique,
  is_private boolean not null default false,
  default_branch text default 'main',
  primary_language text,
  html_url text,
  archived boolean not null default false,
  last_pushed_at timestamptz,
  synced_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_repositories_owner on public.repositories(owner);

-- 4. Project <-> Repository Links
create table if not exists public.project_repository_links (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  repository_id text not null references public.repositories(id) on delete cascade,
  confidence numeric(5,2) not null default 0,
  status text not null default 'suggested',
  reason text default '',
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, repository_id)
);

-- 5. Deployments & Domains
create table if not exists public.deployments (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  provider text not null default 'vercel',
  provider_project_id text,
  name text not null,
  environment text not null default 'preview',
  url text,
  status text not null default 'unknown',
  synced_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.domains (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  hostname text not null unique,
  ssl_status text not null default 'unknown',
  verified boolean not null default false,
  provider text not null default 'cloudflare',
  created_at timestamptz not null default now()
);

-- 6. Service Registry & Project Service Links
create table if not exists public.services (
  id text primary key,
  name text not null,
  category text not null,
  status text not null default 'not_connected',
  pricing_tier text not null default 'free',
  monthly_cost_usd numeric(12,2) not null default 0,
  api_capable boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.project_services (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  service_id text not null references public.services(id) on delete cascade,
  isolation text not null default 'shared',
  status text not null default 'not_connected',
  created_at timestamptz not null default now(),
  unique (project_id, service_id)
);

-- 7. Environment Variable Metadata (NO plaintext secrets!)
create table if not exists public.env_vars (
  id text primary key,
  project_id text references public.projects(id) on delete cascade,
  key_name text not null,
  environment text not null default 'development',
  is_secret boolean not null default true,
  status text not null default 'missing',
  owner_ref text,
  note text default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_env_vars_project on public.env_vars(project_id);

-- 8. AI Software Factory: Knowledge Base, Prompts, Workflows, Gates, AI Tasks
create table if not exists public.knowledge_base (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  kind text not null,
  title text not null,
  content text not null,
  source text not null default 'manual_import',
  tags text[] not null default '{}',
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.prompts (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  version_tag text not null,
  kind text not null default 'super_mega_prompt',
  title text not null,
  content text not null,
  approved boolean not null default false,
  model_used text,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.workflows (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  title text not null,
  pipeline jsonb not null default '[]'::jsonb,
  current_step integer not null default 0,
  status text not null default 'queued',
  idempotency_key text unique,
  retry_count integer not null default 0,
  max_retries integer not null default 3,
  checkpoint_note text default '',
  logs jsonb not null default '[]'::jsonb,
  created_by text not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.approvals (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  action_type text not null,
  risk_level text not null default 'medium',
  status text not null default 'pending',
  title text not null,
  requested_by text not null,
  decided_by text,
  decision_note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.approval_gates (
  id text primary key,
  gate_code text not null check (gate_code in ('GATE_01','GATE_02','GATE_03','GATE_04')),
  project_id text references public.projects(id) on delete set null,
  title text not null,
  scope_summary text default '',
  owner_only boolean not null default false,
  status text not null default 'pending',
  checklist jsonb not null default '[]'::jsonb,
  requested_by text not null,
  decided_by text,
  decision_note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.ai_tasks (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  agent_role text not null,
  model_used text,
  status text not null default 'completed',
  cost_usd numeric(10,4) not null default 0,
  tokens_used integer not null default 0,
  summary text default '',
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.test_runs (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  category text not null,
  status text not null,
  passed_count integer not null default 0,
  failed_count integer not null default 0,
  simulated boolean not null default true,
  details jsonb not null default '{}'::jsonb,
  run_by text not null,
  created_at timestamptz not null default now()
);

-- 9. Immutable Audit Log
create table if not exists public.audit_logs (
  id text primary key,
  actor text not null,
  role text not null,
  action text not null,
  resource_type text not null,
  resource_id text,
  resource_name text,
  detail text default '',
  severity text not null default 'info',
  simulated boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — Default deny; restrict to authenticated RBAC
-- Claims are read from JWT `app_metadata.role` (never client-editable metadata)
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'project_groups','projects','repositories','project_repository_links',
    'deployments','domains','services','project_services','env_vars',
    'knowledge_base','prompts','workflows','approvals','approval_gates',
    'ai_tasks','test_runs','audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format(
      'drop policy if exists %I_authenticated_read on public.%I;
       create policy %I_authenticated_read on public.%I
       for select to authenticated
       using (true);',
      tbl, tbl, tbl, tbl
    );
    execute format(
      'drop policy if exists %I_privileged_write on public.%I;
       create policy %I_privileged_write on public.%I
       for all to authenticated
       using ((auth.jwt() -> ''app_metadata'' ->> ''role'') in (''owner'',''administrator'',''developer'',''operator''))
       with check ((auth.jwt() -> ''app_metadata'' ->> ''role'') in (''owner'',''administrator'',''developer'',''operator''));',
      tbl, tbl, tbl, tbl
    );
  end loop;
end $$;

-- Audit logs are append-only for authenticated roles; updates/deletes blocked.
drop policy if exists audit_logs_privileged_write on public.audit_logs;
create policy audit_logs_append_only
  on public.audit_logs
  for insert to authenticated
  with check (auth.role() = 'authenticated');

-- Approval gates OWNER_ONLY enforcement at DB layer
drop policy if exists approval_gates_privileged_write on public.approval_gates;
create policy approval_gates_write_policy
  on public.approval_gates
  for all to authenticated
  using (
    case
      when owner_only then (auth.jwt() -> 'app_metadata' ->> 'role') = 'owner'
      else (auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','administrator')
    end
  )
  with check (
    case
      when owner_only then (auth.jwt() -> 'app_metadata' ->> 'role') = 'owner'
      else (auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','administrator')
    end
  );
