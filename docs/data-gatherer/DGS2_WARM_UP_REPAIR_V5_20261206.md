# DGS2 warm-up repair: dataset version 5 — 2026-12-06

**Backtest:** USD 25-factor backtest · **Assignment:** `usd-l1-london-pit-conditional` v0.1.2 · **Candidate:** `USD-L1-LONDON-PIT-CONDITIONAL` · **Model:** `usd-layer1-challenger-v1`
**Component:** `us_2y_yield` (DGS2) · **Window:** 2024-12-01..2026-11-30, 521 session starts · **Read floor:** 2024-11-25
**Predecessor:** `docs/data-gatherer/DGS2_FULL_WINDOW_COLLECTION_20261206.md` (the version-4 collection, its seal and its reconciliation)
**Authority:** the owner instruction of 2026-12-05 recorded as D1 in `12_APPROVAL_RECONCILIATION.md`, and the owner's working-session direction of 2026-12-06 for the repair, recorded as `D1-WARMUP` in `inventory/usd-25f-central-inventory.json`.

Version 4 stored 521 sessions and sealed them, and four of them carried no computed change because the read
began on the first session instead of before it. This record covers the repair: what was wrong, the rule that
fixes it, what version 5 actually read and stored, the seal that fixes it, and the two things the repair does
not fix. It is not a source approval, a readiness claim, an accuracy claim or a redistribution right.

> **Dated correction, 2026-12-06 (later).** Two later changes supersede the figures below, and the text is left as
> the version-5 measurement. First, the engine-input export's operand rule was corrected to the session's 05:00 London
> cutoff, which moved version 5 from 520 to **519 of 521** records carrying a value
> (`DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md`). Second, the owner lowered the read floor from 2024-11-25 to
> **2024-11-21** and dataset **version 6** was collected with an eleven-day warm-up: **521 of 521** sessions now carry a
> computed change, with the same dataset identity `a0ec8618…`, so no stored level moved
> (`DGS2_WARM_UP_COLLECTION_V6_20261206.md`). Version 5 remains sealed and reproducible from its own plan.

---

## 1. The defect in version 4, measured

The engine input declares one transform for this component:

> `5 completed observation intervals, bp` — `min_operands: 6`

A session's change needs the six most recent completed observations dated on or before that session. Version 4
read from `2024-12-01`, so the earliest sessions had nothing behind them. Its own export recorded the result:

| Version 4 export | Value |
|---|---|
| packages read | 521 |
| hashes reproduced | 521 |
| records carrying a value | **517** |
| records carrying none | **4** — 2024-12-02, 2024-12-03, 2024-12-04, 2024-12-05 |
| operands behind those four readings | 2, 3, 4 and 5 against a declared 6 |

The same numbers are in the version-4 handoff (`inventory/usd-25f-handoff-20261206.json`,
`dataset_seal.engine_input_export`): `records_with_a_value: 517` out of 521, with those four records carrying
"2, 3, 4 and 5 preceding observations against a declared minimum of 6". They are not re-derived here; they are
the record version 4 left about itself.

The four absences were real, not a rendering artefact: the observation simply was not in the read. Version 4 was
correct to leave them empty — patching four numbers would have been the dishonest fix — but a dataset whose
first four sessions cannot carry the declared transform is a dataset with a hole at its start.

## 2. The rule that repairs it, and why the basis matters

The warm-up is a read of the **calendar days before the first session**, used as operands only: warm-up
observations never become sessions, never get a package, and never enter the session set. Three choices in that
sentence are load-bearing.

1. **The basis is the first session, not the window start.** Seven days back from the first session
   (`2024-12-02`) is `2024-11-25`. Seven days back from the window start (`2024-12-01`) is `2024-11-24`, one day
   earlier than any recorded authorisation reaches. The difference is one day and one authority:

   ```
   basis=first session: warm_up_start 2024-11-25   -> accepted
   basis=window start refused: a 7-day warm-up starts 2024-11-24, before the recorded collection
     authorisation's request bound 2024-11-25; shorten the warm-up or record a wider authorisation first
   ```

2. **The floor is a refusal, not a clamp.** `assertWarmUpWithinFloor` in
   `lib/data_gatherer_first_slice/slice_build.js` throws when a plan reaches past `2024-11-25`; it does not
   shorten the plan to fit. A plan that reads more than the record grants has to be re-based, not quietly
   trimmed. `FULL_WINDOW_WARM_UP_FLOOR` is `2024-11-25` in `scripts/run_data_gatherer_dgs2_first_slice.js`, and
   the `full-window-v5` n8n target carries `warm_up_days: 7` and `warm_up_floor: "2024-11-25"` so a re-run
   from the workflow reproduces the same floor instead of taking whatever today's date allows.

3. **The default stays 0, so versions 1–4 are untouched.** `warmUpDays` defaults to `0`; a version-1..4 rebuild
   reproduces the request plan it stored. Only the version-5 target declares a warm-up, and a caller has to ask
   for it (`--warm-up-days`).

Seven calendar days buy six business days only in a normal week. This window opens in Thanksgiving week, so
`2024-11-25..2024-11-29` holds four business days (`11-28` is the holiday), and the first session can reach only
five observations. That is named in §4 rather than papered over.

## 3. What version 5 read and stored

The run before it wrote anything (dry run, no persist):

| | |
|---|---|
| package version | 5 |
| evidence window per package | 30 days |
| warm-up | 7 day(s), `2024-11-25..2024-12-01`, operands only |
| rows initially returned | 525 — 24 of them carried a null source value; 501 became observations, of which 498 were released inside the window and **3 were released in the warm-up** |
| observations in the payload | 525 (501 numeric, 24 source nulls; 0 revised) |
| observation dates | first `2024-11-25`, last `2026-11-27` |
| evidence rows | 1,050 |
| packages | 521, sessions `2024-12-02`..`2026-11-30` |
| payload size | 12,691,268 bytes |
| validation | `ok: true` |
| package status counts | `PUBLISHED_CURRENT` 473, `PREVIOUS_RELEASE_STILL_CURRENT` 48 |
| run key | `dgs2\|v0.1.2\|ALFRED_VINTAGE_SWEEP\|2024-12-01..2026-11-30\|306bfc62…` |

The three warm-up rows are the releases dated `2024-11-26`, `2024-11-27` and `2024-11-29` — the observations
dated `2024-11-25`, `2024-11-26` and `2024-11-27`. The observation dated `2024-11-29` was released `2024-12-02`,
inside the window, so it is a window row even though its observation date falls in the warm-up span.

The run row `a586f1f2-bc6d-47ed-9aae-95a61f5404ac` records what the collection did — `node tmp/read-v5-run-metadata.js`,
one read-only GET of that row:

```
id "a586f1f2-bc6d-47ed-9aae-95a61f5404ac"
run_key "dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2024-12-01..2026-11-30|306bfc62209af4e30acb9cf6f95b977a2d1f2fa3"
retrieval_status "OK"   request_count 3
realtime_start "2024-12-01"   realtime_end "2026-11-30"
started_at "2026-12-06T18:18:18.169+00:00"   completed_at "2026-12-06T18:27:02.771+00:00"
absent on the row: status, package_version, evidence_window_days, initial_row_count, released_in_window,
  released_before_window, observations_upserted, evidence_upserted, packages_inserted, packages_skipped,
  packages_stored, checkpoints_upserted, payload_bytes
metadata (20 keys):
  package_version 5   evidence_window_days 30
  warm_up_start "2024-11-25"   warm_up_end "2024-12-01"   warm_up_days 7   warm_up_release_rows 3
  warm_up_rule "2024-11-25..2024-12-01 is read as operands for the first sessions' declared transform; those
    observations are not sessions, add no package and are never selected as a session reading"
  payload_sha256 "306bfc62209af4e30acb9cf6f95b977a2d1f2fa3c1013702ad39211e5d12cde1"
  dropped_release_rows []   dropped_vintage_dates []
```

Most of the numbers a reader would look for are **not** on the row. The reader asks for all thirteen of
`status`, `package_version`, `evidence_window_days`, `initial_row_count`, `released_in_window`,
`released_before_window`, `observations_upserted`, `evidence_upserted`, `packages_inserted`, `packages_skipped`,
`packages_stored`, `checkpoints_upserted` and `payload_bytes`, and prints each one it finds; it found none, so all
thirteen are reported absent rather than left as silence. The persist counts are returned by the ingest function to
the caller that wrote, and the archive holds the packages, not that response; the counts in the table above come
from the dry run that computed the same payload, not from the receipt.

So the row is a record of the request and the read, and the packages are the record of the write. What the row
does carry is worth having: `metadata.payload_sha256` is `306bfc62…cde1`, the same digest the seal's
`manifest.bundle_sha256` holds, so the run row and the sealed bundle describe one another; and
`dropped_release_rows` / `dropped_vintage_dates` are both empty, so no row that was read was thrown away
unaccounted for. Storage holds 521 packages at version 5, one per session, and `--check` reports `duplicates 0`,
so the additive policy left no doubled package for any session either.

## 4. What the stored packages now offer the declared transform

Read back from storage, per session, with the same `operandsFor` the engine-input export uses:

| Session | Operands / 6 | Observation dates offered |
|---|---|---|
| 2024-12-02 | **5** | 11-25, 11-26, 11-27, 11-29, 12-02 |
| 2024-12-03 | 6 | 11-25, 11-26, 11-27, 11-29, 12-02, 12-03 |
| 2024-12-04 | 6 | 11-26, 11-27, 11-29, 12-02, 12-03, 12-04 |
| 2024-12-05 | 6 | 11-27, 11-29, 12-02, 12-03, 12-04, 12-05 |
| 2024-12-06 | 6 | 11-29, 12-02, 12-03, 12-04, 12-05, 12-06 |

The rolling window is visible: from `2024-12-03` on, six completed observations fit inside the authorised read.
The one session that stays short is the first, and its sixth operand would be the observation dated
`2024-11-22` — one business day before the floor. It was not read, and the floor was not lowered to read it.

> **Correction, 2026-12-06, recorded after this section was written.** The counts in the table above, and the export
> output below, were produced by `operandsFor` choosing operands with `row.date <= session_date`. That rule admits the
> observation dated the session date itself, and ALFRED stamps that observation's first vintage on the *next* business
> day at 00:00 America/New_York — in winter 16h15m **after** the 05:00 London cutoff, when the H.15 print appears at
> 16:15 ET on the session date. So the newest operand of a session was a value that did not exist at the input instant.
> The exporter now holds operands to the same release instant `selectObservation` already holds the session's level to.
> Under that rule the first session has **4** operands and the second **5**, **519 of 521** sessions reach six, and
> every operand window named here moves back by one observation. The packages are unaffected: no stored level ever came
> from an observation dated on or after its session (0 of 521). The full record, and what is still missing, is
> `DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md`. Versions 1 to 5 and their seals are unchanged.

The engine-input export, run read-only over storage (no `--out`, so it wrote nothing):

```
read widened to the sealed scope 2024-12-01..2026-11-30 (521 sessions declared by the seal)
dataset data-gatherer v5 for input front -> (not written)
packages read: 521; hashes reproduced: 521
identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
  (SEALED_IDENTITY_REPRODUCED, sealed yes as datasets/front.v5.seal.json)
records carrying a value: 520
  2024-12-02 us_2y_yield-9c1b54e9a253a39c sha256 9c1b54e9a253... value absent (5 observation(s) behind the
    reading, 6 required by the declared "5 completed observation intervals, bp" transform, so no change is
    computed)
  ... 520 further lines, every one of them "value present"
```

So the repair moves coverage from **517 of 521 to 520 of 521**, and the remaining gap is named per session
rather than assumed away. What the export would write has not been committed: the ALFRED redistribution right is
still unresolved (`provider_access` in the handoff), so raw values stay out of the repository.

## 5. The seal

`datasets/front.v5.seal.json`, sealed at `2026-12-06T18:18:42.153Z` by `scripts/seal_dataset_version.js`:

| | |
|---|---|
| `seal_id` | `front-v5` |
| `dataset_version` | 5 |
| `scope.sessions_expected` / `sessions_stored` | 521 / 521 |
| `scope.session_set_sha256` | `96894af3…` — the same session set version 4 sealed |
| `scope.digests_reproduced` / `digests_failed` | 521 / none |
| `identity.manifest_sha256` | `7ce9c2678cac5b61f24ea416604ff32fd1e3e063919086ed5510847521633e6c` |
| `identity.identity_sha256` | `a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658` |
| `identity.package_count` | 521 |
| `manifest.run_key` / `ingestion_run_id` | `…\|306bfc62…` / `a586f1f2-bc6d-47ed-9aae-95a61f5404ac` |
| `manifest.bundle_sha256` | `306bfc62209af4e30acb9cf6f95b977a2d1f2fa3c1013702ad39211e5d12cde1` |
| `manifest.observations_seen` / `packages_built` / `packages_written` | 525 / 521 / 521 |

The repository's own verifiers, run against storage after the seal was written:

```
$ node scripts/seal_dataset_version.js --check
datasets/front.v5.seal.json: SEALED_IDENTITY_REPRODUCED (SEALED_IDENTITY_REPRODUCED)
scope: full 2024-12-01..2026-11-30, 521 stored of 521 declared, 521 digests reproduced, duplicates 0
stored identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
sealed identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
scope reproduced: yes

$ node scripts/seal_dataset_version.js --subset --window first-slice
first-slice 2026-11-23..2026-11-30: 6 stored package(s) for 6 declared session(s)
digests reproduced in this window: 6/6
membership of datasets/front.v5.seal.json (521 sealed package(s)): every package in this window is named
  by the seal, unchanged
this window's own session set: complete
sealed scope: full 2024-12-01..2026-11-30: 521 stored of 521 declared sessions, 0 duplicate(s), 0 missing,
  0 outside the window, 521 digest(s) reproduced, run(s) a586f1f2-bc6d-47ed-9aae-95a61f5404ac,
  session set 96894af31910...

$ node scripts/seal_dataset_version.js --earlier --window full
current view over 2024-12-01..2026-11-30: 521 package(s) at version(s) 5
datasets/front.v3.seal.json (version 3, 6 package(s), 2024-12-01..2026-11-30): SEALED_IDENTITY_REPRODUCED
  from 6 archived row(s), 6/6 digest(s) reproduced; superseded in the current view by version 5
datasets/front.v4.seal.json (version 4, 521 package(s), 2024-12-01..2026-11-30): SEALED_IDENTITY_REPRODUCED
  from 521 archived row(s), 521/521 digest(s) reproduced; superseded in the current view by version 5
datasets/front.v5.seal.json (version 5, 521 package(s), 2024-12-01..2026-11-30): SEALED_IDENTITY_REPRODUCED
  from 521 archived row(s), 521/521 digest(s) reproduced
```

Each command exits 0.

The third command is the one that answers "did version 5 overwrite version 4": it recomputes version 4's
manifest from the **archived version-4 rows still in storage** and reproduces its digest from them. Version 4 is
superseded in the current view, and its own rows are unchanged.

## 6. Why comparing v4 and v5 package digests cannot answer anything

Every version-5 package digest differs from the version-4 digest for the same session. That is by construction,
not a finding: `package_version` and `retrieval.retrieved_at_utc` sit inside the hashed payload, so a
re-collection of the same readings at a new version hashes differently. A diff of `content_sha256` values across
versions proves only that a write happened.

The seal's two digests are what separate the two questions:

- **`identity_sha256` is the content identity** — the four session fields, the observation date and the level each
  package selected, with the version stamp and the retrieval receipt left out. Version 5's is `a0ec8618…`, which
  is **identical to version 4's**. The readings did not move; the packages were rebuilt around them.
- **`manifest_sha256` is the manifest identity** — one entry per session naming the package id and the digest the
  gatherer computed. Version 5's is `7ce9c267…`; version 4's was `1f640b22…`. Different manifests over the same
  content, which is exactly what a re-versioned, unchanged reading looks like.

So "the warm-up changed which sessions can carry a value" is a claim about *operand availability at export*, and
"the readings are unchanged" is a claim about `identity_sha256`. Both are true at once, and neither is inferred
from a digest diff.


## 7. Two things the repair does not fix: the receipt's `realtime_start` and its `completed_at`

The run row's `realtime_start` is `2024-12-01` — the requested start — while the read actually began on
`2024-11-25` and the payload of 525 rows includes the three warm-up releases. The seal copies the receipt, so
`manifest.vintage_window` also reads `2024-12-01..2026-11-30`, the same as `manifest.requested_window`.

The second is smaller and easier to miss: the seal's `manifest.completed_at` is `2026-12-06T18:18:18.169+00:00`,
which is exactly its own `started_at`, while the run row records completion at `18:27:02.771+00:00` — nine minutes
later. The seal reproduced the values the run row carried when the run opened, so its `completed_at` is the moment
the run opened, not the moment it finished. For the same reason `manifest.executions` is empty and
`execution_recorded_on_run` is `null`, with `execution_basis` saying why in the file's own words. None of this
touches a package digest or the content identity; all of it means the receipt should not be read as a duration.

The read floor is recorded truthfully elsewhere: `metadata.warm_up_start = 2024-11-25`, `warm_up_end =
2024-12-01`, `warm_up_days = 7`, `warm_up_release_rows = 3`, and the stored packages themselves show the
warm-up observations (§4). Nothing in the dataset is wrong; the receipt's vintage column is narrower than the
read, and a reader who trusted only that column would understate what was read.

It was not changed in version 5 on purpose. The receipt is hashed (run key ⇒ bundle digest ⇒ package identity ⇒
seal identity), so editing it would mint a different run key and a different seal for a collection that has
already been made, and it would break `--check` against the packages on file. The right place to fix it is the
next schema or package version: either make `realtime_start` the read floor, or rename the field so it says
`vintage_basis` instead of implying the read began there; and have the seal write the receipt's `completed_at`
from the finished run rather than copying the values the run carried when it opened.

## 8. Authorisation reconciliation

| Question | Answer | Evidence |
|---|---|---|
| Was a request bound recorded, and was it respected? | yes — `2024-11-25..2026-11-30`, used exactly; the warm-up stops at `2024-11-25` and nothing earlier was requested | §2 refusal output; `metadata.warm_up_start` |
| Which instruction covers this write? | `D1-WARMUP`, 2026-12-06 — the repair of the same window as version 5. D1 (2026-12-05) covers the version-4 collection and names no warm-up | `inventory/usd-25f-central-inventory.json`, `recorded_authorisations` |
| Existing access only? | yes — three read-only FRED/ALFRED requests on credentials already in use; nothing purchased, trialled or subscribed | `request_count: 3`, `retrieval_status: OK` |
| Raw values published? | no — no command in this work printed a source value; the probes print dates, counts and digests | `tmp/probe-v5-first-sessions.js` header; §4's export left unwritten |
| Versions 1–4 preserved? | yes — `--earlier` reproduces v3 (6/6) and v4 (521/521) from their archived rows | §5 |
| One component, one window? | yes — `us_2y_yield` only, 521 sessions, 2024-12-01..2026-11-30 | §3 |
| Does packaging imply readiness? | no — 0 of 521 mornings are ready and no source is approved | §10 |

Two gaps stay named rather than closed.

1. **The instruction is relayed, not filed.** `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json`
   is absent from the tree — not committed, and not present on the machine that ran this repair. `D1-WARMUP` is
   recorded with `committed_path: null`, the same treatment D1 gets, rather than promoting an uncommitted file to
   authority.
2. **The version number moved past the earlier record.** D1 authorised storage "as version 4", and the handoff's
   open item recorded that the warm-up extension was **not** authorised and should wait for a new instruction.
   Version 5 was written under `D1-WARMUP`. If the owner does not accept that direction as an authorisation, the
   version number is what to reject — the rows stand and are simply not cited as authorised. The point is
   recorded here and in the inventory instead of being folded into D1, which would have rewritten what D1 said.

## 9. Reproduction

Every command below is read-only unless it says otherwise; all were run for this record.

| Command | What it shows |
|---|---|
| `node scripts/run_data_gatherer_dgs2_first_slice.js --window full --package-version 5 --evidence-window-days 30 --warm-up-days 7` | §3's plan and payload counts, no persist: 525 rows, 498 in window + 3 warm-up, payload 12,691,268 bytes, `520/521` declared operands |
| `node tmp/read-v5-run-metadata.js` | §3's run-row fields and warm-up metadata (one REST read of the run row) |
| `node tmp/read-v5-seal-fields.js` | §5's seal fields, read from the file (no network) |
| `node tmp/smoke-printslice-stored.js` | the CLI's declared-operand line equals the exporter's count over the **stored** packages: `520/521`, short `2024-12-02 (5)` |
| `node tmp/probe-v5-first-sessions.js` | §4's operand dates per session, from stored packages only (no ALFRED call) |
| `node scripts/export_engine_input_dataset.js` (no `--out`) | 521/521 hashes, identity `a0ec8618…`, 520 records with a value, one absence named |
| `node scripts/seal_dataset_version.js --check` | the seal reproduces over 521/521 |
| `node scripts/seal_dataset_version.js --subset --window first-slice` | the six first-slice packages are members of the sealed set |
| `node scripts/seal_dataset_version.js --earlier --window full` | v3 and v4 reproduce from their archived rows |
| `node scripts/build_data_gatherer_dgs2_workflow.js --check --target full-window-v5` | the v5 workflow matches its builder (bundle `69850b97…`) |
| `node --test tests/data_gatherer_dgs2_slice.test.js` | 36/36 |
| `node --test tests/data_gatherer_n8n_workflow.test.js` | 14/14 |
| `node --test tests/usd_25f_central_inventory.test.js tests/usd_25f_astra_package.test.js` | 22/22 |
| `npm run test:data-gatherer-dgs2` | 119/119 across the nine gatherer suites (slice, identity guard, n8n, sha256, adapters, readback, execution, trigger evidence, seal) |
| `npm run data-gatherer:check` | the three assignment packages still validate (v0.1.2: 62/62 requirements, 13/13 questions, 16/16 ambiguities) |
| `npm run check:usd-25f-inventory`, `npm run check:usd-25f-astra` | the two 25-factor artefacts match their builders |

### The export check that used to write

While reproducing §4, `scripts/export_engine_input_dataset.js` turned out to have **two** `require.main` entry
points. The second one called `main({ out })` with no `check`, so `--check` compared the written file against the
seal and then fell through to the write — a check that overwrote the thing it was checking. It would have
"succeeded" while making the comparison meaningless. The duplicate is deleted (one entry point remains, and it
passes `check`), and the comment that replaced it says why it was deleted instead of kept.

The fix was verified by hash rather than by reading the exit code. The fixture is the two fields and the one list
`--check` actually compares, taken from the seal:

```
$ node -e "const s=require('./datasets/front.v5.seal.json');const i=s.identity;require('fs').writeFileSync('tmp/fake-export.json',JSON.stringify({dataset:{identity:{identity_sha256:i.identity_sha256,manifest_sha256:i.manifest_sha256}},records:i.manifest.map(m=>({package:{package_id:m.package_id}}))},null,2))"
$ Get-FileHash tmp/fake-export.json -Algorithm SHA256   # and (Get-Item …).LastWriteTimeUtc
before: A4374A17CB1D2C0CD2C703FEC74504F61F5369A97EABF90C6821B020DB411618  2026-12-06T18:59:33.4158725Z
$ node scripts/export_engine_input_dataset.js --check --out tmp/fake-export.json
read widened to the sealed scope 2024-12-01..2026-11-30 (521 sessions declared by the seal)
D:\trading-agent-data-gatherer\tmp\fake-export.json: reproduces the sealed identity
identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
written a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
manifest 7ce9c2678cac5b61f24ea416604ff32fd1e3e063919086ed5510847521633e6c
written 7ce9c2678cac5b61f24ea416604ff32fd1e3e063919086ed5510847521633e6c
packages 521; identical ids: true                                                   exit 0
after:  A4374A17CB1D2C0CD2C703FEC74504F61F5369A97EABF90C6821B020DB411618  2026-12-06T18:59:33.4158725Z
```

Same digest, same modification time, and the comparison still ran. A check that cannot write is the only kind
whose verdict means anything.

## 10. What this is not

- Not source approval: no provider terms were read or agreed, and the ALFRED redistribution right remains
  `UNRESOLVED_PER_SOURCE`.
- Not readiness: **0 of 521** mornings are engine-ready — `11_ASTRA_SOURCE_REVIEW_PACKAGE.md` defines a ready
  morning as one where "every declared input exists and is verified" and reports `0 of 521`, the same reading the
  handoff records — unchanged by this repair.
- Not an accuracy claim: 520 sessions can now carry the declared transform; that says nothing about whether those
  are the numbers the model should read.
- Not a published data product: no raw value was printed, and the engine-input file was not written.
- Not a change to the other 24 factors: this repair reads one component and leaves every other classification in
  the central inventory as it was.

## 11. Open items

1. **Owner ratification of the version number** — D1 named version 4; `D1-WARMUP` covers version 5. Confirm the
   direction, or reject the version number and leave the rows uncited (§8).
2. **Commit the authorisation file** — `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json` belongs
   in the tree that cites it.
3. **Align the receipt with what was read and what finished** — `realtime_start` should say the read floor and the
   seal's `manifest.completed_at` should be the run's completion, at the next schema or package version, not by
   rewriting a sealed receipt (§7).
4. **The first session's sixth operand** — observation `2024-11-22` sits one business day before the floor. Reading
   it needs a wider authorisation; until one exists the export names the absence instead of filling it.
5. **Commit or discard the pending version-5 workflow** — `automation/n8n/data-gatherer-dgs2-full-window-v5.*` is
   committed-not-deployed; deployment goes through the trigger-evidence process like every other on-demand run.
6. **The 25-factor sheet was not re-measured** — the central inventory, its matrix and the Astra package now name
   `D1-WARMUP` and dataset version 5 (`11_ASTRA_SOURCE_REVIEW_PACKAGE.md`: "dataset version 5 holds 521 DGS2
   sessions"), but their per-factor classifications and storage counts are still the dated snapshot: the inventory's
   `storage.snapshot.observed_at_utc` is `2026-12-06T14:00:41.929Z`, its `storage.gatherer.session_packages` still
   describes 18 rows over 6 sessions at versions 1–3, and the matrix still reports "Sessions with a stored package:
   6" beside that observation time. That is a dated measurement rather than a stale claim, and folding v5 into it
   would mean re-running the inventory build with a fresh snapshot; until then the 521-package picture lives in
   §3–§5 here, and `inventory/usd-25f-storage-after-v4.json` is the 16:05:00.372Z measurement of the same sessions at
   version 4 — 539 rows over 521 sessions, versions 1–4, no version-5 row in it.

