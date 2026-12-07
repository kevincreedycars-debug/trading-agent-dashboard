# 18 - One end-to-end engine demonstration, on a labelled synthetic dataset

Written 2026-12-07 on branch `demo/engine-end-to-end-20261207`, cut from `origin/main` at `b02569fb`.
Scope: the engine's own seam only. No gatherer feed, workflow, source decision or dataset was touched, no USD model
rule was invented or approved, no dashboard page, card or status system was added, and nothing here is published as
evidence about the USD model.

## 1. What this proves

One run of the existing backtest architecture, from the selection a reader makes through to a result saved on disk
and reopened later:

| Requirement | Where it is shown |
| --- | --- |
| the run keeps its asset, backtest, model and version, requirement set and version, dataset identity and period | `identity` in the run record; `usd_l1_engine_demo.test.js` test 2 |
| the existing controller loads the test dataset and executes the registered test model | the per-trading-day commands are `controller.runBacktest`; test 3 asserts the run's report is the controller's report field for field |
| progress and the final state are recorded accurately, and cancellation is honest | `progress.events`, `state`, `progress.cancelled`; tests 4 and 5 |
| trading-day boundaries, warm-up and missing inputs follow the declared contract | the weekend gate, the warm-up abstention, the missing-input abstention and the dead band; test 6 |
| results are saved with their identity and reopen with a per-day explanation | `saveRunRecord`, `openRunRecord`, `explanationFor`; test 7 |
| the same inputs and configuration produce the same substantive results | two runs share one `run_id` and identical decisions; test 8 |
| changing the dashboard selection cannot retarget an active run or relabel its result | the run holds its adapter and dataset; reopening under another backtest is refused; test 9 |
| a wrong model or incompatible dataset is refused before execution | five refusals, none of which emit a progress event; test 10 |

## 2. What already worked, and what had to be connected

Worked already, untouched here: the controller's validation gate, its structural and receipted labels, its
test-module accounting, its contrived-sign market scoring and its summary arithmetic; the registry's adapter shape;
the run artefact's session format; the demo's outcome series.

Connected here, and only here:

1. **A separately registered test model** (`backtester/lib/usd_layer1_backtester/demo_model.js`). It is registered
   beside the runner, not in `model_registry.js`, so no published selection can name it and no evidence artefact
   that iterates the registry can pick it up. It reuses the controller's adapter shape unchanged.
2. **A labelled synthetic dataset** (`backtester/fixtures/engine-demo/synthetic-dataset-v1.json`). Cutoffs are
   resolved through the committed session contract rather than typed, so the fixture cannot disagree with the
   interface it is validated against.
3. **The run seam** (`backtester/lib/usd_layer1_backtester/run_store.js`): the identity bound before execution, the
   progress log, the honest cancelled state, the atomic save and the reopen with its per-day explanation.
   It calls the controller once per trading day; it decides nothing itself.
4. **A runner** (`backtester/scripts/run_usd_l1_engine_demo.js`): `--repeat`, `--save`, `--reopen`, `--abort-after`
   and `--backtest`, one JSON document on stdout.
5. **The committed demonstration record** (`backtester/fixtures/engine-demo/run-record-v1.json`): eight trading days,
   five calls, three abstentions, one summary. It carries no timestamp and no elapsed time, so the same declaration
   produces the same record, and a test fails if the engine no longer reproduces it.

## 3. What the demonstration refuses to be

- The record's `labels.synthetic` is true and `labels.excluded_from` names `production_readiness`,
  `collection_coverage` and `historical_performance`. The run's own scoring declaration is
  `{ claim: "proxy", published: false }`; the store has no argument that turns publication on.
- The record belongs to `usd-l1-engine-demo-synthetic`. Asking for it under `usd-25-factor-research` is refused,
  and a test asserts the record never mentions that backtest.
- The 88.89% pooled figure is a count of the synthetic fixture's own calls against synthetic outcomes. It is an
  illustration of the plumbing. It is not the USD model's accuracy, not the candidate's, and not a historical
  performance claim.

## 4. What still needs real data or an approved rule

- The 25-factor USD model still has no executable rule set; nothing here supplies one, and the demo deliberately
  uses two declared inputs rather than pretending to the register.
- Collection coverage, receipt clocks and source availability remain the gatherer's problem. The demo proves the
  engine treats an unclocked morning honestly (the receipted run blocks all eight); it does not supply a receipt.
- The 5R and 3R trade-path modules stay blocked on a 5-minute tape and a pre-setup level ladder, exactly as the
  committed panel records. The demo does not fabricate either.
