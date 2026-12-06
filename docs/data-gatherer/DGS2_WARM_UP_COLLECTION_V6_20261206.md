# DGS2 warm-up collection, dataset version 6: the read floor lowered to 2024-11-21

| | |
| --- | --- |
| Recorded | 2026-12-06 |
| Component | `DGS2` (`CH-F2`), `dgs2-session-package-v1` |
| Dataset written | **version 6**, `front.v6`, 521 sessions (seal `datasets/front.v6.seal.json`) |
| Versions preserved | 1, 2, 3, 4 and 5, every seal reproducing from its archived rows |
| Network | one ALFRED read: vintage dates, `output_type=4` initial releases, `output_type=2` vintage matrix |
| Storage | 521 packages, 527 observations, 1,054 availability evidence rows, 521 checkpoints, run `74fe6daa-7371-4ef5-8a8b-1c148d3ae72d` |
| Authority | `D1-WARMUP-FLOOR`, owner instruction of 2026-12-06: lower the DGS2 observation read floor to 2024-11-21 and create corrected version 6 from existing access and private storage |
| Not changed | the scored period, the 521 session starts, the declared transform, any model calculation, any stored level |
| Companion records | `DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md` (the export defect that named the two sessions), `DGS2_WARM_UP_REPAIR_V5_20261206.md` (the seven-day warm-up this widens) |

## 1. What was authorised, and what it does not authorise

The owner authorised three things and nothing else:

1. lowering the **DGS2 observation read floor** from 2024-11-25 to **2024-11-21**;
2. creating corrected dataset **version 6** from access already in use and private storage already in use;
3. leaving the scored period and every model calculation exactly as they are.

It does not authorise another series, a different scored window, a purchase, subscription, trial or credit spend, a
public raw redistribution right, source approval, or any readiness claim. Versions 4 and 5 had to remain sealed and
readable, and they do.

## 2. Why the plan changed, not only the number

The version-5 warm-up counted seven calendar days back from the first session to 2024-11-25. Inside that window the
archive holds five DGS2 business days, because 2024-11-28 was Thanksgiving. Two sessions therefore could not reach the
six operands their declared transform needs:

| Session | Operands available under version 5 | Short by |
| --- | --- | --- |
| 2024-12-02 | 2024-11-25, 11-26, 11-27, 11-29 | two (2024-11-21, 2024-11-22) |
| 2024-12-03 | 2024-11-25, 11-26, 11-27, 11-29, 12-02 | one (2024-11-22) |

Eleven calendar days back from the first session is 2024-11-21, which is exactly the authorised floor.

One thing had to change beyond the number. ALFRED filters observations on the **observation date**, so a request whose
observation window still started at the fixed seven-day lead (2024-11-25) could not return an observation dated
2024-11-21 or 2024-11-22, however wide `realtime_start` was set. The request plan now starts the observation window at
the warm-up whenever the warm-up is wider than that fixed lead, so the read reaches the floor it was authorised for and
no further. A warm-up of seven days or fewer is unaffected, which is why the version-5 request plan is unchanged and
version 5 stays reproducible from its own definition.

## 3. What was checked before the write

- **No version 6 existed.** `data_gatherer_current_session_packages` held 521 rows, all at `package_version` 5, and
  `data_gatherer_ingestion_runs` held no run for a version 6; `datasets/` held seals for versions 3, 4 and 5 only.
- **The plan was printed and read before persisting.** A dry run (no `--persist`) reported: package version 6, warm-up
  11 days from 2024-11-21 to 2024-12-01, `declared operands: 521/521 session(s) reach 6`, 527 initial rows with the
  first observation dated 2024-11-21, `validation ok: true` with no errors or warnings.
- **The identity gate ran first.** The operation identity was resolved from the assignment's own files and checked
  before any credential was read or any request sent, as every run of this script does.

## 4. The collection

```
package version: 6
evidence window days: 30
warm-up: 11 day(s) from 2024-11-21 to 2024-12-01 (operands only; this version's recorded request floor is 2024-11-21)
declared operands: 521/521 session(s) reach 6 none short
initial rows: 527 released inside the window: 498 released in the warm-up: 5
run: dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2024-12-01..2026-11-30|4f6cacd68356570a127e3f37e5eb9536b194b1e6
payload counts: obs 527 evidence 1054 packages 521
validation ok: true [] []
status counts: {"PUBLISHED_CURRENT":473,"PREVIOUS_RELEASE_STILL_CURRENT":48}
persist status: 200
packages_inserted 521, packages_skipped 0, packages_stored 521, checkpoints_upserted 521, chunks 9
```

Nine numbered chunks, each carrying the same run receipt, because one call for the full window had previously exceeded
the database's statement timeout. Nothing was overwritten: a version is append-only, and the current table now names
version 6 for every one of the 521 sessions.

## 5. The two added observations were available before the cutoffs that use them

ALFRED stamps an observation dated `D` at 00:00 America/New_York on the **next business day**, which is 05:00 UTC in
winter. The stored availability evidence for each row was checked against each session's own 05:00 Europe/London cutoff
before it was accepted as an operand:

| Observation | First release instant | 2024-12-02 cutoff | 2024-12-03 cutoff |
| --- | --- | --- | --- |
| 2024-11-21 | `2024-11-22T05:00:00.000Z` | available (10 days earlier) | available (11 days earlier) |
| 2024-11-22 | `2024-11-25T05:00:00.000Z` | available (7 days earlier) | available (8 days earlier) |

Both were published more than a week before the earliest session that reads them, so neither is a look-ahead. The
observations dated 2024-12-02 and 2024-12-03 remain **after** the cutoffs of the sessions on those dates and are still
excluded, exactly as the cutoff rule requires:

```
session 2024-12-02 cutoff 2024-12-02T05:00:00.000Z
  operands 2024-11-22 2024-11-25 2024-11-26 2024-11-27 2024-11-29 2024-12-02  (six)
  stored level dated 2024-11-29, released 2024-12-02T05:00:00.000Z
session 2024-12-03 cutoff 2024-12-03T05:00:00.000Z
  operands 2024-11-25 2024-11-26 2024-11-27 2024-11-29 2024-12-02 2024-12-03  (six)
  stored level dated 2024-12-02, released 2024-12-03T05:00:00.000Z
```

In both sessions the newest operand is the observation the package stored as the session's own level, which is the
agreement `tests/data_gatherer_export_operands.test.js` asserts and the defect record describes.


## 6. Verification, measured rather than assumed

```
seal:dataset-identity        datasets/front.v6.seal.json: scope full 2024-12-01..2026-11-30,
                             521 stored of 521 declared, 0 duplicates, 0 missing, 0 outside,
                             521 digests reproduced, run 74fe6daa-7371-4ef5-8a8b-1c148d3ae72d
verify:dataset-identity      SEALED_IDENTITY_REPRODUCED
                             stored identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
                             sealed identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
verify:dataset-identity-earlier
                             v3 6/6 digests, v4 521/521, v5 521/521, v6 521/521 - every seal reproduces from its rows
export:engine-input-dataset  dataset data-gatherer v6 for input front
                             521 packages read; 521 hashes reproduced; SEALED_IDENTITY_REPRODUCED
                             records carrying a value: 521            <- 519 under version 5
audit:gatherer-operand-cutoff
                             stored packages: 521 version(s) [6]
                             observation pool 2024-11-21 .. 2026-11-27
                             cutoff leak: 0
                             rule B (released by cutoff): sessions short of 6 = 0
                             rule B operand-count distribution: [[6,521]]
                             operandsFor departs from rule B: 0
test:data-gatherer-dgs2      tests 126, pass 126, fail 0
test:usd-l1-platform         tests 93, pass 93, fail 0
data-gatherer:check          PASS on v0.1.0, v0.1.1 and v0.1.2
check:usd-25f-inventory      reproduces its committed digest f0c911ca...
check:data-gatherer-dgs2-status
                             identity matches (a0ec8618...), 521 sessions written, 521 stored
```

**521 of 521 sessions now carry a computed change.** That figure is measured from storage through the exporter, not
inferred from the plan: the dry run's 521/521 was the prediction, and the export over the stored rows is the
measurement.

## 7. What changed, and what did not

The dataset **identity** is unchanged: `a0ec8618...` is what version 5 was sealed with and what version 6 is sealed
with. That is the machine-checkable form of the statement the coordinator needs - *the stored source levels did not
move*. The identity digest covers each session's release state, its four session fields, the observation date and the
selected level, with the retrieval receipt and the version stamp removed, so an unchanged identity means an unchanged
set of stored levels.

The **manifest** digest moved (`4b988fb8...`), because each package's id and content digest cover the retrieval receipt
inside its document: a new read of unchanged data is new bytes with the same meaning. That is the defect the seal
design already records, not a change in the data.

What changed is the operand pool, and therefore the computed change. The packages now carry observations from
2024-11-21, and the exporter's cutoff rule selects six released observations for every session.


## 8. What this record does not establish

- **No new source.** FRED/ALFRED access already in use; no new provider, subscription, trial or spend.
- **No change to the model.** The scored window, the sessions, the declared transform and every factor calculation are
  untouched. A wider operand pool does not change what any session's stored level is.
- **No readiness.** `is_complete_dataset` is false on every package, `input_verification` is `PARTIALLY_VERIFIED`,
  `CH-F2`, `CH-F3`, `CH-F18` and `CH-F21` stay `UNRESOLVED`, and 0 of 521 mornings is ready.
- **No redistribution right.** The H.15 terms are still `UNRESOLVED_PER_SOURCE`; this is engine input evidence.
- **No deployment.** The version-6 workflow definition is committed beside the others
  (`automation/n8n/data-gatherer-dgs2-full-window-v6.workflow.json`, `COMMITTED_NOT_DEPLOYED`). The collection ran
  through `scripts/run_data_gatherer_dgs2_first_slice.js`, which carries the same bundle, so the rows are the same code
  path; creating and activating that workflow is an owner action.

## 9. Reproducing

```
node scripts/run_data_gatherer_dgs2_first_slice.js --window full --package-version 6           # plan and validation, writes nothing
node scripts/run_data_gatherer_dgs2_first_slice.js --window full --package-version 6 --persist # the write (a re-run skips 521)
npm run seal:dataset-identity -- --write          # wrote datasets/front.v6.seal.json once
npm run verify:dataset-identity
npm run verify:dataset-identity-earlier
npm run export:engine-input-dataset
npm run audit:gatherer-operand-cutoff
npm run test:data-gatherer-dgs2
npm run test:usd-l1-platform
```

`--package-version 6` selects the version's own plan (`FULL_WINDOW_PLANS[6]`: 11 warm-up days, floor 2024-11-21,
30-day evidence window). `--package-version 5` still selects version 5's plan (7 days, floor 2024-11-25), so a rebuild
at either number reproduces the read that version made.

**The workflow bundle hash changed.** `slice_build.js` now starts the observation window at the warm-up when the
warm-up is wider than the fixed seven-day lead, so the bundle moved from `69850b97...` to
`b7af99b1c1e6b7a292bb203870135cf9591d1699c90266bb787f58540a07ae68` and the four committed workflow files were rebuilt.
That is a change in the request plan, not in any stored package: a warm-up of seven days or fewer produces exactly the
plan it produced before, which is why versions 1 to 5 still reproduce.

## 10. Open items

1. **Nothing outstanding for this component.** The two sessions the cutoff repair named are closed by measurement, not
   by assumption: 521 of 521 records carry a change.
2. **The other series are still uncollected.** The DGS2 component is one of the nine declared inputs. The collection
   gaps in `inventory/usd-25f-central-inventory.json` remain unauthorised, and the label is still absent.
3. **The version-6 workflow is not deployed.** It is committed so the definition that produced the dataset is
   reproducible from the repository. Activating it is an owner action, and nothing here needs it.

