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

## 5. Carrying a second currency

The demonstration is USD-shaped in its defaults, not in its engine. A second currency adds an adapter and a dataset and
delegates; `docs/dashboard-design/ENGINE_DEMO_SECOND_CURRENCY_20261208.md` is the worked example (CHF, eight sessions),
and this is the whole checklist:

| Piece | What it has to be |
| --- | --- |
| the model | a pure `evaluate({ values })` returning direction, conviction and the inputs it read - no I/O, no clock, no store. Register it beside its own runner, **not** in `model_registry.js`, so no published selection can name it |
| the dataset | declares its own `asset`, its own `session_contract`, its own `market_matrix` and its own `labels`; omitting the matrix is a refusal rather than a silent fall back to `EURUSD`/`XAUUSD`/`NAS100`/`BTCUSD`, and omitting the session contract is a refusal rather than a silent fall back to 05:00 London |
| `session_contract` | the decision time, zone, endpoint, weekday rule and daylight-saving statement the dataset is cut off under. Every session's `cutoff_at_utc` must be the instant that declaration resolves to - the resolver throws on a malformed time, an unknown zone or a missing transition year, and the run is refused rather than defaulted |
| `market_matrix.call_asset` and `primary_market` | state whose call it is and which market is the call lane (excluded from scoring) |
| `markets[].usd_bullish_predicts` | `UP` or `DOWN`, read verbatim, never defaulted - an undeclared sign refuses the run instead of recording every morning as a miss |
| `markets[].quote_direction`, `outcome_units` | what the price is quoted in and what the outcome is measured in. A direction that contradicts the declared sign, a missing direction or a missing unit refuses the run |
| the selection | one whose name is not USD-specific: `four_markets` (the other three name USD markets in their titles) |
| the runner | a thin script that calls `run_usd_l1_engine_demo.js`'s exported `runCli` with its own `adapter`, `dataset` and `tests`; `backtester/scripts/run_chf_l1_engine_demo.js` is 75 lines because the identity digest, both gates, market scoring, the Wilson interval, refusals, save and reopen are the shared path |

`--dataset` and `--tests` are the two flags that make the shared runner reusable; every other flag (`--repeat`,
`--save`, `--reopen`, `--abort-after`, `--validation`, `--backtest`, `--help`) behaves identically for any currency.
`--dataset` is also how the daylight-saving fixture is run: it is the same backtest and the same model over sessions
that straddle both 2026 EU changes, so the resolver moves the UTC instant and holds the declared wall clock.

```
node backtester/scripts/run_chf_l1_engine_demo.js --save backtester/fixtures/engine-demo/run-record-chf-v1.json
node backtester/scripts/run_chf_l1_engine_demo.js --dataset backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json
node --test backtester/tests/chf_l1_engine_demo.test.js backtester/tests/chf_l1_portability.test.js # 8/8 + 5/5
node --test backtester/tests/usd_l1_engine_demo.test.js backtester/tests/usd_l1_backtest_controller.test.js `
  backtester/tests/scoring_entry_gate.test.js backtester/tests/usd_l1_market_matrix.test.js `
  backtester/tests/usd_session_engine_interface.test.js                                             # 64/64, unchanged
```

The receipted gate is per-dataset, which is worth seeing once: the USD fixture has no receipt instants, so its receipted
run blocks all eight mornings, while the CHF fixture carries full instants on one of its eight and that morning is
scored on its own.

`chf_l1_portability.test.js` is the checklist's proof rather than its promise: it drives a declared decision time two
hours and one zone away from the committed one, both daylight-saving boundaries, the declared units and quote
directions, six missing or incompatible session declarations, and the save/reopen round trip over the DST dataset -
all through `runBacktest` and `saveRunRecord`/`openRunRecord`, which is why a live-trading boundary test is not a
substitute for it.
