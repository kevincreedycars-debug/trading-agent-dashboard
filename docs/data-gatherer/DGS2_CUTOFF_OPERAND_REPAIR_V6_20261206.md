# DGS2 operand cutoff repair: the export half of the pipeline, 2026-12-06

| | |
| --- | --- |
| Recorded | 2026-12-06 |
| Component | `DGS2` (`CH-F2`), `dgs2-session-package-v1` |
| Datasets read | version 5, `front.v5` (521 sessions) — read only |
| Datasets written | none |
| Versions changed | none: versions 1 to 5 and every seal are untouched |
| Network | one read-only GET of the stored packages; no FRED or ALFRED call |
| Authority | none claimed: this is a defect repair inside the existing read, not a collection |
| Companion record | `DGS2_WARM_UP_REPAIR_V5_20261206.md` (the warm-up collection that produced version 5) |

> **Status at 2026-12-06, later.** This record is left as the measurement it was. The owner then authorised the read
> floor this document asked for, and the collection is recorded in
> [`DGS2_WARM_UP_COLLECTION_V6_20261206.md`](DGS2_WARM_UP_COLLECTION_V6_20261206.md): dataset **version 6**, warm-up
> eleven days with a floor of 2024-11-21, **521 of 521** sessions carrying a computed change, versions 1 to 5 still
> sealed and reproducing. Everything below that describes version 5 and the 519-of-521 figure is the version-5
> measurement, kept because it is what justified the request. The bundle hash quoted in §4 moved when the request plan
> learned to start its observation window at a warm-up wider than the fixed lead; it is now
> `b7af99b1c1e6b7a292bb203870135cf9591d1699c90266bb787f58540a07ae68`.

## 1. The finding

The warm-up repair of 2026-12-06 widened the read so that the declared six-observation transform would have four
preceding observations before the first session. It then reported **520 of 521** sessions carrying a computed change,
with the session starting 2024-12-02 the single named absence.

Those figures were produced by a rule that should not have been there. The engine-input export chose the transform's
operands with

```js
operand.date <= sessionDate
```

— availability by observation **date**. The package builder that stored each session's own level
(`selectObservation` in `lib/data_gatherer_first_slice/session_package.js`) uses a different rule: it holds the level
to the session's input cutoff, an **instant** (`sessionInputCutoffAtUtc`, 05:00 Europe/London on the session date), and
compares `release_at_utc` against it. So one half of the pipeline asked "was this dated on or before that day?" and the
other half asked "had it been published by that instant?" For almost every session the answers differ.

## 2. The mechanism, in instants

An observation dated `D` is first published by the H.15 release at 16:15 America/New_York on `D`, and ALFRED stamps
that first vintage at **00:00 America/New_York on the next business day**. The session's input cutoff is **05:00
Europe/London on `D`**. In winter both fall on the same UTC clock: the print lands 16h15m after the cutoff, and the
vintage stamp lands 24h after it. Nothing dated `D` exists at `D` 05:00 London.

The stored evidence agrees, exactly, for the package carried by the first session:

```
2024-11-25  release_at_utc 2024-11-26T05:00:00.000Z
2024-11-26  release_at_utc 2024-11-27T05:00:00.000Z
2024-11-27  release_at_utc 2024-11-29T05:00:00.000Z   (2024-11-28 was not stamped: Thanksgiving)
2024-11-28  release_at_utc null                      (no H.15 value that day)
2024-11-29  release_at_utc 2024-12-02T05:00:00.000Z
2024-12-02  release_at_utc 2024-12-03T05:00:00.000Z
session 2024-12-02  cutoff 2024-12-02T05:00:00.000Z
selected level dated 2024-11-29
```

So the observation dated the session date is *not* knowable at 05:00 London; it becomes knowable at the following
midnight. The date rule admitted it anyway — one observation too new — on every session whose pool carried an
observation dated that session's own date, which was 520 of the 521 stored packages.

The consequence is a shifted window, not a short one: the date rule produced six operands spanning `D-8 .. D`, the
cutoff rule produces six spanning `D-9 .. D-1`. Both are six wide, so the transform still computed a change — from a
value that did not exist at the input instant.

## 3. The measurement

`npm run audit:gatherer-operand-cutoff` (`scripts/audit_gatherer_operand_cutoff.js`) compares the two rules over all
521 stored packages. It reads storage, prints dates, counts and digests only, and writes nothing. Rule A is the
pre-repair exporter rule (availability by observation date); rule B is the package builder's rule
(`release_at_utc <= session cutoff`, inclusive at the instant):

```
stored packages: 521 version(s) [5]
first session: 2024-12-02 last session: 2026-11-30
observation pool carried by a package: 2024-11-25 .. 2026-11-27
sessions whose selected level is dated on or after the session date (cutoff leak): 0
rule A (date <= session): sessions short of 6 = 1 [["2024-12-02",5]]
rule B (released by cutoff): sessions short of 6 = 2
  short: 2024-12-02 operands 4 selected level dated 2024-11-29 dates 2024-11-25|2024-11-26|2024-11-27|2024-11-29
  short: 2024-12-03 operands 5 selected level dated 2024-12-02 dates 2024-11-25|2024-11-26|2024-11-27|2024-11-29|2024-12-02
rule B operand-count distribution: [[4,1],[5,1],[6,519]]
sessions where A and B name the same six dates: 2 of 521
sessions where A and B differ: 517
  differs: 2024-12-04 A 2024-11-26 .. 2024-12-04 B 2024-11-25 .. 2024-12-03
  differs: 2024-12-05 A 2024-11-27 .. 2024-12-05 B 2024-11-26 .. 2024-12-04
  differs: 2024-12-06 A 2024-11-29 .. 2024-12-06 B 2024-11-27 .. 2024-12-05
  differs: 2024-12-09 A 2024-12-02 .. 2024-12-09 B 2024-11-29 .. 2024-12-06
  same: 2025-04-18
  same: 2026-11-30
sessions where the repaired exporter (operandsFor) departs from rule B: 0 []
first session: 2024-12-02 cutoff 2024-12-02T05:00:00.000Z rule B dates 2024-11-25,2024-11-26,2024-11-27,2024-11-29 has 4
earliest observation date in the carried pool: 2024-11-25
known observation dates before 2024-12-02: 2024-11-25,2024-11-26,2024-11-27,2024-11-28,2024-11-29
```

Three things to read out of that:

- **517 of the 519 comparable sessions named a different operand window under the two rules.** The first session is
  not comparable (5 operands under the date rule, 4 under the cutoff rule), and only two sessions named the same six
  dates: `2025-04-18` (Good Friday — H.15 has no value dated that day, so the date rule could not read it either) and
  `2026-11-30` (the carried pool ends at 2026-11-27, so it holds no observation dated the session date at all).
- **The shift is one observation in 511 of the 517**, and never more than three. The six exceptions are all around US
  market closures where H.15 has no value dated the session date — `2024-12-24`, `2024-12-25`, `2025-01-09` (the
  Carter day of mourning), `2025-12-24`, `2025-12-25`, `2025-12-26` — so the date rule had to reach back past the
  missing dates and the cutoff rule skipped them from the other side.
- **The stored levels were never wrong.** `selectObservation` already held the level to the cutoff, so 0 of 521 packages
  carry a level dated on or after its own session — the defect was entirely in what the transform read around that
  level, and the packages do not need re-collecting for it.

## 3a. What version 5 yields once repaired

The engine-input export, run read-only over storage with no `--out` (so it wrote nothing):

```
read widened to the sealed scope 2024-12-01..2026-11-30 (521 sessions declared by the seal)
dataset data-gatherer v5 for input front -> (not written)
packages read: 521; hashes reproduced: 521
identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658 (SEALED_IDENTITY_REPRODUCED, sealed yes as datasets/front.v5.seal.json)
records carrying a value: 519
  2024-12-02 us_2y_yield-9c1b54e9a253a39c sha256 9c1b54e9a253... value absent (4 observation(s) behind the
    reading, 6 required by the declared "5 completed observation intervals, bp" transform, so no change is computed)
  2024-12-03 us_2y_yield-29027444b731bc6a sha256 29027444b731... value absent (5 observation(s) behind the
    reading, 6 required by the declared "5 completed observation intervals, bp" transform, so no change is computed)
```

So the honest figure for version 5 under one consistent rule is **519 of 521**, not the 520 the warm-up record
reported, and the seal still reproduces because this repair changes no stored byte: it changes what the *export* reads
from bytes already stored. The two absences are named per session, with the number of operands each is short of.

## 4. The repair

One rule, in one place, used by both halves.

`scripts/export_engine_input_dataset.js`:

- `operandsFor(observations, sessionDate)` parses `sessionInputCutoffAtUtc(sessionDate)` from the shared contract
  (`lib/data_gatherer_first_slice/session_package.js`, destructured at the top of the module) and keeps a row only when
  `Date.parse(row.release_at_utc) <= cutoffMs`. Availability stays **inclusive** at the instant, matching
  `selectObservation`.
- A row with no parseable release instant is never an operand. It is not assumed to be available.
- The `${row.date}T00:00:00.000Z` fallback is gone from `observed_at_utc` and `published_at_utc`; an operand without a
  real publication instant cannot be described as published.
- The date rule is **replaced**, not kept beside the cutoff rule: two rules for one input is how the halves drifted
  apart in the first place.

The coverage comment in `scripts/run_data_gatherer_dgs2_first_slice.js` now states the cutoff rule instead of the date
rule. The n8n workflow bundle is unaffected — the exporter is not part of it, and `npm run check:data-gatherer-dgs2`
still reports `ok: true` with bundle sha256 `69850b974a877a54c3c70de1dbfb437d9b621c4e593b60cdc090c4fa5a441b51`.

`tests/data_gatherer_export_operands.test.js` pins the behaviour with six tests, added to
`npm run test:data-gatherer-dgs2`:

1. an observation dated the session date but released after the cutoff is not an operand, and the transform refuses with
   `4 observation(s) behind the reading, 6 required` rather than silently computing;
2. an observation released exactly at the cutoff is an operand, one released 1 ms later is not;
3. the six operands are the six newest *available* observations, none of them dated after the session date;
4. a row with no parseable release instant is dropped, and a session date that is not an ISO date throws `/not an ISO date/`;
5. `buildSessionPackage` and `recordFor` hold the stored level and the transform operands to the same instant, and the
   stored digest still reproduces;
6. with a full pool, the newest operand **is** the observation the package stored as the session's level — the two halves
   agree on what was available, rather than being checked separately.

## 5. What is still missing, and why it was not collected here

Two sessions now come up short, and it is the same two observations for both:

| Session | Operands available by its 05:00 cutoff | Missing to reach six |
| --- | --- | --- |
| 2024-12-02 | 2024-11-25, 11-26, 11-27, 11-29 | 2024-11-22, 2024-11-21 |
| 2024-12-03 | 2024-11-25, 11-26, 11-27, 11-29, 12-02 | 2024-11-22 |

`2024-11-28` was Thanksgiving and has no H.15 value, so it can never be an operand — the window has to reach back past
it. The read floor the warm-up repair used is `2024-11-25` (`DGS2_WARM_UP_REPAIR_V5_20261206.md` §3), so
`2024-11-22` and `2024-11-21` were never read, and they are not in any stored package: the earliest observation date
carried anywhere in the 521 packages is `2024-11-25`.

Closing this needs a **read floor of 2024-11-21** — eleven calendar days before the first session, not seven — and a
further collection written as a **new version 6**. Neither is done here, deliberately:

- The read is bounded by the recorded instruction. `D1-WARMUP` says, in the inventory's own row, "the read floor is
  2024-11-25 and no earlier date is read"; the authorisation file's `network_collection_authorised.basis` says "one
  ALFRED request over 2024-11-25..2026-11-30". Reaching 2024-11-21 is outside both. A repair to code cannot widen a
  bound a person set, and this repository has already had to record once that a working-session direction was relayed
  rather than committed.
- So the floor extension is written here as a **request**, with its exact bounds, for the owner to grant or refuse. If
  granted, the collection is one re-read of `2024-11-21..2026-11-30` under the same vintage bound, stored as version 6,
  with versions 1 to 5 and every seal left readable and unchanged. The resulting export should then report 521 of 521.

Two sessions of 521 sessions — 2 days of a 24-month window — is small. It is still reported rather than assumed
away, because a session that silently carries no change is indistinguishable from a session with no change, and this
component feeds a rule that reads a change.

## 6. What this record does not establish

- **No new source data.** Nothing was fetched from FRED or ALFRED; the only network call is the read-only GET of the
  stored packages.
- **No write.** No dataset version was created, no seal touched, no row rewritten. The export ran without `--out`.
- **No re-collection need for the 517 shifted sessions.** Their packages are correct as stored; the shift was in the
  consumer.
- **No readiness, no source approval, no accuracy claim.** Version 5 is still one component of one series; the H.15
  redistribution right is still `UNRESOLVED_PER_SOURCE`; `is_complete_dataset` stays false; the four requirement rows
  that read DGS2 stay unresolved.
- **No statement about a live session.** Every figure here is a statement about stored vintages replayed against the
  05:00 London cutoff, not about what would be knowable on a future morning.

## 7. Reproducing

```
npm run audit:gatherer-operand-cutoff                # rule A vs rule B over the 521 stored packages; writes nothing
npm run export:engine-input-dataset                  # read-only export over v5; no --out, so nothing is written
npm run test:data-gatherer-dgs2                      # 125 tests, including the 6 new operand tests
npm run check:data-gatherer-dgs2                     # n8n bundle unchanged, sha256 69850b97...
```

Validation as run for this repair, off storage on the machine that made the change:

```
test:data-gatherer-dgs2            # tests 125, pass 125, fail 0
data-gatherer:check                # PASS on v0.1.0, v0.1.1, v0.1.2
check:data-gatherer-dgs2           # ok true, bundle_sha256 69850b974a877a54c3c70de1dbfb437d9b621c4e593b60cdc090c4fa5a441b51
check:usd-25f-inventory            # reproduces its committed digest
export:engine-input-dataset        # 521 packages read, 521 hashes reproduced,
                                   # identity a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658
                                   # SEALED_IDENTITY_REPRODUCED, 519 records carry a value
audit:gatherer-operand-cutoff      # sessions where operandsFor departs from rule B: 0 []
                                   # 511 of 517 differing sessions swap exactly one observation at each end
```

The bundle hash is the one already recorded for the published n8n target: this repair touched the exporter, not the
workflow. The identity is the seal `front.v5` was written with, so the export proves the dataset and the seal, not this
repair's correctness; the correctness argument is §3's measurement and the tests. Committed on
`agent/historical-data-gatherer` and pushed to `origin` on that branch: the remote branch already existed at `dcefef1e`
(the version-4 seal), so the version-5 commit `adeab86d`, the repair commits and the coordinator-handoff correction went
up with it, taking the remote head to this change.

## 8. Open items

1. **Owner decision on the read floor — GRANTED, and carried out.** The owner authorised a read floor of `2024-11-21`
   and dataset version 6 on 2026-12-06. The collection is recorded in
   [`DGS2_WARM_UP_COLLECTION_V6_20261206.md`](DGS2_WARM_UP_COLLECTION_V6_20261206.md): 521 of 521 sessions carry a
   computed change, the added observations were verified against each affected session's cutoff before use, and
   versions 1 to 5 still reproduce. The request and its bounds are preserved in the coordinator handoff,
   `inventory/usd-25f-handoff-20261206.json`, whose `current_state` block now carries the machine-readable current
   version, coverage, calculation identity and remaining gaps.
2. **The figures corrected elsewhere.** `DGS2_WARM_UP_REPAIR_V5_20261206.md` §4 is a measurement record, so its
   original text is left standing and a dated correction is added above the export output it qualifies. The Astra
   assignment (`13_ASTRA_SOURCE_RESEARCH_ASSIGNMENT_20261206.md`) is a current-state handoff, so its sentence is
   corrected in place and points here. Both said 520 of 521; both now read 519 of 521.
3. **The dual-rule risk now has a guard.** `operandsFor` no longer contains a date rule, and test 6 asserts that the
   newest operand is the observation the package stored as the level. What is still unasserted at scale is the whole
   stored set: the audit's `operandsFor departs from rule B: 0 []` line is that check today, and it needs storage to
   run, so it stays a reproduction command rather than a test.
4. **A session-dated observation inside the pool is expected, not a defect.** Each package carries observations up to
   and including the session date; the exporter now declines to use the newest of them. Reading the pool as evidence of
   "what was published later" is fine; using it as an operand was the defect.

