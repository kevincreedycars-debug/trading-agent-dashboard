# Gatherer integration, reconciled: what the controller actually consumes, and what is still unverified

2026-12-05 · read-only reconciliation · research only · no collection restarted, no sealed dataset overwritten

## The three records that describe the same dataset

| Record | What it is | Its own version claim |
| --- | --- | --- |
| `data/usd-layer1-backtester/gatherer/front.v3.json` | the engine-facing file: one component (`us_2y_yield`, DGS2) written in the directory the loader reads | `dataset.dataset_version: 3`, assignment `v0.1.2` |
| `data/usd-layer1-inputs/gatherer-input-path-v1.json` | the loader's own read of that file, through the panel's entry point | selects `front = 3`, file sha `723e44a4…`, 20,146 bytes |
| `data/usd-layer1-inputs/gatherer-assignment-v1.json` | the gatherer's execution manifest for the run that wrote the packages | run `e185b357…`, `dataset_version: 3`, stored versions v1, v2, v3 |

## What the controller consumes

- **Loader**: `lib/layer1_backtesting/input_preparation.js#prepareInputs`, judged by
  `lib/layer1_backtesting/input_validation.js#validateInputs` — the same entry point and validator the panel's
  own input path uses, not a script written for the check.
- **Selection**: `{ front: 3 }`. One declared input is routed to a gatherer dataset version; **every other
  declared input still reads `data/usd-layer1-backtester/h1-v1` unchanged**.
- **Window**: 2026-11-23 to 2026-11-30, six session starts. The requested period is 521 sessions.
- **Read**: `supabase:data_gatherer_current_session_packages` at 2026-12-03T20:42:24.988Z.
- **Packages**: six, each carrying a package id, a 64-character digest, a source status
  (`PUBLISHED_CURRENT` ×4, `PREVIOUS_RELEASE_STILL_CURRENT` ×2) and `input_completeness: COMPLETE`.
- **Run identity**: workflow `Bt1TfA0XXUNqiysi` v2, deployment `DISABLED_MANUAL`, executions 7536 and 7537.
  7537 replayed the same window and wrote nothing new (six packages skipped, six checkpoints upserted). Six
  earlier attempts were refused — four delivery faults, one version-policy refusal, one ingest hole.
- **Verdict today**: the loader accepts the selection and reads the packages, and **the validator refuses the
  bundle with 12 named errors**. No morning is ready, and no recorded controller run (`usd-l1-backtester-r1`,
  which consumed 11 of 17 legacy fields) includes this dataset.

## What remains unverified

1. **The release clock.** Every stored package records `clock_verified: false`. Availability is bounded by the
   ALFRED first-vintage date, not proved by the H.15 intraday publication instant, so the 05:00 cutoff claim is
   bounded rather than established.
2. **A value for the declared transform.** `records_with_a_value: 0` counts the *derived* transform, not stored
   data: every record carries a stored level (`stored_level.value`, `value_present: true`) and every record's
   `"5 completed observation intervals, bp"` value is null because that session holds 2–5 of the 6 observations the
   transform needs. Nothing is missing privately and nothing was withheld from publication. The levels, the nulls
   and the reasons are named in `PACKAGE_IDENTITY_RECONCILIATION_20261205.md`, which also settles which package
   identities storage holds.
3. **Dataset completeness.** `is_complete_dataset: false` on every package: one component of the nine declared
   inputs, and no package stands in for the other eight.
4. **The version is not a content identity across records.** Both the front file and the execution manifest say
   dataset version 3, and all six sessions carry **different package ids and different content digests** in the
   two records. The input-path check states this plainly: `C4` is closed — *0 matched, 6 not named by the
   published status* — and lists "that dataset version 3 is a stable identity" among the things it does not
   prove. Each artefact is internally consistent (the front file reproduces 6 of 6 of its own digests); they are
   not consistent with each other.
5. **Coverage.** Six packaged sessions of 521 requested; 0 of 8 required series READY; the published state is
   `building`.
6. **The label.** The package's own session status records `label_availability: PENDING` and
   `input_verification: PARTIALLY_VERIFIED`: the DXY target is outside this component.

## What this reconciliation did not do

No collection was restarted, no sealed dataset was rewritten, no package was re-derived, and no local record was
"corrected" to match the other. A stale local record is reconciled by name, not overwritten.

## Next action

Re-publish the gatherer status from storage so that one dataset version names one set of packages, then continue
collection; separately, verify the H.15 intraday release instant so the cutoff claim stops resting on a vintage
bound. Both are collection tasks, not model changes.

## Where to check each claim

- `data/usd-layer1-backtester/gatherer/front.v3.json` — dataset version, window, six package identities, blocked list.
- `data/usd-layer1-inputs/gatherer-input-path-v1.json` — the loader, its selection, its validator verdict and C1–C4.
- `data/usd-layer1-inputs/gatherer-assignment-v1.json` — run id, workflow, executions, stored versions, package rows.
- `data/usd-layer1-inputs/gatherer-status-v2.json` — published state `building`, 6 of 521, 0 of 8 series ready.
- `tests/gatherer_integration_reconciliation.test.js` — holds this note to those artefacts.
