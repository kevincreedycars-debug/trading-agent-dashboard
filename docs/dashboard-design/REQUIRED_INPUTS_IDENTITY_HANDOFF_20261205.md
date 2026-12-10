# Required inputs: the identity binding, and what it refuses

2026-12-05 Â· handoff note Â· research only Â· nothing here collects, scores or republishes

## What shipped

PR #54 (merged `844f93ad`) put the 25-row checklist into `backtest-engine-v2.html` and bound it to one
backtest. PR #55 (merged `f3c7a21f`) kept the handoff contract's own check true after the drawer replaced the
nine-row table. Both are live on GitHub Pages:
`https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtest-engine-v2.html`, and on the Netlify
project whose deploy previews serve the same page.

## The selection, stated once

`backtester/assets/backtest-engine-v2.manifest.json#build.assets[0].backtests[0].requirements.binding`:

```
asset        USD
backtest     usd-25-factor-research
candidate    USD-L1-LONDON-PIT-CONDITIONAL 0.1.0
model        usd-layer1-challenger-v1 (frozen 2026-11-10)
assignment   usd-l1-london-pit-conditional v0.1.2
register     v0.1.2, 25 chains, 62 requirements
dataset      dgs2-session-package-v1 v3
period       2024-12-01 .. 2026-11-30, 521 sessions
```

`backtester/assets/required-inputs-model.js#identityCheck` compares that with
`gatherer-status-v2.json#identity`, the register's own `assignment_id`/`assignment_version` and counts, the
published assignment map's `assignment`, and the period the status publishes. It runs before `buildRows`, so a
disagreement draws `Backtest identity mismatch` with expected beside received and no row, count, shared line
or tick. `#crChecklist[data-identity]` carries `match` or `mismatch`; `#crProgress[data-identity]` carries the
same state.

## What is refused, and where

| Refusal | Where | Test |
| --- | --- | --- |
| Artefacts naming another model | `identityCheck` -> no rows | `required_inputs_identity.test.js`, browser "another model" |
| Manifest declaring no binding | `identityCheck` -> `absent`, no rows | `required_inputs_identity.test.js` |
| A claimed run of the legacy book or H1 | `runVerdict` demotes `engine.consumed` | node "claimed run" + browser "legacy book" |
| A run of this model on another dataset version | `runVerdict` | node "another dataset version" |
| H1's nine inputs used as the only identity | `supportFor` moves the slot to corroboration | node "H1 input slot alone" |
| A remembered backtest the manifest dropped | strict `currentBacktest` -> unregistered view | browser "slow read ... reload" |
| A slow read landing under a newer selection | checklist token + `FLOW.progressRender` | browser "slow read ... reload" |
| A collection request naming another assignment | `sliceDefinition({confirmed})` | `data_gatherer_dgs2_slice.test.js` |
| A definition naming another assignment | `buildSliceArtifacts({confirmed})` | `data_gatherer_dgs2_slice.test.js` |
| An incompatible dataset version | `gathererDataset.resolve` -> input blocked, no fallback | `gatherer_input_path.test.js` |

## What the page says today, read from the live artefacts

0 of 25 ready; 8 identified, not ready; 17 not identified; 5 shared requirements outstanding; evidence
published 2026-12-02, as of 2026-12-03. The status records a development run of `usd_candidate_25f_v1` and
`usd_l1_25f_h1`; that run is quoted in the evidence and refused, so no row is engine-ready and no card is
green.

Read again on 2026-12-09, after the collection feed published the declared-input gaps: 0 of 25 ready;
6 identified, not ready; 19 without an established identity. Two factors declared an input no artefact
resolved - F18's 3M bill leg had DGS3MO and DTB3 on record and the register leaves CH-F18 UNRESOLVED, and
F20's DFII5 named no series - so their rows read as blocked with the gap printed, instead of reading as
identified from the legs they do carry. F5 was not one of the two: its declared series H.10 is DTWEXBGS,
which is captured, so its word is "Identified" and what stays open is the release clock and the ICE DXY
entitlement.

The gap is answered before a candidate, so the Source word itself reads "Not identified" on a row that carries
one, and the sentence under it names the declared input and the requirement it reads. A candidate in hand is not
an identity: F18 has DGS3MO and DTB3 on record and the requirement is still UNRESOLVED, so "In progress" would
claim more than the artefacts support. The candidate is not hidden - the gap block prints the identities on
record, the register's words and the recorded blocking action, and the blocker carries
`data-source-blocker="gap"` so it is not mistaken for a route-stage note.

**Updated later on 2026-12-09.** F20 is no longer a gap. The 2026-12-08 identity artefact records DFII5 as the
Treasury's 5-year real constant maturity (H.15 `RIFLGFCY05_XII_N.B`, TCMII/Y5), `same_series` with zero
disagreements, and the feed now publishes that identity on the row with its readiness blockers kept separate
(CH-F20's disposition is still OPEN and no dataset version packages a 5Y leg). F18 keeps its gap, and its row now
carries the choice it is waiting on - K-3M-CONVENTION with three evidenced options and one recommendation - because
both published bases were captured unconverted on 2026-12-09. The live tally is 7 Identified, 13 In progress and
5 Not identified over 25 rows. The full reconciliation, including every row's missing input and owner, is
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/20_SOURCE_SETUP_RECONCILIATION_20261209.md`.

## Verified

Read back on 2026-12-09 on this checkout; counts are what `node --test` printed, not remembered. The last three
lines were re-run when the feed changed, so all of these are this session's reads.

- `node --test backtester/tests/required_inputs_identity.test.js` - 11/11.
- `node --test backtester/tests/required_inputs_source_state.test.js` - 7/7.
- `node --test backtester/tests/backtest_engine_v2.browser.test.js` - 17/17 (see the flake note below).
- `node --test backtester/tests/required_inputs_dataset_reconciliation.test.js` - 6/6.
- `node --test tests/usd_25f_collection_feed.test.js` - 20/20.
- `node scripts/build_usd_25f_collection_feed.js --check` - exit 0, so the committed feed is the builder's own output.
- Live read-back of the drawing on 2026-12-09 (`tmp/probe_gap_rows.js`): 7 Identified, 13 In progress,
  5 Not identified over 25 rows; F18 reads "Not identified" with the gap sentence (`data-source-blocker="gap"`),
  F20 reads "Identified" with its readiness blocker on the row, F5 (`live.f5-dxy-delta`) reads "Identified".
- `node --test tests/gatherer_input_path.test.js tests/data_gatherer_dgs2_slice.test.js` - 40/40.
- `node --test tests/required_inputs_handoff_contract.test.js` - 5/5.
- Deployed page, read live on 2026-12-09: the feed served there is `707ec297...` (generated 2026-12-06) and the
  checklist asset is `23b9758b...`, both older than this checkout, so **the deployed panel still shows the
  pre-change state**. It has not been published from this session; the comparison is in the reconciliation note.

### Two things this run saw and did not fix

- The browser file failed two of its refusal tests once in five sequential runs on 2026-12-09 ("an artefact
  that names another model is refused", "a recorded run of the legacy book cannot turn a row green"), then
  passed 17/17 four times in a row without a code change. Neither test reads the Source word, the gap block or
  the feed, so the flake is in the refusal path, not in this change; it is recorded here rather than smoothed
  over.
- `node scripts/test-local.js unit` on this checkout ends at 1728 pass / 43 fail. None of the 43 requires a
  file this change touches (`backtester/assets/required-inputs-checklist.js`,
  `required-inputs-model.js`, `scripts/build_usd_25f_collection_feed.js`, the feed itself): they are the
  missing `backtester/tmp/oanda_xau_usd_h1.csv` and `ftmo_dxy_cash_h1.csv` fixtures, the l2l strategy's entry
  confirmation returning "waiting" (and the lane and simulation suites built on it), the stale generated
  `automation/n8n/data-gatherer-dgs2-first-slice.workflow.json` (needs
  `node scripts/build_data_gatherer_dgs2_workflow.js`, which also moves the Code-node bundle hash), the input
  reconciliation artefact, and the package-identity check. An earlier full-suite run today produced the same 43
  failure names, so they are not caused by this change and are not counted as verified here.

## Open, for the next session

- The register still lists 62 requirements, 5 of them cross-cutting and open; the shared line and the rows are
  the register's own count, not a remembered one.
- `data/usd-layer1-inputs/contract-v1.json` is a shared research contract naming both the intended book and
  H1. The page reads only `contract.factors` (the 25 adjudicated chains) for row series, and no longer lets the
  H1 slot identify a series. If the contract is ever split per model, `receivedIdentity` is the one place to
  widen.
