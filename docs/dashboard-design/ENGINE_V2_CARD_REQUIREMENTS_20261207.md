# 17 - One requirements area, one press per question, on the Backtest Engine v2 page

Written 2026-12-07 on branch `design/engine-v2-simple-drilldown-20261207`, cut from `origin/main` at `da7687ab`.
Scope: the interface correction only. No data artefact, register decision, gatherer workflow, model rule or engine
safeguard was changed.

## 1. What a reader does now

1. Press any card on the drawing. That card's requirements appear **directly above the diagram**, in one area that
   was hidden until the press.
2. Press a requirement. It opens three lines: **what is missing**, **the next action**, **who handles it**.
3. Press another card and the area is replaced, not stacked. Close it with the heading's `x`, with Escape, or by
   pressing the same card again. Changing the asset or the backtest clears it, and a read that arrives after the
   selection changed is dropped rather than drawn.

The drawing, the shared bar and rail, and the page's own visual language are unchanged.

## 2. What each card shows

| Card | What the area holds |
| --- | --- |
| Required inputs | the 25 factor rows only: Factor name \| Source \| Engine input \| Responsible agent |
| Every other card | that step's own registered requirements, one item per requirement |

For the factor rows: **Source** is one of `Identified`, `In progress`, `Not identified`; **Engine input** is `Ready`
or `Not ready`; a factor no artefact reports reads `Not yet reported`. The three source words are declared in
`backtest-engine-v2.manifest.json#…requirements.source_words`, and `In progress` is read from the gatherer's own
progress record (`data/usd-layer1-inputs/usd-25f-collection-feed-v1.json`, matched by factor code). The words mean
what the page's existing evidence means, and nothing more: an identified source is not a collected value, a permitted
source, a verified value or an engine-ready input.

## 3. What was removed from the open card

- the three build summary cards (engine software / complete dataset / completed backtest) - moved into the drawer;
- the duplicate component-requirements table under the factor list - the factor list is that card's view;
- the source-route table, the storage/export/engine stage block, the dataset history lines, the coverage layers and
  the loader finding - one closed *Technical details* disclosure at the foot of the card;
- repeated counts and the long register intro - one short state line per card, and the intro shortened.

Nothing was deleted from the record: every sentence is one press away, and the drawer still carries the step's
dependencies, readiness, metrics, tests, claims, links and source stamps.

## 4. Time

The page says **trading days**, and defines the day once, under the selectors: *Each trading day runs from 05:00
London to 05:00 the following day.* Stored field names (`sessions`, `packaged_sessions`, …) and the 521 denominator
are untouched.

## 5. Checks run for this pass

- `node --test` over `backtester/tests/*.test.js`: 263 tests, 257 pass; the one failure is the pre-existing
  `evaluation_pipeline` SQL case, which fails identically on the unmodified checkout.
- The five suites this pass rewrites: `backtest_engine_v2.browser.test.js` 17/17,
  `component_requirements.browser.test.js` 6/6, `backtest_engine_v2.build_tree.browser.test.js` 5/5,
  `component_requirements.test.js` 15/15, `required_inputs_identity.test.js` 6/6,
  `required_inputs_dataset_reconciliation.test.js` 7/7.
- `component_requirements.browser.test.js` records every request an opened card causes and fails on any method but
  GET or any URL outside this page's origin, so "opening a card starts nothing" is a test, not a promise.

## 6. What this pass does not change

Gatherer source decisions, the progress feed, the requirements register's decisions, the scoring gate, the dataset
acceptance step, the model's rules, and the unresolved blockers `X-06`, `X-07`, `X-11`, `TGT-03`. Loading one
component still does not make the model ready, and no score is computed by any of this.
