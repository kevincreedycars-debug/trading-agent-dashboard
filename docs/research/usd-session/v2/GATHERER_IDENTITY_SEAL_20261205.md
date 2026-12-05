# Dataset version 3, sealed to the six packages storage holds

Dataset version 3 · research only · `SETTLED_AGAINST_STORAGE` · nothing recollected, nothing overwritten, no storage write

Three records describe the same six packaged sessions and, until now, two of them named different packages. This
seal settles which set is real, keeps the other set in full, and lets the published status cite the same six
identities the engine-facing file carries.

## The four records

| Record | File | Names the storage set | Packages |
| --- | --- | --- | --- |
| storage read | `supabase:data_gatherer_current_session_packages` | yes | 6 |
| controller artefact | `data/usd-layer1-backtester/gatherer/front.v3.json` | yes | 6 |
| execution manifest | `data/usd-layer1-inputs/gatherer-assignment-v1.json#runtime_evidence.manifest.packages.rows` | **no** | 6 |
| published status | `data/usd-layer1-inputs/gatherer-status-v2.json` | yes | 6 |

Storage and the controller artefact agree on **6 of 6** identities,
digests included. Storage and the run record agree on **0 of 6**:
the two sets do not intersect at all.

## The sealed identities

Sealed set digest `24f6fc13835a4fcbb20a9ebf00daff7a6cd60aebdf1365f3e972dbaab00f9fed` over 6 rows, read at 2026-12-03T20:42:24.988Z.

| Session | Package | Content sha256 |
| --- | --- | --- |
| 2026-11-23 | `us_2y_yield-96a35cb2374be8e5` | `96a35cb2374be8e5d0bfa6e4e03a6a12b627df551d1cd9a32d6d6b6f27369b46` |
| 2026-11-24 | `us_2y_yield-08193fabd0689cee` | `08193fabd0689ceec9a1e98c000300ac8a18d83eebcc66c7a283cf9da8ee6e59` |
| 2026-11-25 | `us_2y_yield-09036924bda8af80` | `09036924bda8af808c655bf1ecfe5feebfc5fa6cc8f5026b4472bee2b1bb1bd3` |
| 2026-11-26 | `us_2y_yield-d85fba9d25c80cd4` | `d85fba9d25c80cd4f34270827bd8fb49607ba548cb42057547112cce00cc254c` |
| 2026-11-27 | `us_2y_yield-5145c62c6420a326` | `5145c62c6420a3264a14a81dd33d7ff4619b4b6426b9506b61697213afdcad64` |
| 2026-11-30 | `us_2y_yield-61a250843de81907` | `61a250843de81907fe0482eb7e4a7c17ef6685074f0fe9e2fe5e94d644e57104` |

The run record's 6 identities are kept in the seal under `run_record`
(`abb357c95929042f29dc2a8cb817ee915ebb1465333aa6d425c552b9e487b1af`, `SUPERSEDED_NOT_STORAGE`, overlap 0):
named, not deleted. A record that turns out to be stale is reconciled by name, so a reader can see what was
believed before the storage read.

## What was brought forward, and what was not

The earlier seal fix is commits 317b3e70 and a2fac051 on `agent/gatherer-input-path-v3`,
off this branch, and it was not applied unchanged:

> it seals the run record's identities, which storage has never held, so merging it as-is would have made the wrong set official.

What came forward is the shape of that work, not its subject:
the seal itself, the finding record and the status republishing, all pointed at the storage read.

## What this does not do

- data/usd-layer1-backtester/gatherer/front.v3.json is read for its identities and left byte for byte as committed
- `data/usd-layer1-inputs/gatherer-assignment-v1.json` keeps every identity the run published; none is deleted or rewritten
- no row in `data_gatherer_current_session_packages` is written, and no package is re-derived

## What this does not establish

- that the dataset is complete: six sessions of 521 are packaged and `is_complete_dataset` is false on every package
- that the release clock is verified: `clock_verified` is false on all six and availability rests on the ALFRED first-vintage boundary
- that six package identities are a readiness claim: `records_with_a_value: 0` counts an uncomputable derived transform over 2-5 observations, not missing data

Rebuild and check: `node scripts/build_gatherer_seal.js [--check]`. The seal is read by
`node lib/layer1_backtesting/gatherer_status.js`, which publishes the storage identities and refuses to run
against a seal that no longer reproduces.
