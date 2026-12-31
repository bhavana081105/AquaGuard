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
  expected_villages integer not null default 60 check (expected_villages > 0),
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
    water_source_type in ('Piped Supply', 'Borewell', 'Hand Pump', 'Open Well', 'Surface Tank')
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
         v.population, v.water_source_type, v.data_scope, v.is_synthetic
    into v_village
  from public.villages v
  where v.id = new.village_uuid;

  if not found then
    raise exception 'Village record not found for village_uuid=%.', new.village_uuid;
  end if;

  if v_village.village_id is distinct from new.village_id
     or v_village.district is distinct from new.district then
    raise exception 'Weekly observation village_id and district must match the villages table.';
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

commit;

-- NOTE:
-- * The 22 inference CSV columns are represented in weekly_observations.
--   Some measured numeric values are nullable because the source weekly CSV
--   contains missing measurements and the trained pipeline imputes them.
-- * The village records referenced by weekly_observations must already exist
--   in public.villages with matching village_id + district + data scope.
-- * Backend must create predictions/SHAP/alerts and update batch status using
--   its trusted service_role credential. Never expose that key in the browser.
