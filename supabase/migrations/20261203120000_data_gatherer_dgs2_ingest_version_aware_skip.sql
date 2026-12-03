-- Version-aware duplicate check for the bounded DGS2 first slice.
--
-- The 20261201130000 hardening pass skipped a package when the same natural key already carried the
-- same source fingerprint, whatever version it was stored at. Execution 7535 showed the cost: version 3
-- bounds the vintage read on the last session's 05:00 Europe/London input cutoff, so it read the same
-- archive window version 1 had read (realtime_end 2026-11-30). ALFRED published no revision for that
-- window in between, so the built package carried version 1's fingerprint 5658b2bb74cd... and was
-- skipped as already stored - although the document was new: version 3, its own package id, its own
-- retrieval stamp. The run reported packages_written 0, and the receipt refused it because the stored
-- version was not the version it built. Under that rule a deliberate rebuild could never be recorded,
-- which is the one thing a higher version exists for. (Version 2 had read one day further, to
-- realtime_end 2026-12-01, which is why its fingerprint 280b856471ca... differed.)
--
-- The check now names the version. Same evidence at the same version is still a duplicate and is still
-- skipped; the same evidence at a higher version is a new document and is stored; a changed document
-- sent back at a version that already exists is still refused with PACKAGE_VERSION_CONFLICT by the
-- (assignment_id, assignment_version, session_date, component_id, package_version) unique constraint.
--
-- Nothing else changes: additive, idempotent, no value fabricated, no release date invented, no stored
-- row updated or deleted.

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
  v_stored_packages integer := 0;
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
  if v_manifest_id is null then
    raise exception 'DATA_GATHERER_SOURCE_MANIFEST_REQUIRED run_key=%', v_run->>'run_key';
  end if;
  if not exists (select 1 from public.historical_source_manifests m where m.id = v_manifest_id) then
    raise exception 'DATA_GATHERER_SOURCE_MANIFEST_UNKNOWN source_manifest_id=%', v_manifest_id;
  end if;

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

    -- Same evidence counts as a duplicate only at the same version. A higher version is a document
    -- built deliberately (here: the slice bounded on the input cutoff instead of the newest vintage)
    -- and has to be stored, or a version bump at unchanged evidence could never be recorded. A changed
    -- document sent back at a version that already exists still fails the natural-key/version unique
    -- constraint below, which raises PACKAGE_VERSION_CONFLICT.
    if exists (
      select 1 from public.data_gatherer_session_packages
      where natural_key = v_natural_key
        and source_fingerprint = v_fp
        and package_version = (v_pkg->>'package_version')::integer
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

  -- The checkpoint names the package row that actually carries this source fingerprint. A live
  -- retrieval that rebuilt the same evidence produces a new package_id (the document keeps its own
  -- retrieved_at_utc) but is skipped above, so the checkpoint must point at the stored row rather
  -- than at the id of a document that was never written.
  insert into public.data_gatherer_runs (
    run_id, ingestion_run_id, assignment_id, assignment_version, component_id, session_date,
    status, attempt, package_id, content_sha256, source_fingerprint, last_error, started_at, updated_at
  )
  select
    x.run_id, v_run_id, x.assignment_id, x.assignment_version, x.component_id, x.session_date,
    x.status, coalesce(x.attempt, 1),
    coalesce(stored.package_id, x.package_id),
    coalesce(stored.content_sha256, x.content_sha256),
    coalesce(stored.source_fingerprint, x.source_fingerprint),
    x.last_error, coalesce(x.started_at, now()), coalesce(x.updated_at, now())
  from jsonb_to_recordset(coalesce(payload->'checkpoints', '[]'::jsonb)) as x(
    run_id text, assignment_id text, assignment_version text, component_id text,
    session_date date, status text, attempt integer, package_id text, content_sha256 text,
    source_fingerprint text, last_error text, started_at timestamptz, updated_at timestamptz
  )
  left join lateral (
    select p.package_id, p.content_sha256, p.source_fingerprint
    from public.data_gatherer_session_packages p
    where p.natural_key = x.run_id
      and (x.source_fingerprint is null or p.source_fingerprint = x.source_fingerprint)
    order by p.package_version desc
    limit 1
  ) stored on true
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

  select count(*) into v_stored_packages
  from public.data_gatherer_session_packages
  where ingestion_run_id = v_run_id;

  update public.data_gatherer_ingestion_runs
  set packages_written = v_stored_packages,
      completed_at = coalesce(completed_at, now())
  where id = v_run_id;

  return jsonb_build_object(
    'run_id', v_run_id,
    'run_key', v_run->>'run_key',
    'observations_upserted', v_observations,
    'evidence_upserted', v_evidence,
    'packages_inserted', v_packages,
    'packages_skipped', v_skipped,
    'packages_stored', v_stored_packages,
    'checkpoints_upserted', v_checkpoints
  );
end;
$$;

-- The ingest stays service-role only; the browser and the anon key cannot write evidence rows.
revoke all on function public.data_gatherer_ingest_slice(jsonb) from public;
do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.data_gatherer_ingest_slice(jsonb) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.data_gatherer_ingest_slice(jsonb) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.data_gatherer_ingest_slice(jsonb) to service_role';
  end if;
end;
$grants$;

comment on function public.data_gatherer_ingest_slice(jsonb) is
  'Additive, idempotent ingest for the bounded DGS2 first slice. Requires a real source manifest, treats already-stored evidence as a duplicate only at the same package version, never overwrites a stored package version, and credits the run with the packages it stores.';

