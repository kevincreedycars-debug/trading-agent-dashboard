# Layer 1 engine - acceptance table

Written 2026-12-10 by the coordinator lane, at the end of the pass that closed the declaration seam, executed both
frozen path rules and added the extension seam. It answers one question per row: **what works, where is the evidence,
what is still missing, and who owns the gap**.

It is not a readiness statement. Four gap classes are kept apart on purpose:

- **Missing engine implementation** - code this lane owns and has not written, or has written and not yet wired.
- **Missing approved research/model decision** - a rule, weight, level-arming choice or claim only the research owner
  can approve. This lane does not invent one.
- **Missing real data** - a tape, a series or a licence.
- **Missing deployment or access** - a credential, a redeploy, a live read-back.

An element that is green in *software* and red in *data* stays red, because the page's chip is the worst of its
dimensions: `software`, `deployed`, `data`, `research`. Nothing below promotes a row because a test went green.

## 1. The ten elements of the build tree (`backtest-engine-v2.html`)

These are the ten visual elements of §7 in `BACKTEST_ENGINE_V2_STATUS_CONTRACT.md`, bound in
`backtester/assets/backtest-engine-v2.manifest.json` under
`build.assets[USD].backtests[usd-25-factor-research].elements`. Every state is derived from a committed artefact; no
element state is typed into the page. The states are held by `backtester/tests/backtest_engine_v2.build_tree.test.js`
(5/5) and, in Chromium, by `backtester/tests/backtest_engine_v2.build_tree.browser.test.js` (5/5, run for this pass).

| Element | Working function | End-to-end evidence | Remaining gap | Gap class / owner |
| --- | --- | --- | --- | --- |
| `strategy` | Eight dependencies: `decision-rules-v1.json` (2) and `spec-check-v1.json` (6) - spec id `USD-L1-LONDON-PIT-CONDITIONAL`, version `0.1.0`, model identity, adjudication, `rule_defined` | Build-tree browser test: the element cannot read green while `adjudication` is `CONFIG_BLOCKED` and `rule_defined` is false | The candidate has **no validated rule** - no sign, weight, threshold or lookback is approved (X-06, X-07, X-11, TGT-03). `runBacktest` refuses a `candidate` claim rather than producing a proxy number under that name | Research decision / research owner |
| `required` | Four dependencies: `input-retrieval-v1.json` (2) plus two on `data/usd-layer1-inputs/gatherer-status-v2.json` (deployment, dataset) | Build-tree browser test drives both gatherer dependencies - absent, unreadable, v1, contradictory - and refuses to let one lend its state to the other | Gatherer deployment is unverified and the dataset is incomplete for the required series | Deployment / data lane |
| `history` | Five dependencies: `n8n-execution-evidence-v1.json` (3) + the two gatherer dependencies | Build-tree browser test (element = worst dependency) | Historical availability of every required series is `not_established`, and the evidence step says so itself | Data lane |
| `validate` | Three dependencies: `n8n-execution-evidence-v1.json` (2) + `input-retrieval-v1.json` | Journey test: the structural and `receipted` gates run **before** any adapter call; a refused morning carries no direction, conviction or score; a bare `--validation` is refused rather than defaulted | The published run is structural on 725/725 and receipted on 0, because most macro prints are saved with a date only | Data lane (stamped prints) |
| `blocked` | Two dependencies: `n8n-execution-evidence-v1.json` + `market-readiness-v1.json` | Analysis: `blocks.by_code` is decomposed from saved decisions and reconciled against the run's own `summary.blocked_reasons` | Blocked cells stay blocked for named, owned reasons; no engine gap | Data lane |
| `call` | Three dependencies on `n8n/fresh-call-v1.json`: verdict `recomputed_from_cutoff_inputs`, eight cases, parent 7260 with children 7261/7262 | `tests/usd_l1_n8n_cloud_workflows.test.js` 11/11: the bundle is the deterministic build of the pinned sources, each child is pinned to its model, and a candidate claim is refused in the Cloud runtime instead of answered with a proxy | One execution is one morning; the fresh-call proof does not establish contemporaneous availability | Data / deployment |
| `matrix` | Four dependencies: `usd_layer1_market_matrix.json` + `market-readiness-v1.json` (3) | `tests/backtesting_screen.test.js` 23/23, including "the committed payload reproduces byte for byte from the stored artefacts"; published counts 4 scored / 1 proxy / 8 tick-replay / 11 blocked = 24 cells | Direction scores for XAG/WTI/GBP wait on the distribution decision; the L2L cells wait on the two datasets below | Data / research |
| `prices` | The frozen path engine now **executes**: `lib/layer1_backtesting/l2l_simulation.js` (rule) + `backtester/lib/layer1_engine/trade_path_run.js` (wiring) + `lib/layer1_backtesting/execution_accounting.js` (size, cost, equity) | `layer1_engine_trade_paths.test.js` 7/7: both rules walk a declared ladder and tape, and entries, exits, R, candles held and the account are checked against hand arithmetic; `layer1_engine_journey.test.js` carries the same paths into a saved, reopened and analysed record | **No real 5-minute bid/ask tape and no pre-setup level ladder** exist for EURUSD, XAUUSD, BTCUSD or NAS100, and which line to arm is an unresolved research decision. `m5-archive-status.json` and `level-snapshots/index.json` report the absence; the engine refuses rather than inventing a tape | Data lane + research decision |
| `baseline` | Three dependencies: `parity-v1.json` (2) + `model-comparison-v1.json`; both publish `verified_at: null` | `compareAnalyses` refuses two different questions by listing all five differences, and stamps `not_a_benchmark: true` on a valid comparison | No live parity timestamp and no committed model comparison, so the element cannot be green | Data lane / research owner |
| `results` | Four dependencies: `n8n-execution-evidence-v1.json` + `market-readiness-v1.json` (3) | The analysis decomposes every saved record and `reconciliation` cross-checks its counts against the run's own summary, never repairing a disagreement | No published performance claim exists, and none may be made from a synthetic fixture | Research owner (claim) |

## 2. The twelve artefacts and the control-room steps

The page loads one manifest and then the twelve artefacts its `sources` block names
(`BACKTEST_ENGINE_V2_STATUS_CONTRACT.md` §1). Each row below names the artefact, the code that reads it, and whether
this pass changed anything.

| Artefact (`sources` key) | Working function | End-to-end evidence | Remaining gap | Gap class / owner |
| --- | --- | --- | --- | --- |
| `evidence` | Read by the control-room steps; carries `claims.model_logic.status: not_established` and `claims.historical_availability: not_established` | Browser test pins step states and source stamps (`generated_at`) | Model logic is not established | Research owner |
| `retrieval` | The retrieval step; `required` binds two of its fields | Browser test | Availability, not just existence, is unproven | Data lane |
| `coverage` | The coverage step | Browser test | Coverage of the nine H1 series is reported beside the headline, never as its denominator | Data lane |
| `spec` | `strategy`'s six identity dependencies | Browser test asserts identity is **not** validation | `rule_defined: false` | Research owner |
| `rules` | The frozen rulebook (`frozen_on` stamp) | Browser test | The book has no executable candidate rule | Research owner |
| `parity` | `baseline` (2 dependencies) | Browser test | `verified_at: null` - no live parity recorded | Deployment / ops |
| `m5` | `prices`: names the missing 5-minute archive | Browser test; `m5.missing` is a pending item on the page | No committed bid/ask M5 tape for any market | Data lane |
| `matrix` | `matrix` element, and the controller's market definitions | `usd_l1_market_matrix.test.js`; the tape demo reads its markets from the dataset's own matrix | Distribution decision for XAG/WTI/GBP | Data / research |
| `freshcall` | `call`: verdict, eight cases, executions 7260/7261/7262 | `usd_l1_n8n_cloud_workflows.test.js` 11/11, including the candidate refusal at parent and child | Contemporaneous availability | Data lane |
| `readiness` | `matrix`, `blocked`, `prices`, `baseline`, `results`; published 4/1/8/11 | `usd_l1_market_readiness.test.js` holds the artefact to the screen; the screen test reproduces the published payload byte for byte | Blocked cells are owned elsewhere | Data lane |
| `levels` | `prices`: pre-setup level snapshots | The journey test proves the engine **walks** a declared ladder; no real ladder exists | No archived pre-setup ladder per market | Data lane + research decision |
| `comparison` | `baseline` | `--compare` refuses incomparable runs and reports deltas on comparable ones | `verified_at: null` | Research owner |

## 3. The documented backtests and test modules

`contracts.TESTS` names the four agreed tests. This table says, for each, whether the *engine* can produce it, and
what it would still need.

| Test | Working function | End-to-end evidence | Remaining gap | Gap class / owner |
| --- | --- | --- | --- | --- |
| 1 - `dxy_direction` (official ICE) | Registered as a supplementary test; refuses to run without the series | `lib/layer1_backtesting/tests.js` marks it `not_run`, naming the licence | The ICE cash series is not licensed in this checkout and the broker proxy may not stand in for it | Data / licence |
| 1 - `dxy_direction_broker_cfd` | The agreed test 1: one DXY.cash candle per 05:00 boundary, flat band excluded from the denominator | `layer1_engine_analysis.test.js`: the missing-input path and the denominator exclusions are decomposed from a saved record; the broker series is labelled a proxy everywhere | The per-morning broker outcome is not part of the replayed panel, so a run records the module `not_run` with its reason rather than a zero | Data lane |
| 2 - `four_markets` | `test_modules.resolveModules` → the controller scores every configured market (EURUSD, XAUUSD, BTCUSD, NAS100 on the committed dataset), each with its own denominator | `test_modules.test.js` 6/6: selecting test 2 alone scores the configured markets and `test_configuration.scored_markets` records them; `four_markets` runs unchanged on the committed `run-v1.json` | Published readiness is still 4 scored / 11 blocked; a direction score for XAG/WTI/GBP waits on the distribution decision | Data lane |
| 3 - `l2l_full_5r` | **Implemented and executed.** `l2l_simulation.full_5r` (original ladder, 1R stop, 5R target, conservative resolution) + `trade_path_run` wiring + `execution_accounting` | `layer1_engine_trade_paths.test.js`: 30 March short 1.1020→1.0970 = +5R (3 candles); 31 March long 1.1020→1.1010 = −1R; a gap exits at the open; a same-candle stop-and-target is the stop; account 10 lots, 180 cost, +4,820 net | **No real 5-minute tape and no pre-setup ladder.** The engine refuses with `blocked_on_history`/`setups_declared: 0` on every committed morning, which is a refusal and not a measurement | Data lane + research decision (which line to arm) |
| 4 - `l2l_half_3r` | **Implemented and executed.** `l2l_simulation.half_3r` (originals + adjacent midpoints, 1R stop, 3R target) + the same wiring | Same test: 30 March short 1.1020→1.0990 = +3R (2 candles); 31 March long 1.1020→1.1050 = +3R; the midpoint ladder is `1.1000, 1.1010, 1.1020, 1.1030, 1.1040` at six decimals | Same as test 3, plus the rule is a **separately frozen geometry**, not a sensitivity check on 5R, and nothing here may be reported as one | Data lane + research owner |
| Extension probe `extension_probe_half_3r` | Declared in `test_modules.EXTENSIONS` (never defaulted, never published), selected by name, executed by the unmodified controller | `layer1_engine_trade_paths.test.js` last test: register → select → execute → save → reopen → analyse, and its paths are byte-identical to test 4's on the same morning | Not a research question and not in the agreed four; it exists to prove the seam | Coordinator (this lane) |
| `usd-l1-engine-demo-synthetic` | The engine demonstration: selection → saved record → reopen → analysis | `layer1_engine_registry.test.js` 5/5: the committed record `e6fb57611ce722c0` reproduces from its declaration byte for byte | A synthetic fixture; excluded from every performance claim | Coordinator |
| `chf-l1-engine-demo-synthetic` | The second currency, including the DST dataset | Same suite: `eee618cd679843d9` reproduces byte for byte; the DST dataset moves each morning's cutoff instant (`07:00Z`/`06:00Z`) and keeps `05:00 Europe/Zurich` as its wall clock | A synthetic fixture, and a second *declaration*, not a second engine | Coordinator |
| `usd-l1-tape-demo-synthetic` | **New this pass.** The only registered dataset carrying `trade_paths`, so it is where both frozen rules execute | `layer1_engine_journey.test.js`: two mornings, both rules, saved, reopened, analysed (reconciliation checked and matching), compared | Synthetic prices and synthetic levels: it proves the engine, not the market | Coordinator |

## 4. The journey, stage by stage

Driven end to end by `backtester/tests/layer1_engine_journey.test.js` through `run_l1_engine.js` itself, against an
isolated synthetic fixture and a temporary run directory.

| Stage | Interface | What the evidence shows | Refused when |
| --- | --- | --- | --- |
| Selection | `--list`, `--list --adapters` | Three registered assets, their datasets and their declared test selections; `published_selection: false` | n/a - a listing asks nothing |
| Compatible dataset | `--dataset <key|path>` | A registered dataset resolves; the path is the dataset's own, not a remembered command line | An unregistered path (`dataset_unregistered`) or a missing file (`dataset_missing`) |
| Test selection | `--tests <ids>` | A declared module executes; an unnamed run takes the asset's declared default | An unknown id (`test_module_unknown`) or one the asset never declared (`test_module_undeclared`) |
| Validation | `--validation structural|receipted` | `receipted` passes on this fixture (both inputs stamped before the cutoff) and is bound into the record's configuration and identity | An unknown mode, **including a bare `--validation`** (`unknown validation mode true`) |
| Start | `--asset …` (no flag) | One `runBacktest` call per morning; identity bound before the first morning | An incompatible pair (`pairing_refused`), before any progress event |
| Progress | `store.executeRun({ onProgress })` | One event per morning with `index`, `date`, `status`, `completed`, `expected` | n/a - events are facts, not estimates |
| Cancellation | `--abort-after <n>`, or an `AbortSignal` | `state: cancelled`, `progress.cancelled = { at_index, date, completed, expected }`, `decisions_complete: false`, **no summary** | n/a - a cancelled run is a result about the mornings it reached |
| Save | `--save [path]`, `--run-dir <dir>` | Atomic write; a cancelled and a completed run of one declaration share one `run_id` (identity, not state) | Replacing a stored record in a different state (`record_would_be_overwritten`), so a partial result is never silently lost |
| Reopen | `--open <id|path>` | Identity recomputed from the record's own declaration; each morning's explanation read from the stored decision | A missing record, an unreadable one, an altered one (`record_identity_mismatch`), or the wrong backtest |
| Analysis | `--analyse <id|path>` | Counts decomposed from the decisions, the stored summary carried verbatim, `reconciliation` cross-checked and never repaired, the record left byte-identical | A record that is not a saved run (`record_foreign`); a refusal never exits 0 |
| Compare | `--compare a --against b` | `identical`, per-market and per-morning deltas, `not_a_benchmark: true` | Two different assets, backtests, datasets, validation modes, selections or periods; or a partial run (`runs_not_comparable`) |

## 5. Gap register, by class

**Missing engine implementation (this lane's own work that is still open)**

1. The account is **per morning**, because `executeRun` calls the controller once per trading day. A period-level
   account that compounds across the mornings of one run is not implemented, and the 1%-of-running-balance rule is
   therefore applied within a morning rather than across a period. This is the next engine gap, and it changes the
   shape of a record, so it needs its own pass.
2. `execution_accounting` adds the market's quote-currency PnL to a GBP balance **without an FX conversion**. The
   fixture schedule is labelled and every figure above is quoted in R for that reason; a GBP account cannot be
   claimed until the conversion is declared.
3. Test 1's broker outcome is not part of the replayed panel, so a run records `not_run` with its reason. Reading it
   per morning is a data-side connection, not a rule.

**Missing approved research/model decision (not this lane's to make)**

4. The candidate `USD-L1-LONDON-PIT-CONDITIONAL` has no validated rule (`CONFIG_BLOCKED`, `rule_defined: false`).
5. Which level to arm, and against which line, for tests 3 and 4 is undecided. The engine now takes the levels and
   the setups as *declared* data and refuses to choose; a dataset with no setups walks nothing.

**Missing real data**

6. No real 5-minute bid/ask tape for EURUSD, XAUUSD, BTCUSD or NAS100 (`m5-archive-status.json`).
7. No archived pre-setup level ladder per market (`level-snapshots/index.json`).
8. No licensed ICE cash DXY series; no stamped prints for the `receipted` gate (0 of 725 mornings).

**Missing deployment or access**

9. The Cloud bundle was **regenerated from source** this pass (`automation/n8n/usd-l1-cloud-runtime.js`,
   `BUNDLE_SHA256 75a2eb16…`) but **not deployed**. The pinned child ids in
   `automation/n8n/usd-l1-cloud-workflows.manifest.json` are unchanged, and no workflow was activated. A redeploy is
   an ops step with its own verification.
10. `parity-v1.json` and `model-comparison-v1.json` publish `verified_at: null`: no live parity evidence exists.

## 6. What was verified for this pass

All commands were run in the isolated worktree `coordinator/layer1-engine-seams` (Chromium runs in the canonical
checkout, where Playwright is installed):

| Check | Result |
| --- | --- |
| `npm run test:layer1-engine` (registry, analysis, trade paths, journey) | 19/19 pass, 0 fail |
| `node --test tests/l2l_simulation.test.js tests/l2l_session_horizon.test.js tests/l2l_sizing.test.js tests/test_modules.test.js tests/execution_accounting.test.js` | 34/34 pass |
| `usd_l1_engine_demo` + `chf_l1_engine_demo` + `chf_l1_portability` | 25/25 pass, unchanged |
| `usd_l1_n8n_cloud_workflows.test.js` (bundle determinism, candidate refusal at parent and child) | 11/11 pass, after regenerating the bundle from source |
| `backtesting_screen.test.js`, `backtesting_native.test.js`, `backtesting_morning_trace.test.js`, `layer1_backtest_report.test.js`, `export_engine_input_dataset.test.js` | 61/61 pass |
| `backtest_engine_v2.browser.test.js` (Chromium) | 17/17 pass |
| `backtest_engine_v2.build_tree.browser.test.js` (Chromium) | 5/5 pass |
| Both committed records reproduce byte for byte | `e6fb57611ce722c0` (USD), `eee618cd679843d9` (CHF) |
| DST boundary | `l2l_session_horizon.test.js`: the two Saturday starts that contain a London change are 23 and 25 hours, every eligible Monday-to-Friday session is exactly 24, and `sessionTape` cuts by instant rather than by a fixed hour count |

**Pre-existing failures, not caused by this pass and not owned by this lane:** `tests/l2l_strategy.test.js`,
`tests/l2l_levels.test.js` and `tests/l2l_half_grid.test.js` fail 22 assertions at `HEAD` in the canonical checkout as
well (live-trading L2L line and ticket rules). They are recorded here so this pass is not credited with them, and they
belong to the live-trading lane.

**Not verified, and not claimed:** no workflow was published to n8n Cloud; no live trading path was touched; no
performance figure is published from any record; and `tests/evaluation_pipeline.test.js` is **absent from this
checkout** (it is the warehouse-linked suite that `scripts/test-local.js` excludes by name), so the clean-checkout
report generation was verified through `tests/layer1_backtest_report.test.js` and
`tests/export_engine_input_dataset.test.js` instead.

## 7. Where the guide is

- Onboarding, run guide and refusal ladder: `docs/dashboard-design/ENGINE_CLI_DECLARATIONS_20261210.md` (§3 run
  guide and exit contract, §4 refusal ladder, §7 new-currency checklist, §10 adding a tape asset or an extension
  module).
- This table: `docs/dashboard-design/ENGINE_ACCEPTANCE_20261210.md`.
- The page's own contract: `docs/dashboard-design/BACKTEST_ENGINE_V2_STATUS_CONTRACT.md`.
