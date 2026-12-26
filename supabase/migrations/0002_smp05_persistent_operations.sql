-- ============================================================================
-- TIM TECH HUB V3.1.0 (SMP05) — Incremental Non-Destructive Migration
-- Baseline: 0001_tim_tech_hub_schema.sql (V2.0.0/V3.0.0)
-- Safety: ZERO destructive DROP/TRUNCATE statements. Preserves all existing data.
-- Adds persistent tables for Drive Registry, SOCIVI Orchestrator,
-- Automated Fix Engine, Factory Execution Logs, and Approval Gate History.
-- ============================================================================

-- 1. Google Drive / Sheets Resource Registry (read-only metadata mapping, duplicate-ID safe)
create table if not exists public.drive_registry (
  id text primary key,
  code text not null,
  name text not null,
  project_id text references public.projects(id) on delete set null,
  source_kind text not null default 'drive',
  external_id text not null unique,
  url text not null,
  logical_folders jsonb not null default '[]'::jsonb,
  sync_state text not null default 'mapped_manual',
  checksum text,
  last_synced_at timestamptz,
  notes text default '',
  created_by text not null default 'system',
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create index if not exists idx_drive_registry_project_id on public.drive_registry(project_id);
create index if not exists idx_drive_registry_source_kind on public.drive_registry(source_kind);

alter table public.drive_registry enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'drive_registry' and policyname = 'drive_registry_service_role_all'
  ) then
    create policy "drive_registry_service_role_all"
      on public.drive_registry
      for all
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;
end $$;

-- 2. SOCIVI Orchestrator Content Packages (duplicate contentCode+revision blocked)
create table if not exists public.socivi_packages (
  id text primary key,
  project_code text not null,
  channel_id text not null,
  platform text not null,
  content_code text not null,
  revision integer not null default 1 check (revision >= 1),
  caption_vi text not null,
  caption_en text,
  approval_status text not null default 'hold' check (approval_status in ('pending', 'approved', 'hold')),
  qc_passed boolean not null default false,
  cip_compliant boolean not null default false,
  media jsonb not null default '[]'::jsonb,
  planned_slot_ict text default '',
  status text not null default 'HOLD' check (status in ('HOLD', 'DRY_RUN_READY', 'EXPORTED', 'PUBLISHED_VERIFIED')),
  idempotency_key text not null unique,
  post_id text,
  permalink text,
  source_note text default '',
  created_by text not null default 'system',
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (project_code, platform, content_code, revision)
);

create index if not exists idx_socivi_packages_status on public.socivi_packages(status);
create index if not exists idx_socivi_packages_project_code on public.socivi_packages(project_code);

alter table public.socivi_packages enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'socivi_packages' and policyname = 'socivi_packages_service_role_all'
  ) then
    create policy "socivi_packages_service_role_all"
      on public.socivi_packages
      for all
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;
end $$;

-- 3. Automated Fix Runs (build/CI log classification & remediation plans)
create table if not exists public.automated_fix_runs (
  id text primary key,
  project_id text references public.projects(id) on delete set null,
  branch text not null default 'main',
  source_label text not null default 'manual-paste',
  log_excerpt text not null,
  category text not null default 'UNKNOWN',
  severity text not null default 'medium',
  matched_signals jsonb not null default '[]'::jsonb,
  remediation_plan jsonb not null default '[]'::jsonb,
  suggested_command text,
  status text not null default 'MANUAL_HANDOFF',
  evidence_url text,
  cost_usd numeric(12,4),
  tokens integer,
  cost_status text not null default 'NOT_AVAILABLE' check (cost_status in ('NOT_AVAILABLE', 'ESTIMATED', 'ACTUAL')),
  created_by text not null default 'system',
  created_at timestamptz not null default now()
);

create index if not exists idx_automated_fix_runs_project_id on public.automated_fix_runs(project_id);
create index if not exists idx_automated_fix_runs_category on public.automated_fix_runs(category);

alter table public.automated_fix_runs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'automated_fix_runs' and policyname = 'automated_fix_runs_service_role_all'
  ) then
    create policy "automated_fix_runs_service_role_all"
      on public.automated_fix_runs
      for all
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;
end $$;

-- 4. Factory Execution Logs (append-only honest audit trail for AI/CI/manual actions)
create table if not exists public.factory_execution_logs (
  id text primary key,
  workflow_id text,
  project_id text references public.projects(id) on delete set null,
  actor text not null,
  role text not null,
  worker text not null,
  model text,
  action text not null,
  status text not null,
  detail text not null,
  evidence_url text,
  at timestamptz not null default now()
);

create index if not exists idx_factory_exec_logs_workflow_id on public.factory_execution_logs(workflow_id);
create index if not exists idx_factory_exec_logs_project_id on public.factory_execution_logs(project_id);
create index if not exists idx_factory_exec_logs_at on public.factory_execution_logs(at desc);

alter table public.factory_execution_logs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'factory_execution_logs' and policyname = 'factory_exec_logs_service_role_all'
  ) then
    create policy "factory_exec_logs_service_role_all"
      on public.factory_execution_logs
      for all
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;
end $$;

-- 5. Approval Gate Decision History (immutable append-only decisions bound to revision_hash)
create table if not exists public.approval_gate_history (
  id text primary key,
  gate_id text not null,
  decision text not null,
  decided_by text not null,
  role text not null,
  revision_hash text,
  note text not null default '',
  evidence_url text,
  decided_at timestamptz not null default now()
);

create index if not exists idx_approval_gate_history_gate_id on public.approval_gate_history(gate_id);

alter table public.approval_gate_history enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'approval_gate_history' and policyname = 'approval_gate_history_service_role_all'
  ) then
    create policy "approval_gate_history_service_role_all"
      on public.approval_gate_history
      for all
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;
end $$;
