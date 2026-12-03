-- Access lockdown for the bounded DGS2 first slice.
--
-- An audit of the live project found that the intent stated in 20261201130000 - "the browser and the
-- anon key cannot write evidence rows" - held for the base tables but not for the read-back view:
--
--   1. anon and authenticated hold SELECT and INSERT on the five data_gatherer tables through the
--      project's default privileges. Row level security is enabled on all five and no policy is
--      defined, so a request with only the publishable key reads and writes nothing there;
--   2. the read-back view was created without security_invoker, so it ran with the rights of its owner
--      (postgres) and the base-table policies never applied. A request holding only the publishable
--      key read every stored package from the view, including source_value and the package document.
--
-- Raw values are to stay private while the ALFRED archival rights are unresolved, so the view now runs
-- with the caller's rights and anon/authenticated lose every privilege on these objects. service_role
-- keeps its access: the workflow, the ingest and the read-back verifier all use it. RLS stays enabled
-- as defence in depth, so a future policy cannot turn a missing grant into an open door.

alter view public.data_gatherer_current_session_packages set (security_invoker = true);

do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table
      public.data_gatherer_session_packages,
      public.data_gatherer_source_observations,
      public.data_gatherer_availability_evidence,
      public.data_gatherer_ingestion_runs,
      public.data_gatherer_runs,
      public.data_gatherer_current_session_packages
      from anon';
    execute 'revoke all on function public.data_gatherer_ingest_slice(jsonb) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table
      public.data_gatherer_session_packages,
      public.data_gatherer_source_observations,
      public.data_gatherer_availability_evidence,
      public.data_gatherer_ingestion_runs,
      public.data_gatherer_runs,
      public.data_gatherer_current_session_packages
      from authenticated';
    execute 'revoke all on function public.data_gatherer_ingest_slice(jsonb) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update on table
      public.data_gatherer_session_packages,
      public.data_gatherer_source_observations,
      public.data_gatherer_availability_evidence,
      public.data_gatherer_ingestion_runs,
      public.data_gatherer_runs
      to service_role';
    execute 'grant select on table public.data_gatherer_current_session_packages to service_role';
    execute 'grant execute on function public.data_gatherer_ingest_slice(jsonb) to service_role';
  end if;
end;
$grants$;

comment on view public.data_gatherer_current_session_packages is
  'One row per assignment version, component and session, newest package_version first. Runs with the caller''s rights (security_invoker) so the base-table row level security applies; only service_role holds a grant.';
