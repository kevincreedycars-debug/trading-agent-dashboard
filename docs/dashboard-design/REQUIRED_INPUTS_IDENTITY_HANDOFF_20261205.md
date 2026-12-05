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

## Verified

- `node --test backtester/tests/required_inputs_identity.test.js` - 10/10.
- `node --test backtester/tests/backtest_engine_v2.browser.test.js backtester/tests/backtest_engine_v2.build_tree.browser.test.js`
  - 18/18 (13 + 5 widths).
- `node --test tests/gatherer_input_path.test.js tests/data_gatherer_dgs2_slice.test.js` - 40/40.
- `node --test tests/required_inputs_handoff_contract.test.js` - 5/5.
- Live read-back of the deployed page: identity `match`, 25 rows, 0 ready, no page error, the three
  `?v=20261205-required-inputs-identity` assets served.

## Open, for the next session

- The register still lists 62 requirements, 5 of them cross-cutting and open; the shared line and the rows are
  the register's own count, not a remembered one.
- `data/usd-layer1-inputs/contract-v1.json` is a shared research contract naming both the intended book and
  H1. The page reads only `contract.factors` (the 25 adjudicated chains) for row series, and no longer lets the
  H1 slot identify a series. If the contract is ever split per model, `receivedIdentity` is the one place to
  widen.
