-- ============================================================================
-- PHASE 1: DATABASE FOUNDATION (Supabase PostgreSQL + Row-Level Security)
-- Project: "An ML-Based Geospatial Early Warning System for Water-Borne
--           Disease Risk Assessment in Rural Areas."
--
-- IMPORTANT:
-- 1. Execute this script in the Supabase SQL Editor (Project -> SQL Editor).
-- 2. Do NOT store service_role keys, database passwords, or secrets in the
--    React frontend. Only the external Python FastAPI backend should hold
--    the service_role key for ML inference writes.
-- 3. Default rows use `data_scope = 'Synthetic sandbox'` and
--    `is_synthetic = true` to separate research sandbox data from live records.
-- 4. This script is idempotent where practical for clean re-runs on a fresh
--    project. Review carefully before running on a database with live data.
-- ============================================================================

-- Required for gen_random_uuid()
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Shared Utility: updated_at timestamp trigger
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES TABLE (linked to auth.users)
-- Compatible with frontend: AuthUser & UserProfile in src/types/index.ts
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  email text not null unique check (position('@' in email) > 1),
  role text not null default 'Field Worker'
    check (role in ('Administrator', 'Health Officer', 'Field Worker')),
  -- Human-readable scope displayed in the frontend UI
  district_scope text not null default 'Unassigned',
  -- Machine-checked array of allowed district names (e.g. {'Khammam','Nalgonda'} or {'ALL'})
  district_scopes text[] not null default array[]::text[],
  is_active boolean not null default true,
  is_synthetic boolean not null default false,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_is_active on public.profiles (is_active);
create index if not exists idx_profiles_district_scopes on public.profiles using gin (district_scopes);

-- ----------------------------------------------------------------------------
-- RBAC Helper Functions (SECURITY DEFINER prevents recursive RLS lookups)
-- ----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

create or replace function public.current_user_is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_active from public.profiles p where p.id = auth.uid() limit 1),
    false
  );
$$;

create or replace function public.current_user_has_district(p_district text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
      and (
        p.role = 'Administrator'
        or 'ALL' = any(p.district_scopes)
        or p_district = any(p.district_scopes)
      )
  );
$$;

revoke all on function public.current_user_role() from public;
revoke all on function public.current_user_is_active() from public;
revoke all on function public.current_user_has_district(text) from public;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.current_user_is_active() to authenticated;
grant execute on function public.current_user_has_district(text) to authenticated;

-- ----------------------------------------------------------------------------
-- Security Trigger 1: Auto-create profile strictly as least-privilege Field Worker
-- Ignores any client-supplied role in auth.users.raw_user_meta_data.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'User'), '@', 1)
  );

  insert into public.profiles (
    id,
    name,
    email,
    role,
    district_scope,
    district_scopes,
    is_active,
    is_synthetic,
    data_scope
  )
  values (
    new.id,
    v_name,
    new.email,
    'Field Worker',
    'Unassigned',
    array[]::text[],
    true,
    false,
    'Synthetic sandbox'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- Security Trigger 2: Prevent non-Administrators from escalating role,
-- changing active status, or altering district scopes via direct client UPDATE.
-- Runs cleanly when auth.uid() IS NULL (SQL Editor / service_role bootstrap).
-- ----------------------------------------------------------------------------
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.current_user_role() is distinct from 'Administrator' then
    if new.role is distinct from old.role then
      raise exception 'Only Administrators may change user roles.';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'Only Administrators may change account active status.';
    end if;
    if new.district_scope is distinct from old.district_scope
       or new.district_scopes is distinct from old.district_scopes then
      raise exception 'Only Administrators may change district scope assignments.';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Email cannot be modified directly on profiles.';
    end if;
    if new.data_scope is distinct from old.data_scope
       or new.is_synthetic is distinct from old.is_synthetic then
      raise exception 'Only Administrators may change data scope flags.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

-- ============================================================================
-- 2. VILLAGES TABLE
-- Compatible with frontend: VillageEntity in src/types/index.ts
-- ============================================================================
create table if not exists public.villages (
  id uuid primary key default gen_random_uuid(),
  village_id text not null unique check (char_length(trim(village_id)) > 0),
  village_name text not null check (char_length(trim(village_name)) > 0),
  -- Sample districts: Adilabad, Khammam, Mahabubnagar, Nalgonda, Nizamabad, Warangal
  district text not null check (char_length(trim(district)) > 0),
  latitude double precision not null check (latitude between 15.5 and 20.5),
  longitude double precision not null check (longitude between 77.0 and 82.0),
  population integer not null check (population between 50 and 100000),
  water_source_type text not null
    check (water_source_type in ('Piped Supply', 'Borewell', 'Hand Pump', 'Open Well', 'Surface Tank')),
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_villages_updated_at on public.villages;
create trigger trg_villages_updated_at
  before update on public.villages
  for each row execute function public.set_updated_at();

create index if not exists idx_villages_district on public.villages (district);
create index if not exists idx_villages_data_scope on public.villages (data_scope, is_synthetic);

-- ============================================================================
-- 3. UPLOADED FILES TABLE (created before monthly_observations for FK link)
-- Compatible with frontend: UploadedFileRecord in src/types/index.ts
-- ============================================================================
create table if not exists public.uploaded_files (
  id uuid primary key default gen_random_uuid(),
  filename text not null check (char_length(trim(filename)) > 0),
  storage_path text unique,
  size_bytes bigint not null check (size_bytes >= 0),
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  uploaded_role text not null
    check (uploaded_role in ('Administrator', 'Health Officer', 'Field Worker')),
  total_rows integer not null default 0 check (total_rows >= 0),
  valid_rows integer not null default 0 check (valid_rows >= 0),
  invalid_rows integer not null default 0 check (invalid_rows >= 0),
  observation_month_range text,
  status text not null default 'Pending'
    check (status in ('Pending', 'Validating', 'Validation errors', 'Processed', 'Processed (mock)', 'Failed')),
  error_summary jsonb not null default '[]'::jsonb,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_uploaded_rows_sum check (valid_rows + invalid_rows <= total_rows)
);

drop trigger if exists trg_uploaded_files_updated_at on public.uploaded_files;
create trigger trg_uploaded_files_updated_at
  before update on public.uploaded_files
  for each row execute function public.set_updated_at();

create index if not exists idx_uploaded_files_uploaded_by on public.uploaded_files (uploaded_by);
create index if not exists idx_uploaded_files_status on public.uploaded_files (status);
create index if not exists idx_uploaded_files_uploaded_at on public.uploaded_files (uploaded_at desc);

-- ============================================================================
-- 4. MONTHLY OBSERVATIONS TABLE (20 raw inputs only — no 38 engineered features)
-- Compatible with frontend: MonthlyObservation & PredictionInput
-- ============================================================================
create table if not exists public.monthly_observations (
  id uuid primary key default gen_random_uuid(),
  village_uuid uuid not null references public.villages(id) on delete restrict,
  village_id text not null references public.villages(village_id) on delete restrict,
  district text not null check (char_length(trim(district)) > 0),
  observation_month text not null check (observation_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  population integer not null check (population between 50 and 100000),
  water_source_type text not null
    check (water_source_type in ('Piped Supply', 'Borewell', 'Hand Pump', 'Open Well', 'Surface Tank')),
  -- Weather information
  rainfall_mm numeric(7,2) not null check (rainfall_mm between 0 and 1000),
  temperature_c numeric(5,2) not null check (temperature_c between 5 and 50),
  humidity_pct numeric(5,2) not null check (humidity_pct between 0 and 100),
  -- Sanitation information
  sanitation_coverage_pct numeric(5,2) not null check (sanitation_coverage_pct between 0 and 100),
  water_supply_interruption_hours integer not null check (water_supply_interruption_hours between 0 and 744),
  stagnant_water_sites integer not null check (stagnant_water_sites between 0 and 200),
  -- Water quality information
  water_ph numeric(4,2) not null check (water_ph between 0 and 14),
  turbidity_ntu numeric(6,2) not null check (turbidity_ntu between 0 and 100),
  tds_mg_l numeric(7,2) not null check (tds_mg_l between 0 and 5000),
  residual_chlorine_mg_l numeric(5,3) not null check (residual_chlorine_mg_l between 0 and 5),
  ecoli_mpn numeric(7,2) not null check (ecoli_mpn between 0 and 1000),
  -- Disease surveillance
  reported_cases_current_month integer not null check (reported_cases_current_month between 0 and 5000),
  -- Provenance
  submission_source text not null default 'manual'
    check (submission_source in ('manual', 'csv', 'seed')),
  uploaded_file_id uuid references public.uploaded_files(id) on delete set null,
  submitted_by uuid references public.profiles(id) on delete set null,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_observation_village_month unique (village_id, observation_month, data_scope)
);

drop trigger if exists trg_monthly_observations_updated_at on public.monthly_observations;
create trigger trg_monthly_observations_updated_at
  before update on public.monthly_observations
  for each row execute function public.set_updated_at();

create index if not exists idx_observations_village_month on public.monthly_observations (village_id, observation_month desc);
create index if not exists idx_observations_district_month on public.monthly_observations (district, observation_month desc);
create index if not exists idx_observations_submitted_by on public.monthly_observations (submitted_by);
create index if not exists idx_observations_uploaded_file on public.monthly_observations (uploaded_file_id);
create index if not exists idx_observations_data_scope on public.monthly_observations (data_scope, is_synthetic);

-- ============================================================================
-- 5. PREDICTIONS TABLE (authoritatively populated by FastAPI backend only)
-- Compatible with frontend: PredictionOutput in src/types/index.ts
-- ============================================================================
create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  observation_id uuid not null references public.monthly_observations(id) on delete cascade,
  village_uuid uuid not null references public.villages(id) on delete restrict,
  village_id text not null references public.villages(village_id) on delete restrict,
  district text not null check (char_length(trim(district)) > 0),
  observation_month text not null check (observation_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  forecast_month text not null check (forecast_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  prediction_status text not null
    check (prediction_status in ('completed_mock', 'completed_live', 'insufficient_history')),
  predicted_risk text check (predicted_risk in ('Low', 'Medium', 'High')),
  predicted_cases_next_month integer check (predicted_cases_next_month >= 0),
  prediction_confidence_pct numeric(5,2) check (prediction_confidence_pct between 0 and 100),
  prob_low numeric(5,4) check (prob_low between 0 and 1),
  prob_medium numeric(5,4) check (prob_medium between 0 and 1),
  prob_high numeric(5,4) check (prob_high between 0 and 1),
  required_historical_months integer,
  available_historical_months integer,
  status_message text not null default '',
  model_version text,
  submitted_by uuid references public.profiles(id) on delete set null,
  is_mock_result boolean not null default true,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  generated_at timestamptz not null default now(),
  constraint chk_prediction_payload check (
    prediction_status = 'insufficient_history'
    or (
      predicted_risk is not null
      and predicted_cases_next_month is not null
      and prob_low is not null
      and prob_medium is not null
      and prob_high is not null
    )
  )
);

create index if not exists idx_predictions_observation_id on public.predictions (observation_id);
create index if not exists idx_predictions_village_forecast on public.predictions (village_id, forecast_month desc);
create index if not exists idx_predictions_district_month on public.predictions (district, observation_month desc);
create index if not exists idx_predictions_risk on public.predictions (predicted_risk);
create index if not exists idx_predictions_submitted_by on public.predictions (submitted_by);
create index if not exists idx_predictions_generated_at on public.predictions (generated_at desc);

-- ============================================================================
-- 6. SHAP EXPLANATIONS TABLE (authoritatively populated by FastAPI backend only)
-- Compatible with frontend: FeatureContribution & ExplainabilityData
-- ============================================================================
create table if not exists public.shap_explanations (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null unique references public.predictions(id) on delete cascade,
  village_id text not null references public.villages(village_id) on delete restrict,
  district text not null check (char_length(trim(district)) > 0),
  base_risk_score numeric(8,5),
  -- Array of { feature, label, valueDisplay, contribution, direction, explanation }
  contributions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(contributions) = 'array'),
  summary text not null default '',
  is_mock_data boolean not null default true,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default now()
);

create index if not exists idx_shap_prediction_id on public.shap_explanations (prediction_id);
create index if not exists idx_shap_village_id on public.shap_explanations (village_id);

-- ============================================================================
-- 7. ALERTS TABLE (derived from High / Medium predictions — not verified outbreaks)
-- Compatible with frontend: AlertItem in src/types/index.ts
-- ============================================================================
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null unique references public.predictions(id) on delete cascade,
  village_id text not null references public.villages(village_id) on delete restrict,
  village_name text not null,
  district text not null check (char_length(trim(district)) > 0),
  alert_date date not null default current_date,
  predicted_risk text not null check (predicted_risk in ('Medium', 'High')),
  predicted_cases_next_month integer not null check (predicted_cases_next_month >= 0),
  trigger_summary text not null,
  recommended_actions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(recommended_actions) = 'array'),
  status text not null default 'New' check (status in ('New', 'Reviewed', 'Resolved')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  source text not null default 'Prediction-derived alert (not verified outbreak)',
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_alerts_updated_at on public.alerts;
create trigger trg_alerts_updated_at
  before update on public.alerts
  for each row execute function public.set_updated_at();

create index if not exists idx_alerts_status on public.alerts (status);
create index if not exists idx_alerts_district_risk on public.alerts (district, predicted_risk);
create index if not exists idx_alerts_alert_date on public.alerts (alert_date desc);
create index if not exists idx_alerts_village_id on public.alerts (village_id);

-- Security Trigger 3: Health Officers / Admins may only mutate triage columns on alerts
create or replace function public.protect_alert_source_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    if new.prediction_id is distinct from old.prediction_id
       or new.village_id is distinct from old.village_id
       or new.village_name is distinct from old.village_name
       or new.district is distinct from old.district
       or new.predicted_risk is distinct from old.predicted_risk
       or new.predicted_cases_next_month is distinct from old.predicted_cases_next_month
       or new.trigger_summary is distinct from old.trigger_summary
       or new.source is distinct from old.source
       or new.is_synthetic is distinct from old.is_synthetic
       or new.data_scope is distinct from old.data_scope then
      raise exception 'Alert source details are immutable and can only be triaged via status/review fields.';
    end if;

    if new.status is distinct from old.status then
      new.reviewed_by = auth.uid();
      new.reviewed_at = now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_alert_source_fields on public.alerts;
create trigger trg_protect_alert_source_fields
  before update on public.alerts
  for each row execute function public.protect_alert_source_fields();

-- ============================================================================
-- ENABLE ROW-LEVEL SECURITY (RLS) ON ALL 7 TABLES
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.villages enable row level security;
alter table public.uploaded_files enable row level security;
alter table public.monthly_observations enable row level security;
alter table public.predictions enable row level security;
alter table public.shap_explanations enable row level security;
alter table public.alerts enable row level security;

-- ----------------------------------------------------------------------------
-- RLS POLICIES: profiles
-- ----------------------------------------------------------------------------
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or public.current_user_role() = 'Administrator'
  );

drop policy if exists "profiles_insert_admin_only" on public.profiles;
create policy "profiles_insert_admin_only"
  on public.profiles for insert
  to authenticated
  with check (public.current_user_role() = 'Administrator');

drop policy if exists "profiles_update_own_non_privileged_or_admin" on public.profiles;
create policy "profiles_update_own_non_privileged_or_admin"
  on public.profiles for update
  to authenticated
  using (
    (id = auth.uid() and public.current_user_is_active())
    or public.current_user_role() = 'Administrator'
  )
  with check (
    (id = auth.uid() and public.current_user_is_active())
    or public.current_user_role() = 'Administrator'
  );

drop policy if exists "profiles_delete_admin_only" on public.profiles;
create policy "profiles_delete_admin_only"
  on public.profiles for delete
  to authenticated
  using (public.current_user_role() = 'Administrator');

-- ----------------------------------------------------------------------------
-- RLS POLICIES: villages
-- ----------------------------------------------------------------------------
drop policy if exists "villages_select_by_scope" on public.villages;
create policy "villages_select_by_scope"
  on public.villages for select
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() in ('Health Officer', 'Field Worker')
      and public.current_user_has_district(district)
    )
  );

drop policy if exists "villages_insert_admin_or_officer" on public.villages;
create policy "villages_insert_admin_or_officer"
  on public.villages for insert
  to authenticated
  with check (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
  );

drop policy if exists "villages_update_admin_only" on public.villages;
create policy "villages_update_admin_only"
  on public.villages for update
  to authenticated
  using (public.current_user_role() = 'Administrator')
  with check (public.current_user_role() = 'Administrator');

drop policy if exists "villages_delete_admin_only" on public.villages;
create policy "villages_delete_admin_only"
  on public.villages for delete
  to authenticated
  using (public.current_user_role() = 'Administrator');

-- ----------------------------------------------------------------------------
-- RLS POLICIES: uploaded_files
-- ----------------------------------------------------------------------------
drop policy if exists "uploaded_files_select_scoped" on public.uploaded_files;
create policy "uploaded_files_select_scoped"
  on public.uploaded_files for select
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_is_active()
      and uploaded_by = auth.uid()
    )
  );

drop policy if exists "uploaded_files_insert_own" on public.uploaded_files;
create policy "uploaded_files_insert_own"
  on public.uploaded_files for insert
  to authenticated
  with check (
    public.current_user_is_active()
    and uploaded_by = auth.uid()
    and uploaded_role = public.current_user_role()
  );

drop policy if exists "uploaded_files_update_admin_only" on public.uploaded_files;
create policy "uploaded_files_update_admin_only"
  on public.uploaded_files for update
  to authenticated
  using (public.current_user_role() = 'Administrator')
  with check (public.current_user_role() = 'Administrator');

drop policy if exists "uploaded_files_delete_admin_only" on public.uploaded_files;
create policy "uploaded_files_delete_admin_only"
  on public.uploaded_files for delete
  to authenticated
  using (public.current_user_role() = 'Administrator');

-- ----------------------------------------------------------------------------
-- RLS POLICIES: monthly_observations
-- ----------------------------------------------------------------------------
drop policy if exists "observations_select_by_role_and_scope" on public.monthly_observations;
create policy "observations_select_by_role_and_scope"
  on public.monthly_observations for select
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
    or (
      public.current_user_role() = 'Field Worker'
      and submitted_by = auth.uid()
      and public.current_user_has_district(district)
    )
  );

drop policy if exists "observations_insert_scoped" on public.monthly_observations;
create policy "observations_insert_scoped"
  on public.monthly_observations for insert
  to authenticated
  with check (
    public.current_user_is_active()
    and submitted_by = auth.uid()
    and public.current_user_has_district(district)
  );

drop policy if exists "observations_update_admin_or_owner" on public.monthly_observations;
create policy "observations_update_admin_or_owner"
  on public.monthly_observations for update
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      submitted_by = auth.uid()
      and public.current_user_has_district(district)
    )
  )
  with check (
    public.current_user_role() = 'Administrator'
    or (
      submitted_by = auth.uid()
      and public.current_user_has_district(district)
    )
  );

drop policy if exists "observations_delete_admin_only" on public.monthly_observations;
create policy "observations_delete_admin_only"
  on public.monthly_observations for delete
  to authenticated
  using (public.current_user_role() = 'Administrator');

-- ----------------------------------------------------------------------------
-- RLS POLICIES: predictions (read-only for browser clients; FastAPI service_role writes)
-- ----------------------------------------------------------------------------
drop policy if exists "predictions_select_by_role_and_scope" on public.predictions;
create policy "predictions_select_by_role_and_scope"
  on public.predictions for select
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
    or (
      public.current_user_role() = 'Field Worker'
      and submitted_by = auth.uid()
    )
  );

-- Note: No INSERT/UPDATE/DELETE policies are granted to `authenticated` or `anon`.
-- Authoritative ML predictions must be written by the FastAPI backend using its
-- server-side `service_role` key (which bypasses RLS).

-- ----------------------------------------------------------------------------
-- RLS POLICIES: shap_explanations (read-only for Admin & scoped Health Officer)
-- ----------------------------------------------------------------------------
drop policy if exists "shap_select_admin_or_officer" on public.shap_explanations;
create policy "shap_select_admin_or_officer"
  on public.shap_explanations for select
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
  );

-- ----------------------------------------------------------------------------
-- RLS POLICIES: alerts (Admin & scoped Health Officer only; no Field Worker access)
-- ----------------------------------------------------------------------------
drop policy if exists "alerts_select_admin_or_officer" on public.alerts;
create policy "alerts_select_admin_or_officer"
  on public.alerts for select
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
  );

drop policy if exists "alerts_update_triage_admin_or_officer" on public.alerts;
create policy "alerts_update_triage_admin_or_officer"
  on public.alerts for update
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
  )
  with check (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_role() = 'Health Officer'
      and public.current_user_has_district(district)
    )
  );

-- ============================================================================
-- SECURE INITIAL ADMINISTRATOR SETUP PROCEDURE (Run manually in SQL Editor)
-- ============================================================================
-- Step 1: In Supabase Dashboard -> Authentication -> Users, create or invite
--         your own account (or sign up once via your app). Because of the
--         `on_auth_user_created` trigger, the account starts safely as a
--         least-privilege 'Field Worker'.
--
-- Step 2: Run the query below ONLY in the Supabase SQL Editor (where you act
--         as database owner and auth.uid() is NULL), replacing the email with
--         your real account email:
--
--   update public.profiles
--   set
--     role = 'Administrator',
--     district_scope = 'All Telangana districts',
--     district_scopes = array['ALL'],
--     is_active = true
--   where email = 'YOUR_ADMIN_EMAIL@example.com';
--
-- Step 3: Verify with:
--
--   select id, name, email, role, district_scope, district_scopes, is_active
--   from public.profiles
--   where email = 'YOUR_ADMIN_EMAIL@example.com';
--
-- Never expose this promotion query as an unauthenticated API endpoint or
-- grant clients direct UPDATE access to `profiles.role`.
-- ============================================================================
