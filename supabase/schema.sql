-- ============================================================================
-- PHASE 1 (HARDENED): DATABASE FOUNDATION (Supabase PostgreSQL + RLS)
-- Project: "An ML-Based Geospatial Early Warning System for Water-Borne
--           Disease Risk Assessment in Rural Areas."
--
-- SECURITY & INTEGRITY NOTES:
-- 1. Execute this script in the Supabase SQL Editor (Project -> SQL Editor)
--    on a fresh Supabase project.
-- 2. Do NOT store service_role keys, database passwords, or secrets in the
--    React frontend. Only the external Python FastAPI backend should hold
--    the service_role key for ML inference, SHAP, CSV validation, and alerts.
-- 3. Default domain records use `data_scope = 'Synthetic sandbox'` and
--    `is_synthetic = true`. Database CHECK constraints and triggers prevent
--    ordinary users from spoofing 'Live' or non-synthetic flags.
-- 4. All SECURITY DEFINER functions use `SET search_path = ''`, fully
--    qualified identifiers, and minimal EXECUTE grants.
-- ============================================================================

-- Required for gen_random_uuid()
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Shared Utility: updated_at timestamp trigger (safe search_path, no client exec)
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

-- ============================================================================
-- 1. PROFILES TABLE (linked to auth.users)
-- Compatible with frontend: AuthUser & UserProfile in src/types/index.ts
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) > 0),
  email text not null unique check (pg_catalog.strpos(email, '@') > 1),
  role text not null default 'Field Worker'
    check (role in ('Administrator', 'Health Officer', 'Field Worker')),
  -- Human-readable scope displayed in the frontend UI
  district_scope text not null default 'Unassigned',
  -- Machine-checked array of allowed district names (e.g. {'Khammam','Nalgonda'} or {'ALL'})
  district_scopes text[] not null default array[]::text[],
  is_active boolean not null default true,
  is_synthetic boolean not null default false,
  data_scope text not null default 'Live'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint chk_profiles_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_is_active on public.profiles (is_active);
create index if not exists idx_profiles_district_scopes on public.profiles using gin (district_scopes);

-- ----------------------------------------------------------------------------
-- Hardened RBAC Helper Functions
-- SECURITY DEFINER + SET search_path = '' + fully qualified references
-- ----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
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
set search_path = ''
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
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
      and (
        p.role = 'Administrator'
        or 'ALL' = any(p.district_scopes)
        or (p_district is not null and p_district = any(p.district_scopes))
      )
  );
$$;

revoke all on function public.current_user_role() from public, anon;
revoke all on function public.current_user_is_active() from public, anon;
revoke all on function public.current_user_has_district(text) from public, anon;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.current_user_is_active() to authenticated;
grant execute on function public.current_user_has_district(text) to authenticated;

-- ----------------------------------------------------------------------------
-- Security Trigger 1: Auto-create profile strictly as least-privilege Field Worker
-- Ignores any client-supplied role, active flag, or district scope metadata.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if new.email is null or pg_catalog.strpos(new.email, '@') <= 1 then
    raise exception 'A valid email address is required to create a user profile.';
  end if;

  v_name := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    pg_catalog.split_part(new.email, '@', 1)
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
    'Live'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- Security Trigger 2: Prevent non-Administrators from escalating role,
-- changing active status, altering district scopes, or modifying data_scope.
-- Runs cleanly when auth.uid() IS NULL (SQL Editor / service_role bootstrap).
-- ----------------------------------------------------------------------------
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and public.current_user_role() is distinct from 'Administrator' then
    if new.id is distinct from old.id then
      raise exception 'Profile ID cannot be modified.';
    end if;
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
      raise exception 'Only Administrators or trusted backend operations may change data scope flags.';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'created_at cannot be modified.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.protect_profile_privileged_fields() from public, anon, authenticated;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

-- ----------------------------------------------------------------------------
-- Security Trigger 3: Enforce synthetic sandbox flags for non-Admin clients
-- Blocks ordinary authenticated users from inserting/updating Live/non-synthetic
-- records on domain tables. Trusted backend (auth.uid() IS NULL) and active
-- Administrators may manage data_scope/is_synthetic subject to CHECK constraints.
-- ----------------------------------------------------------------------------
create or replace function public.enforce_synthetic_scope_on_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and public.current_user_role() is distinct from 'Administrator' then
    if tg_op = 'INSERT' then
      if new.data_scope is distinct from 'Synthetic sandbox'
         or new.is_synthetic is distinct from true then
        raise exception 'Ordinary users may only submit Synthetic sandbox records (data_scope = ''Synthetic sandbox'', is_synthetic = true).';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.data_scope is distinct from old.data_scope
         or new.is_synthetic is distinct from old.is_synthetic then
        raise exception 'Only Administrators or trusted backend operations may modify data_scope or is_synthetic.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_synthetic_scope_on_write() from public, anon, authenticated;

-- ============================================================================
-- 2. VILLAGES TABLE
-- Compatible with frontend: VillageEntity in src/types/index.ts
-- ============================================================================
create table if not exists public.villages (
  id uuid primary key default gen_random_uuid(),
  village_id text not null unique check (pg_catalog.char_length(pg_catalog.btrim(village_id)) > 0),
  village_name text not null check (pg_catalog.char_length(pg_catalog.btrim(village_name)) > 0),
  -- Sample districts: Adilabad, Khammam, Mahabubnagar, Nalgonda, Nizamabad, Warangal
  district text not null check (pg_catalog.char_length(pg_catalog.btrim(district)) > 0),
  latitude double precision not null check (latitude between 15.5 and 20.5),
  longitude double precision not null check (longitude between 77.0 and 82.0),
  population integer not null check (population between 50 and 100000),
  water_source_type text not null
    check (water_source_type in ('Piped Supply', 'Borewell', 'Hand Pump', 'Open Well', 'Surface Tank')),
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  -- Enables composite FKs from monthly_observations & predictions
  constraint uq_villages_id_code_district unique (id, village_id, district),
  constraint chk_villages_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_villages_updated_at on public.villages;
create trigger trg_villages_updated_at
  before update on public.villages
  for each row execute function public.set_updated_at();

drop trigger if exists trg_villages_enforce_synthetic on public.villages;
create trigger trg_villages_enforce_synthetic
  before insert or update on public.villages
  for each row execute function public.enforce_synthetic_scope_on_write();

create index if not exists idx_villages_district on public.villages (district);
create index if not exists idx_villages_data_scope on public.villages (data_scope, is_synthetic);

-- ============================================================================
-- 3. UPLOADED FILES TABLE (created before monthly_observations for FK link)
-- Compatible with frontend: UploadedFileRecord in src/types/index.ts
-- ============================================================================
create table if not exists public.uploaded_files (
  id uuid primary key default gen_random_uuid(),
  filename text not null check (pg_catalog.char_length(pg_catalog.btrim(filename)) > 0),
  storage_path text unique,
  size_bytes bigint not null check (size_bytes >= 0),
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  uploaded_role text not null
    check (uploaded_role in ('Administrator', 'Health Officer', 'Field Worker')),
  -- District list covered by the upload for district-scoped auditing & RLS
  districts text[] not null default array[]::text[],
  total_rows integer not null default 0 check (total_rows >= 0),
  valid_rows integer not null default 0 check (valid_rows >= 0),
  invalid_rows integer not null default 0 check (invalid_rows >= 0),
  observation_month_range text,
  status text not null default 'Pending'
    check (status in ('Pending', 'Validating', 'Validation errors', 'Processed', 'Processed (mock)', 'Failed')),
  error_summary jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(error_summary) = 'array'),
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  uploaded_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint chk_uploaded_rows_sum check (valid_rows + invalid_rows <= total_rows),
  constraint chk_uploaded_files_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_uploaded_files_updated_at on public.uploaded_files;
create trigger trg_uploaded_files_updated_at
  before update on public.uploaded_files
  for each row execute function public.set_updated_at();

create index if not exists idx_uploaded_files_uploaded_by on public.uploaded_files (uploaded_by);
create index if not exists idx_uploaded_files_status on public.uploaded_files (status);
create index if not exists idx_uploaded_files_uploaded_at on public.uploaded_files (uploaded_at desc);
create index if not exists idx_uploaded_files_districts on public.uploaded_files using gin (districts);

-- Security Trigger 4: Keep CSV processing metadata controlled by trusted backend
-- Even authenticated Administrators cannot spoof 'Processed' validation results
-- from browser clients; trusted FastAPI service_role (auth.uid() IS NULL) writes them.
create or replace function public.enforce_uploaded_file_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_district text;
begin
  if auth.uid() is not null then
    if not public.current_user_is_active() then
      raise exception 'Inactive accounts cannot upload or modify datasets.';
    end if;

    if tg_op = 'INSERT' then
      if new.status is distinct from 'Pending' then
        raise exception 'Client uploads must start with status ''Pending''; processing status is controlled by the backend.';
      end if;
      if new.valid_rows <> 0 or new.invalid_rows <> 0 then
        raise exception 'valid_rows and invalid_rows must be 0 on upload; counts are computed by trusted backend validation.';
      end if;
      if new.error_summary is distinct from '[]'::jsonb then
        raise exception 'error_summary must be empty on upload; validation errors are written by the backend.';
      end if;
      if public.current_user_role() is distinct from 'Administrator' then
        if new.data_scope is distinct from 'Synthetic sandbox' or new.is_synthetic is distinct from true then
          raise exception 'Ordinary users may only upload Synthetic sandbox files.';
        end if;
        if coalesce(pg_catalog.array_length(new.districts, 1), 0) = 0 then
          raise exception 'Non-Administrator uploads must specify at least one district within their assigned scope.';
        end if;
        foreach v_district in array new.districts loop
          if not public.current_user_has_district(v_district) then
            raise exception 'District % is outside your assigned scope.', v_district;
          end if;
        end loop;
      end if;
    elsif tg_op = 'UPDATE' then
      if new.status is distinct from old.status
         or new.total_rows is distinct from old.total_rows
         or new.valid_rows is distinct from old.valid_rows
         or new.invalid_rows is distinct from old.invalid_rows
         or new.error_summary is distinct from old.error_summary
         or new.uploaded_by is distinct from old.uploaded_by
         or new.uploaded_role is distinct from old.uploaded_role
         or new.storage_path is distinct from old.storage_path then
        raise exception 'CSV processing results and ownership fields may only be updated by the trusted backend.';
      end if;
      if public.current_user_role() is distinct from 'Administrator' then
        raise exception 'Only Administrators or trusted backend operations may update uploaded file records.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_uploaded_file_integrity() from public, anon, authenticated;

drop trigger if exists trg_uploaded_files_integrity on public.uploaded_files;
create trigger trg_uploaded_files_integrity
  before insert or update on public.uploaded_files
  for each row execute function public.enforce_uploaded_file_integrity();

-- ============================================================================
-- 4. MONTHLY OBSERVATIONS TABLE (20 raw inputs only — no 38 engineered features)
-- Compatible with frontend: MonthlyObservation & PredictionInput
-- ============================================================================
create table if not exists public.monthly_observations (
  id uuid primary key default gen_random_uuid(),
  village_uuid uuid not null,
  village_id text not null,
  district text not null check (pg_catalog.char_length(pg_catalog.btrim(district)) > 0),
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
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  -- Composite FK guarantees (village_uuid, village_id, district) match a single village row
  constraint fk_observations_village_composite
    foreign key (village_uuid, village_id, district)
    references public.villages (id, village_id, district)
    on delete restrict
    on update cascade,
  constraint uq_observation_village_month unique (village_id, observation_month, data_scope),
  constraint chk_observations_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_monthly_observations_updated_at on public.monthly_observations;
create trigger trg_monthly_observations_updated_at
  before update on public.monthly_observations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_observations_enforce_synthetic on public.monthly_observations;
create trigger trg_observations_enforce_synthetic
  before insert or update on public.monthly_observations
  for each row execute function public.enforce_synthetic_scope_on_write();

-- Security Trigger 5: Enforce village tuple, district authorization, and scope match
create or replace function public.enforce_observation_village_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_village record;
begin
  select v.id, v.village_id, v.district, v.data_scope, v.is_synthetic
  into v_village
  from public.villages v
  where v.id = new.village_uuid;

  if not found then
    raise exception 'Referenced village_uuid (%) does not exist.', new.village_uuid;
  end if;

  if v_village.village_id is distinct from new.village_id
     or v_village.district is distinct from new.district then
    raise exception 'Observation (village_uuid, village_id, district) must exactly match the referenced village record.';
  end if;

  if v_village.data_scope is distinct from new.data_scope
     or v_village.is_synthetic is distinct from new.is_synthetic then
    raise exception 'Observation data_scope and is_synthetic must match the referenced village (% / is_synthetic=%).',
      v_village.data_scope, v_village.is_synthetic;
  end if;

  if auth.uid() is not null then
    if not public.current_user_is_active() then
      raise exception 'Inactive accounts cannot submit or update observations.';
    end if;

    if not public.current_user_has_district(v_village.district) then
      raise exception 'District % is outside your assigned scope.', v_village.district;
    end if;

    if tg_op = 'INSERT' then
      -- Only Administrators or trusted backend operations may insert 'csv' or 'seed' observations
      if new.submission_source <> 'manual' and public.current_user_role() is distinct from 'Administrator' then
        raise exception 'Client submissions must use submission_source = ''manual''; ''csv'' and ''seed'' rows are written by the trusted backend.';
      end if;
    elsif tg_op = 'UPDATE' and public.current_user_role() is distinct from 'Administrator' then
      if new.submitted_by is distinct from old.submitted_by then
        raise exception 'submitted_by cannot be reassigned by non-Administrators.';
      end if;
      if new.village_uuid is distinct from old.village_uuid
         or new.village_id is distinct from old.village_id
         or new.district is distinct from old.district
         or new.observation_month is distinct from old.observation_month then
        raise exception 'Observation village and month identifiers cannot be changed after submission.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_observation_village_consistency() from public, anon, authenticated;

drop trigger if exists trg_observations_village_consistency on public.monthly_observations;
create trigger trg_observations_village_consistency
  before insert or update on public.monthly_observations
  for each row execute function public.enforce_observation_village_consistency();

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
  village_uuid uuid not null,
  village_id text not null,
  district text not null check (pg_catalog.char_length(pg_catalog.btrim(district)) > 0),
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
  generated_at timestamptz not null default pg_catalog.now(),
  constraint fk_predictions_village_composite
    foreign key (village_uuid, village_id, district)
    references public.villages (id, village_id, district)
    on delete restrict
    on update cascade,
  constraint chk_prediction_payload check (
    prediction_status = 'insufficient_history'
    or (
      predicted_risk is not null
      and predicted_cases_next_month is not null
      and prob_low is not null
      and prob_medium is not null
      and prob_high is not null
    )
  ),
  constraint chk_predictions_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  ),
  -- Mock or synthetic predictions can NEVER be labeled as Live real-world predictions
  constraint chk_predictions_no_mock_in_live check (
    not (data_scope = 'Live' and (is_mock_result = true or prediction_status = 'completed_mock'))
  ),
  constraint chk_predictions_no_live_status_in_synthetic check (
    not (data_scope = 'Synthetic sandbox' and prediction_status = 'completed_live')
  )
);

-- Security Trigger 6: Guarantee prediction matches its linked observation tuple & scope
create or replace function public.enforce_prediction_observation_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_obs record;
begin
  select o.village_uuid, o.village_id, o.district, o.observation_month, o.data_scope, o.is_synthetic
  into v_obs
  from public.monthly_observations o
  where o.id = new.observation_id;

  if not found then
    raise exception 'Referenced observation_id (%) does not exist.', new.observation_id;
  end if;

  if v_obs.village_uuid is distinct from new.village_uuid
     or v_obs.village_id is distinct from new.village_id
     or v_obs.district is distinct from new.district
     or v_obs.observation_month is distinct from new.observation_month then
    raise exception 'Prediction village/month fields must match the referenced monthly observation.';
  end if;

  if v_obs.data_scope is distinct from new.data_scope
     or v_obs.is_synthetic is distinct from new.is_synthetic then
    raise exception 'Prediction data_scope/is_synthetic must match the referenced monthly observation.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_prediction_observation_consistency() from public, anon, authenticated;

drop trigger if exists trg_predictions_observation_consistency on public.predictions;
create trigger trg_predictions_observation_consistency
  before insert or update on public.predictions
  for each row execute function public.enforce_prediction_observation_consistency();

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
  district text not null check (pg_catalog.char_length(pg_catalog.btrim(district)) > 0),
  base_risk_score numeric(8,5),
  -- Array of { feature, label, valueDisplay, contribution, direction, explanation }
  contributions jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(contributions) = 'array'),
  summary text not null default '',
  is_mock_data boolean not null default true,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  constraint chk_shap_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  ),
  constraint chk_shap_no_mock_in_live check (
    not (data_scope = 'Live' and is_mock_data = true)
  )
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
  district text not null check (pg_catalog.char_length(pg_catalog.btrim(district)) > 0),
  alert_date date not null default current_date,
  predicted_risk text not null check (predicted_risk in ('Medium', 'High')),
  predicted_cases_next_month integer not null check (predicted_cases_next_month >= 0),
  trigger_summary text not null,
  recommended_actions jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(recommended_actions) = 'array'),
  status text not null default 'New' check (status in ('New', 'Reviewed', 'Resolved')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  source text not null default 'Prediction-derived alert (not verified outbreak)',
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint chk_alerts_scope_consistency check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_alerts_updated_at on public.alerts;
create trigger trg_alerts_updated_at
  before update on public.alerts
  for each row execute function public.set_updated_at();

create index if not exists idx_alerts_status on public.alerts (status);
create index if not exists idx_alerts_district_risk on public.alerts (district, predicted_risk);
create index if not exists idx_alerts_alert_date on public.alerts (alert_date desc);
create index if not exists idx_alerts_village_id on public.alerts (village_id);

-- Security Trigger 7: Enforce triage-only updates on alerts for ALL client callers
-- (both Health Officers and Administrators via normal authenticated JWT sessions).
-- Automatically stamps reviewed_by and reviewed_at server-side.
create or replace function public.protect_alert_source_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if not public.current_user_is_active()
       or public.current_user_role() not in ('Administrator', 'Health Officer') then
      raise exception 'Only active Health Officers or Administrators may triage alerts.';
    end if;

    if new.id is distinct from old.id
       or new.prediction_id is distinct from old.prediction_id
       or new.village_id is distinct from old.village_id
       or new.village_name is distinct from old.village_name
       or new.district is distinct from old.district
       or new.alert_date is distinct from old.alert_date
       or new.predicted_risk is distinct from old.predicted_risk
       or new.predicted_cases_next_month is distinct from old.predicted_cases_next_month
       or new.trigger_summary is distinct from old.trigger_summary
       or new.recommended_actions is distinct from old.recommended_actions
       or new.source is distinct from old.source
       or new.is_synthetic is distinct from old.is_synthetic
       or new.data_scope is distinct from old.data_scope
       or new.created_at is distinct from old.created_at then
      raise exception 'Generated alert fields are immutable; clients may only update status and review_notes.';
    end if;

    if new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'reviewed_by and reviewed_at are assigned automatically by the database.';
    end if;

    if new.status is distinct from old.status
       or new.review_notes is distinct from old.review_notes then
      new.reviewed_by := auth.uid();
      new.reviewed_at := pg_catalog.now();
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.protect_alert_source_fields() from public, anon, authenticated;

drop trigger if exists trg_protect_alert_source_fields on public.alerts;
create trigger trg_protect_alert_source_fields
  before update on public.alerts
  for each row execute function public.protect_alert_source_fields();

-- ============================================================================
-- TABLE & COLUMN-LEVEL PRIVILEGE HARDENING (Defense in depth alongside RLS)
-- ============================================================================
revoke all on table public.profiles from anon;
revoke all on table public.villages from anon;
revoke all on table public.uploaded_files from anon;
revoke all on table public.monthly_observations from anon;
revoke all on table public.predictions from anon;
revoke all on table public.shap_explanations from anon;
revoke all on table public.alerts from anon;

-- Authenticated clients cannot directly write authoritative backend tables
revoke insert, update, delete on table public.predictions from authenticated;
revoke insert, update, delete on table public.shap_explanations from authenticated;
revoke insert, delete on table public.alerts from authenticated;

-- Alerts: restrict client UPDATE privilege strictly to status and review_notes.
-- The BEFORE UPDATE trigger assigns reviewed_by and reviewed_at internally.
revoke update on table public.alerts from authenticated;
grant update (status, review_notes) on table public.alerts to authenticated;

-- Uploaded files: block client UPDATE (validation counts/status are backend-only)
revoke update on table public.uploaded_files from authenticated;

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
-- Note: Inactive users can read only their own profile so UI can display status.
-- All other operations require is_active = true.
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
      and data_scope = 'Synthetic sandbox'
      and is_synthetic = true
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
    and status = 'Pending'
    and valid_rows = 0
    and invalid_rows = 0
    and error_summary = '[]'::jsonb
    and (
      public.current_user_role() = 'Administrator'
      or (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    )
  );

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
    and (
      public.current_user_role() = 'Administrator'
      or (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    )
  );

drop policy if exists "observations_update_admin_or_owner" on public.monthly_observations;
create policy "observations_update_admin_or_owner"
  on public.monthly_observations for update
  to authenticated
  using (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_is_active()
      and submitted_by = auth.uid()
      and public.current_user_has_district(district)
    )
  )
  with check (
    public.current_user_role() = 'Administrator'
    or (
      public.current_user_is_active()
      and submitted_by = auth.uid()
      and public.current_user_has_district(district)
      and data_scope = 'Synthetic sandbox'
      and is_synthetic = true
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
      and public.current_user_has_district(district)
    )
  );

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
