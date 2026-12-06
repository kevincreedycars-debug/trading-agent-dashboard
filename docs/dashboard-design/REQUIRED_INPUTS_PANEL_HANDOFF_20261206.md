# The panel handoff: two pages, two models, and what the link may claim

2026-12-06 · handoff note · research only · nothing here collects, scores or republishes

## What was wrong, read from the pages

The diagram's required-inputs card offered **Open the Historical data panel** with an address that named the asset,
the backtest, the dataset and the period. It named no model, and the panel filled that gap with its own payload's
model. Traced on 2026-12-06 from `backtest-engine-v2.html` with `usd-25-factor-research` selected:

```
link        backtesting.html?asset=USD&backtest=usd-25-factor-research&dataset=dgs2-session-package-v1&period=…
panel model usd_l1_25f_h1   · tagged "this page's default"
panel rows  25 × .ds-check  ("VIX level and risk regime", …)
mismatch    0
way back    backtest-engine-v2.html?asset=USD&dataset=…&period=…   (the backtest was dropped)
```

So the destination was answering the challenger's link with **H1's checklist**: same period, same session count, a
different model and a different row vocabulary. Omitting the model from the link did not make the two pages agree; it
made the panel substitute its own model for the one in the link.

## Which registration supplies what

| Field | Authoritative source | Value for this selection |
| --- | --- | --- |
| Asset | `backtester/assets/backtest-engine-v2.manifest.json#build.assets[0]` | `USD` |
| Backtest | `…backtests[0].id` | `usd-25-factor-research` |
| Model and version | `…requirements.binding.model`, corroborated by `gatherer-status-v2.json#identity.executable_model` | `usd-layer1-challenger-v1` |
| Requirements and version | `…requirements` (v0.1.2, 25 chains, 62 requirements) drawn from `component-requirements.register.json` | 25 rows, `live.f1-vix-level` … `macro.release-surprise-at-first-print` |
| Dataset and version | `…requirements.binding.dataset` | `dgs2-session-package-v1` v3 |
| Period | `gatherer-status-v2.json#period` | 2024-12-01 .. 2026-11-30, 521 sessions |
| Checklist and progress on the diagram | the register above, evaluated by `required-inputs-checklist.js` | 25 rows, three columns, count from the register |
| Checklist and progress on the panel | `data/usd-layer1-backtester/backtesting-screen-v1.json#data_sources` | **H1's**: `usd_l1_25f_h1` (provisional, subject `UNRESOLVED`), 25 rows from `contract-v1.json#factors`, readings from the 17-series inventory, no dataset identity published |

The diagram and the panel read different artefacts because they answer for different models. There is no second
registry here: the panel is not a copy of the card, and the card is not a copy of the panel.

## The rule now encoded, in both directions

- `backtester/assets/backtest-engine-v2.js#HANDOFF_KEYS` hands over all five values the panel compares - `asset`,
  `backtest`, `model`, `dataset`, `period` - from the card's foot and from the Historical data inspector alike. The
  model travels on purpose: naming `usd-layer1-challenger-v1` is what stops the panel answering with its own model.
- `backtesting.html#readArrival` compares five keys. A named `backtest` is refused outright, because this page
  registers no backtest and cannot confirm one; a `model` it does not publish is a mismatch. Either way
  `renderSelectionMismatch` withholds the checklist, the five answers and the diagnostics, and states the identity gap
  with both names and both sides of the table. Absent keys stay defaults (or stated absences) and never withhold.
- A link arriving at the diagram is still judged, never adopted (`arrivalProblem`), so a link written in the panel's
  vocabulary is stated beside the challenger rather than taken up as the selection.


## What the reader sees today

The card keeps its three columns - **What is missing · Next action · Who handles it** - with the technical detail
behind the card's own disclosure; the panel link's label no longer promises "required data and progress", because that
panel has none for this backtest. Following it lands on: *"This is an identity gap between two pages, not a missing
dataset. This page publishes no checklist for backtest usd-25-factor-research and model usd-layer1-challenger-v1: the
rows it does hold are usd_l1_25f_h1's, so they are withheld rather than relabelled as another model's requirements and
progress."* The way back carries all five values, and the diagram returns to the same backtest with its selection
intact, stating no problem.

## Still open, and whose it is

- **Designer workstream** (owns `backtesting.html`'s Historical data view): the panel can refuse this selection but
  cannot render it. A panel that answers for `usd-layer1-challenger-v1` has to read the same requirement set the card
  does - the register, the gatherer status and the declared inputs - and draw it as that model's. Until it exists,
  the identity statement above is the correct answer and the panel must not be widened to print H1's rows.
- **Gatherer workstream**: unchanged by this note. `V4_RECONCILIATION_REQUEST_20261206.md` is written and has no reply
  in `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/qa/` as at 2026-12-06; the only other file
  there is `WORKFLOW_STALENESS_FINDING_20261206.md`. Version 4 (521 packages, 517 derived values, observed 2026-12-06)
  stays collected and refused at identity, counted nowhere; version 3 stays the last validated engine input, six
  packages of 521 sessions.
- **This note's own status**: written for the designer thread, not yet handed over or acknowledged.

## Verified, 2026-12-06

- `node --test backtester/tests/backtest_engine_v2.browser.test.js` - 16/16, including the rewritten handoff test and
  a new round-trip test that follows the link out, comes back, and finds the same 25 requirement ids.
- `node --test tests/historical_data_checklist.browser.test.js` - 1/1 (16 assertions), including the challenger link
  being refused with both models named.
- `node --test backtester/tests/required_inputs_identity.test.js tests/gatherer_input_path.test.js
  tests/data_gatherer_dgs2_slice.test.js tests/required_inputs_handoff_contract.test.js` - 55/55.
- `node --test backtester/tests/backtest_engine_v2.build_tree.browser.test.js tests/input_path.browser.test.js` - 7/7.
- `node --test tests/backtesting_screen.test.js tests/backtesting_h1.browser.test.js
  tests/backtesting_integrity.browser.test.js` - 25/25.
- `node --test backtester/tests/site_nav_consistency.browser.test.js` - 7/7.
