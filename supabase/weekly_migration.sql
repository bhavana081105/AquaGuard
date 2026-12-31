-- ============================================================================
-- WEEKLY ML MIGRATION
-- Adds weekly manual-entry + prediction storage alongside the legacy monthly
-- tables. Safe to run after supabase/schema.sql. Does not drop/alter monthly data.
-- Run in Supabase SQL Editor as database owner.
-- ============================================================================

begin;

-- The weekly dataset has a water_source_id not present in the legacy village table.
-- Extend the shared village metadata without removing existing source categories.
alter table public.villages
  add column if not exists water_source_id text;

alter table public.villages
  drop constraint if exists villages_water_source_type_check;

alter table public.villages
  add constraint villages_water_source_type_check
  check (water_source_type in (
    'Piped Supply', 'Borewell', 'Hand Pump', 'Open Well', 'Surface Tank',
    'Open well', 'Piped supply', 'Tanker'
  ));

-- 1. One batch per week and data scope. Manual entries can be added gradually.
create table if not exists public.weekly_batches (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  expected_villages integer not null default 60 check (expected_villages = 60),
  status text not null default 'draft'
    check (status in ('draft', 'ready', 'processing', 'processed', 'failed')),
  uploaded_file_id uuid references public.uploaded_files(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint uq_weekly_batch_scope unique (week_start, data_scope),
  constraint chk_weekly_batches_scope check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_weekly_batches_updated_at on public.weekly_batches;
create trigger trg_weekly_batches_updated_at
  before update on public.weekly_batches
  for each row execute function public.set_updated_at();

create index if not exists idx_weekly_batches_week on public.weekly_batches (week_start desc);
create index if not exists idx_weekly_batches_status on public.weekly_batches (status);

-- A batch cannot enter inference until all 60 distinct villages are present.
create or replace function public.enforce_weekly_batch_completeness()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  v_observation_count integer;
  v_prediction_count integer;
begin
  if new.status in ('processing', 'processed') then
    select count(distinct o.village_id)
      into v_observation_count
    from public.weekly_observations o
    where o.batch_id = new.id;

    if v_observation_count <> new.expected_villages then
      raise exception 'Weekly batch requires % distinct village observations; found %.',
        new.expected_villages, v_observation_count;
    end if;
  end if;

  if new.status = 'processed' then
    select count(*)
      into v_prediction_count
    from public.weekly_predictions p
    where p.batch_id = new.id;

    if v_prediction_count <> new.expected_villages then
      raise exception 'Weekly batch requires % predictions before completion; found %.',
        new.expected_villages, v_prediction_count;
    end if;
  end if;

  return new;
end;
$;

revoke all on function public.enforce_weekly_batch_completeness() from public, anon, authenticated;
drop trigger if exists trg_weekly_batch_completeness on public.weekly_batches;
create trigger trg_weekly_batch_completeness
  before update of status on public.weekly_batches
  for each row execute function public.enforce_weekly_batch_completeness();

-- 2. Raw weekly inputs. Column names match the ML inference CSV contract.
create table if not exists public.weekly_observations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.weekly_batches(id) on delete cascade,
  village_uuid uuid not null,
  village_id text not null,
  district text not null,
  week_start date not null,
  week_of_year smallint not null check (week_of_year between 1 and 53),
  population integer not null check (population between 50 and 100000),
  latitude double precision not null check (latitude between 15.5 and 20.5),
  longitude double precision not null check (longitude between 77.0 and 82.0),
  water_source_id text not null,
  water_source_type text not null check (
    water_source_type in (
      'Piped Supply', 'Borewell', 'Hand Pump', 'Open Well', 'Surface Tank',
      'Open well', 'Piped supply', 'Tanker'
    )
  ),
  rainfall_mm numeric(9,3),
  temperature_c numeric(5,2),
  humidity_percent numeric(5,2),
  flood_flag smallint not null check (flood_flag in (0, 1)),
  sanitation_coverage_percent numeric(5,2),
  water_supply_interruption_days numeric(6,2),
  stagnant_water_sites integer,
  ph numeric(4,2),
  turbidity_ntu numeric(8,3),
  tds_mg_l numeric(9,2),
  residual_chlorine_mg_l numeric(7,4),
  e_coli_cfu_100ml numeric(12,3),
  diarrhoea_cases_reported integer,
  fever_cases_reported integer,
  submission_source text not null default 'manual'
    check (submission_source in ('manual', 'csv')),
  uploaded_file_id uuid references public.uploaded_files(id) on delete set null,
  submitted_by uuid references public.profiles(id) on delete set null,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint fk_weekly_observation_village
    foreign key (village_uuid, village_id, district)
    references public.villages (id, village_id, district)
    on delete restrict on update cascade,
  constraint uq_weekly_observation_village_week
    unique (village_id, week_start, data_scope),
  constraint chk_weekly_observations_scope check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  ),
  constraint chk_weekly_observation_ranges check (
    (rainfall_mm is null or rainfall_mm between 0 and 1000)
    and (temperature_c is null or temperature_c between 5 and 50)
    and (humidity_percent is null or humidity_percent between 0 and 100)
    and (sanitation_coverage_percent is null or sanitation_coverage_percent between 0 and 100)
    and (water_supply_interruption_days is null or water_supply_interruption_days between 0 and 7)
    and (stagnant_water_sites is null or stagnant_water_sites between 0 and 10000)
    and (ph is null or ph between 0 and 14)
    and (turbidity_ntu is null or turbidity_ntu between 0 and 10000)
    and (tds_mg_l is null or tds_mg_l between 0 and 100000)
    and (residual_chlorine_mg_l is null or residual_chlorine_mg_l between 0 and 20)
    and (e_coli_cfu_100ml is null or e_coli_cfu_100ml >= 0)
    and (diarrhoea_cases_reported is null or diarrhoea_cases_reported >= 0)
    and (fever_cases_reported is null or fever_cases_reported >= 0)
  )
);

drop trigger if exists trg_weekly_observations_updated_at on public.weekly_observations;
create trigger trg_weekly_observations_updated_at
  before update on public.weekly_observations
  for each row execute function public.set_updated_at();

-- Enforce batch/week, village metadata, user district and synthetic-scope consistency.
create or replace function public.enforce_weekly_observation_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_village record;
  v_batch record;
begin
  select v.id, v.village_id, v.district, v.latitude, v.longitude,
         v.population, v.water_source_type, v.water_source_id, v.data_scope, v.is_synthetic
    into v_village
  from public.villages v
  where v.id = new.village_uuid;

  if not found then
    raise exception 'Village record not found for village_uuid=%.', new.village_uuid;
  end if;

  if v_village.village_id is distinct from new.village_id
     or v_village.district is distinct from new.district
     or v_village.latitude is distinct from new.latitude
     or v_village.longitude is distinct from new.longitude
     or v_village.population is distinct from new.population
     or v_village.water_source_type is distinct from new.water_source_type
     or v_village.water_source_id is distinct from new.water_source_id then
    raise exception 'Weekly observation village metadata must exactly match the villages table.';
  end if;

  select b.id, b.week_start, b.data_scope, b.is_synthetic
    into v_batch
  from public.weekly_batches b
  where b.id = new.batch_id;

  if not found then
    raise exception 'Weekly batch not found.';
  end if;

  if v_batch.week_start is distinct from new.week_start
     or v_batch.data_scope is distinct from new.data_scope
     or v_batch.is_synthetic is distinct from new.is_synthetic then
    raise exception 'Observation week and data scope must match its weekly batch.';
  end if;

  if v_village.data_scope is distinct from new.data_scope
     or v_village.is_synthetic is distinct from new.is_synthetic then
    raise exception 'Observation scope must match the referenced village scope.';
  end if;

  if extract(isoweek from new.week_start)::integer <> new.week_of_year then
    raise exception 'week_of_year must match the ISO week of week_start.';
  end if;

  if auth.uid() is not null then
    if not public.current_user_is_active() then
      raise exception 'Inactive accounts cannot submit weekly observations.';
    end if;
    if not public.current_user_has_district(v_village.district) then
      raise exception 'District % is outside your assigned scope.', v_village.district;
    end if;
    if tg_op = 'INSERT' then
      if new.submitted_by is distinct from auth.uid() then
        raise exception 'submitted_by must be the authenticated user.';
      end if;
      if new.submission_source <> 'manual' then
        raise exception 'Browser submissions must use submission_source = manual; CSV rows are written by the trusted backend.';
      end if;
      if new.data_scope is distinct from 'Synthetic sandbox'
         or new.is_synthetic is distinct from true then
        raise exception 'Client submissions must use Synthetic sandbox scope.';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.village_uuid is distinct from old.village_uuid
         or new.village_id is distinct from old.village_id
         or new.district is distinct from old.district
         or new.week_start is distinct from old.week_start
         or new.batch_id is distinct from old.batch_id
         or new.submitted_by is distinct from old.submitted_by then
        raise exception 'Weekly observation identity fields cannot be changed.';
      end if;
      if new.data_scope is distinct from old.data_scope
         or new.is_synthetic is distinct from old.is_synthetic then
        raise exception 'Only trusted backend operations may change data scope.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_weekly_observation_integrity() from public, anon, authenticated;
drop trigger if exists trg_weekly_observations_integrity on public.weekly_observations;
create trigger trg_weekly_observations_integrity
  before insert or update on public.weekly_observations
  for each row execute function public.enforce_weekly_observation_integrity();

create index if not exists idx_weekly_observations_batch on public.weekly_observations (batch_id);
create index if not exists idx_weekly_observations_week_village on public.weekly_observations (week_start desc, village_id);
create index if not exists idx_weekly_observations_district_week on public.weekly_observations (district, week_start desc);
create index if not exists idx_weekly_observations_submitter on public.weekly_observations (submitted_by);

-- 3. Weekly model output. One prediction per weekly observation.
create table if not exists public.weekly_predictions (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.weekly_batches(id) on delete cascade,
  weekly_observation_id uuid not null unique references public.weekly_observations(id) on delete cascade,
  village_uuid uuid not null,
  village_id text not null,
  district text not null,
  week_start date not null,
  predicted_risk text not null check (predicted_risk in ('Low', 'Medium', 'High')),
  probability_low numeric(8,7) not null check (probability_low between 0 and 1),
  probability_medium numeric(8,7) not null check (probability_medium between 0 and 1),
  probability_high numeric(8,7) not null check (probability_high between 0 and 1),
  probability_sum numeric(8,7) not null check (probability_sum between 0.999 and 1.001),
  model_version text,
  generated_at timestamptz not null default pg_catalog.now(),
  submitted_by uuid references public.profiles(id) on delete set null,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  constraint fk_weekly_prediction_village
    foreign key (village_uuid, village_id, district)
    references public.villages (id, village_id, district)
    on delete restrict on update cascade,
  constraint chk_weekly_predictions_scope check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

create index if not exists idx_weekly_predictions_batch on public.weekly_predictions (batch_id);
create index if not exists idx_weekly_predictions_week_risk on public.weekly_predictions (week_start desc, predicted_risk);
create index if not exists idx_weekly_predictions_district on public.weekly_predictions (district, week_start desc);

-- Prevent backend output from being attached to the wrong observation or batch.
create or replace function public.enforce_weekly_prediction_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  v_obs record;
begin
  select o.batch_id, o.village_uuid, o.village_id, o.district, o.week_start,
         o.data_scope, o.is_synthetic
    into v_obs
  from public.weekly_observations o
  where o.id = new.weekly_observation_id;

  if not found then
    raise exception 'Referenced weekly observation does not exist.';
  end if;

  if new.batch_id is distinct from v_obs.batch_id
     or new.village_uuid is distinct from v_obs.village_uuid
     or new.village_id is distinct from v_obs.village_id
     or new.district is distinct from v_obs.district
     or new.week_start is distinct from v_obs.week_start
     or new.data_scope is distinct from v_obs.data_scope
     or new.is_synthetic is distinct from v_obs.is_synthetic then
    raise exception 'Weekly prediction metadata must match its source observation.';
  end if;

  return new;
end;
$;

revoke all on function public.enforce_weekly_prediction_consistency() from public, anon, authenticated;
drop trigger if exists trg_weekly_prediction_consistency on public.weekly_predictions;
create trigger trg_weekly_prediction_consistency
  before insert or update on public.weekly_predictions
  for each row execute function public.enforce_weekly_prediction_consistency();

-- 4. SHAP explanation for each weekly prediction.
create table if not exists public.weekly_shap_explanations (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null unique references public.weekly_predictions(id) on delete cascade,
  village_id text not null references public.villages(village_id) on delete restrict,
  district text not null,
  explained_class text not null check (explained_class in ('Low', 'Medium', 'High')),
  top_factors jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(top_factors) = 'array'),
  summary text not null default '',
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  constraint chk_weekly_shap_scope check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

create index if not exists idx_weekly_shap_prediction on public.weekly_shap_explanations (prediction_id);
create index if not exists idx_weekly_shap_village on public.weekly_shap_explanations (village_id);

-- 5. Weekly risk alerts. These are model risk signals, not confirmed outbreaks.
create table if not exists public.weekly_alerts (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null unique references public.weekly_predictions(id) on delete cascade,
  village_id text not null references public.villages(village_id) on delete restrict,
  village_name text not null,
  district text not null,
  week_start date not null,
  predicted_risk text not null check (predicted_risk in ('Medium', 'High')),
  trigger_summary text not null,
  recommended_actions jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(recommended_actions) = 'array'),
  status text not null default 'New' check (status in ('New', 'Reviewed', 'Resolved')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  is_synthetic boolean not null default true,
  data_scope text not null default 'Synthetic sandbox'
    check (data_scope in ('Synthetic sandbox', 'Live')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint chk_weekly_alert_scope check (
    (data_scope = 'Synthetic sandbox' and is_synthetic = true)
    or (data_scope = 'Live' and is_synthetic = false)
  )
);

drop trigger if exists trg_weekly_alerts_updated_at on public.weekly_alerts;
create trigger trg_weekly_alerts_updated_at
  before update on public.weekly_alerts
  for each row execute function public.set_updated_at();

-- Client users can only triage generated alert records.
create or replace function public.protect_weekly_alert_source_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if not public.current_user_is_active()
       or public.current_user_role() not in ('Administrator', 'Health Officer') then
      raise exception 'Only active Health Officers or Administrators may triage weekly alerts.';
    end if;

    if new.id is distinct from old.id
       or new.prediction_id is distinct from old.prediction_id
       or new.village_id is distinct from old.village_id
       or new.village_name is distinct from old.village_name
       or new.district is distinct from old.district
       or new.week_start is distinct from old.week_start
       or new.predicted_risk is distinct from old.predicted_risk
       or new.trigger_summary is distinct from old.trigger_summary
       or new.recommended_actions is distinct from old.recommended_actions
       or new.is_synthetic is distinct from old.is_synthetic
       or new.data_scope is distinct from old.data_scope
       or new.created_at is distinct from old.created_at then
      raise exception 'Generated weekly alert fields are immutable.';
    end if;

    if new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'Review metadata is assigned automatically.';
    end if;

    if new.status is distinct from old.status or new.review_notes is distinct from old.review_notes then
      new.reviewed_by := auth.uid();
      new.reviewed_at := pg_catalog.now();
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_weekly_alert_source_fields() from public, anon, authenticated;
drop trigger if exists trg_protect_weekly_alert_source_fields on public.weekly_alerts;
create trigger trg_protect_weekly_alert_source_fields
  before update on public.weekly_alerts
  for each row execute function public.protect_weekly_alert_source_fields();

-- 6. Privileges and RLS. Prediction/explanation/alert generation is backend-only.
revoke all on table public.weekly_batches from anon;
revoke all on table public.weekly_observations from anon;
revoke all on table public.weekly_predictions from anon;
revoke all on table public.weekly_shap_explanations from anon;
revoke all on table public.weekly_alerts from anon;

revoke insert, update, delete on table public.weekly_predictions from authenticated;
revoke insert, update, delete on table public.weekly_shap_explanations from authenticated;
revoke insert, delete on table public.weekly_alerts from authenticated;
revoke update on table public.weekly_alerts from authenticated;
grant update (status, review_notes) on table public.weekly_alerts to authenticated;

alter table public.weekly_batches enable row level security;
alter table public.weekly_observations enable row level security;
alter table public.weekly_predictions enable row level security;
alter table public.weekly_shap_explanations enable row level security;
alter table public.weekly_alerts enable row level security;

drop policy if exists weekly_batches_select_scoped on public.weekly_batches;
create policy weekly_batches_select_scoped on public.weekly_batches
for select to authenticated
using (
  public.current_user_role() = 'Administrator'
  or created_by = auth.uid()
  or (
    public.current_user_role() = 'Health Officer'
    and exists (
      select 1 from public.weekly_observations o
      where o.batch_id = weekly_batches.id
        and public.current_user_has_district(o.district)
    )
  )
  or (
    public.current_user_role() = 'Field Worker'
    and public.current_user_is_active()
    and weekly_batches.data_scope = 'Synthetic sandbox'
    and exists (
      select 1 from public.weekly_observations o
      where o.batch_id = weekly_batches.id
        and public.current_user_has_district(o.district)
    )
  )
);

drop policy if exists weekly_batches_insert_active on public.weekly_batches;
create policy weekly_batches_insert_active on public.weekly_batches
for insert to authenticated
with check (
  public.current_user_is_active()
  and created_by = auth.uid()
  and status = 'draft'
  and data_scope = 'Synthetic sandbox'
  and is_synthetic = true
);

drop policy if exists weekly_observations_select_scoped on public.weekly_observations;
create policy weekly_observations_select_scoped on public.weekly_observations
for select to authenticated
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

drop policy if exists weekly_observations_insert_scoped on public.weekly_observations;
create policy weekly_observations_insert_scoped on public.weekly_observations
for insert to authenticated
with check (
  public.current_user_is_active()
  and submitted_by = auth.uid()
  and public.current_user_has_district(district)
  and submission_source = 'manual'
  and data_scope = 'Synthetic sandbox'
  and is_synthetic = true
);

drop policy if exists weekly_observations_update_owner on public.weekly_observations;
create policy weekly_observations_update_owner on public.weekly_observations
for update to authenticated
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

drop policy if exists weekly_observations_delete_admin on public.weekly_observations;
create policy weekly_observations_delete_admin on public.weekly_observations
for delete to authenticated
using (public.current_user_role() = 'Administrator');

drop policy if exists weekly_predictions_select_scoped on public.weekly_predictions;
create policy weekly_predictions_select_scoped on public.weekly_predictions
for select to authenticated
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

drop policy if exists weekly_shap_select_admin_officer on public.weekly_shap_explanations;
create policy weekly_shap_select_admin_officer on public.weekly_shap_explanations
for select to authenticated
using (
  public.current_user_role() = 'Administrator'
  or (
    public.current_user_role() = 'Health Officer'
    and public.current_user_has_district(district)
  )
);

drop policy if exists weekly_alerts_select_admin_officer on public.weekly_alerts;
create policy weekly_alerts_select_admin_officer on public.weekly_alerts
for select to authenticated
using (
  public.current_user_role() = 'Administrator'
  or (
    public.current_user_role() = 'Health Officer'
    and public.current_user_has_district(district)
  )
);

drop policy if exists weekly_alerts_update_triage on public.weekly_alerts;
create policy weekly_alerts_update_triage on public.weekly_alerts
for update to authenticated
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


-- Seed the exact 60 synthetic villages used by the trained weekly ML dataset.
-- Existing village IDs are left untouched; review conflicts before proceeding.
insert into public.villages (
  village_id, village_name, district, latitude, longitude, population,
  water_source_type, water_source_id, is_synthetic, data_scope
)
values
  ('VIL_001', 'Fictional_Village_001', 'Medak', 17.451352, 77.970542, 2620, 'Borewell', 'SRC_MED_3', true, 'Synthetic sandbox'),
  ('VIL_002', 'Fictional_Village_002', 'Siddipet', 16.718143, 77.549924, 4556, 'Borewell', 'SRC_SID_1', true, 'Synthetic sandbox'),
  ('VIL_003', 'Fictional_Village_003', 'Kamareddy', 17.388285, 78.387981, 5163, 'Open well', 'SRC_KAM_1', true, 'Synthetic sandbox'),
  ('VIL_004', 'Fictional_Village_004', 'Sangareddy', 16.809974, 78.190791, 3265, 'Borewell', 'SRC_SAN_3', true, 'Synthetic sandbox'),
  ('VIL_005', 'Fictional_Village_005', 'Nizamabad', 16.839964, 78.261806, 1839, 'Piped supply', 'SRC_NIZ_3', true, 'Synthetic sandbox'),
  ('VIL_006', 'Fictional_Village_006', 'Medak', 17.080529, 78.644896, 4139, 'Piped supply', 'SRC_MED_2', true, 'Synthetic sandbox'),
  ('VIL_007', 'Fictional_Village_007', 'Siddipet', 16.843278, 78.288, 4636, 'Open well', 'SRC_SID_2', true, 'Synthetic sandbox'),
  ('VIL_008', 'Fictional_Village_008', 'Kamareddy', 16.626007, 78.425082, 4833, 'Tanker', 'SRC_KAM_3', true, 'Synthetic sandbox'),
  ('VIL_009', 'Fictional_Village_009', 'Sangareddy', 17.298602, 78.430023, 2854, 'Piped supply', 'SRC_SAN_1', true, 'Synthetic sandbox'),
  ('VIL_010', 'Fictional_Village_010', 'Nizamabad', 17.376759, 77.618768, 1857, 'Borewell', 'SRC_NIZ_4', true, 'Synthetic sandbox'),
  ('VIL_011', 'Fictional_Village_011', 'Medak', 17.2066, 78.620229, 3798, 'Piped supply', 'SRC_MED_2', true, 'Synthetic sandbox'),
  ('VIL_012', 'Fictional_Village_012', 'Siddipet', 17.345478, 77.84479, 1740, 'Piped supply', 'SRC_SID_3', true, 'Synthetic sandbox'),
  ('VIL_013', 'Fictional_Village_013', 'Kamareddy', 17.216569, 78.628329, 3612, 'Borewell', 'SRC_KAM_4', true, 'Synthetic sandbox'),
  ('VIL_014', 'Fictional_Village_014', 'Sangareddy', 16.610174, 78.208089, 860, 'Borewell', 'SRC_SAN_3', true, 'Synthetic sandbox'),
  ('VIL_015', 'Fictional_Village_015', 'Nizamabad', 17.569762, 78.553943, 3829, 'Open well', 'SRC_NIZ_2', true, 'Synthetic sandbox'),
  ('VIL_016', 'Fictional_Village_016', 'Medak', 17.351518, 77.539451, 661, 'Borewell', 'SRC_MED_4', true, 'Synthetic sandbox'),
  ('VIL_017', 'Fictional_Village_017', 'Siddipet', 17.055818, 78.38381, 2580, 'Open well', 'SRC_SID_2', true, 'Synthetic sandbox'),
  ('VIL_018', 'Fictional_Village_018', 'Kamareddy', 17.041413, 78.395916, 2929, 'Borewell', 'SRC_KAM_4', true, 'Synthetic sandbox'),
  ('VIL_019', 'Fictional_Village_019', 'Sangareddy', 16.975924, 78.228765, 2319, 'Borewell', 'SRC_SAN_3', true, 'Synthetic sandbox'),
  ('VIL_020', 'Fictional_Village_020', 'Nizamabad', 17.115451, 77.959642, 2335, 'Piped supply', 'SRC_NIZ_3', true, 'Synthetic sandbox'),
  ('VIL_021', 'Fictional_Village_021', 'Medak', 16.891279, 77.553569, 3013, 'Piped supply', 'SRC_MED_1', true, 'Synthetic sandbox'),
  ('VIL_022', 'Fictional_Village_022', 'Siddipet', 17.348481, 78.670746, 2527, 'Borewell', 'SRC_SID_4', true, 'Synthetic sandbox'),
  ('VIL_023', 'Fictional_Village_023', 'Kamareddy', 17.531316, 78.563928, 1651, 'Open well', 'SRC_KAM_1', true, 'Synthetic sandbox'),
  ('VIL_024', 'Fictional_Village_024', 'Sangareddy', 17.461352, 78.455894, 3402, 'Piped supply', 'SRC_SAN_1', true, 'Synthetic sandbox'),
  ('VIL_025', 'Fictional_Village_025', 'Nizamabad', 17.439453, 78.054115, 4134, 'Open well', 'SRC_NIZ_2', true, 'Synthetic sandbox'),
  ('VIL_026', 'Fictional_Village_026', 'Medak', 17.528285, 77.438546, 3626, 'Borewell', 'SRC_MED_4', true, 'Synthetic sandbox'),
  ('VIL_027', 'Fictional_Village_027', 'Siddipet', 16.874601, 77.719355, 1652, 'Borewell', 'SRC_SID_1', true, 'Synthetic sandbox'),
  ('VIL_028', 'Fictional_Village_028', 'Kamareddy', 17.562944, 78.181292, 3337, 'Open well', 'SRC_KAM_1', true, 'Synthetic sandbox'),
  ('VIL_029', 'Fictional_Village_029', 'Sangareddy', 16.683288, 78.423528, 1181, 'Borewell', 'SRC_SAN_3', true, 'Synthetic sandbox'),
  ('VIL_030', 'Fictional_Village_030', 'Nizamabad', 16.783021, 77.795875, 1110, 'Borewell', 'SRC_NIZ_1', true, 'Synthetic sandbox'),
  ('VIL_031', 'Fictional_Village_031', 'Medak', 16.695506, 77.97252, 2139, 'Piped supply', 'SRC_MED_1', true, 'Synthetic sandbox'),
  ('VIL_032', 'Fictional_Village_032', 'Siddipet', 16.95679, 77.437226, 4053, 'Borewell', 'SRC_SID_1', true, 'Synthetic sandbox'),
  ('VIL_033', 'Fictional_Village_033', 'Kamareddy', 17.439202, 77.752218, 3638, 'Borewell', 'SRC_KAM_2', true, 'Synthetic sandbox'),
  ('VIL_034', 'Fictional_Village_034', 'Sangareddy', 17.026622, 77.501432, 3123, 'Borewell', 'SRC_SAN_2', true, 'Synthetic sandbox'),
  ('VIL_035', 'Fictional_Village_035', 'Nizamabad', 17.049159, 78.228198, 5088, 'Piped supply', 'SRC_NIZ_3', true, 'Synthetic sandbox'),
  ('VIL_036', 'Fictional_Village_036', 'Medak', 17.674422, 78.593331, 2632, 'Piped supply', 'SRC_MED_2', true, 'Synthetic sandbox'),
  ('VIL_037', 'Fictional_Village_037', 'Siddipet', 16.777264, 77.986059, 4757, 'Borewell', 'SRC_SID_1', true, 'Synthetic sandbox'),
  ('VIL_038', 'Fictional_Village_038', 'Kamareddy', 17.301241, 78.682654, 1678, 'Borewell', 'SRC_KAM_4', true, 'Synthetic sandbox'),
  ('VIL_039', 'Fictional_Village_039', 'Sangareddy', 16.708455, 78.067375, 3130, 'Borewell', 'SRC_SAN_3', true, 'Synthetic sandbox'),
  ('VIL_040', 'Fictional_Village_040', 'Nizamabad', 16.85574, 77.492289, 3034, 'Borewell', 'SRC_NIZ_1', true, 'Synthetic sandbox'),
  ('VIL_041', 'Fictional_Village_041', 'Medak', 17.622258, 77.758265, 745, 'Borewell', 'SRC_MED_3', true, 'Synthetic sandbox'),
  ('VIL_042', 'Fictional_Village_042', 'Siddipet', 17.386407, 78.588014, 5183, 'Borewell', 'SRC_SID_4', true, 'Synthetic sandbox'),
  ('VIL_043', 'Fictional_Village_043', 'Kamareddy', 17.433925, 78.478975, 832, 'Open well', 'SRC_KAM_1', true, 'Synthetic sandbox'),
  ('VIL_044', 'Fictional_Village_044', 'Sangareddy', 17.666741, 77.449379, 2879, 'Borewell', 'SRC_SAN_4', true, 'Synthetic sandbox'),
  ('VIL_045', 'Fictional_Village_045', 'Nizamabad', 17.644983, 78.437456, 3953, 'Open well', 'SRC_NIZ_2', true, 'Synthetic sandbox'),
  ('VIL_046', 'Fictional_Village_046', 'Medak', 17.443551, 77.506491, 1013, 'Borewell', 'SRC_MED_4', true, 'Synthetic sandbox'),
  ('VIL_047', 'Fictional_Village_047', 'Siddipet', 17.156383, 77.899366, 3084, 'Piped supply', 'SRC_SID_3', true, 'Synthetic sandbox'),
  ('VIL_048', 'Fictional_Village_048', 'Kamareddy', 16.88428, 77.574951, 4164, 'Borewell', 'SRC_KAM_2', true, 'Synthetic sandbox'),
  ('VIL_049', 'Fictional_Village_049', 'Sangareddy', 17.602676, 77.441331, 2586, 'Borewell', 'SRC_SAN_4', true, 'Synthetic sandbox'),
  ('VIL_050', 'Fictional_Village_050', 'Nizamabad', 17.578683, 78.166717, 2516, 'Open well', 'SRC_NIZ_2', true, 'Synthetic sandbox'),
  ('VIL_051', 'Fictional_Village_051', 'Medak', 16.889693, 77.431134, 2111, 'Piped supply', 'SRC_MED_1', true, 'Synthetic sandbox'),
  ('VIL_052', 'Fictional_Village_052', 'Siddipet', 17.626557, 78.02942, 3610, 'Piped supply', 'SRC_SID_3', true, 'Synthetic sandbox'),
  ('VIL_053', 'Fictional_Village_053', 'Kamareddy', 16.798841, 78.527555, 708, 'Tanker', 'SRC_KAM_3', true, 'Synthetic sandbox'),
  ('VIL_054', 'Fictional_Village_054', 'Sangareddy', 16.842272, 77.983325, 2615, 'Borewell', 'SRC_SAN_3', true, 'Synthetic sandbox'),
  ('VIL_055', 'Fictional_Village_055', 'Nizamabad', 16.932085, 77.753607, 2200, 'Borewell', 'SRC_NIZ_1', true, 'Synthetic sandbox'),
  ('VIL_056', 'Fictional_Village_056', 'Medak', 17.280026, 77.522446, 2794, 'Borewell', 'SRC_MED_4', true, 'Synthetic sandbox'),
  ('VIL_057', 'Fictional_Village_057', 'Siddipet', 16.629962, 78.619895, 4404, 'Open well', 'SRC_SID_2', true, 'Synthetic sandbox'),
  ('VIL_058', 'Fictional_Village_058', 'Kamareddy', 17.200448, 77.76403, 1091, 'Borewell', 'SRC_KAM_2', true, 'Synthetic sandbox'),
  ('VIL_059', 'Fictional_Village_059', 'Sangareddy', 16.899163, 77.631603, 3265, 'Borewell', 'SRC_SAN_2', true, 'Synthetic sandbox'),
  ('VIL_060', 'Fictional_Village_060', 'Nizamabad', 17.51403, 78.439643, 2613, 'Open well', 'SRC_NIZ_2', true, 'Synthetic sandbox')
on conflict (village_id) do nothing;

-- Confirm the ML village seed is complete and metadata matches the source dataset.
-- Expected result: total_villages = 60, missing_water_source_ids = 0.

commit;

-- NOTE:
-- * The 22 inference CSV columns are represented in weekly_observations.
--   Some measured numeric values are nullable because the source weekly CSV
--   contains missing measurements and the trained pipeline imputes them.
-- * The village records referenced by weekly_observations must already exist
--   in public.villages with matching village_id + district + data scope.
-- * Backend must create predictions/SHAP/alerts and update batch status using
--   its trusted service_role credential. Never expose that key in the browser.
