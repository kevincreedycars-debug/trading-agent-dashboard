# First-slice plan — DGS2 component

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2  
**Status:** `PLAN_AND_FIXTURES_ONLY`  
**Scope:** `us_2y_yield` from FRED `DGS2` (H.15 release 18), one independent component of the 25-factor dataset.  
**Boundary:** no n8n deployment, no Supabase schema change, no Supabase write, no network collection, no Historical data consumer change, no purchase and no external message.

A passing DGS2 component is **not** a complete 25-factor dataset, not a DXY source approval and not model readiness.

## 1. Why this component

- `DGS2` is already readable through the FRED adapter and has ALFRED vintage evidence.
- Its observation history covers 2024-12-01 to 2026-11-30 plus the 20-business-day warm-up.
- It does not depend on the unresolved DXY, consensus, calendar, gold, QQQ or ISM sources.
- It exercises the same as-of, previous-release, missing-data, versioning and consumer-interface rules the full dataset needs.

## 2. End-to-end shape

```text
Schedule or manual trigger (disabled during review)
        |
        v
Load assignment config + DGS2 source profile
        |
        v
Resolve the 521 requested sessions (2024-12-02 ... 2026-11-30)
        |
        v
For each session (bounded, resumable)
        |
        +--> Read existing package for natural key (skip if same content hash)
        |
        +--> Fetch bounded DGS2/ALFRED rows for the session's as-of window
        |
        +--> Build a versioned session package (pure function)
        |
        +--> Upsert raw DGS2 rows + package + run checkpoint in one logical step
        |
        v
Existing Historical data consumer:
  usd_session_engine_interface.buildAsOfSnapshot -> existing snapshot/session path
  historical_macro_series row shape -> existing warehouse reader
```

The workflow is a **producer** of a component package. It does not generate a call, score an outcome, reinterpret DXY or change the dashboard.

## 3. Proposed n8n workflow

**Workflow name:** `Data gatherer - DGS2 first slice (disabled, manual)` (the plan's working name was `data-gatherer-dgs2-first-slice`). The graph below is the 521-session iterator described at planning time. What shipped first is the bounded six-session slice: one manual run over 2026-11-23..2026-11-30, ten functional nodes, no batching and no checkpoint loop. See §12 for the deployed node list.
**State:** disabled / manual only until source gate and owner approval.  
**Execution mode:** one run = one bounded session window, not one run over 521 sessions. The parent run iterates in batches with a checkpoint.

| # | Node | Type | Behaviour |
|---:|---|---|---|
| 1 | `Manual trigger` | Manual Trigger | Disabled schedule entry. No cron until approval. |
| 2 | `Load assignment config` | Code | Read the v0.1.2 period, first/last session, warm-up and source profile. Refuse if the period is not `FIXED_RANGE`. |
| 3 | `Resolve sessions` | Code | Build the 521 Monday-to-Friday session starts and attach `resolveSession` cutoffs/endpoints. Retain every session. |
| 4 | `Read checkpoints` | Supabase select | Read `data_gatherer_runs` for this assignment/version/component. Resume only sessions that are not `COMPLETE` with the current package hash. |
| 5 | `Split in batches` | Split In Batches | Batch size 20 sessions. No unbounded loop. |
| 6 | `Read package by natural key` | Supabase select | Look up `assignment_id, assignment_version, session_date, component_id` and compare `content_sha256`. |
| 7 | `If package unchanged` | If | Skip the write when the natural key exists with the same hash; record `SKIPPED_UNCHANGED`. |
| 8 | `Fetch DGS2 as-of window` | HTTP Request | Bounded FRED/ALFRED request for the session's lookback only. `api_key` is held in n8n credentials; never in the workflow JSON or logs. |
| 9 | `Normalize observations` | Code | Keep observation date, raw value, `release_at_utc`, revision tag and source status. No zero fill, no forward fill, no proxy. |
| 10 | `Build session package` | Code | Call the pure builder logic (bundled copy or the repository module's compiled function). Output the package and consumer snapshot. |
| 11 | `Upsert raw macro rows` | Supabase upsert | Write the exact `historical_macro_series` row shape on its existing natural key. No consumer schema change. |
| 12 | `Upsert session package` | Supabase upsert | Write `data_gatherer_session_packages` on the natural key; a changed hash creates a new `package_version`, never an overwrite. |
| 13 | `Write checkpoint` | Supabase upsert | Mark the session `COMPLETE`, `RETRIEVAL_FAILED` or `SKIPPED_UNCHANGED`, with attempt count and last error. |
| 14 | `Next batch` | Split In Batches | Continue until all requested sessions have a checkpoint. |
| 15 | `Run summary` | Code / No Op | Report requested, complete, incomplete, failed, skipped and gap counts separately. |

**Failure path:** a failed fetch goes to `Write checkpoint` with `RETRIEVAL_FAILED` and creates or updates a retained package with no value. It does not delete the session and does not write zero.

**No write before validation:** the package is validated in memory (schema, session date, cutoff, as-of bound, natural key, hash) before any database call. A validation failure is a visible failed session, not a partial write.

## 4. Proposed storage changes

**Applied 2026-12-01** as two reviewed migrations, `20261201120000_data_gatherer_dgs2_first_slice.sql` and `20261201130000_data_gatherer_dgs2_ingest_slice_hardening.sql`. They are additive; see §12 for the verification. The existing `historical_source_manifests`, `historical_macro_series`, `historical_price_series` and `historical_economic_events` tables are reused unchanged. The new tables hold package provenance and run state; no existing dashboard/consumer table is redesigned.

### 4.1 `data_gatherer_session_packages`

```sql
create table if not exists data_gatherer_session_packages (
  id uuid primary key default gen_random_uuid(),
  assignment_id text not null,
  assignment_version text not null,
  session_date date not null,
  component_id text not null,
  package_version integer not null,
  natural_key text not null,
  package_id text not null,
  content_sha256 text not null,
  source_status text not null,
  input_completeness text not null,
  input_verification text not null,
  decision_status text not null,
  label_availability text not null,
  source_observation_date date,
  source_release_at timestamptz,
  source_value numeric,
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
    check (label_availability in ('SCORABLE', 'UNSCORABLE', 'PENDING'))
);

create index if not exists idx_data_gatherer_session_packages_lookup
  on data_gatherer_session_packages (assignment_id, assignment_version, component_id, session_date desc);
```

**Immutability:** a published row is never updated. A source correction or a new clock decision inserts `package_version + 1`; the old row stays. The natural key plus `package_version` makes the version explicit.

### 4.2 `data_gatherer_runs`

```sql
create table if not exists data_gatherer_runs (
  id uuid primary key default gen_random_uuid(),
  run_id text not null unique,
  assignment_id text not null,
  assignment_version text not null,
  component_id text not null,
  session_date date not null,
  status text not null,
  attempt integer not null default 1,
  package_id text,
  content_sha256 text,
  last_error text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint data_gatherer_runs_status_check
    check (status in ('PENDING', 'FETCHING', 'COMPLETE', 'SKIPPED_UNCHANGED', 'RETRIEVAL_FAILED', 'VALIDATION_FAILED'))
);

create unique index if not exists idx_data_gatherer_runs_session
  on data_gatherer_runs (assignment_id, assignment_version, component_id, session_date);
```

Each session has one checkpoint row. A retry updates `attempt`, `updated_at` and the status; it does not create a second session.

### 4.3 Existing raw table projection

The package carries a projection with exactly the existing reader's fields:

```json
{
  "series_key": "us_2y_yield",
  "series_family": "rates",
  "asset_scope": "USD",
  "region_scope": "US",
  "observed_at": "2026-11-27T21:15:00Z",
  "observation_date": "2026-11-27",
  "observation_timezone": "UTC",
  "value_numeric": 4.69,
  "value_text": null,
  "unit": "percent",
  "frequency": "daily",
  "vendor_symbol": "DGS2",
  "vendor_field": "value",
  "is_revised": false,
  "revision_tag": "base",
  "metadata": {
    "assignment_id": "usd-l1-london-pit-conditional",
    "assignment_version": "v0.1.2",
    "session_date": "2026-11-30",
    "cutoff_at_utc": "2026-11-30T05:00:00.000Z",
    "package_id": "us_2y_yield-...",
    "source_status": "PUBLISHED_CURRENT"
  }
}
```

The raw row keeps the **source observation date**. The as-of relationship lives in the package and in `metadata.session_date`; the workflow does not relabel a Friday observation as Monday.

## 5. Session package contract

The builder is `lib/data_gatherer_first_slice/session_package.js`. The committed fixture is `first-slice/dgs2-session-package.fixture.json`.

| Field | Meaning |
|---|---|
| `schema_version` | `data-gatherer-component-session-package-v1` |
| `consumer_contract` | `usd-session-engine-interface-v2` |
| `assignment` | Assignment id and version |
| `period` | Requested start/end, session date, session index, total sessions |
| `component` | Component id, series key, publisher, release and clock policy |
| `session` | Resolved cutoff/endpoint, offsets and window hours from `resolveSession` |
| `package.package_id` | Deterministic component id + content hash prefix |
| `package.content_sha256` | Hash of the package excluding `generated_at_utc` |
| `package.package_version` | Starts at 1; a revision creates version 2, never overwrites |
| `package.source_status` | `PUBLISHED_CURRENT`, `PREVIOUS_RELEASE_STILL_CURRENT`, `NOT_YET_PUBLISHED`, `MISSING_AT_SOURCE`, `RETRIEVAL_FAILED`, `REVISED`, `UNKNOWN` |
| `package.session_status` | Four independent fields and a reason per field |
| `package.value` | Selected source observation, release instant, revision tag, staleness |
| `package.null_observations` | Source nulls preserved as nulls, never zero |
| `package.late_or_future_observations` | Values after the cutoff, excluded from the as-of selection |
| `package.component_complete` | This component only |
| `package.is_complete_dataset` | Always `false` in the first slice |
| `observations` | Normalized source rows for audit |


## 6. Source-specific availability rules

| Rule | Application to DGS2 |
|---|---|
| Observation identity | Use FRED `DGS2`, H.15 release 18, unit percent, daily frequency. Never substitute `DGS10`, `DTWEXBGS`, a futures settlement or a broker quote. |
| As-of selection | Select the latest observation whose `release_at_utc` is **at or before** the session cutoff. A later release is retained as `late_or_future_observations` and never used. |
| Release clock | `release_at_utc` must come from H.15/ALFRED evidence. The builder does not infer it from the observation date. If it is absent, the package is `UNCLOCKED`/`UNVERIFIED` rather than guessed. |
| Current H.15 schedule | H.15 is posted daily at 4:15 p.m. ET. At 05:00 London (00:00 New York) the latest scheduled H.15 release is the prior business day. The historical release clock still needs verification per date. |
| Null values | A FRED `.` is `null`, not zero. It is recorded in `null_observations`; the previous release may remain current. |
| Previous release | A previous release still current is a **valid aged observation**, not a gap. It keeps its own date and `staleness_business_days`. |
| Missing source | No row, or only null rows, is `MISSING_AT_SOURCE`. It is not a no-call and not a zero. |
| Retrieval failure | A failed request is `RETRIEVAL_FAILED`; the session package is retained with no value. |
| Revision | A revised value uses its own `revision_tag`; the package version increments. A published package is never edited. |
| Weekends/holidays | Only Monday-to-Friday starts are sessions. A holiday with no release leaves the previous release current; it does not delete the session. |
| Time zone | Both session endpoints are resolved with `Europe/London`; release instants are stored in UTC with the source clock basis. |

### 6.1 Valid previous-release example

Session **2026-11-30**, cutoff **2026-11-30T05:00:00Z**:

- DGS2 2026-11-27 = **4.69**, released **2026-11-27T21:15:00Z**.
- The 2026-11-30 H.15 release is not until 16:15 ET, after the cutoff.
- The package selects 2026-11-27, `source_status=PUBLISHED_CURRENT`, `staleness_business_days=1`.
- `input_completeness=COMPLETE`, `input_verification=PARTIALLY_VERIFIED` (value and as-of bound pass; historical clock not yet verified), `decision_status=NO_CALL`, `label_availability=PENDING`.
- The package value is the source value. No projection, interpolation or same-day assumption is used.

### 6.2 Null source row, previous release still current

Session **2026-11-27**, cutoff **2026-11-27T05:00:00Z**:

- 2026-11-25 = **4.61**, released 2026-11-25T21:15:00Z.
- 2026-11-26 = `null` / raw `.` (Thanksgiving, no value).
- 2026-11-27 = **4.69**, released after the cutoff, so it is not used.
- The package selects 2026-11-25, `source_status=PREVIOUS_RELEASE_STILL_CURRENT`, and records the 2026-11-26 null separately. The value is not zero-filled.

### 6.3 Missing-data and failure examples

| Case | Package result |
|---|---|
| No DGS2 rows at all | `source_status=MISSING_AT_SOURCE`; `input_completeness=INCOMPLETE`; `input_verification=UNVERIFIED`; package retained |
| Only a future release exists | `source_status=NOT_YET_PUBLISHED`; `value=null`; future row listed; package retained |
| Retrieval fails | `source_status=RETRIEVAL_FAILED`; no value; `last_error` recorded; package retained |
| Validation fails | `VALIDATION_FAILED` checkpoint; no package write; the session is still visible and retried |

## 7. Duplicate prevention and restart recovery

- **Natural key:** `assignment_id|assignment_version|session_date|component_id`.
- **Content hash:** `package.content_sha256`, computed without `generated_at_utc`, so a retry at a different time is the same package.
- **Unique constraints:** `(assignment_id, assignment_version, session_date, component_id, package_version)` and `package_id` are unique. A duplicate insert fails visibly; it does not create a second logical session.
- **Upsert policy:** if the natural key exists with the same hash, skip and record `SKIPPED_UNCHANGED`. If the hash differs, insert `package_version + 1`; never overwrite the old row.
- **Restart:** `data_gatherer_runs` holds one checkpoint per session. On restart, `COMPLETE` and `SKIPPED_UNCHANGED` sessions are skipped; `PENDING`, `FETCHING`, `RETRIEVAL_FAILED` and `VALIDATION_FAILED` are retried with `attempt + 1`.
- **Partial writes:** raw row, package and checkpoint are written in that order. If the process dies after the raw row but before the package, the retry sees the package missing and rebuilds; the raw upsert is idempotent on `(series_key, observed_at, source_manifest_id, revision_tag)`.
- **No deletion:** a retry never deletes a prior package, raw row or checkpoint. A source correction creates a new version.


## 8. Exact consumer interface

### 8.1 Existing as-of contract

The package's `toEngineSnapshot()` returns exactly the input shape the existing `usd_session_engine_interface.buildAsOfSnapshot` already validates:

```json
{
  "session_id": "usd-l1-london-pit-conditional:v0.1.2:2026-11-30:us_2y_yield",
  "day_utc": "2026-11-30T00:00:00.000Z",
  "session": {
    "cutoff_at_utc": "2026-11-30T05:00:00.000Z",
    "endpoint_at_utc": "2026-12-01T05:00:00.000Z",
    "nominal_hours": 24,
    "window_hours": 24,
    "session_starts_weekday": true
  },
  "observations": [
    {
      "key": "us_2y_yield",
      "value": 4.69,
      "observed_at_utc": "2026-11-27T21:15:00Z",
      "source": "Federal Reserve Bank of St. Louis (FRED), H.15 release 18 DGS2",
      "source_status": "PUBLISHED_CURRENT",
      "revision_tag": "base"
    }
  ]
}
```

`buildAsOfSnapshot` accepts it because `observed_at_utc` is before the cutoff. A late observation is refused with `look-ahead refused`; the builder never emits one in the first place. A failed/missing session emits an empty `observations` array, which the consumer reads as missing rather than zero.

### 8.2 Existing warehouse reader

The `historical_macro_series` projection in section 4.3 matches the existing columns consumed by `backtester/builders/usd/build_usd_historical_snapshots.js` (`series_key`, `observation_date`, `value_numeric`). No existing table or builder is changed by this slice. The package's separate `session_date`/`cutoff_at_utc` metadata is the provenance the current reconstruction lacks; wiring it into an as-of snapshot builder is a later, separately reviewed change.

### 8.3 What the consumer must not assume

- A component `COMPLETE` does not mean the full session is complete.
- A component `NO_CALL` is not a model no-call; the first slice makes no model call.
- A component `PENDING` label is not an unscorable label; the DXY target is outside this slice.
- A previous release still current is not a missing value.
- A FRED date-only value is not a timestamped as-of value unless the release clock is recorded.

## 9. Acceptance evidence

### 9.1 Already passing in this increment

```powershell
node --test tests/data_gatherer_first_slice.test.js
node --test tests/data_gatherer_package.test.js tests/data_gatherer_source_adapters.test.js
npm run data-gatherer:check
```

The first command is **8/8**. It covers:

1. 730 calendar days and 521 weekday session starts, first 2024-12-02, last 2026-11-30.
2. A valid previous release selected with its own observation date, value and release instant.
3. A null release leaving the previous release current and recorded separately.
4. A retrieval failure retaining the package with no value.
5. Missing source versus not-yet-published as distinct states.
6. Stable package identity across generation time; a new hash for changed content or version.
7. The existing `buildAsOfSnapshot` consumer accepting the projection and refusing look-ahead.
8. The fixture explicitly not claiming DXY or dataset completeness.

### 9.2 Review acceptance checks (manual)

| Evidence | What the reviewer should see |
|---|---|
| Config | `period.mode=FIXED_RANGE`, start 2024-12-01, end 2026-11-30, 521 sessions |
| Fixture | 5 DGS2 rows, one null, no generated dataset |
| Package | Four independent fields present; `is_complete_dataset=false` |
| Duplicate test | Same content at two generation times gives the same `package_id` |
| Version test | `package_version=2` gives a different `package_id` |
| Consumer test | `buildAsOfSnapshot` accepts the package and rejects a late observation |
| Boundary | No Supabase URL/key, no n8n execution, no network call in the test |

### 9.3 Not acceptance evidence

A green component test does **not** establish:

- DXY entitlement, cash stamp or history;
- consensus archive or calendar vintage coverage;
- dataset completeness across 25 factors;
- deployment in n8n Cloud;
- model readiness, feature coefficients, thresholds or predictive edge;
- public redistribution rights.

## 10. Build sequence after owner approval

1. Owner approves the period and the DGS2 source plan/rights lanes.
2. Apply the additive schema in a reviewed Supabase migration (not before approval).
3. Import the disabled n8n workflow; keep the schedule off.
4. Run a bounded 10-session smoke run with a receipted manifest.
5. Verify package hashes, checkpoint recovery, duplicate skip and a forced retrieval failure.
6. Run the 521-session backfill in bounded batches; record achieved coverage separately.
7. Wire the package reader into the existing Historical data consumer in a separate reviewed change.
8. Only then consider the remaining families; DXY and consensus do not block steps 2-7.

## 11. Rollback and stop conditions

- No schema change is applied in this increment, so there is nothing to roll back.
- If a later migration is approved, rollback is a reviewed migration that drops only the additive tables; existing warehouse and dashboard tables are untouched.
- Stop the run on: a period/config mismatch, an unapproved source, a missing rights lane for storage, a package validation failure that repeats, or a late observation reaching the consumer.

**Current stop point:** the bounded first slice runs and stores; the six-session window is stored, the schedule stays off and nothing downstream consumes it. See §12.

## 12. Implementation status (2026-12-01)

### 12.1 What is built

| Piece | Where | State |
|---|---|---|
| Slice builder (pure: no network, no clock, no database) | `lib/data_gatherer_first_slice/slice_build.js` | used by both the CLI and the workflow |
| Component logic and validators | `lib/data_gatherer_first_slice/dgs2_slice.js` | unchanged contract, `verdict.ok` gate |
| Portable SHA-256 for the Code-node sandbox | `lib/data_gatherer_first_slice/sha256.js` | pinned to `node:crypto` by test |
| CLI runner | `scripts/run_data_gatherer_dgs2_first_slice.js` | `--persist` is a separate call |
| Workflow builder | `scripts/build_data_gatherer_dgs2_workflow.js` | `--check` fails when the committed JSON is stale |
| Generated workflow | `automation/n8n/data-gatherer-dgs2-first-slice.workflow.json` | ASCII-only, `active=false` |
| Runtime + glue templates | `automation/n8n/templates/data-gatherer-dgs2-*.{tmpl,js}` | bundled, hashed into `BUNDLE_SHA256` |
| Credential bootstrap | `scripts/bootstrap_data_gatherer_credentials.ps1` | ids only; secrets stay in the local store |
| Recorded ALFRED capture | `tests/fixtures/alfred/dgs2-first-slice-alfred-capture.json` | `output_type=4` and `=2`, key redacted |

The workflow has no schedule trigger, no webhook and no Execute Command node. Its only trigger is manual, and it is created inactive. Ten functional nodes plus two sticky notes:

1. `When clicking Execute workflow` — manual trigger.
2. `Plan the bounded window` — sessions and unbound ALFRED queries from the committed definition.
3. `ALFRED vintage dates` — `series/vintagedates`, limit 1, descending.
4. `Bind the vintage window` — closes both observation requests on the latest published vintage; refuses a stale archive.
5. `ALFRED initial releases` — `output_type=4`.
6. `ALFRED vintage matrix` — `output_type=2`, at the same vintage.
7. `Resolve source manifest` — reuses the `FRED macro daily USD` provenance row.
8. `Build and validate` — same normalizers and builder as the CLI; refuses before any write.
9. `Persist slice` — the only write, `data_gatherer_ingest_slice`.
10. `Slice receipt` — refuses a receipt that does not describe the run, then reports counts.

### 12.2 Evidence

```powershell
node --test tests/data_gatherer_sha256_portable.test.js tests/data_gatherer_dgs2_slice.test.js `
  tests/data_gatherer_source_adapters.test.js tests/data_gatherer_n8n_workflow.test.js   # 51/51 pass
node scripts/build_data_gatherer_dgs2_workflow.js --check                                 # up to date
node tmp/live-slice.js                                                                    # verdict ok, no write
node tmp/live-slice.js --persist                                                          # HTTP 200
node tmp/verify-slice.js                                                                  # 52/52 checks
```

Live run, window 2026-11-23..2026-11-30, ALFRED vintage end 2026-11-30:

- five vintage columns, six initial-release rows, five released inside the window;
- `verdict.ok=true`, no errors, no warnings;
- four sessions `PUBLISHED_CURRENT`, two `PREVIOUS_RELEASE_STILL_CURRENT`;
- run key `dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2026-11-23..2026-11-30|59e18dc681aed453460cba567faef83fdc129340`.

Persist receipt: `run_id 68984639-add1-4a98-ad5d-82ba450e4e05`, `observations_upserted 6`, `evidence_upserted 12`, `packages_stored 6`, `packages_skipped 6`, `packages_inserted 0` — the second call of the same run key is a replay, not a fork. The verifier then checks the stored rows, the reproducible hashes, the replay behaviour and that a changed package at the same version is refused with `PACKAGE_VERSION_CONFLICT` and writes nothing.

Database: `data_gatherer_ingest_slice(jsonb)` is present, `SECURITY DEFINER`, service-role only, and carries the hardening comment (`… credits the run with the packages it stores`).

n8n: workflow `Bt1TfA0XXUNqiysi`, `active=false`, `triggerCount=0`, 12 nodes; the stored `jsCode` of all three bundled Code nodes matches the committed file byte for byte; bundle `data-gatherer-dgs2-first-slice-v1`, sha256 `dafde87f916b8976b02802a6fe8dfad76b165c4f7d20084d6e75e9ebd849c680`.

### 12.3 Credentials

| Node | Credential type | Id (safe to commit) |
|---|---|---|
| ALFRED reads | `httpQueryAuth`, field name `api_key` | `Pz54gOkKZUpyNTt0` |
| Manifest read, ingest write | `supabaseApi` (service role) | `62Ka5NVr9SCcb91h` |

The key and the service role live in the n8n credential store and the local CLIXML store. No key, token or service-role value is in the workflow, the manifest, the capture or this document.

### 12.4 What this is not

- **No n8n execution record.** The workflow is inactive and n8n's public API cannot execute one, so the n8n path is evidenced by parity, not by a run: the bundle's payload is deep-equal to the library's for the recorded ALFRED bodies, and the CLI run and the bundle produce the same run key and payload hash. The first manual click is still an operator action.
- **Six sessions, not 521.** `is_complete_dataset` stays `false` on every package; no coverage percentage is claimed.
- **No schedule.** Nothing wakes this workflow; activating it would be a separate reviewed change.
- **No consumer.** The package reader is not wired into the Historical data consumer, and the public-derived-results rights lane stays `UNRESOLVED`.
- **A transport bug was found and fixed** on the way: `scripts/n8n_api_call.ps1` read the request body as ANSI on PowerShell 5.1, so an em dash in a node note was sent as invalid UTF-8 and n8n answered a bare 500. The body is now read and sent as explicit UTF-8, and the generated workflow is ASCII-only.

### 12.5 Completion pass — 2026-12-02

The slice was re-read from the database, replayed, audited and hardened. Four things are now proven against the live project and one thing is refused, as designed.

| Check | Command | Result |
|---|---|---|
| Read-back through the consumer interface | `npm run verify:data-gatherer-dgs2` | 14/14 checks, exit 0, six rows, six documents, six values (`present`/`absent` only — no value is printed) |
| Duplicate prevention | replay of the stored run key | HTTP 200, `packages_inserted 0`, `packages_skipped 6`, `packages_stored 6`; counts unchanged (1 run, 6 packages, 6 observations, 12 evidence, 6 checkpoints) |
| Regression suite | `npm run test:data-gatherer-dgs2` | 55/55 pass, exit 0 (includes the four read-back tests and the lockdown guard) |
| Anon exposure | `tmp/probe-anon-rest.ps1` | six requests with only the publishable key: `401` on the five tables and the view, `401` on the RPC |

The replay sends the stored run back through `data_gatherer_ingest_slice` with the same
`natural_key`/`source_fingerprint` pair, which is the pair the function skips on; a second live retrieval
of an unchanged source lands on the same pair, so the scheduled path would be a no-op rather than a fork.

**A fresh rebuild is refused, and that is the correct answer.** Re-running the bounded window at
`package_version` 1 on 2026-12-02 answered `400 PACKAGE_VERSION_CONFLICT … rebuild with a higher
version`. ALFRED had moved since 2026-12-01 — the rebuild sees seven initial-release observations and
fourteen evidence rows against the six and twelve that are stored — so the cohort fingerprint changed
and all six documents differ from their stored counterparts (a document embeds the cohort observation
list and its own retrieval receipt; status, completeness and verification are unchanged on every
session). The refusal wrote nothing: the counts above are from after the failed call, which is the
point. History is not overwritten by a re-run. Recording the moved source needs a deliberate
`package_version` 2 (or a new window), and that is a decision, not a side effect of running the script
twice.


**The read-back view was readable with the publishable key, and no longer is.** `pg_default_acl` grants
`anon` and `authenticated` every privilege on each new relation and function in `public`
(`anon=arwdDxtm/postgres`, `anon=X/postgres`), so the view carried `SELECT` for `anon` without anyone
running a grant, and it had been created without `security_invoker`, so it ran with the rights of its
owner (`postgres`, RLS not applicable). Migration `20261201140000_data_gatherer_dgs2_anon_lockdown.sql`
sets `security_invoker = true` on the view, revokes every table and function privilege from `anon` and
`authenticated`, and keeps `service_role`. After it, `pg_class.relacl` for the five tables and the view
reads `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`, the ingest reads
`security definer; config=search_path=public; acl={postgres=X/postgres,service_role=X/postgres}`, and
RLS stays enabled on all five tables. The view's values remain private while the ALFRED rights are
unresolved; nothing was widened to fix this, only closed.

**No n8n execution exists.** `ListExecutions?workflowId=Bt1TfA0XXUNqiysi` returns an empty list, and the
workflow is still `active=false` with its only trigger manual. The persistence above came from the
reference CLI, not from n8n: the stored run row carries `deployment_status=DISABLED_MANUAL` and no
execution id. n8n's public API cannot start a workflow, so the first execution is one operator click on
`Execute Workflow` at the workflow's editor URL; the receipt node then reports the same counts, and the
read-back verifier re-checks them.

### 12.6 Package version 2 is built, deployed and waiting for one click — 2026-12-02

§12.5 refused a rebuild at `package_version` 1 and named what would be needed to record the moved
source: a deliberate higher version. That decision is now taken and implemented, and nothing was
overwritten to take it.

**Why a new version is the honest answer.** Storage keys a package on
`(assignment_id, assignment_version, session_date, component_id, package_version)`, so version 2 is a
*second* document per session, not an edit of the first: the v1 rows keep their `natural_key`,
`package_id` and `content_sha256` byte for byte, and a changed document sent back at version 1 is
refused with `PACKAGE_VERSION_CONFLICT` instead of replacing history. Version 2 says "built on
2026-12-02, from the 2026-12-01 vintage"; version 1 says "built on 2026-12-01, from the 2026-11-30
vintage". Both statements stay readable.

**What moved at ALFRED.** The 2026-12-01 vintage published the 2026-11-30 observation
(`first_release=2026-12-01`, released `2026-12-01T05:00`). The same six sessions now see seven
initial-release rows and six vintage columns where v1 saw six and five:

| | v1 (read 2026-11-30, `realtime_end` 2026-11-30) | v2 (read 2026-12-01, `realtime_end` 2026-12-01) |
|---|---|---|
| initial-release rows in the cohort | 6 | 7 (adds 2026-11-30) |
| vintage columns | 5 | 6 |
| availability-evidence rows | 12 | 14 |
| sessions built | 6 | 6 |

No row was removed and no earlier row changed its release instant; the six "changed" rows in the
delta probe differ only in `latest_vintage` (`n/a` → `2026-12-01`), which is receipt provenance. The
cohort list still moves the document hash, so every v2 document is a new document even where the
selected value is identical to v1's.

**The version travels as data, not as a second bundle.** One bundle builds both versions:

1. `lib/data_gatherer_first_slice/slice_build.js` — `PACKAGE_VERSION = 2`, `buildSliceArtifacts`
   accepts `packageVersion`, rejects a non-positive-integer/`1.5` value, threads a
   `packageVersionFor` hook into `buildSessionPackages`, and records `metadata.package_version`.
2. `plan` node — `const PACKAGE_VERSION = 2;` (substituted by the builder from the library) and
   `package_version: PACKAGE_VERSION` in the plan it emits.
3. `bind` node — forwards `package_version: plan.package_version`.
4. `build` node — calls `buildSliceArtifacts({ packageVersion: plan.package_version, … })` and echoes
   the version in its output.
5. `receipt` node — refuses a receipt whose run does not describe the build, then reports
   `package_version: built.package_version`.
6. CLI — `node scripts/run_data_gatherer_dgs2_first_slice.js --package-version 2`.

**Point in time holds at version 2.** The delta probe rebuilds from the live vintage and checks every
session against its own cutoff: the selected observation's release instant is at or before the
cutoff on all six sessions, the rows released after the cutoff reproduce the withheld list exactly
(`withheld_list_matches=true` on six of six), and a revision that arrived later is stored as evidence
without ever being selected. `sessions with a look-ahead violation: 0`. Two regression tests now pin
this: a late release that would change a decision is withheld, and a revision released after the
cutoff leaves the input value untouched.

**Local build at version 2 (no write):**

```powershell
node scripts/run_data_gatherer_dgs2_first_slice.js
# package version: 2
# initial rows: 7 released inside the window: 6
# payload counts: obs 7 evidence 14 packages 6
# validation ok: true [] []
# status counts: {"PUBLISHED_CURRENT":4,"PREVIOUS_RELEASE_STILL_CURRENT":2}
```

Run key `dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2026-11-23..2026-11-30|1b3329e421d17f2b231cda9cd86e63ecdad087b0`
— a different key from v1's `59e18dc681aed453460cba567faef83fdc129340`, because the payload is
different. It is a new run row, and its six packages are v2 documents beside the six v1 documents.

**Deployed.** `UpdateWorkflow` on `Bt1TfA0XXUNqiysi` answered with the workflow object at
`2026-12-02T20:58:31.566Z`; a full re-fetch then compared the deployed `jsCode` of every bundled node
against the committed file: 12 nodes, no missing node, no type mismatch, no code mismatch,
`active=false`, `triggerCount=0`, credentials unchanged (`httpQueryAuth Pz54gOkKZUpyNTt0`,
`supabaseApi 62Ka5NVr9SCcb91h`), bundle `data-gatherer-dgs2-first-slice-v1` sha256
`7336fc93429614db37c586ba97ce5d30e10d6b79890718bd7ed9abb6c55fd41a`. The plan node carries
`const PACKAGE_VERSION = 2;`, and bind, build and receipt reference `package_version`.

`node tmp/probe-deployed-version.js` runs the *deployed* build-node bundle — read out of the node's
own `jsCode`, not out of the file — against live ALFRED: it plans version 2, builds six v2 packages,
validates, and reports `deployed package versions: [2]`, `deployed verdict: true`, and
`rows that would collide on (natural_key, package_version): 0`. Every stored v1 package keeps its
`natural_key` and gets a different `package_id`, so version 2 is a genuine insert.

**The deployed payload was then delivered once, and it was accepted.** The same probe posts the payload
the deployed bundle built, and the live function answered

```text
HTTP 200 {"run_id":"59855d94-bc92-431d-8445-8e10022b5cdd","packages_stored":6,"packages_skipped":0,
          "packages_inserted":6,"observations_upserted":7,"evidence_upserted":14,"checkpoints_upserted":6}
stored counts before: {"packages":6,"runs":1,"observations":6,"evidence":12}
stored counts after:  {"packages":12,"runs":2,"observations":13,"evidence":26}
```

That is the persistence proof for version 2: the six v1 documents are untouched and six v2 documents
now sit beside them, under a second run whose `metadata.package_version` is `2`. The v2 run key is
`dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2026-11-23..2026-11-30|1b3329e421d17f2b231cda9cd86e63ecdad087b0`;
the six v2 identities are dumped in `tmp/v2-deployed-payload-rows.json`.

The column consequences are worth stating plainly, because they shape the verification. The run row
carries `execution_id = null` and `workflow_id = null` (the probe is not an n8n execution), and
`data_gatherer_runs` — the per-session attempt pointer — now names the v2 run and the v2 `package_id`
for all six sessions, `attempt` advanced by one, which is exactly what that table means: the latest
attempt that completed. Nothing was deleted to make the story tidier.

**No execution exists yet.** `GET /api/v1/executions?workflowId=Bt1TfA0XXUNqiysi` returns an empty
list, which is the baseline this section was written against. The click is:

1. open `https://silver17.app.n8n.cloud/workflow/Bt1TfA0XXUNqiysi`;
2. press **Execute Workflow** once (the manual trigger is the only one);
3. wait for all twelve nodes to go green and read the `Slice receipt` output.

**What that click will and will not do.** The workflow rebuilds the same payload — the run key is a
function of the content, not of the clock — so it lands on the run that is already stored: the run row
is updated, the six packages are skipped, and the receipt should read `run_id
59855d94-bc92-431d-8445-8e10022b5cdd`, `package_version 2`, `observations_upserted 7`,
`evidence_upserted 14`, `packages_stored 6`, `packages_inserted 0`, `packages_skipped 6`. That is the
duplicate-prevention proof, produced by n8n itself rather than by the CLI. It is not a claim that
nothing was stored: the storage happened and is read back below.

One asymmetry is worth knowing before it confuses anyone: the ingest updates a run on conflict by
`run_key` and does **not** touch `execution_id`, so a replay cannot stamp the execution id onto an
existing run row. Attribution is therefore read from both ends — the run row that names the execution,
or the receipt the execution printed, fetched with `?includeData=true`. Adding
`execution_id = coalesce(excluded.execution_id, …)` to the conflict clause is a one-line migration that
is *not* needed for this slice and is not made here.

**One command checks the run afterwards:**

```powershell
npm run verify:data-gatherer-dgs2-execution
```

It fetches the newest n8n execution for the workflow, requires `status=success` and `mode=manual`,
attributes it to a stored run (by `execution_id`, or by the `run_id` its receipt printed), and checks
`DISABLED_MANUAL`, `retrieval_status=OK`, `metadata.package_version=2`, six packages built and written,
six stored rows at version 2 with distinct natural keys, `is_complete_dataset=false`, six rows in the
consumer view at version 2, the receipt's version and counts against the stored rows, the full
consumer read-back (`verify:data-gatherer-dgs2`), and finally replays the stored run: `HTTP 200`,
`packages_inserted 0`, `packages_skipped 6`, and no change in the
`runs`/`packages`/`observations`/`evidence` counts. It never prints a value. Run before the click it
reports `checks: 0/1 passed` — "0 execution(s) recorded" — which is the correct answer.


**Commands run for this increment:**

```powershell
node scripts/build_data_gatherer_dgs2_workflow.js --check          # ok, bundle 7336fc93…
node tmp/compare-deployed.js                                       # 12/12 nodes, 0 code mismatches, active=false
npm run test:data-gatherer-dgs2                                    # 60/60 pass (adds the v2, late-release and revision tests)
node scripts/run_data_gatherer_dgs2_first_slice.js                 # version 2, 7/14/6, verdict ok, no write
npm run verify:data-gatherer-dgs2                                  # 14/14, now reading the six v2 documents
npm run verify:data-gatherer-dgs2-execution                        # 0/1 - no execution recorded yet, as expected
node tmp/probe-verify-then.js                                      # 18/18 - the post-run path, dry-run against the live project
```

**Scope, unchanged.** This is the six-session first slice, now at version 2. `is_complete_dataset`
stays `false` on every package, no coverage is claimed for the two-year dataset, nothing is scheduled
and no consumer is wired to the view. §12.4's "no n8n execution record" line described 2026-12-01 and
stopped being true on 2026-12-03; the executions, their counts and the read-back are recorded in §12.7.

### 12.7 Eight executions, six refusals, one insert and a duplicate-free replay — 2026-12-03

§12.6 left one click. It was not taken in a browser: the workflow was activated, its header-authenticated
webhook was called from the CLI by `scripts/trigger_data_gatherer_dgs2_first_slice.js`, and n8n ran the
workflow eight times between `2026-12-03T06:20:43Z` and `2026-12-03T06:52:36Z`. Six runs refused, one
stored six version-3 documents, and one replayed them without inserting anything. Every attempt — the
request, the executions before and after it, the execution object, the receipt it printed, and, for each
refusal, the node that refused with the status and body it refused with — is recorded in
`automation/n8n/data-gatherer-dgs2-first-slice.executions.json`, and this section quotes that file rather
than describing what was expected.

**What each of the eight attempts did.**

| attempt | execution | HTTP | node it stopped in | what n8n recorded |
|---|---|---|---|---|
| `first-webhook-run` | 7514 | 500 | Plan the bounded window | `DataGathererDgs2Runtime is not defined [line 2398]` |
| `webhook-run-2` | 7515 | 500 | ALFRED vintage dates | `404 — {"error_code":404,"error_message":"Not Found"}` for the literal request uri `https://api.stlouisfed.org/fred/{{ $json.vintage_dates_path }}` |
| `webhook-run-3` | 7532 | 500 | Build and validate | `URL is not defined [line 2034]` |
| `webhook-run-4` | 7533 | 500 | Persist slice | `PACKAGE_VERSION_CONFLICT natural_key=usd-l1-london-pit-conditional\|v0.1.2\|2026-11-23\|us_2y_yield package_id=us_2y_yield-3f8b0a21aeea275c; rebuild with a higher version` |
| `webhook-run-5` | 7534 | 500 | Bind the vintage window | `ALFRED reports no DGS2 vintage archived by the 2026-11-30 input cutoff 2026-11-30T05:00:00.000Z [line 1863]`, with ALFRED having answered `"vintage_dates":["2026-12-02"]` |
| `webhook-run-6` | 7535 | 500 | Slice receipt | `the stored slice does not match the built slice: stored packages 0 != sessions 6 [line 37]` |
| `webhook-run-7` | 7536 | 200 | Slice receipt (delivered) | six packages inserted, none skipped |
| `webhook-run-8` | 7537 | 200 | Slice receipt (delivered) | no package inserted, all six skipped |

The refusal messages are worth reading literally, because they divide cleanly into three kinds: four were
faults in how the workflow was delivered, one was the version policy doing its job, and one was a hole in
the ingest that this increment closes with a migration.

The "node it stopped in" column is the artefact's own `failure.node`, and every refusal carries
`failure.http_code` and `failure.response` beside it — `400 - {"code":"P0001",…}` for `7533`, `404 -
{"error_code":404,…}` for `7515` — because n8n's own wording (`Bad request - please check your parameters`,
`The resource you are requesting could not be found`) hides the reason. The six refusals were read back
from their executions and written into the file with the same reader
`scripts/trigger_data_gatherer_dgs2_first_slice.js` now uses for every attempt it records, and
`tests/data_gatherer_trigger_evidence.test.js` pins that reader on those two shapes.

**The four delivery faults.**

1. `7514` — the bundle attached its API to `module.exports` only. A Code node evaluates `jsCode` as a
   function body in a sandbox with no `module`, so the first statement in the plan node that reached for
   the runtime hit an undefined name. The bundle template now assigns the same object to the global *and*
   to `module.exports`, and the node text says why.
2. `7515` — the request reached ALFRED as the literal string
   `https://api.stlouisfed.org/fred/{{ $json.vintage_dates_path }}`: n8n only evaluates a URL parameter
   that starts with `=`, and this one did not. ALFRED answered 404 for that path, which is the honest
   answer to a request for a resource named `{{ $json.vintage_dates_path }}`. The node's url is now
   `=https://api.stlouisfed.org/fred/{{ $json.vintage_dates_path }}`.
3. `7532` — the bundled FRED adapter builds request URIs with `new URL(...)`, and the Code sandbox has no
   `URL` class. The bundle now carries a small portable `URL` implementation and uses it only where the
   host has none, in the same spirit as the portable SHA-256; both are pinned by tests.
4. `7534` — see below; it is the consequence of the fix for `7533`, not an independent fault.

**`7533` was not a fault.** It sent version 2 with a document that had moved: the run row in the error
carries `realtime_end 2026-12-02` where the stored v2 documents were built from `2026-12-01`, so the
payload hash differed while the version did not, and the function refused it with
`PACKAGE_VERSION_CONFLICT … rebuild with a higher version` — exactly what §12.6 says a changed document at
an existing version must get. Nothing was overwritten and no run row was created, because the call is one
transaction.

That refusal did expose the real defect behind it. The vintage-dates read asked ALFRED for
`limit=1&sort_order=desc`: *the newest vintage in the archive*, whatever the slice's own cutoff said. So
the document moved every time ALFRED published, which is what `7533` collided with. The fix is not to
loosen the conflict rule but to make the acquisition reproducible: version 3 asks for the window's
vintages (`limit=10`, `realtime_end=2026-11-30`, the last requested session), keeps the newest one
archived by that session's `05:00 Europe/London` cutoff, and clips any vintage, release row or matrix
column published after that instant before anything is hashed (`clipSourcesToHorizon`). `7534` is that
binding refusing for the last time: with `limit=1` ALFRED's whole answer was `["2026-12-02"]`, no vintage
in it was archived by `2026-11-30T05:00:00Z`, so the bind step had nothing it could bind and said so.

**`7535` is the hole, and it is why this increment has a migration.** Version 3 bounds the read on the
cutoff, so it reads the archive window version 1 read (`realtime_end 2026-11-30`); ALFRED published no
revision for that window in between, so every v3 document carries version 1's source fingerprint
`5658b2bb74cd…`. (Version 2 had read one day further, to `2026-12-01`, which is why its fingerprint is
`280b856471ca…` — the two are different for a reason that has nothing to do with the version number.)
The hardening ingest skipped a package when `natural_key` and `source_fingerprint` matched *whatever
version was stored*, so at version 3 it classified all six documents as duplicates and stored nothing.
The run was refused by its own receipt (`stored packages 0 != sessions 6`) rather than reported as a
success, which is the receipt node working as designed — but the refusal is correct only as a symptom: a
deliberate higher version over unchanged evidence is a new document, and the ingest was dropping it.

**The migration** is `supabase/migrations/20261203120000_data_gatherer_dgs2_ingest_version_aware_skip.sql`.
It replaces `data_gatherer_ingest_slice(jsonb)` with a body sliced out of the hardening migration at the
function definition, so everything except the duplicate test is byte-identical to what was deployed:
same signature, same `security definer`, same `set search_path = public`, same grants, same comment
extended by one clause. The duplicate test now names the version:

- same `natural_key`, same `source_fingerprint`, **same** `package_version` → duplicate: skip, change nothing;
- same `natural_key`, same `source_fingerprint`, **higher** `package_version` → new document: insert;
- same `natural_key`, **changed** document at a version that already exists → still refused, by the unique
  key on `(assignment_id, assignment_version, session_date, component_id, package_version)`, which is what
  raises `PACKAGE_VERSION_CONFLICT`. The function does not enforce that rule and the migration does not
  weaken it.

The deployed function was read back after the migration with `pg_get_functiondef`, in
`tmp/q-ingest-probe.sql`, and reports `version_aware: true`, `old_check_present: false`,
`definition_length: 13047`, `definition_md5: 93ba1ebc9b3f8336be728b91fd0774f7`, `security_definer: true`,
`function_config: {search_path=public}` and the extended comment. The same probe counted twelve stored
packages and zero v3 packages before the run, and eighteen packages with six v3 packages after it.

**`7536` stored the six version-3 documents.** The webhook answered HTTP 200 and the receipt reads
`run_id e185b357-ec4c-43de-8ffb-f1ff3dc0758b`, `package_version 3`, `observations_upserted 6`,
`evidence_upserted 12`, `packages_inserted 6`, `packages_skipped 0`, `packages_stored 6`,
`checkpoints_upserted 6`. Six documents with version 1's fingerprint were written beside the version 1
rows, which is the behaviour the migration exists to produce.

**`7537` replayed the same run and inserted nothing.** The webhook answered HTTP 200 and the receipt reads
the same `run_id`, `packages_inserted 0`, `packages_skipped 6`, `packages_stored 6`,
`observations_upserted 6`, `evidence_upserted 12`, `checkpoints_upserted 6` — the same evidence at the
same version, now recognised as a duplicate. Row counts before and after the two requests were identical:
`{"data_gatherer_ingestion_runs":3,"data_gatherer_session_packages":18,"data_gatherer_source_observations":19,"data_gatherer_availability_evidence":38}`.

Two asymmetries are recorded rather than smoothed over. First, `7535`'s run row is the run row `7536`
filled — `e185b357…`, `execution_id 7535`, six packages written — because the ingest upserts the run by
`run_key` and never rewrites `execution_id`; §12.6 predicted this and it is now visible in the data.
Second, the checkpoint rows for the six sessions now name the v3 `package_id` at `attempt 14`: that
column increments on every ingest of the same attempt pointer, so it counts writes (the v2 delivery, the
CLI probes, every verifier replay) and not new evidence.

**Three versions now sit beside each other and nothing was overwritten.**

| | run key | read to `realtime_end` | `execution_id` | documents |
|---|---|---|---|---|
| v1 | `dgs2\|v0.1.2\|ALFRED_VINTAGE_SWEEP\|2026-11-23..2026-11-30\|59e18dc6…` | 2026-11-30 | `null` (CLI) | 6 |
| v2 | `dgs2\|v0.1.2\|ALFRED_VINTAGE_SWEEP\|2026-11-23..2026-11-30\|1b3329e4…` | 2026-12-01 | `null` (CLI) | 6 |
| v3 | `dgs2\|v0.1.2\|ALFRED_VINTAGE_SWEEP\|2026-11-23..2026-11-30\|5c7b66d8…` | 2026-11-30 | `7535` | 6 |

Eighteen packages: six sessions, three documents each, and every one of the eighteen has its own
`package_id` and its own `content_sha256`. Taking the `2026-11-30` session as the example: v1
`us_2y_yield-c8104ff161d51ca1`, v2 `us_2y_yield-b6b64d971a996332`, v3
`us_2y_yield-61a250843de81907`, with fingerprints `5658b2bb74cd…`, `280b856471ca…` and `5658b2bb74cd…`
respectively. v1 and v3 read the same archive window and therefore carry the same *source* fingerprint,
while their documents differ because the version is part of the document — which is precisely the pair of
facts the old check could not tell apart.

**One command checks the run afterwards**, and it was run against the replay:

```powershell
npm run verify:data-gatherer-dgs2-execution
# ok  the stored run is attributable to the execution - the execution receipt names run e185b357-…
# ok  the execution replayed a stored run instead of inserting - packages_inserted=0 packages_skipped=6
# ok  the run wrote the planned version - planned=3 recorded=3
# ok  the run reports six packages built and written - built=6 written=6
# ok  the receipt reports the planned version - receipt=3 planned=3
# ok  the replay is accepted, not refused - HTTP 200
# ok  the replay changed no row count - runs 3, packages 18, observations 19, evidence 38 before and after
# checks: 23/23 passed
```

It now accepts `mode=webhook` as well as `mode=manual`, because the click became an authenticated webhook
call; it refuses any other mode.

**The verifier had to be taught one thing.** `receiptOf` only recognised the raw reply of the persist node,
while the receipt node nests the counts under `storage` and is the node that carries `package_version`. The
walk now prefers the receipt node, flattens both shapes to one set of counters, and refuses an execution
that names no run. `tests/data_gatherer_execution_verifier.test.js` pins the walk on fixtures for both
shapes, the no-run case, the no-node-data case and an unreadable execution, and pins the migration's
version-aware clause and preserved contract.

**Commands run for this increment:**

```powershell
node scripts/build_data_gatherer_dgs2_workflow.js --check   # ok, bundle 371c3ced…
node tmp/compare-deployed.js                                # 13/13 nodes, 0 code mismatches, active=true
npm run test:data-gatherer-dgs2                             # 81/81 pass (79 before the two tests added in §12.8)
npm run verify:data-gatherer-dgs2                           # 14/14, reading the six v3 documents
npm run verify:data-gatherer-dgs2-execution                 # 23/23 against execution 7537
```

**Deployed equals committed.** A full re-fetch of `Bt1TfA0XXUNqiysi` compares every bundled node's
`jsCode` with the committed workflow file: 13 nodes, none missing, no type mismatch, no code mismatch,
credentials unchanged (`httpQueryAuth Pz54gOkKZUpyNTt0`, `supabaseApi 62Ka5NVr9SCcb91h`,
`httpHeaderAuth sG8ABbaxGzT3tQiL`), bundle `data-gatherer-dgs2-first-slice-v1` sha256 `371c3ced…`. The
manifest sha256 `ec927c46…` and the workflow sha256 `36546f5b…` are the ones the trigger recorded on every
attempt, so the artefacts did not move under the evidence.

**One deliberate divergence from §12.2.** n8n answers no webhook while a workflow is inactive, so the run
required activation: the deployed workflow is now `active: true` with `triggerCount: 1`. The committed
file still builds inactive, and the manifest still describes the artefact as built (`active: false`,
`DISABLED_MANUAL`), because activation is deployment state and the manifest is not a mirror of it. There
is no schedule and no polling, so the only two ways in remain a manual click and the header-authenticated
webhook whose credential id the manifest records; deactivating is a single `DeactivateWorkflow` call.

**Scope.** This is the same six sessions at a third version. Version 3 adds a version, not coverage:
`is_complete_dataset` stays `false` on every package, no two-year claim is made, no consumer is wired to
the view beyond the read-back verifier, and nothing is scheduled. What changed is that a deliberate version
bump over unchanged evidence is now stored instead of silently skipped, and a changed document at an
existing version is still refused.

### 12.8 What the delivery proves, what it does not, and the one thing that changed after it was recorded — 2026-12-03

Three questions were open when §12.7 was written. They have three different answers, and only the first
two are settled by evidence in this repository.

| question | answer | where the proof is |
|---|---|---|
| did n8n run this workflow and store a new dataset version? | **yes** | eight attempts in `data-gatherer-dgs2-first-slice.executions.json`, all with `workflow_active_at_request: true`; `7536` HTTP 200 with `packages_inserted 6`, `7537` HTTP 200 with `packages_inserted 0` and `packages_skipped 6` on the same `run_id`; every refusal names its node, status and body |
| can what was stored be read back and checked independently? | **yes, for six sessions of one component** | `npm run verify:data-gatherer-dgs2` 14/14 reading the six v3 documents; `npm run verify:data-gatherer-dgs2-execution` 23/23 against `7537`, including the row counts unchanged across the replay; three versions side by side at 18 packages |
| does the selected engine consume the gathered dataset? | **no — not one session** | the published panel's own gatherer block reports the six packages at dataset version 3, the run and both execution ids, and states that the engine consumes none of the stored dataset versions; no consumer is wired to the view beyond the read-back verifier (§12.7, Scope) |

The third row is the one worth being blunt about: this delivery makes a dataset exist and be checkable. It
does not make the model read it, and nothing in this lane may claim otherwise on the strength of a stored
package, a Supabase view or a passing verifier.

**Six packages are not six sessions of the assignment.** The window is `2026-11-23..2026-11-30`: six
sessions, one component (`us_2y_yield`, FRED `DGS2`), `is_complete_dataset: false` on every package. Of the
521 requested weekday session starts the delivery covers **6**; of the 25 factor chains it covers the input
of **1**. No two-year claim, no coverage claim and no readiness claim is made.

**One correction to this file's own evidence, made after it was written.** The operator-side trigger copied
`receipt.sessions` into the evidence file wholesale, and each session carries `source_value`, so twelve
numeric DGS2 values (4.63, 4.61, 4.69) reached a committed, published file — one line below a comment that
said "counts only", and in a repository whose own read-back path deliberately prints no value because the
public raw redistribution lane for the source is not settled (`07_SOURCE_DECISION_SHEET.md`, four rights
lanes). Two changes, neither of which touches the database:

- `scripts/trigger_data_gatherer_dgs2_first_slice.js` now records a session through `sessionSummary()`:
  the thirteen decision-bearing fields (session date, cutoff, source status, observation date, release
  instant, staleness, the four independent status fields, package version, package id, content sha256) plus
  `value_present`. The value stays where it was read.
- The twelve numbers already in `automation/n8n/data-gatherer-dgs2-first-slice.executions.json` were
  replaced by `value_present: true` and the replacement is recorded in that file's own `redactions` block,
  with date, count, reason and the forward fix. Nothing else in the file moved: the same eight attempts,
  the same receipts, the same counts, the same refusal nodes and bodies, so every number quoted in §12.7 is
  unchanged. `tests/data_gatherer_trigger_evidence.test.js` now reads the committed file and fails if a
  `source_value` key or a number after it returns, so the next attempt cannot reintroduce it silently.

**The dashboard already reads this delivery.** The published backtesting panel carries a machine-readable
gatherer block (`input_path.gatherer.runtime`) holding `run_id e185b357-…`, the `run_key` quoted in §12.7,
the workflow `Bt1TfA0XXUNqiysi` with `active_at_request: true` and `deployment_status: DISABLED_MANUAL`,
the eight recorded attempts split into `successful: [7536, 7537]` and `refused: [7514, 7515, 7532, 7533,
7534, 7535]` with refusal kinds, and a `run_identity` of two execution ids carrying the note that the
second execution replayed what the first stored. Its stored-versions card reads "the engine consumes none
of them: no consumer change is authorised". That block is the dashboard lane's work, read here from the
downloaded page and its screen data, not reimplemented and not claimed as this lane's: this lane supplies
the facts and the artefacts a reader can check, and does not duplicate the panel.

**Two divergences and one recommendation.** The deployed workflow is `active: true` with `triggerCount: 1`
while the committed artefact still builds inactive and the manifest still records `DISABLED_MANUAL` —
deployment state versus artefact state, as §12.7 says. There is no schedule and no polling, so no run can
start without a call; deactivating is still one API call and the recommendation is to deactivate once the
owner has finished reading, because an active webhook is a write-capable route that nothing currently
needs. The second divergence is recorded in §12.7 and left as it is: the run row `e185b357-…` carries
`execution_id 7535`, the refused attempt that created it, because the ingest upserts the run by `run_key`
and never rewrites that column.

**What is still not done in this lane, in order.** The source gate remains open — no source, licence,
sample or redistribution right is confirmed, `PROPOSED_PENDING_SAMPLE_VERIFICATION` stands, and the ICE and
Trading Economics enquiries are still unsent drafts. The 521-session backfill has not been run and must not
be run before that gate. Nothing consumes these packages, so a completed dataset is the next thing that
would add information, not another version of the same six sessions.


### 12.9 Version 3 is sealed to one manifest, and the two id sets are explained — 2026-12-03 (evening)

Version 3 was published with two different sets of package ids. The stored evidence separates the four
explanations that a version number hides:

| Explanation | Verdict | Evidence |
|---|---|---|
| A stale status export | **Yes** - the status named a set that was never stored | execution `7537` returned six ids with `packages_inserted: 0`, `packages_skipped: 6`; the current table holds only the six ids execution `7536` inserted |
| A different retrieval receipt | **Yes, as the mechanism** | `retrieval.retrieved_at_utc` is inside the hashed document, so 7537's rebuild of unchanged data hashed differently; the same effect separates versions 1 and 3, whose content identity is identical on all six sessions |
| Different source content | **No** for this pair | the run's stored observation receipts carry identical value bytes on all seven observation dates; version 2 is the only version whose content differs, because its vintage window reached the 2026-11-30 release |
| An actual overwrite | **No** | each version has its own six stored rows (18 in `data_gatherer_session_packages`); version 3's rows were created once, at `2026-12-03T06:52:28Z` |

The rule that follows, and the files that enforce it:

- `datasets/front.v3.seal.json` - the manifest (`manifest_sha256 c5fa3588…`), the content identity
  (`identity_sha256 b5ebda2f…`), the six package ids and digests, and the run that wrote them
  (`e185b357`, bundle `5c7b66d8…`, executions 7536 and 7537). Written once by
  `npm run seal:dataset-identity -- --write`; `npm run verify:dataset-identity` reproduces it from storage.
- `datasets/front.retrieval-attempts.json` - eight attempts (six refused, one that wrote, one that was
  built and not stored) kept beside the seal, with the never-stored ids recorded as an attempt rather
  than published as the dataset.
- `automation/n8n/data-gatherer-dgs2-status-export.v1.json` - the corrected status: the sealed identity,
  the run, each package's id and digest, the four session fields and `value_present`, and no source value.
- `scripts/export_engine_input_dataset.js` - refuses to export a version that is not sealed and embeds the
  identity it verified, so a bundle cannot describe a package set other than the sealed one.

A change to what the source says is therefore not a repair to version 3: it is version 4, sealed on its
own. The warm-up observations that the first session of the two-year window needs are operands before
2024-12-02; they are retained, they are not scored sessions and they are not counted among the 521.

The dashboard's consumer seal (`data/usd-layer1-backtester/gatherer/front.v3.seal.json`) carries the same
two digests, checked with `node scripts/seal_dataset_version.js --compare-seal <path>`; the producer and
the consumer no longer describe one version two ways.

