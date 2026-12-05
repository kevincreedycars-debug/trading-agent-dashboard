# The v3 package identities, reconciled against storage: one artefact is current, the other is not

2026-12-05 · read-only reconciliation · research only · nothing recollected, nothing overwritten, no v3 write

## What was done

One read of `supabase:data_gatherer_current_session_packages` at **2026-12-05T16:35:06.986Z**, filtered to the
assignment `usd-l1-london-pit-conditional` v0.1.2, component `us_2y_yield`, sessions 2026-11-23..2026-11-30.
Six rows came back. The columns read were `session_date, package_id, content_sha256, package_version,
created_at` — identities only, no observation values. Nothing in storage was written, re-run or re-derived.

## The exact identities, three records, one window

| Session | Storage (read 2026-12-05) = `front.v3.json` (controller) | Execution manifest + published status |
| --- | --- | --- |
| 2026-11-23 | `us_2y_yield-96a35cb2374be8e5` · `96a35cb2374be8e5d0bfa6e4e03a6a12b627df551d1cd9a32d6d6b6f27369b46` | `us_2y_yield-831060aee41e3e39` · `831060aee41e3e391e93ec3693a5357776225343a151701480f46277b4d9fded` |
| 2026-11-24 | `us_2y_yield-08193fabd0689cee` · `08193fabd0689ceec9a1e98c000300ac8a18d83eebcc66c7a283cf9da8ee6e59` | `us_2y_yield-9211aee8aa23be28` · `9211aee8aa23be28eeabdaed0cac257f0cfbfb2d52e0bdd0bc5d0999d8cde4be` |
| 2026-11-25 | `us_2y_yield-09036924bda8af80` · `09036924bda8af808c655bf1ecfe5feebfc5fa6cc8f5026b4472bee2b1bb1bd3` | `us_2y_yield-ad41aee97eab442f` · `ad41aee97eab442fe9582f9cb4d009e3884185b6a3ac17dfb4b316db655df8ed` |
| 2026-11-26 | `us_2y_yield-d85fba9d25c80cd4` · `d85fba9d25c80cd4f34270827bd8fb49607ba548cb42057547112cce00cc254c` | `us_2y_yield-c9d439c218b3a276` · `c9d439c218b3a2768022bd6c8563f3be167a30298f8bf6ce49b3ec5aa86a7259` |
| 2026-11-27 | `us_2y_yield-5145c62c6420a326` · `5145c62c6420a3264a14a81dd33d7ff4619b4b6426b9506b61697213afdcad64` | `us_2y_yield-f89d7b649e00b533` · `f89d7b649e00b533fd00f885bcd95e2491fe4c1860863e2262c7394ca4bae3ed` |
| 2026-11-30 | `us_2y_yield-61a250843de81907` · `61a250843de81907fe0482eb7e4a7c17ef6685074f0fe9e2fe5e94d644e57104` | `us_2y_yield-d44ae9ff07d7bfa3` · `d44ae9ff07d7bfa3f96c1c67f4e180c9ad46875172993fd7cb7f0cb043f29b2c` |

- Storage and the controller record agree on **6 of 6** identities. All six storage rows carry
  `package_version 3` and one `created_at`, `2026-12-03T06:52:28.693128+00:00`: one write batch.
- The execution manifest (`gatherer-assignment-v1.json#runtime_evidence.manifest.packages.rows`) and the published
  status (`gatherer-status-v2.json#coverage.series[DGS2].package_ids`) agree with **each other** and with storage on
  **0 of 6**.
- The two sets do not intersect at all. Version 3 therefore names two disjoint package sets in this checkout.

## Verdict: which of the three explanations holds

| Candidate | Verdict |
| --- | --- |
| This checkout is stale | **No.** Its controller artefact (`front.v3.json`) matches storage exactly, including every digest |
| The exports disagree | **Yes**, and the disagreement is between the controller and the run record, not between the controller and storage |
| The earlier sealed-identity fix is complete | **No.** It is not on this branch and it seals the wrong set |

The seal fix is commits `317b3e70` and `a2fac051` (*"Seal dataset version 3 to one manifest …"*). Neither is an
ancestor of this branch's HEAD or of `origin/main`: `git branch -a --contains a2fac051` returns only
`agent/gatherer-input-path-v3`. This checkout has no `lib/layer1_backtesting/gatherer_seal.js`, no
`data/usd-layer1-backtester/gatherer/front.v3.seal.json` and no `gatherer-dataset-identity-finding-v1.json`, which
are the files that fix introduced. So the fix is **off-branch and pointed at the run record**: it made the published
status name the run's own package rows (`831060ae…`), and storage has never held those identities.

What that means for the reader: the engine-facing file is right and the status is wrong, not the reverse.

## `records_with_a_value: 0` — what it counts, and what it does not

It counts **derived transform outputs**, not stored data and not redaction. On the same six records:

- `records[*].stored_level.value` is a number on **6 of 6** (2026-11-23 stores `4.63` from the 2026-11-20 H.15
  release), and `package.value_present` is `true` on 6 of 6.
- `records[*].value` — the engine's declared `"5 completed observation intervals, bp"` transform — is `null` on
  6 of 6, because each session holds 2–5 observations where the transform needs 6, and `value_absent_reason` says
  so per record.

So the zero is **an uncomputable derived change over a short window**, not missing engine data and not a value
withheld from publication. `tests/package_identity_reconciliation.test.js` pins the distinction: levels present,
derived value null, reason present on every record.

## Declared publication timing versus verified availability

The 4,154 declared-clock values are **not** verified, and nothing here counts them as such:

- The retrieval artefact separates `publication_clocks.verified: 2,070` from `declared_only: 4,154`, and each key
  carries `publication_clock_verified` and `publication_clock_declared` as different counters.
- Those counts belong to the **nine declared H1 inputs** (`models.challenger`: 6,224 values over nine keys), not to
  the 23-input book. Verified clocks exist there on three sources only — `broad_dollar_d5_pct` 690,
  `eurusd_d5_pct` 690, `usdjpy_d5_pct` 690.
- The 23-input review table carries the category **per input**
  (`data/usd-layer1-inputs/units-and-operands-v2-review.json`): 4 verified, 13 declared-only, 6 not measured in the
  retrieval artefact at all. No row calls a declared-only input verified, and the six unmeasured ones are named as
  unmeasured rather than quietly folded into "declared".
- The gatherer row is a third category again: `clock_verified: false` on all six packages, with
  `clock_basis: ALFRED_FIRST_VINTAGE_BOUNDARY` — a no-look-ahead *bound*, not a verified intraday instant.

## What was not done

No recollection, no re-derivation, no write to `data_gatherer_current_session_packages`, no edit to the published
status to make it agree with storage, and no "correction" of the run record. A stale record is reconciled by name.

## Next action

Re-publish the gatherer status from a read of storage, so one dataset version names the six packages storage holds;
then merge the seal fix forward with its manifest pointer aimed at the storage set instead of the run record. Both
are publication tasks; neither changes the model.
