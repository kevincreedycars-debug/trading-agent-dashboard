-- Additive storage for the bounded DGS2 first slice.
--
-- This migration only adds objects. Existing warehouse, dashboard, trading and backtest tables are
-- untouched. Existing historical_source_manifests/historical_macro_series are reused for raw rows.
--
-- The tables separate four ideas that must not be collapsed:
--   1. a retrieval run and its receipt;
--   2. a source observation in a specific ALFRED vintage, including a raw "." null;
--   3. availability evidence derived only from the source vintage, never from an assumed holiday;
--   4. an immutable, versioned session package and its per-session checkpoint.

create table if not exists public.data_gatherer_ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  run_key text not null unique,
  assignment_id text not null,
  assignment_version text not null,
  component_id text not null,
  series_key text not null,
  source_vendor text not null,
  source_series_id text not null,
  source_manifest_id uuid references public.historical_source_manifests(id) on delete restrict,
  retrieval_mode text not null,
  requested_start date not null,
  requested_end date not null,
  observation_start date not null,
  observation_end date not null,
  realtime_start date,
  realtime_end date,
  workflow_id text,
  workflow_name text,
  execution_id text,
  deployment_status text not null,
  package_version_policy text not null,
  retrieval_status text not null,
  started_at timestamptz not null,
  completed_at timestamptz,
  source_uri text not null,
  request_count integer not null default 0,
  observations_seen integer not null default 0,
  numeric_observations integer not null default 0,
  null_observations integer not null default 0,
  packages_built integer not null default 0,
  packages_written integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint data_gatherer_ingestion_runs_retrieval_mode_check
    check (retrieval_mode in ('ALFRED_VINTAGE_SWEEP', 'FRED_LATEST', 'FIXTURE_REPLAY')),
  constraint data_gatherer_ingestion_runs_deployment_check
    check (deployment_status in ('DISABLED_MANUAL', 'ENABLED_SCHEDULE')),
  constraint data_gatherer_ingestion_runs_status_check
    check (retrieval_status in ('RUNNING', 'OK', 'PARTIAL', 'FAILED')),
  constraint data_gatherer_ingestion_runs_counts_check
    check (
      observations_seen >= 0 and numeric_observations >= 0 and null_observations >= 0
      and packages_built >= 0 and packages_written >= 0
    ),
  constraint data_gatherer_ingestion_runs_period_check check (requested_start <= requested_end),
  constraint data_gatherer_ingestion_runs_observation_period_check
    check (observation_start <= observation_end)
);

create index if not exists idx_data_gatherer_ingestion_runs_component
  on public.data_gatherer_ingestion_runs (assignment_id, assignment_version, component_id, started_at desc);

create table if not exists public.data_gatherer_source_observations (
  id uuid primary key default gen_random_uuid(),
  ingestion_run_id uuid not null references public.data_gatherer_ingestion_runs(id) on delete restrict,
  source_manifest_id uuid not null references public.historical_source_manifests(id) on delete restrict,
  component_id text not null,
  series_key text not null,
  observation_date date not null,
  raw_value text,
  value_numeric numeric,
  value_status text not null,
  realtime_start date not null,
  realtime_end date not null,
  first_release_date date,
  release_at_utc timestamptz,
  release_clock_basis text not null,
  clock_verified boolean not null default false,
  is_first_vintage boolean not null default false,
  is_revised boolean not null default false,
  revision_tag text not null,
  retrieved_at_utc timestamptz not null,
  source_uri text not null,
  payload_sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint data_gatherer_source_observations_value_check
    check (
      (value_status = 'NUMERIC' and value_numeric is not null)
      or (value_status <> 'NUMERIC' and value_numeric is null)
    ),
  constraint data_gatherer_source_observations_value_status_check
    check (value_status in ('NUMERIC', 'MISSING_DOT', 'MISSING_EMPTY', 'NON_NUMERIC')),
  constraint data_gatherer_source_observations_vintage_check
    check (realtime_start <= realtime_end),
  constraint data_gatherer_source_observations_release_check
    check (first_release_date is null or first_release_date >= observation_date),
  constraint data_gatherer_source_observations_unique_vintage
    unique (ingestion_run_id, component_id, observation_date, realtime_start, realtime_end, revision_tag)
);

create index if not exists idx_data_gatherer_source_observations_lookup
  on public.data_gatherer_source_observations (component_id, observation_date desc, release_at_utc desc);
create index if not exists idx_data_gatherer_source_observations_run
  on public.data_gatherer_source_observations (ingestion_run_id);

create table if not exists public.data_gatherer_availability_evidence (
  id uuid primary key default gen_random_uuid(),
  ingestion_run_id uuid not null references public.data_gatherer_ingestion_runs(id) on delete restrict,
  component_id text not null,
  observation_date date not null,
  evidence_kind text not null,
  realtime_start date,
  realtime_end date,
  raw_value text,
  release_at_utc timestamptz,
  release_clock_basis text not null,
  clock_verified boolean not null default false,
  holiday_assertion text not null default 'NOT_ASSERTED',
  source_uri text not null,
  retrieved_at_utc timestamptz not null,
  evidence_sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint data_gatherer_availability_evidence_kind_check
    check (evidence_kind in (
      'ALFRED_INITIAL_RELEASE',
      'ALFRED_VINTAGE_VALUE',
      'ALFRED_RAW_NULL',
      'ALFRED_NO_OBSERVATION_IN_VINTAGE',
      'FRED_SERIES_METADATA'
    )),
  constraint data_gatherer_availability_evidence_holiday_check
    check (holiday_assertion in ('NOT_ASSERTED', 'CONFIRMED_HOLIDAY', 'CONFIRMED_NON_HOLIDAY')),
  constraint data_gatherer_availability_evidence_unique
    unique (ingestion_run_id, component_id, observation_date, evidence_kind, realtime_start, realtime_end)
);

create index if not exists idx_data_gatherer_availability_evidence_lookup
  on public.data_gatherer_availability_evidence (component_id, observation_date desc, evidence_kind);

create table if not exists public.data_gatherer_session_packages (
  id uuid primary key default gen_random_uuid(),
  assignment_id text not null,
  assignment_version text not null,
  session_date date not null,
  component_id text not null,
  package_version integer not null,
  natural_key text not null,
  package_id text not null,
  content_sha256 text not null,
  source_fingerprint text not null,
  source_status text not null,
  input_completeness text not null,
  input_verification text not null,
  decision_status text not null,
  label_availability text not null,
  source_manifest_id uuid references public.historical_source_manifests(id) on delete restrict,
  ingestion_run_id uuid references public.data_gatherer_ingestion_runs(id) on delete restrict,
  session_cutoff_at_utc timestamptz not null,
  session_endpoint_at_utc timestamptz not null,
  source_observation_date date,
  source_release_at timestamptz,
  source_value numeric,
  component_complete boolean not null,
  is_complete_dataset boolean not null default false,
  package jsonb not null,
  created_at timestamptz not null default now(),
  constraint data_gatherer_session_packages_natural_key_unique
    unique (assignment_id, assignment_version, session_date, component_id, package_version),
  constraint data_gatherer_session_packages_package_id_unique unique (package_id),
  constraint data_gatherer_session_packages_completeness_check
    check (input_completeness in ('COMPLETE', 'INCOMPLETE')),
  constraint data_gatherer_session_packages_verification_check
    check (input_verification in ('VERIFIED', 'PARTIALLY_VERIFIED', 'UNVERIFIED')),
  constraint data_gatherer_session_packages_decision_check
    check (decision_status in ('DIRECTIONAL_CALL', 'NO_CALL')),
  constraint data_gatherer_session_packages_label_check
    check (label_availability in ('SCORABLE', 'UNSCORABLE', 'PENDING')),
  constraint data_gatherer_session_packages_source_status_check
    check (source_status in (
      'PUBLISHED_CURRENT', 'PREVIOUS_RELEASE_STILL_CURRENT', 'NOT_YET_PUBLISHED',
      'MISSING_AT_SOURCE', 'RETRIEVAL_FAILED', 'REVISED', 'UNKNOWN'
    )),
  constraint data_gatherer_session_packages_dataset_claim_check
    check (is_complete_dataset = false),
  constraint data_gatherer_session_packages_cutoff_check
    check (session_cutoff_at_utc < session_endpoint_at_utc)
);

create index if not exists idx_data_gatherer_session_packages_lookup
  on public.data_gatherer_session_packages
  (assignment_id, assignment_version, component_id, session_date desc, package_version desc);
create index if not exists idx_data_gatherer_session_packages_fingerprint
  on public.data_gatherer_session_packages (natural_key, source_fingerprint);

create or replace view public.data_gatherer_current_session_packages as
select distinct on (assignment_id, assignment_version, component_id, session_date)
  *
from public.data_gatherer_session_packages
order by assignment_id, assignment_version, component_id, session_date, package_version desc;

create table if not exists public.data_gatherer_runs (
  id uuid primary key default gen_random_uuid(),
  run_id text not null unique,
  ingestion_run_id uuid references public.data_gatherer_ingestion_runs(id) on delete restrict,
  assignment_id text not null,
  assignment_version text not null,
  component_id text not null,
  session_date date not null,
  status text not null,
  attempt integer not null default 1,
  package_id text,
  content_sha256 text,
  source_fingerprint text,
  last_error text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint data_gatherer_runs_status_check
    check (status in (
      'PENDING', 'FETCHING', 'COMPLETE', 'SKIPPED_UNCHANGED',
      'RETRIEVAL_FAILED', 'VALIDATION_FAILED'
    ))
);

create unique index if not exists idx_data_gatherer_runs_session
  on public.data_gatherer_runs (assignment_id, assignment_version, component_id, session_date);

-- Atomic ingest used by both the reference CLI and the disabled n8n workflow.
-- The caller supplies already-built packages; this function never fabricates a value or a release
-- date. Re-sending the same run is idempotent. A changed package must arrive with a higher version,
-- otherwise the function raises PACKAGE_VERSION_CONFLICT instead of overwriting history.
create or replace function public.data_gatherer_ingest_slice(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run jsonb := coalesce(payload->'run', '{}'::jsonb);
  v_run_id uuid;
  v_manifest_id uuid;
  v_observations integer := 0;
  v_evidence integer := 0;
  v_packages integer := 0;
  v_skipped integer := 0;
  v_checkpoints integer := 0;
  v_pkg jsonb;
  v_fp text;
  v_natural_key text;
  v_package_id text;
  v_inserted boolean;
begin
  if v_run = '{}'::jsonb then
    raise exception 'DATA_GATHERER_RUN_REQUIRED';
  end if;

  v_manifest_id := nullif(v_run->>'source_manifest_id', '')::uuid;

  insert into public.data_gatherer_ingestion_runs (
    run_key, assignment_id, assignment_version, component_id, series_key,
    source_vendor, source_series_id, source_manifest_id, retrieval_mode,
    requested_start, requested_end, observation_start, observation_end,
    realtime_start, realtime_end, workflow_id, workflow_name, execution_id,
    deployment_status, package_version_policy, retrieval_status, started_at, completed_at,
    source_uri, request_count, observations_seen, numeric_observations, null_observations,
    packages_built, packages_written, errors, metadata
  ) values (
    v_run->>'run_key', v_run->>'assignment_id', v_run->>'assignment_version',
    v_run->>'component_id', v_run->>'series_key', v_run->>'source_vendor',
    v_run->>'source_series_id', v_manifest_id, v_run->>'retrieval_mode',
    (v_run->>'requested_start')::date, (v_run->>'requested_end')::date,
    (v_run->>'observation_start')::date, (v_run->>'observation_end')::date,
    nullif(v_run->>'realtime_start', '')::date, nullif(v_run->>'realtime_end', '')::date,
    v_run->>'workflow_id', v_run->>'workflow_name', v_run->>'execution_id',
    v_run->>'deployment_status', v_run->>'package_version_policy', v_run->>'retrieval_status',
    (v_run->>'started_at')::timestamptz, nullif(v_run->>'completed_at', '')::timestamptz,
    v_run->>'source_uri', coalesce((v_run->>'request_count')::integer, 0),
    coalesce((v_run->>'observations_seen')::integer, 0),
    coalesce((v_run->>'numeric_observations')::integer, 0),
    coalesce((v_run->>'null_observations')::integer, 0),
    coalesce((v_run->>'packages_built')::integer, 0),
    coalesce((v_run->>'packages_written')::integer, 0),
    coalesce(v_run->'errors', '[]'::jsonb), coalesce(v_run->'metadata', '{}'::jsonb)
  )
  on conflict (run_key) do update set
    retrieval_status = excluded.retrieval_status,
    completed_at = excluded.completed_at,
    request_count = excluded.request_count,
    observations_seen = excluded.observations_seen,
    numeric_observations = excluded.numeric_observations,
    null_observations = excluded.null_observations,
    packages_built = excluded.packages_built,
    packages_written = excluded.packages_written,
    errors = excluded.errors,
    metadata = excluded.metadata,
    source_manifest_id = coalesce(excluded.source_manifest_id, public.data_gatherer_ingestion_runs.source_manifest_id)
  returning id into v_run_id;

  insert into public.data_gatherer_source_observations (
    ingestion_run_id, source_manifest_id, component_id, series_key, observation_date,
    raw_value, value_numeric, value_status, realtime_start, realtime_end,
    first_release_date, release_at_utc, release_clock_basis, clock_verified,
    is_first_vintage, is_revised, revision_tag, retrieved_at_utc, source_uri,
    payload_sha256, metadata
  )
  select
    v_run_id, v_manifest_id, x.component_id, x.series_key, x.observation_date,
    x.raw_value, x.value_numeric, x.value_status, x.realtime_start, x.realtime_end,
    x.first_release_date, x.release_at_utc, x.release_clock_basis, coalesce(x.clock_verified, false),
    coalesce(x.is_first_vintage, false), coalesce(x.is_revised, false), x.revision_tag,
    x.retrieved_at_utc, x.source_uri, x.payload_sha256, coalesce(x.metadata, '{}'::jsonb)
  from jsonb_to_recordset(coalesce(payload->'observations', '[]'::jsonb)) as x(
    component_id text, series_key text, observation_date date, raw_value text,
    value_numeric numeric, value_status text, realtime_start date, realtime_end date,
    first_release_date date, release_at_utc timestamptz, release_clock_basis text,
    clock_verified boolean, is_first_vintage boolean, is_revised boolean,
    revision_tag text, retrieved_at_utc timestamptz, source_uri text,
    payload_sha256 text, metadata jsonb
  )
  on conflict (ingestion_run_id, component_id, observation_date, realtime_start, realtime_end, revision_tag)
  do update set
    raw_value = excluded.raw_value,
    value_numeric = excluded.value_numeric,
    value_status = excluded.value_status,
    first_release_date = excluded.first_release_date,
    release_at_utc = excluded.release_at_utc,
    release_clock_basis = excluded.release_clock_basis,
    clock_verified = excluded.clock_verified,
    is_first_vintage = excluded.is_first_vintage,
    is_revised = excluded.is_revised,
    retrieved_at_utc = excluded.retrieved_at_utc,
    payload_sha256 = excluded.payload_sha256,
    metadata = excluded.metadata;
  get diagnostics v_observations = row_count;

  insert into public.data_gatherer_availability_evidence (
    ingestion_run_id, component_id, observation_date, evidence_kind, realtime_start, realtime_end,
    raw_value, release_at_utc, release_clock_basis, clock_verified, holiday_assertion,
    source_uri, retrieved_at_utc, evidence_sha256, metadata
  )
  select
    v_run_id, x.component_id, x.observation_date, x.evidence_kind, x.realtime_start, x.realtime_end,
    x.raw_value, x.release_at_utc, x.release_clock_basis, coalesce(x.clock_verified, false),
    coalesce(x.holiday_assertion, 'NOT_ASSERTED'), x.source_uri, x.retrieved_at_utc,
    x.evidence_sha256, coalesce(x.metadata, '{}'::jsonb)
  from jsonb_to_recordset(coalesce(payload->'evidence', '[]'::jsonb)) as x(
    component_id text, observation_date date, evidence_kind text, realtime_start date,
    realtime_end date, raw_value text, release_at_utc timestamptz, release_clock_basis text,
    clock_verified boolean, holiday_assertion text, source_uri text,
    retrieved_at_utc timestamptz, evidence_sha256 text, metadata jsonb
  )
  on conflict (ingestion_run_id, component_id, observation_date, evidence_kind, realtime_start, realtime_end)
  do update set
    raw_value = excluded.raw_value,
    release_at_utc = excluded.release_at_utc,
    release_clock_basis = excluded.release_clock_basis,
    clock_verified = excluded.clock_verified,
    holiday_assertion = excluded.holiday_assertion,
    retrieved_at_utc = excluded.retrieved_at_utc,
    evidence_sha256 = excluded.evidence_sha256,
    metadata = excluded.metadata;
  get diagnostics v_evidence = row_count;

  for v_pkg in select value from jsonb_array_elements(coalesce(payload->'packages', '[]'::jsonb))
  loop
    v_fp := v_pkg->>'source_fingerprint';
    v_natural_key := v_pkg->>'natural_key';
    v_package_id := v_pkg->>'package_id';

    if exists (
      select 1 from public.data_gatherer_session_packages
      where natural_key = v_natural_key and source_fingerprint = v_fp
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_inserted := false;
    begin
      insert into public.data_gatherer_session_packages (
        assignment_id, assignment_version, session_date, component_id, package_version,
        natural_key, package_id, content_sha256, source_fingerprint, source_status,
        input_completeness, input_verification, decision_status, label_availability,
        source_manifest_id, ingestion_run_id, session_cutoff_at_utc, session_endpoint_at_utc,
        source_observation_date, source_release_at, source_value, component_complete,
        is_complete_dataset, package
      ) values (
        v_pkg->>'assignment_id', v_pkg->>'assignment_version', (v_pkg->>'session_date')::date,
        v_pkg->>'component_id', (v_pkg->>'package_version')::integer, v_natural_key,
        v_package_id, v_pkg->>'content_sha256', v_fp, v_pkg->>'source_status',
        v_pkg->>'input_completeness', v_pkg->>'input_verification', v_pkg->>'decision_status',
        v_pkg->>'label_availability', v_manifest_id, v_run_id,
        (v_pkg->>'session_cutoff_at_utc')::timestamptz, (v_pkg->>'session_endpoint_at_utc')::timestamptz,
        nullif(v_pkg->>'source_observation_date', '')::date,
        nullif(v_pkg->>'source_release_at', '')::timestamptz,
        nullif(v_pkg->>'source_value', '')::numeric,
        coalesce((v_pkg->>'component_complete')::boolean, false),
        false, v_pkg->'package'
      )
      on conflict (package_id) do nothing;
      v_inserted := found;
    exception when unique_violation then
      raise exception 'PACKAGE_VERSION_CONFLICT natural_key=% package_id=%; rebuild with a higher version', v_natural_key, v_package_id;
    end;

    if v_inserted then
      v_packages := v_packages + 1;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  insert into public.data_gatherer_runs (
    run_id, ingestion_run_id, assignment_id, assignment_version, component_id, session_date,
    status, attempt, package_id, content_sha256, source_fingerprint, last_error, started_at, updated_at
  )
  select
    x.run_id, v_run_id, x.assignment_id, x.assignment_version, x.component_id, x.session_date,
    x.status, coalesce(x.attempt, 1), x.package_id, x.content_sha256, x.source_fingerprint,
    x.last_error, coalesce(x.started_at, now()), coalesce(x.updated_at, now())
  from jsonb_to_recordset(coalesce(payload->'checkpoints', '[]'::jsonb)) as x(
    run_id text, assignment_id text, assignment_version text, component_id text,
    session_date date, status text, attempt integer, package_id text, content_sha256 text,
    source_fingerprint text, last_error text, started_at timestamptz, updated_at timestamptz
  )
  on conflict (assignment_id, assignment_version, component_id, session_date)
  do update set
    ingestion_run_id = excluded.ingestion_run_id,
    status = excluded.status,
    attempt = public.data_gatherer_runs.attempt + 1,
    package_id = coalesce(excluded.package_id, public.data_gatherer_runs.package_id),
    content_sha256 = coalesce(excluded.content_sha256, public.data_gatherer_runs.content_sha256),
    source_fingerprint = coalesce(excluded.source_fingerprint, public.data_gatherer_runs.source_fingerprint),
    last_error = excluded.last_error,
    updated_at = excluded.updated_at;
  get diagnostics v_checkpoints = row_count;

  update public.data_gatherer_ingestion_runs
  set packages_written = v_packages,
      completed_at = coalesce(completed_at, now())
  where id = v_run_id;

  return jsonb_build_object(
    'run_id', v_run_id,
    'run_key', v_run->>'run_key',
    'observations_upserted', v_observations,
    'evidence_upserted', v_evidence,
    'packages_inserted', v_packages,
    'packages_skipped', v_skipped,
    'checkpoints_upserted', v_checkpoints
  );
end;
$$;

do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update on public.data_gatherer_ingestion_runs to service_role';
    execute 'grant select, insert, update on public.data_gatherer_source_observations to service_role';
    execute 'grant select, insert, update on public.data_gatherer_availability_evidence to service_role';
    execute 'grant select, insert, update on public.data_gatherer_session_packages to service_role';
    execute 'grant select, insert, update on public.data_gatherer_runs to service_role';
    execute 'grant select on public.data_gatherer_current_session_packages to service_role';
    execute 'grant execute on function public.data_gatherer_ingest_slice(jsonb) to service_role';
  end if;
end;
$grants$;
