-- USD Layer 1 input collection: provenance columns on the warehouse, and the run and package tables.
--
-- Why this exists: historical_macro_series, historical_price_series and historical_economic_events store the
-- observation but not the two clocks the 05:00 checker needs (published_at_utc, received_at_utc), so a stored row
-- cannot answer "was this in hand before the cutoff?". created_at is insert time, and insert time is not a receipt.
--
-- Additive and idempotent: it adds nullable columns, creates tables only when absent, and rewrites no row. It does
-- not touch market_snapshots, the live collectors, the dispatcher or any trading table.
--
-- Apply with the Supabase SQL editor (the service-role key cannot ALTER TABLE).

begin;

alter table public.historical_macro_series
  add column if not exists published_at_utc   timestamptz,
  add column if not exists received_at_utc    timestamptz,
  add column if not exists publication_basis  text,
  add column if not exists source_reference   text,
  add column if not exists content_sha256     text;

alter table public.historical_price_series
  add column if not exists published_at_utc   timestamptz,
  add column if not exists received_at_utc    timestamptz,
  add column if not exists publication_basis  text,
  add column if not exists source_reference   text,
  add column if not exists content_sha256     text;

alter table public.historical_economic_events
  add column if not exists published_at_utc   timestamptz,
  add column if not exists received_at_utc    timestamptz,
  add column if not exists publication_basis  text,
  add column if not exists source_reference   text;

comment on column public.historical_macro_series.published_at_utc is
  'When the value became available from the publisher, reconstructed from the publisher''s stated release time or recorded from a live fetch. Null means unknown and is never copied from observed_at by default.';
comment on column public.historical_macro_series.received_at_utc is
  'When this collector actually held the value. Null on every backfilled row: a historical download is not a receipt and must not be backdated.';
comment on column public.historical_macro_series.publication_basis is
  'How published_at_utc was derived: publisher_stated_release_time, source_last_update_stamp, live_receipt or conservative_bound.';
comment on column public.historical_macro_series.source_reference is
  'The exact URL or file a reader can re-fetch to see the same number, with the vintage where the source exposes one.';
comment on column public.historical_macro_series.content_sha256 is
  'sha256 of the fetched payload this row came from, so a re-download can be compared rather than trusted.';

create table if not exists public.usd_l1_input_runs (
  id                 uuid primary key default gen_random_uuid(),
  run_key            text not null unique,
  contract_version   text not null,
  model_version      text not null,
  window_start       date not null,
  window_end         date not null,
  session_count      integer not null check (session_count > 0),
  calendar_sha256    text not null check (calendar_sha256 ~ '^[0-9a-f]{64}$'),
  collection_start   date not null,
  status             text not null default 'planned'
                     check (status in ('planned', 'running', 'complete', 'partial', 'failed')),
  ready_mornings     integer not null default 0 check (ready_mornings >= 0),
  blocked_mornings   integer not null default 0 check (blocked_mornings >= 0),
  source_manifests   jsonb not null default '[]'::jsonb,
  blockers           jsonb not null default '[]'::jsonb,
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  verified_at        timestamptz,

  constraint usd_l1_input_runs_window_check check (window_start <= window_end),
  constraint usd_l1_input_runs_collection_check check (collection_start <= window_start),
  constraint usd_l1_input_runs_counts_check check (ready_mornings + blocked_mornings <= session_count)
);

comment on table public.usd_l1_input_runs is
  'One collection run: the contract and model versions, the explicit window and calendar hash, and the counts. run_key is deterministic, so a rerun updates its own row instead of creating a second run.';
comment on column public.usd_l1_input_runs.run_key is
  'Stable identity of a run: contract version, model version, window and collection start. Rerunning the same plan upserts the same row.';

create table if not exists public.usd_l1_input_packages (
  id                 uuid primary key default gen_random_uuid(),
  run_id             uuid not null references public.usd_l1_input_runs(id) on delete restrict,
  contract_version   text not null,
  session_date       date not null,
  cutoff_at_utc      timestamptz not null,
  endpoint_at_utc    timestamptz not null,
  package_key        text not null,
  status             text not null check (status in ('ready', 'blocked')),
  inputs             jsonb not null default '{}'::jsonb,
  missing            jsonb not null default '[]'::jsonb,
  provenance_refs    jsonb not null default '[]'::jsonb,
  package_sha256     text not null check (package_sha256 ~ '^[0-9a-f]{64}$'),
  bytes              bigint not null check (bytes >= 0),
  built_at           timestamptz not null default now(),

  constraint usd_l1_input_packages_cutoff_check check (cutoff_at_utc < endpoint_at_utc),
  constraint usd_l1_input_packages_ready_check check ((status = 'ready') = (jsonb_array_length(missing) = 0)),
  constraint usd_l1_input_packages_identity_key unique (contract_version, session_date, package_sha256)
);

comment on table public.usd_l1_input_packages is
  'One per-day input package for one contract version. inputs carries the prepared values with their operand history and provenance references; missing names every blocker with a reason. A blocked package is stored, never dropped and never filled.';
comment on column public.usd_l1_input_packages.package_key is
  'Stable retrieval id for the backtest engine: contract version and session date, so a day is addressable without scanning.';
comment on column public.usd_l1_input_packages.package_sha256 is
  'sha256 of the canonical package payload. A different payload for the same day is a new row, so a rerun cannot overwrite a distinct historical package.';

create index if not exists idx_usd_l1_input_packages_run
  on public.usd_l1_input_packages (run_id, session_date);

create index if not exists idx_usd_l1_input_packages_status
  on public.usd_l1_input_packages (contract_version, status, session_date desc);

create view public.usd_l1_input_packages_current
with (security_invoker = true)
as
select distinct on (contract_version, session_date) *
from public.usd_l1_input_packages
order by contract_version, session_date, built_at desc;

comment on view public.usd_l1_input_packages_current is
  'The latest package per contract and session. Earlier packages stay in the table as the record of what the run produced at the time.';

-- Collection is a service-role operation. Nothing here is readable with the publishable key, and no licensed
-- dataset is exposed through this schema to the dashboard.
revoke all on public.usd_l1_input_runs from public, anon, authenticated;
revoke all on public.usd_l1_input_packages from public, anon, authenticated;
revoke all on public.usd_l1_input_packages_current from public, anon, authenticated;

commit;
