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


