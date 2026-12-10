# Layer 1 engine - acceptance table

Written 2026-12-10 by the coordinator lane, and rewritten the same day at the end of the pass that closed
period-wide accounting, currency conversion, the page's execution path, the reclaim-rule test debt and the
candidate/level research questions. Revised again the same day, twice: once to correct §C1 - the stop distance is
specified in the strategy record and the open question is the trigger, not the geometry - and once to state the
execution route as an operator walks it (§K's call path, publication gate and adapter seam, and §N's numbered steps).

It answers one question per row: **what works, where is the evidence, what is still missing, and whose gap is it**.

The five classes below are kept apart on purpose, because collapsing any two of them is how a repository ends up
claiming something it has not done:

- **A. Implemented and demonstrated engine functionality** - code this lane owns, executed, with the output in a
  test that recomputes it by hand.
- **B. Remaining engine defects** - code this lane owns that is still wrong or still missing. Empty is a claim; it
  has to be earned.
- **C. Missing approved research decisions** - a rule, a level-arming choice, a claim or a distribution only the
  research owner can approve. This lane does not invent one.
- **D. Missing real data** - a tape, a series or a receipt that is not in the checkout.
- **E. Deployment limitations** - a credential, a redeploy, a live read-back.

Nothing in this table promotes a row because a test went green, and no synthetic fixture is ever quoted as a
measurement of a market.

## A. Implemented and demonstrated

| # | Function | Where it lives | Evidence (recomputed, not quoted) |
| --- | --- | --- | --- |
| A1 | **One account per run, not one per morning.** The balance a morning ends with is the one the next opens with, and sizing is 1% of that running balance - `contracts.ACCOUNT.sizing_rule`, which says "never of the starting balance" | `execution_accounting.accountFor({ opening })` returns a `closed` state the next call opens on; `run_store.executeRun` threads it morning to morning; `runBacktest` does the same inside one multi-date call | `tests/execution_accounting.test.js` "the balance is carried": GBP 100,000 -> 104,964 -> 110,166.27 with 2.50 then 2.62 lots; `layer1_engine_trade_paths.test.js` "one run, two mornings, two modules": 5R then a stop = 100,000 -> 104,820 -> **103,583.72**, and 3R then 3R = 100,000 -> 102,820 -> **105,718.09** |
| A2 | **Separate portfolios stay separate.** Each selected test module carries its own balance, peak and drawdown; a stop on `l2l_full_5r` never touches `l2l_half_3r` | `trade_path_run.runSessionTradePaths` keys the carry by module id; `run_store.periodAccounting` reports one account per module | Same test: the two modules' closing balances differ and each one's `segments[].opening_equity` is its own previous close |
| A3 | **Realised PnL, costs, equity and drawdown across a period**, each in the account's currency and auditable row by row | `accountFor` rows carry `gross`/`cost`/`net` in the market's PnL currency, `net_account` at the declared rate, and `r_gross`/`r_net` in R | `layer1_engine_trade_paths.test.js`: every row re-derives `net = gross - cost`, `net_account = net x factor`, `r_net = net / risk`; the period drawdown is the whole period's (peak 104,820, low 103,583.72, drawdown 1,236.28) |
| A4 | **Explicit PnL and account currencies.** A market declares `pnl_currency` (all four committed markets are USD-quoted); the account holds `contracts.ACCOUNT.currency` (GBP) | `contracts.MARKETS[].pnl_currency`; `marketDefinitionsFromDataset` carries a dataset's own declaration; `execution_accounting.ACCOUNTING_POLICY` | `execution_accounting.test.js` "the same-currency case converts nothing" (`basis: same_currency`, factor exactly 1, no rate quoted) and "the cross-currency case": USD 6,250 gross - USD 225 cost = USD 6,025 = **GBP 4,820** at GBPUSD 1.25, with R unchanged at 4.82 |
| A5 | **Conversion inputs and instants bound to the run.** A declared quote is `{pair, base, quote, rate, as_of, source}`; the latest rate at or before the morning's own cutoff is used; the policy sits inside the dataset digest and the run identity | `execution_accounting.convertAmount`; `run_store.datasetDigest` + `buildIdentity` | `execution_accounting.test.js` "a rate is bound to the trade it priced": a rate read the day after refuses; two rates pick the right one by instant; several rates with no instant refuse. `layer1_engine_trade_paths.test.js`: the two-morning run uses 1.25 then 1.30 and its identity differs from the same dataset without the declaration |
| A6 | **Monetary scoring refused without a conversion, never 1:1.** No equity, no drawdown, no balance; the R result stands | `accountFor` returns `monetary.status: "refused"` with `missing[]` and nulls every monetary field; one refused morning refuses the rest of the period rather than carrying an unmeasured balance | `execution_accounting.test.js` "a missing conversion refuses the money and keeps the R" (all ten monetary fields null, `r_gross` 5, `r_net` 4.964); `layer1_engine_trade_paths.test.js` "the declared conversion is part of the run" (two mornings, both refused, `closing_equity: null`, R intact) |
| A7 | **R kept distinct from money.** `expectancy_r`, `profit_factor` and per-row `r_gross`/`r_net` are currency-free and survive a refused conversion | `accountFor` computes R from the trade's own prices and the risk it actually carried | The two tests above, plus the assertion that every row's `r_net` re-derives from `net / risk_amount_pnl` |
| A8 | **Save and reopen preserve the account state.** The period account rides on the record's `result` (and beside a cancelled run's decisions), so a reader who reopens sees the balance the run ended with | `run_store.periodAccounting`, `openRunRecord`, `cli.analyseReport` | `layer1_engine_trade_paths.test.js`: save -> reopen -> the same closing balances and segments; `backtest_engine_v2.run.browser.test.js`: the page's Reopen shows 103,583.72 GBP read back from the file |
| A9 | **The page runs the engine.** `backtest-engine-v2.html` has a real panel: asset -> dataset -> test selection -> start -> progress -> cancel -> save -> reopen -> analyse, every control calling the same functions the CLI calls | `scripts/serve_engine_control_room.js` (HTTP bridge), `backtester/assets/backtest-engine-v2-run.js` (page controller), the panel markup and styles | `backtester/tests/backtest_engine_v2.run.browser.test.js` (Chromium, 3/3): the page's run id equals `run_l1_engine.js`'s for the same declaration, one log row per morning, save writes `<run_id>.json` into the server's run directory, reopen reports `identity_reproduces: true`, analysis reports `reconciliation.matches: true` |
| A10 | **Cancellation is the engine's own, and a partial record is protected.** `cancel after N` stops at N mornings; the cancelled and completed twins share a run id, and the save that would replace one with the other is refused | `store.executeRun` + `AbortSignal`; `saveRunRecord`'s `record_would_be_overwritten` | The same browser test (2nd case): 2 of 8 mornings, the partial record saves, the completed twin's save is refused with `record_would_be_overwritten`, and the partial file is still `cancelled` with 2 decisions |
| A11 | **A static copy of the page claims nothing.** Served without the engine, the panel says it is static, names `npm run preview:engine`, and disables every control - while the *published runs* block beside it stays readable, because reading committed records is not executing anything | `backtest-engine-v2-run.js` `detached()`, `loadPublished()` | The browser test's 3rd case: `data-run-state="detached"`, all five buttons disabled, the asset select disabled, one published-runs row per index entry with the record's own closing balance, and the dispatch link present |
| A12 | **Both frozen path mechanics execute**, with conservative resolution (the stop first on a contested candle, a gap through the stop exits at the open, an unfilled path is not a trade) | `lib/layer1_backtesting/l2l_simulation.js` + `trade_path_run` | `layer1_engine_trade_paths.test.js` 10/10, including the gap and the same-candle stop-and-target |
| A13 | **The extension seam.** A fifth module can be registered, selected, executed, saved, reopened and analysed without editing the controller; it is never defaulted | `test_modules.EXTENSIONS`, `registry` | `layer1_engine_trade_paths.test.js`: the probe's paths are byte-identical to test 4's on the same morning |
| A14 | **Both committed demonstration records still reproduce byte for byte** after the accounting and identity changes, because a dataset that declares no accounting policy adds no key | `run_store.datasetDigest`, `buildIdentity` (both conditional) | `layer1_engine_registry.test.js` 5/5: `e6fb57611ce722c0` (USD) and `eee618cd679843d9` (CHF) rebuild from their declarations unchanged |
| A15 | **A published page can run the engine without a local process.** The route is a dispatch of `.github/workflows/engine-run.yml`: GitHub requires write access to the repository, the job needs no secret, and every dispatch leaves a log. It runs `run_l1_engine.js`, saves, reopens and analyses through `scripts/publish_engine_run.js`, commits the three documents plus one index entry, and GitHub Pages publishes `main` - so the page reads runs rather than pretending to compute them | `.github/workflows/engine-run.yml`; `scripts/publish_engine_run.js`; the published-runs block in `backtest-engine-v2.html` and `backtest-engine-v2-run.js` | `tests/engine_publish.test.js` **11/11**: the committed run is what the checkout reproduces, no machine path reaches a published file, a republication keeps one index entry, a mutated index fails `--check`, the workflow is dispatch-only with `contents: write` and no secret, the page reads the register, a research record is refused before anything is written, each eligibility rule refuses on its own, a saved record republished through the gate is the committed run, and the CLI's refusal is exit `2` with its reasons listed; `backtest_engine_v2.run.browser.test.js` case 3 renders one row per published run and compares the balance with the record's own |
| A16 | **What the deployed route does *not* compute is a boundary, not an assumption.** The Cloud pair answers the call, the conviction and each module's state; it cannot walk a tape, convert a currency or carry a balance, because `trade_path_run.js` and `execution_accounting.js` are not in the bundle. Asked over a morning that carries a tape, the deployed source returns the state and no execution | `backtester/lib/usd_layer1_backtester/backtest_controller.js` (borrows the runner, and survives its absence); the bundle's module list in `build_usd_l1_n8n_cloud_workflows.js` | `scripts/verify_usd_l1_changed_paths.js`, 45 checks: the checkout walks both rules, converts at each morning's declared rate and carries the balance (every figure re-derived from prices, lots and rates), while the deployed runtime reports `state: scored` with no `trade_paths`, no `closing_equity` and no `account_currency` anywhere in its answer; evidence `data/usd-layer1-backtester/n8n/cloud-changed-paths-20261210.json` |
| A17 | **The documented L2L reclaim executes**, not the mechanics test: closed-M5 held/left/reclaimed, a limit only after the arming close, the next marked line as target, the stop at reward/5 (reward/3 on the half grid), one 05:00-to-05:00 London session, and a target touched before the fill cancels the entry | `lib/layer1_backtesting/l2l_reclaim.js` (`l2l-reclaim-backtest-v1`), `backtester/lib/layer1_engine/documented_l2l_run.js`, fixture `documented-l2l-dataset-v1.json`, asset `usd-documented-l2l` | `layer1_engine_documented_l2l.test.js` 12/12: the 5R ticket is `1.10000 / 1.10421 / 1.099158`, the 3R ticket targets `1.102105` and stops at `1.099298`, the arming bar cannot fill, the wick/first-approach/on-line cases arm nothing, both arming modes run, the engine run reports one target and one stop, the generic fixture is labelled `mechanics_only`, a run-level scope reaches the rule through the session runner, a named scope is bound into the run identity and never into the dataset, and an unknown or irrelevant scope is refused before execution (`arming_unknown` at the arguments stage; `run_refused` at the run gate) |
| A18 | **The controller consumes a deployed n8n decision.** One bounded controlled call to the paired controller (parent 7834, child 7837, `fixture_constant`, 2024-01-10) is bound to an engine run that names the deployed model `usd-layer1-fixture-constant-v0`, its bundle `4488ec74…`, the decision instant, the input join and both executions; the webhook was deactivated afterwards | `n8n_layer1_client.js`, `n8n_fixture_adapter.js`, `run_engine_n8n_probe.js`, capture `engine-controller-integration-20261210T155550Z.json` | `engine_n8n_integration.test.js` 8/8: the committed capture is a real 200, activation ends `false`, the transport order is activate -> post -> read executions -> deactivate (and deactivates on failure), a tampered model/version/date/panel/schema is refused, the answers bind to the session cutoff, the run/reopen preserve the identities, and a candidate claim is refused at both ends with no output directory |
| A19 | **The published page hands a declaration to an authorised route** without an execution endpoint: a registry-derived journey document, the exact `gh workflow run engine-run.yml ...` command, a required arming scope for a selection that runs the documented rule, a local deep link that preselects the declaration (and the scope, when one is named), and a re-read of the published register | `scripts/build_engine_journey.js`, `data/usd-layer1-backtester/engine-runs/journey.json`, `backtest-engine-v2-journey.js`, `backtest-engine-v2-run.js` (`applyQuery`), `registry.armingScope`, `serve_engine_control_room.js` (`/runs` accepts `arming`) | `engine_journey_bridge.test.js` 4/4, `build_engine_journey.js --check` reproduces, `backtest_engine_v2.run.browser.test.js` 5/5: the static page shows the command and the deep link while its engine controls stay disabled; a selection that runs the documented rule states **no** command until a scope is chosen; the choice does not carry across assets; the argument is omitted for every asset that declares no documented module; and the deep link - with and without a scope - preselects the local form and runs exactly the id the command line produces |
| A20 | **The tape, ladder and setup interfaces are declared and checked**, and the reconstruction question is measured: the rungs are deterministic from the seed pair and step set, a step count is not enough because the published ladder has removed rungs, and the seed pair itself is not derivable | `backtester/lib/layer1_engine/evidence_interfaces.js`; fixture provenance in `documented-l2l-dataset-v1.json` | `engine_evidence_interfaces.test.js` 4/4: all four published instruments reproduce from their steps, EURUSD's missing steps `[-25,-23,-21,-19,-12]` are named, a late `available_at_utc` is refused, a mislabelled bid/ask tape is refused, and the documented path carries its leg instants and both digests |
| A21 | **A run's identity covers what it executed over, and the publish route compares digests instead of assuming them.** `datasetDigest` covers the model's feed (cutoffs, saved inputs, outcomes, input metadata, the accounting policy); it deliberately does not cover the tape a path rule walks, the ladder it arms at, the grid point or the setup declaration, so the identity now binds a second digest - `dataset.execution_digest` - over exactly those, for exactly the run's mornings. A fixture that carries none adds no field and keeps its published id (so both committed demonstration records and every earlier published run still reproduce). The publisher's reopen is given the asset and the dataset key, so `dataset_digest_matches` is a comparison rather than `null`, and `execution_digest_matches` sits beside it; a `false` refuses publication, and `--check` reports "not compared" as a problem instead of counting it as a match | `run_store.executionInputs/executionDigest`, `buildIdentity`, `openRunRecord`, `scripts/publish_engine_run.js` (`assetKeyFor`, `datasetKeyFor`, the two gates) | `engine_identity_execution_inputs.test.js` 3/3: a tape candle, a ladder level, the grid point, the fixture's own arming declaration and a conversion rate each change the run id (the first four leave `datasetDigest` untouched, which is why the second digest exists), a model input moves `datasetDigest` and not the execution digest, reopening a record against a re-taped fixture reports `execution_digest_matches: false` while `dataset_digest_matches` stays `true`, and a dataset with no tape reports `null` ("not checked") and adds no identity field. Published evidence: `81173c1f3181935f` (`per_line`) and `cb5d77ee3174cb9e` (`first_per_pair`), both `dataset_digest_matches: true` / `execution_digest_matches: true`, `--check` `ok: true`; `npm run check:engine-run` `ok: true`. The three runs published before this change (`09607b8bc293f308`, `370be61a7351234a`, `79384c37309ccd16`) are deliberately left exactly as they were, so they still report `dataset_digest_matches: null` and carry no `execution_digest_matches`: they were published by a route that never compared, and republishing them would rewrite artefacts an earlier pass signed. A null there means "not checked when it was published", not "matched" |

## B. Remaining engine defects

**None known in this lane at this commit.** Five used to be listed here, and each is closed by a row above: the
per-morning account (A1/A2), the 1:1 currency assumption (A4-A7), the page being a status viewer (A9-A11), the
absence of a save/reopen proof for the account (A8), and - closed in this pass - the page being *detached* on the
published site (A15/A16).

Two limits are stated rather than fixed, because they are not defects in the engine:

- The account's cost schedule is a **labelled fixture** (`fixture_costs`), not a broker's schedule, which is not in
  this checkout. Every money figure above carries that label beside it.
- A dataset that declares no accounting policy still runs and still reports R; it simply cannot state money. That
  is the refusal working, not a gap.

**The two `usd_l1_fresh_call` failures were a provenance defect in this lane, and are closed.** `fresh-call-v1.json`
still named the bundle hash from before the controller changed (`70ec9b3a...`), while the checkout and the
deployment were both `4488ec74...`. It was not a code defect and not a Cloud defect: the proof had not been rebuilt
since the change. The fix was to capture one execution from the deployed pair and regenerate the proof - execution
**7818** (children 7819, 7820), recorded in `data/usd-layer1-backtester/n8n/execution-7818-fresh-call.json`, with the
parent read back as inactive afterwards. `tests/usd_l1_fresh_call.test.js` is 7/7.

## C. Missing approved research decisions

### C1. Which line is armed, and against which line (tests 3 and 4) - **one decision left, and it is not the stop**

This was first written here as a question with both halves unresolved, and that was wrong on one half. Read
against the strategy's own record rather than the simulator's header, **the stop distance is specified and the
stop price follows from it**; what is genuinely missing is how the live trigger is reproduced on a historical
tape. The correction matters because the earlier text offered "one step on the ladder, one R of a fixed distance,
or the previous session's extreme" as if the answer were open - the approved rule is none of those.

**What is already explicitly specified, with its source and version.**

| Rule | In the source's own terms | Source | Version / date |
| --- | --- | --- | --- |
| Trigger | "a 5m candle *closing* beyond a marked L2L level (long above, short below) is the confirmation, and a wick through is not" | `docs/live-trading/STRATEGY_LIVE.md` §10 | 2026-09-30, user |
| Entry price | "you place the limit entry on the l2l level that was deviated" | `STRATEGY_LIVE.md` §40, quoting the user | 2026-10-05, user |
| Target | "the next l2l level marked on the chart" past the entry in the trade's own direction (`nearestAbove` / `nearestBelow`) | `STRATEGY_LIVE.md` §40 | 2026-10-05, user |
| Stop distance | "the stop loss is set to match the 5r target" - risk = reward / 5, one fifth of the entry-to-target distance; the half grid divides by three (`--r-multiple 3`) | `STRATEGY_LIVE.md` §40; `docs/live-trading/SECOND_LANE_HALF_L2L.md` §1 | 2026-10-05 / 2026-11-07 |
| The trade's level | the level the trade was triggered on stays its entry level while the trade stands, and a stop-out is answered at that same level | `STRATEGY_LIVE.md` §43 | 2026-10-05, user |
| Deviation sequence | held beyond the line, left it, closed back across it = one reclaim; a wick, a close on the line, a first approach and a replayed bar each leave nothing | `docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md` §1-§2, quoting the owner's sentence | 2026-11-13, user |
| Permanence | a line being passed ends nothing; only the take-profit being taken or a change of direction deactivates a level | `STRATEGY_LIVE.md` §46 | 2026-10-05, user |

So **1R is defined**: risk = (target - entry) / 5, and the stop price is `entry - risk`. A missing stop-distance
decision does **not** exist. The engine's own `l2l_simulation.RULES.full_5r` (`target_r: 5, stop_r: 1`) is the same
relationship read from the other end, which is why a dataset declaring `{entry, stop}` with
`stop = entry - (next line - entry) / 5` **is** the approved geometry rather than a proxy for it.

**What was missing, and what is now implemented (2026-12-10).** Three things were listed here; two are now code
with an acceptance fixture, and the third is the one genuine research decision:

1. **How the deviation is read on a backtest tape - implemented.** `lib/layer1_backtesting/l2l_reclaim.js`
   (`l2l-reclaim-backtest-v1`) reads the three legs from **closed** M5 closes (`held`, `left`, `reclaimed`), enforces
   one 05:00-to-05:00 London session, arms on the reclaim close and places the limit only after it. It does not use
   the frozen `simulatePath` trade-through. The acceptance fixture
   `backtester/fixtures/engine-demo/documented-l2l-dataset-v1.json` carries a full closed-M5 tape, a declared ladder
   and a grid point; `layer1_engine_documented_l2l.test.js` computes the expected entry/target/stop/outcome
   independently and walks the outcome with a second implementation. The old four-bar tape demo remains a labelled
   **generic mechanics** test (`mechanics_only: true`), and its 1.097-versus-1.100 example is stated in its own
   `backtest.note` as proof that the multiple, not the ladder, sets that target.
2. **The moment a line becomes armed - implemented.** A setup is no longer a declared `{entry, stop}`: the engine
   derives it from the reclaim sequence and records `legs.held_at_utc`, `legs.left_at_utc`, `arms at` the reclaim
   close, `fill_at_utc` and `exit_at_utc`. The arming bar can never fill the limit; a target touched before the fill
   cancels the entry. `evidence_interfaces.js` validates the setup evidence and both digests.
3. **One line or every line - a research decision, with both scopes now runnable per run.** The backtest supports
   both (`ARMING_MODES = ["per_line", "first_per_pair"]`); the fixture declares `per_line`; no result is published as
   the strategy's distribution until the owner chooses. Since 2026-12-10 the scope is also a **run** choice rather
   than only a fixture line: `--arming` (engine CLI, publisher, and the `engine-run` dispatch input) names it, the
   store binds it into `identity.configuration.arming` only when named, and each record reports `arming_source`
   (`run` or `dataset`) next to `arming` and `declared_arming`. The dataset is never edited to select a scope, so a
   scoped run is a different run - a different record id - from the same fixture's declared run, and older records
   keep byte-identical ids. A scope that is unknown, or named against a selection that runs no documented rule, is
   refused before execution rather than silently ignored. The production answer (which scope the live strategy takes)
   is still the owner's to give.

The full record is `docs/dashboard-design/ENGINE_INTEGRATION_CLOSEOUT_20261210.md` §3.

**The documents read, and what each settles.** This table is the search, kept so the answer need not be hunted
again. The row for the strategy record is the one that changed the conclusion.

| Reference | What it settles | What it leaves open |
| --- | --- | --- |
| `docs/live-trading/STRATEGY_LIVE.md` (§10, §40, §42-§43, §46) | **the approved rule, in the user's own words with dates**: the M5 close beyond a marked line, the limit back at that line, the next marked line as the target, the stop at a fifth of that distance, the trade's own level from §43, permanence from §46 | nothing about the geometry; how to read a deviation on a tape that does not carry many closed M5 candles, and which moment arms a line, are not addressed because the live lane reads a live M5 feed |
| `docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md` (§1-§2) | the deviation sequence in the owner's own sentence: held beyond, left, closed back across = one reclaim; a wick, a close on the line, a first approach and a replayed bar leave nothing | stated for the two deployed traders on closed M5 candles, not for the engine's synthetic four-bar tape or any historical one |
| `docs/live-trading/SECOND_LANE_HALF_L2L.md` (§1) | the half grid: marked lines plus the midpoint of every adjacent pair, the same entry, the stop at **one third** of the distance (`--r-multiple 3`) | lane 2 is `enabled: false` until its account exists and the wording is answered - the backtest geometry is documented, the live enablement is not given |
| `lib/layer1_backtesting/l2l_simulation.js` (module header) | "entry on a touch of the level, a 1R stop behind the entry and a 5R target"; the conservative resolution rules | a simplification of the trigger (a trade through, not a closed reclaim); says nothing about which line to arm |
| `backtester/lib/usd_layer1_backtester/contracts.js` (`TESTS` 3 and 4, `ACCOUNT.position_limits`) | the two rules' questions, and "one position per line, one live order per line" | the rule that *chooses* the line is not named; a constant is not an approval |
| `docs/BACKTESTING_NATIVE_TAB.md` | the L2L cells' provenance and the 2026-11-05/06 EUR/USD execution demo (6 fills / 7R at 5R; 10 fills / 8R at the midpoints) | a demo of a journey, not an arming rule |
| `docs/USD_L1_BACKTEST_CONTROLLER_V1.md`, `docs/backtester_master_logic.md` | the controller's order, the gates and the scoring | no level-arming rule at all |
| `docs/strategy/BACKTEST_AUDIT.md`, `docs/strategy/BACKTEST_HANDOFF_FOR_COORDINATOR.md` | the artefacts and their denominators; that tests 3 and 4 are blocked at 0 usable sessions for want of a tape and a ladder | no level-arming rule |
| `docs/research/usd-session/v1/layer1_backtest_report.md` (line 544) | "No compounding, sizing or execution is modelled anywhere in this area; a trade flag is not a trade" | says the area never modelled execution, so it cannot have decided arming |

What the engine does now, stated as two paths rather than one: the **generic mechanics** modules still take a
declared `setups[]` (`{entry, stop}` per line, optionally with a direction), walk exactly those and refuse a setup off
the ladder or against the call's direction; they are labelled `mechanics_only` and their tape fixture says the
multiple, not the ladder, sets the target. The **documented reclaim** modules (`l2l_documented_reclaim`,
`l2l_documented_half`, both declared extensions and never defaulted) derive the setup from the held/left/reclaimed
sequence, the next ladder line and the reward/5 (or reward/3) stop, and carry the leg instants and both digests as
evidence. `usd-documented-l2l` is the acceptance asset; `usd-tape-demo` remains the mechanics test. The one thing a
research run must still supply is the arming-scope answer (per line or one setup per pair); until it is given, a run
may name either scope, and its record says which one armed the setups and whether the run or the dataset named it.
Affected tests:
`layer1_engine_trade_paths.test.js` (the mechanics paths), `layer1_engine_documented_l2l.test.js` (the documented
paths and the independent expectation), `engine_evidence_interfaces.test.js` (the fields and reconstruction), and every
screen cell that reads a `blocked_on_history` state.

### C2. The candidate's own rule - **still undefined**

`USD-L1-LONDON-PIT-CONDITIONAL` has `rule_defined: false` and `CONFIG_BLOCKED` (X-06, X-07, X-11, TGT-03). A
`candidate` scoring claim is refused at the controller's scoring gate rather than answered with a proxy number
under that name - which is the engine refusing correctly, not a defect.

### C3. The distribution decision for XAG / WTI / GBP - **owner's, and it does not block the selected tests**

The direction cells for those markets stay blocked until the research owner decides the distribution the score is
computed on. **It is not a blocker for tests 1 or 2.** The agreed markets of test 2 (`four_markets`) are EURUSD,
XAUUSD, BTCUSD and NAS100 (`test_modules.agreedMarketsFor("four_markets")`), and test 1 is the DXY contract alone;
XAG/USD, WTI/USD and GBP/USD appear only in the broader configured matrix (`run-v1.json` `run.markets`, eight
entries). The module executes every configured market, so those three are recorded as the *broader selection* and
never pooled with the agreed four - recorded in `test-selection-verification-20261210.json`, where
`broader_markets_are_recorded_apart` passes. Their cells are unanswered; the selected tests are not waiting on them.

### C4. The model dependency, checked against the current authority rather than against a comment

The engine's asset registry (`backtester/lib/layer1_engine/registry.js`) holds four fixtures and no research asset, and
says so in a comment. A comment is not evidence, so the same question was asked of the merged authority on 2026-12-10:

| Question | Answer from the merged tree |
| --- | --- |
| Does an approved *executable* model exist? | **Yes, since #103.** `backtester/lib/usd_layer1_backtester/model_registry.js` registers `usd_l1_25f_h1` (`USD-L1-25F-H1-v0.1.0`) against `backtester/packages/USD-L1-25F-H1-v0.1.0/models.js`, with a presence gate in `twenty_five_factor_h1.js`, deliberately outside every default selection, and it has run: `data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json`, 521 sessions, 455 fully fed, 229 directional calls, 607 scored market-mornings, pooled 0.5107 / Wilson lower 0.4710 |
| Is it registered where the engine can run it? | **No.** That entry is a research model in the model registry, not an engine asset: the engine needs a registered dataset (`sessions[]` with cutoffs, saved inputs, outcomes) and an adapter declaring its input contract. The 25-factor model's inputs are the gatherer's imported H1 evidence, not an engine dataset, so registering it is an integration (an adapter bridge and a dataset export), not a line in a list |
| Does any morning carry trade authority? | **No.** `28_SELECTED_MODEL_RUN_AND_RULE_GAPS_20261210.md`: the declared-model call is refused on all 521 mornings because the calendar gate is unsatisfied, and every row says `trade: false` |
| Which rule artefacts are actually missing? | From the same note: **F11** `fx.usd-session-momentum` (definition exists only as a draft), **F12** `fx.usd-overnight-range-position` (thresholds live in the ledger, nothing wired), **F7/F25** `macro.release-surprise-at-first-print` (not recoverable from this checkout), **F13** inactive (no decision needed), **F8** calculation exists but is not staged |
| Is there a source or proxy approval that would count as a directional one? | **No.** The gatherer's approvals are source-side: the gold proxy binding raised readiness 3,245 -> 3,759 of 4,689 input-mornings, and its own note states one market out of four clearing a 5% lower bound is what four tests produce by chance about one time in five. That is a source approval, not an approved directional rule |

So the earlier statement - "no executable model exists" - was wrong for the research registry and right for the engine's
asset registry. What is missing is not a model artefact but a *rule* set (F11, F12, F7/F25), the calendar gate that would
give a morning trade authority, and the engine-side adapter/dataset that would let this model run through
`run_l1_engine.js` at all. None of those is invented here.


## D. Missing real data - separated, because they are separate things

The previous version of this section grouped a tape, a ladder, a DXY session gap and an H.10 tail under one heading,
which made it read as one dependency. Each is a different artefact with a different owner and a different effect on
the engine.

### D1. The five-minute tape - by instrument and by session

What `data/usd-layer1-backtester/m5-archive-status.json` records, per instrument, for the three sessions it holds:

| Instrument | M5 bars held | Sessions held | Bid/ask series | Ladder levels | Ladder marked before the session? |
| --- | --- | --- | --- | --- | --- |
| EURUSD | 576 | 2026-11-04, 11-05, 11-06 (only 11-05 untruncated) | **no** | 22 (20 derived, 2 seed), marked 2026-10-04 | **no** |
| XAUUSD | 576 | same | **no** | 22, marked 2026-10-04 | **no** |
| NAS100 | 576 | same | **no** | 22, marked 2026-10-04 | **no** |
| BTCUSD | 576 | same | **no** | 22, marked 2026-10-04 | **no** |

The feed carries mid-price OHLC plus a spread column; bid and ask are never stored separately, so no spread path can
be reconstructed after the fact (`bid_ask_note`). That is the tape gap: 3 sessions x 4 instruments of mid-price bars
and **0** bid/ask series. It is what makes `l2l_simulation`'s cost and fill assumptions demo-grade on this data.

### D2. The pre-setup level ladder - a different missing artefact

The same four instruments each have a marked ladder, and none of them was marked before the session it would have
to price: the only snapshot is dated 2026-10-04, a month before the saved sessions, and
`pre_session_for_the_saved_sessions: false` says so in the artefact. `level-snapshots/index.json` records the rule
this protects - "a snapshot marked after a session can never price it" - and holds one snapshot
(`l2l-levels-2026-10-04T16-14-19Z.json`). A ladder dated *before* a session is what a run needs; it is not derivable
from the tape, and the engine will not derive it.

**What the reconstruction check settled (2026-12-10).** `evidence_interfaces.reconstructLadder` reproduces every
published rung exactly from the seed pair, spacing and **step set**, so the arithmetic is deterministic. A step
*count* is not enough: the published file has removed rungs (EURUSD steps `-25, -23, -21, -19, -12`), and a rebuild
from counts produces different prices. The **seed pair** is the owner's hand marking and is not derivable. So a
pre-session ladder can be rebuilt without a stored snapshot if the seed pair and step set (or the ladder itself) were
archived before the cutoff; if none was, that session's ladder cannot be reconstructed and must be archived
prospectively. "Every historical ladder needs a snapshot" is not required; "a seed-pair + step-set archive per
session" is. The required fields are in `backtester/lib/layer1_engine/evidence_interfaces.js` and the request is
recorded in the existing data-gatherer handoff (`v0.1.2/22_ASTRA_SOURCE_HANDOFF_20261210.md`).

**Earlier *snapshots* being absent does not mean the ladder was never recorded (checked 2026-12-10).** The snapshot
archive holds one file, but the ladder itself is a committed artefact with its own history: `data/l2l-levels.json` has
20 commits, and each one is a dated state of the same document the rule reads. Read from `git show`:

| Commit | State it records | What it could price |
| --- | --- | --- |
| `e209bc6d2` (2026-10-01) | four instruments, **zero levels** | nothing: an unmarked ladder is not a ladder |
| `4a9925899` (2026-10-03T20:58Z) | BTCUSD only, 22 levels, marked 20:57Z | BTCUSD sessions after 20:57Z on 2026-10-03 - a weekend, so none in the 05:00 London series |
| `5262f8d28` (2026-10-04T16:14Z) | all four, 22 levels each; EURUSD/XAUUSD/US100 marked 15:26-15:28Z, BTCUSD still 2026-10-03 | the London session of **2026-10-05** onward - the same first session the snapshot names |

A *faithful* reconstruction is therefore possible for a session at or after the 2026-10-05 05:00 London cutoff, by
replaying the committed ladder state that existed before that cutoff - not by rebuilding today's ladder backwards, which
would invent the seed prices the owner marked by hand. Before 2026-10-03T20:57Z nothing was recorded for any
instrument, and no arithmetic recovers a seed pair that was never marked.

Three marking rules are still unresolved, and none is a bug in the engine:

- **Removal is invisible.** The file is last-write-wins with no event log, so a rung deleted between two commits cannot
  be told from one that was never marked. EURUSD's missing steps `-25, -23, -21, -19, -12` are exactly that ambiguity.
- **`available_at_utc` starts 2026-11-21.** Generated lines before that commit carry `marked_at_utc` only, so
  availability must be read from the mark instant, and a re-mark at the same price overwrites the earlier instant.
- **Extending is not historical.** `scripts/ensure-l2l-coverage.js` extends each side from its own anchors and never
  moves or removes a line, so a reconstructed ladder is only as good as the state it started from.


### D3. The 42-session DXY gap - arithmetic, not a purchase

Of the 521 candidate-window sessions, **42 have no admissible 05:00 read**: 7 before the tape starts, 16 in the June
2025 export hole, 6 venue closures and 13 after the export ends. The other 479 are priced on the broker tape and
the series is already computed (`h1-v1/candidate-dxy-cash.json`: 480 window sessions, 360 priced, 284 directional,
139 hits, 145 misses = 48.94%, 95% lower bound 43.18%, 70 flat inside the 0.086% band, 119 with no admissible price
at a boundary). Filling the gap is an export and a re-run, not a purchase.

### D4. The H.10 tail - captured, not imported

43 published weekdays are captured but not yet imported into the series a run reads. They are a *tail*, not a gap
in the middle: a historical reconstruction that needs them needs a re-import, and the reconstruction that does not
need them is complete today.

### D5. The DXY - what is held, and what the selected outcome contract actually needs

The ICE licence is *not* a precondition for the engine to run test 1 as selected, and the engine does not need one
to be built:

| Question | Answer, measured |
| --- | --- |
| Is there an official ICE cash DXY series here? | **No.** No ICE value is held anywhere in the repository or its cache. The `ice.json` file's own bytes say `provider: FTMO Global Markets Ltd`, `instrument: DXY.cash (spot CFD)`, `kind: broker_cfd`, `is_official_cash_dxy: false` - the name is the input-lane key, not provenance (`25_EXISTING_DXY_DATA_AUDIT_20261210.md` §1-§2) |
| Is a broker proxy permitted? | **Yes, as a labelled proxy test.** Test 1's selected outcome contract is `dxy_direction_broker_cfd` (amendment H1-A01): "Did the DXY.cash tape move in the direction called, from 05:00 London to 05:00 the next local calendar day?", marked `is_official_cash_dxy: false` |
| Is that contract already computed? | **Yes.** `data/usd-layer1-backtester/h1-v1/candidate-dxy-cash.json`: 480 window sessions, **360 priced**, 284 directional (139 hits, 145 misses) = **48.94%**, 95% lower bound 43.18%, 70 flat inside the 0.086% band, 119 with no admissible price at a boundary. The tape it reads is present in this checkout at `backtester/tmp/ftmo_dxy_cash_h1.csv`, 770,380 bytes, sha256 `c68757cb...`, 10,052 bars - the digest and the count pinned inside `ice.json` |
| What may not be claimed | No figure from that tape may be reported as test 1's **official** answer. The official ICE lane stays blocked (D2 in the data-gatherer's register) and stays unscored with its reason |
| What is genuinely missing | Nothing that needs a purchase: the 42 sessions with no admissible read are `D3`, and the H.10 tail is `D4` |

### D6. Stamped prints for the `receipted` gate - not a universal prerequisite

The committed replay is `structural` on **725 of 725** mornings and `receipted` on **0 of 725**, because most macro
prints are saved with a date only. Those figures are a *legacy* count on the 725-session replay population and are
not the candidate's denominator: the candidate's confirmed window is **521 sessions**, and a historical
reconstruction uses its declared availability policy (479 of 521 priced on the broker tape; 486 of 521 for the broad
dollar) rather than requiring an original receipt for every morning. The two counts are never mixed, and **a
reconstruction does not wait on receipts**: the receipted gate is the stricter mode a run may ask for, not the
baseline a run needs.

### D7. The seven verifications that need git-ignored tapes - and whether acceptance waits on them

`backtester/tmp/` is git-ignored (`.gitignore:18`), so a fresh checkout has no tapes. Seven assertions in the wider
suite therefore fail there while passing in the canonical checkout, where the tapes are present. They are named here
so the difference between "a clone is incomplete" and "the engine is unverified" is not left to a reader's
inference:

| Test | File | What it needs | Required for this engine's acceptance? |
| --- | --- | --- | --- |
| "every check passes and the committed artefact is a rebuild of the committed inputs" | `tests/input_reconciliation.test.js` | the outcome tapes the artifact is rebuilt from | **no** - reconciliation of input status, not the engine |
| "both committed artefacts and the rendered table are what the inputs produce" | `tests/layer1_backtest_report.test.js` | the same tapes, through the report builder | **no** - the rendered backlog table |
| "the built record agrees with the committed one and with the rendered document" | `tests/outcome_session_scorability.test.js` | `backtester/tmp/oanda_xau_usd_h1.csv`, `oanda_nas100_usd_h1.csv`, `oanda_eur_usd_h1.csv` | **no** - session scorability, a data question |
| "28 of 35 sessions are scorable in every declared market, and the 7 that are not are the Fridays" | same | the same three tapes | **no** - as above |
| "the one session on which the two endpoint rules disagree is named, not smoothed over" | same | the same three tapes | **no** - as above |
| "a scorable count is not an accuracy figure and the provisional floor stays provisional" | same | the same three tapes | **no** - as above |
| "the committed candidate reproduces from run-v1, the tape and the evidence bundles" | `tests/h1_candidate_dxy_cash.test.js` | `backtester/tmp/ftmo_dxy_cash_h1.csv` (770,380 bytes, sha256 `c68757cb...`, 10,052 bars, all three pinned in `ice.json`) | **no** - the candidate's data proof, not the engine |

None of the seven loads `run_store`, `execution_accounting`, `trade_path_run`, `layer1_engine/registry`, the page or
the n8n bundle, so none of them is evidence about the engine; that is the whole of the claim here. **Their
prerequisite is reproducible and authorised, not blocked in principle:** the tapes are produced by
`node scripts/fetch_oanda_outcome_tapes.js` and `node scripts/acquire_oanda_h1_series.js`, which read credentials from
the encrypted local store and never write them into the repository, and by the DXY.cash export whose size, digest and
bar count are pinned in `ice.json`. No fixture was fabricated to make them pass, no assertion was weakened, and no
private input was copied into public git. Status: **blocked in a pristine worktree until those commands are run; not
blocked for this engine's acceptance, and green in the canonical checkout.**

## E. Deployment

**E1. The Cloud pair was deployed, read back, exercised and left inactive.** This pass used the established
authorised bounded procedure - `node scripts/verify_usd_l1_test_selection.js --upload`, which PUTs the three pinned
children and the parent, activates the parent for its calls and deactivates it in a `finally` block - because the
controller and contracts changed and the committed bundle was therefore stale.

| Check | Evidence |
| --- | --- |
| Deployed source equals the checkout | `data/usd-layer1-backtester/n8n/cloud-deployed-source-20261210.json`: for each of `giGJKNQw5WLh1xbX` (challenger v0), `42sxXHScRvE3qSTX` (v1) and `kaWqy2iYIz8UzPRS` (fixture), every Code node's `jsCode` hashes to the local file's hash, and the deployed runtime declares `BUNDLE_SHA256 4488ec7425f35d20de493e1f89ef4d8acb9ab7c8c4f1730a0f89d6b40ffd5662` - the manifest's pin. Parent `89uk5JnPbWPL5lGD`, `active: false` after the run |
| The changed path executed | `data/usd-layer1-backtester/n8n/test-selection-verification-20261210.json`, verdict **pass**: `tests=four_markets` scored the agreed four (EURUSD, XAUUSD, BTCUSD, NAS100) plus three broader markets recorded apart, and `tests=l2l_full_5r,l2l_half_3r` returned no market result with both modules `blocked_on_history` - the engine declining to trade without a tape and a ladder, on the deployed pair |
| A candidate claim is refused without approved rules | `data/usd-layer1-backtester/n8n/cloud-candidate-refusal-20261210.json`, parent execution **7811** (status `error`): "this run may only make the proxy claim: the candidate's rule evidence is not available to the n8n Cloud runtime, so a candidate claim is refused rather than reported as a proxy result". No proxy number is returned under the candidate's name |
| The deployed engine reproduces the committed call | `data/usd-layer1-backtester/n8n/cloud-parity-readback-20261210.json`, execution **7816**: `2024-01-10`, challenger v1, fresh `BULLISH / 2 / 2.5` equals the committed `run-v1.json` row exactly |
| Nothing is left running | the parent is read back as `active: false` after the last call, and its webhook only exists while it is active |

**E2. `verified_at` - what the two artefacts actually publish.** Both were investigated rather than stamped.

| Artefact | The contract | What is true |
| --- | --- | --- |
| `data/usd-layer1-backtester/parity-v1.json` | `BACKTEST_ENGINE_V2_STATUS_CONTRACT.md` §1: timestamp field "none published (`verified_at: null`)" | the artefact carries no `verified_at` field by design, so the page prints "read - no timestamp published", which is accurate. A **deployed read-back now exists** (E1, execution 7816, one morning, one model) and is committed beside the artefact. A stamp covering all 725 mornings and all three models is not claimed: that is a full deployed sweep, not this pass |
| `data/usd-layer1-backtester/model-comparison-v1.json` | same contract row | the artefact is committed and carries no timestamp field; it is a model-to-model comparison, and nothing in this pass changed any model, so there is nothing new to verify |

No timestamp was written into either artefact: adding a field the producer does not emit would break the contract
the page reads, and writing a value into a field that does not exist is not a receipt. The evidence lives beside
them, at the three paths above, and is referenced here.

**E3. The deployed pair is behind the merged repository again, and that is reported rather than repaired.** The
procedure in E1 shipped the bundle that pinned the controller as it stood at 09:22Z. Two merges changed that controller
afterwards (#100/#101, the arming scope among them), and this pass changes it again, so three different bundles are now
in play:

| Bundle | Value | Where it comes from |
| --- | --- | --- |
| Observed deployed | `4488ec74…` | `n8n/cloud-deployed-source-20261210.json` (captured 2026-12-10T09:22:25Z, children `giGJKNQw5WLh1xbX`, `42sxXHScRvE3qSTX`, `kaWqy2iYIz8UzPRS`); the same hash is the bundle the 15:55Z engine-controller probe ran against |
| Merged at `main` before this pass | `96049572…` | `automation/n8n/usd-l1-cloud-workflows.manifest.json` at #101 and then #103 |
| Rebuilt with this pass | `b81c7088…` | `node scripts/build_usd_l1_n8n_cloud_workflows.js`, which is deterministic and whose output `tests/usd_l1_n8n_cloud_workflows.test.js` now checks (11/11). The controller is a bundle source, so the manifest has to move with it |

Nothing was deployed in this pass. `automation/n8n` having a clean working tree is not evidence of a deployment - the
tree is clean precisely because the bundle was rebuilt and committed, not uploaded. Closing the gap is one command,
`node scripts/verify_usd_l1_test_selection.js --upload`, which reads `N8N_BASE_URL`/`N8N_API_KEY` from the local
encrypted store and writes a fresh capture; it was left to the owner because it would ship a controller this pass
changed to the live research pair, and the deployment record (E1) is the owner's artefact, not a side effect of an
engine merge. The parity statements above stay scoped to `4488ec74…` until that runs.


## F. Merge and delivery identity

| Item | Value |
| --- | --- |
| Branch | `codex/challenger-input-consumer` |
| Base merged in | `origin/main` at `0ffb966ec` ("data-gatherer: quote the register's own DXY wording, and stop calling a proxy a closure (#87)") |
| Merge commit on the branch | `dd69b0d26` |
| Engine work commit | `1345151f2` ("engine: one account per run, money with a currency, and the page that drives it") |
| Pull request | **#88**, `codex/challenger-input-consumer` -> `main`, merged 2026-12-10T09:20:11Z |
| **Authoritative `main` after the merge** | **`fddb1c25fb90b496eb0bf4202533c7c6f717caa2`** - "engine: one account per run, money with a currency, and the page that drives it (#88)" |
| Deployment evidence | PR #89 (`data/usd-layer1-backtester/n8n/cloud-*-20261210.json`, this section) |

The first version of this table claimed the merge had reached `main` when it had not: `git branch -r --contains
6fcb0d255` returned nothing, so the merge lived only on `codex/challenger-input-consumer`. That is corrected here
with the identities above, and `git --no-pager log --oneline origin/main` now reads:

```
fddb1c25f engine: one account per run, money with a currency, and the page that drives it (#88)
58f4c941d live-trading: publish the cTrader copier read for 2026-12-10T09:10:22.909Z, data file only
```

Two things that landed with it, stated so a reader is not surprised: the branch also carried the live-trading
lane's own commits `5f754d654` and `679f85e3b` (the FTMO 2 replacement deploy record and its read-back), which are
committed work by the same repository owner and were not changed by this pass.

## G. The related test failures, resolved

The 22 assertions that were failing at `HEAD` in `tests/l2l_strategy.test.js` (15) and `tests/l2l_half_grid.test.js`
(7) - `tests/l2l_levels.test.js` was green, 50/50 - were **obsolete expectations, not defective code**. They were
written for the pre-reclaim reading (a single close past a level confirms), while the module now implements the
owner's three-leg reclaim, documented in `docs/live-trading/LIVE_L2L_BLIND_RULESET.md` §4-§5 and
`L2L_DEVIATION_AUDIT_20261113.md`:

> `99 -> 98 -> 101` at a line of 100 -> **nothing**. The line was only ever approached from the far side, so it was
> never held: a first crossing, not a reclaim.
> A reclaim has three legs, and every leg is a closed M5 candle's close, on one symbol, at one watched line: held,
> left, reclaimed.

## H. What was run for this pass

| Check | Result |
| --- | --- |
| `tests/execution_accounting.test.js` | 14/14 (same-currency, cross-currency, missing conversion, rate binding, carry, refusal) |
| `backtester/tests/layer1_engine_trade_paths.test.js` | 10/10 (two-morning period, two modules, currency, refusal, save/reopen) |
| `backtester/tests/layer1_engine_registry.test.js` | 5/5, including both committed records reproducing byte for byte |
| `layer1_engine_analysis`, `layer1_engine_journey`, `test_modules` | 22/22 unchanged |
| `tests/l2l_strategy`, `tests/l2l_half_grid`, `tests/l2l_levels` | 38/38, 12/12, 50/50 |
| `backtester/tests/backtest_engine_v2.run.browser.test.js` (Chromium) | 3/3 - the page drives the engine, and the static copy renders the published register |
| `tests/engine_publish.test.js` | **11/11** - the published run reproduces, no machine path leaks, one entry per run, a stale index fails, the workflow is a dispatch with no secret, the page reads the register *and its script reads `index.json` on load with no invented figure*, a research record is refused before a directory or document is written, each eligibility rule refuses on its own while the committed record passes all of them, a saved record republished through the gate *is* the committed run, the CLI refuses with exit `2` and a `publication_refused` list, and the workflow's branch guard, publication re-check and two kinds of cancellation are the ones described in `K` |
| `scripts/verify_usd_l1_changed_paths.js` | 45 checks, 0 failed - the simulation, the conversion and the carry re-derived locally; the deployed runtime walks nothing |
| `scripts/capture_usd_l1_fresh_call.js --date 2024-01-10` + `prove_usd_l1_fresh_call.js --write` | execution **7818** captured, proof rebuilt against `bundle_sha256 4488ec74...`; `tests/usd_l1_fresh_call.test.js` 7/7 |
| `backtest_engine_v2.browser.test.js` + `backtest_engine_v2.build_tree.browser.test.js` (Chromium) | 23/23 - the drawing still presents, at five widths including 390px |
| `npm run test:unit` | 1863 tests, 1843 pass, 16 pre-existing failures |
| `report:layer1:check`, `screen:backtesting:check`, `check:usd-l1-market-readiness` | all reproduce |
| `npm run build:usd-l1-n8n` | bundle rebuilt deterministically, `BUNDLE_SHA256 4488ec74...` |
| `node scripts/verify_usd_l1_test_selection.js --upload` | deployed the three children and the parent, two bounded calls, verdict **pass**, parent deactivated; transcript `data/usd-layer1-backtester/n8n/test-selection-verification-20261210.json` |
| Deployed-source read-back | all Code nodes byte-identical to the checkout; `cloud-deployed-source-20261210.json` |
| Candidate refusal on the deployed pair | execution **7811** refused the claim with its reason; `cloud-candidate-refusal-20261210.json` |
| Deployed parity read-back | execution **7816** reproduces `run-v1.json`'s `2024-01-10` challenger v1 call; `cloud-parity-readback-20261210.json` |
| The fresh-call proof is rebuilt against the deployed bundle | execution **7818** (children 7819, 7820) captured by `scripts/capture_usd_l1_fresh_call.js` and written into `fresh-call-v1.json` by `scripts/prove_usd_l1_fresh_call.js --write`: the proof now names `bundle_sha256 4488ec74...` and an execution that actually ran it, instead of the pre-change `70ec9b3a...`; parent deactivated afterwards |
| What the deployed pair does with a tape | `cloud-changed-paths-20261210.json` (legs 2 and 3 of `scripts/verify_usd_l1_changed_paths.js`): asked over a morning that carries a tape - locally through the deployed bundle's own source, and live through the webhook (**execution 7830**, child 7832, parent deactivated after) - the deployed runtime returns `state: scored` and no `trade_paths`, no `closing_equity` and no `account_currency`. Verdict 45 checks, 0 failed - see `L` |
| The published route, exercised end to end | dispatch **48531526875** (`engine-run`, `usd-engine-demo`, `four_markets`) completed green, ran `publish_engine_run.js`, and committed **`dd74a978d`** - "engine: publish the usd-engine-demo run 370be61a7351234a from dispatch 48531526875 [skip ci]" - to `main`. GitHub Pages then served `engine-runs/index.json` with **two** runs, the first carrying `source.kind: dispatch, source.run_id: 48531526875`; a headless read of the live page returned HTTP 200, `data-run-state="detached"` with every panel control disabled, **2** published-runs rows (the second showing `103583.72 GBP` and `105718.09 GBP`), each row's reopen and analysis reported as reproduced and reconciled, and **0** page errors |

## I. Where the guide is

- Onboarding, run guide, refusal ladder and the new page/API connection:
  `docs/dashboard-design/ENGINE_CLI_DECLARATIONS_20261210.md` (§3 run guide and exit contract, §4 refusal ladder, §7
  new-currency checklist, §10 adding a tape asset, §11 the page's engine panel and its endpoints).
- The execution route an operator actually walks: §K of this file (the route as answers, the call path of one
  dispatch, the publication gate and where a different Layer 1 would arrive) and §N (the same route as numbered
  steps, with the exit codes).
- This table: `docs/dashboard-design/ENGINE_ACCEPTANCE_20261210.md`.
- The page's own contract: `docs/dashboard-design/BACKTEST_ENGINE_V2_STATUS_CONTRACT.md`.

## J. What remains outside this lane

Grouped the way `D` now separates them, so a reader can see which one is holding which thing:

| Deliverable | Owner | Where the engine receives it | Blocks the currently selected USD tests? |
| --- | --- | --- | --- |
| The trigger mapping for tests 3 and 4 (`C1`) - how a closed-M5 reclaim is read on a historical tape, at which moment a line is armed, and whether a run scores every line or the session's one deviation | research owner | a dataset's `trade_paths[market].setups[]`, one `{entry, stop}` per armed line. The engine checks only that the `entry` is one of the rule's ladder lines (`entry_not_on_ladder` refuses the rest), then derives the target at `risk x 5` (`x 3` on the half grid) - so a `stop` declared one fifth of the entry-to-next-line distance *is* the approved geometry, and the engine never looks the next line up itself | yes, for tests 3 and 4 only |
| The candidate's own rule and approval (`C2`) | research owner | a registered rule artefact with an approval and a digest, read by the scoring gate; until then a `candidate` claim is refused | yes, for a `candidate` claim - never for a `proxy` run |
| The distribution decision for XAG / WTI / GBP (`C3`) | research owner | the market matrix's `outcome_units` and the screen's readiness cells | **no** - those three are broader-matrix markets, recorded apart from the agreed four |
| A 5-minute **bid/ask** tape, per instrument and per session (`D1`) | data lane | `session.trade_paths[market].candles` | yes, for tests 3 and 4 |
| A ladder marked **before** the session it prices (`D2`) | data lane | `session.trade_paths[market].levels` + `.setups[]` | yes, for tests 3 and 4 |
| The 42 sessions with no admissible 05:00 read (`D3`) | data lane | the DXY series test 1 reads | no - test 1 is already scored on the 479 that are priced, and the gap is named |
| The H.10 tail, captured but not imported (`D4`) | data lane | the DXY series a reconstruction reads | no for the current run; yes for a reconstruction that needs the tail |
| Stamped prints for the `receipted` gate (`D6`) | data lane | `session.input_meta[][observed_at]` | no - `structural` is the default mode and is complete; `receipted` is an opt-in stricter gate |
| A full deployed parity sweep (`E2`) | ops / this lane, on request | `run-v1.json` versus the deployed pair; one morning is verified today (executions 7816, 7818) | no - it is coverage, not a rule |

## K. The user execution route, stated

The panel on `backtest-engine-v2.html` drives the engine from a browser, and it does so by calling
`scripts/serve_engine_control_room.js` on the machine reading the page. That is why the published copy used to be
`detached`: GitHub Pages serves files and runs no Node. This pass added the missing half rather than describing it.

| Question | Answer, as published |
| --- | --- |
| Page URL | `https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtest-engine-v2.html` |
| Select | **yes** - the *Published runs* block lists every published run with its asset, dataset, tests, period, state, claim and closing balances, read from `data/usd-layer1-backtester/engine-runs/index.json`. The *interactive* select (asset -> dataset -> test modules) is the dispatch form, whose inputs are the same three declarations |
| Start | **yes** - the `engine-run` dispatch form: `https://github.com/kevincreedycars-debug/trading-agent-dashboard/actions/workflows/engine-run.yml`. Choosing *Run workflow* is the authorisation; there is no endpoint to call and no token to paste |
| Monitor | **yes** - the dispatch's live log and job summary, and afterwards the row on the page |
| Cancel | **two different things, and the difference is stated rather than blurred**. GitHub's *Cancel workflow* is a **GitHub-level cancellation**: it kills the job, and this route claims nothing about what a killed job left on disk - no record, no index entry. The engine's own **cooperative stop** is `abort_after N` (`--abort-after`), which finishes the morning it is in, saves the record as `state: cancelled` with everything completed so far, and publishes it if the dispatch asked to publish. Only the second promises a partial record, and `engine_publish.test.js` asserts both are described in the workflow |
| Save | **yes, automatically** - the job commits `<run_id>/record.json`, `<run_id>/reopen.json`, `<run_id>/analysis.json` and one index entry under `data/usd-layer1-backtester/engine-runs/` |
| Reopen | **yes** - the page links each run's `reopen.json`, which is `run_l1_engine.js --open` over the saved record: `identity_reproduces` and `complete` are the engine's own answers |
| Analyse | **yes** - the page links `analysis.json`, which is `--analyse` over the same record, with `reconciliation.matches` over the ten compared counts |
| Which service executes? | exactly three steps, and no fourth. **GitHub Actions** (`engine-run`, `ubuntu-latest`, Node 22) runs **`scripts/publish_engine_run.js`**, which runs the engine's own command line **`backtester/scripts/run_l1_engine.js`**, which resolves the asset in **`backtester/lib/layer1_engine/registry.js`** and calls that asset's **registered adapter** - `demo_model.js`, `chf_demo_model.js` or `tape_demo_model.js` - before `run_store.executeRun` walks the tests, the trade paths, the currencies and the carry over it. For the interactive panel, **`scripts/serve_engine_control_room.js`** on the reader's machine calls the same functions |
| Which half of the architecture is that? | **the controller and the engine, not the deployed decision workflow.** The trade simulation, the currency conversion and the account carry are Node in this repository under `run_store.executeRun`; the **deployed n8n Layer 1 pair is not called** by a dispatch and is not claimed to cover them (`--live` legs 2 and 3: execution 7830 returns `state: scored` with no `trade_paths`, no `closing_equity`, no `account_currency`). Layer 1 stays the swappable half: the route reaches it **only through the adapter seam the registry declares**, and the adapter it reaches today is the committed fixture one, so a dispatch demonstrates the controller, the engine and the publication path on synthetic data and exercises no deployed model |
| Is the deployed Layer 1 pair connected to the engine at all? | **yes, by an explicit local probe, not by a dispatch.** `backtester/scripts/run_engine_n8n_probe.js --fetch` activated the parent for one bounded call - parent execution **7834**, child **7837**, `fixture_constant`, `2024-01-10` - and closed the webhook afterwards. Binding the answer gives run **`0b1619d595313e59`**, which names the deployed model `usd-layer1-fixture-constant-v0`, its bundle `4488ec74…`, the decision instant `2026-12-10T15:55:49.873Z`, both executions and the input join. The run is saved to a temporary directory and not published. The dispatch still reaches only fixture adapters; the two routes are deliberately separate. |
| Where are results persisted? | In the repository, under `data/usd-layer1-backtester/engine-runs/`, and therefore on GitHub Pages; the interactive panel writes to its `--run-dir` (default `backtester/fixtures/engine-demo/runs`) |
| Does this need a local process? | For select / start / monitor / cancel / save / reopen / analyse on the published page: **no**. For the panel's own live progress, cancel, save, reopen and analyse buttons: **yes**, the preview server - unchanged, and stated on the page |
| Has the route been exercised, not just built? | **yes** - dispatch **48531526875** (`usd-engine-demo`, `four_markets`) ran green, committed **`dd74a978d`** with run `370be61a7351234a`, and the live page then read two runs, showed `103583.72 GBP` / `105718.09 GBP` for the tape run, and reported `0` page errors while its own controls stayed disabled |

### The call path of one dispatched run, in the order it happens

| # | What runs | Where it is written | What it refuses |
| --- | --- | --- | --- |
| 1 | The dispatch form: `asset`, `dataset`, `tests`, `validation`, `abort_after`, `publish` | `.github/workflows/engine-run.yml` inputs | nothing - the choices offered are the declarations, so an asset or a module that was never registered is not on the list |
| 2 | **Refuse to publish off the branch the page reads** | the same file, `github.event.repository.default_branch` | a dispatch that asks to publish from a side branch, *before* the engine runs and before anything is written - a commit that looks published and is not is worse than no commit |
| 3 | `node scripts/publish_engine_run.js --asset ... --dataset ... --validation ... [--tests ...] [--abort-after ...]` | `scripts/publish_engine_run.js` | an input outside the three declared assets, a dataset the asset does not register, a module the asset does not declare |
| 4 | `backtester/scripts/run_l1_engine.js` → `registry.resolveRun` → the asset's **registered adapter** → `run_store.executeRun` | `backtester/lib/layer1_engine/registry.js`, `backtester/lib/usd_layer1_backtester/run_store.js`, `backtester/lib/layer1_engine/trade_path_run.js`, `lib/layer1_backtesting/l2l_simulation.js`, `lib/layer1_backtesting/execution_accounting.js` | a registration that would relabel a dataset, a pairing the store refuses, a setup the ladder does not carry, money with no declared conversion |
| 5 | Save, reopen and analyse, through the publication gate | `scripts/publish_engine_run.js` (`publicationProblems`, `publish`) | any record that is not synthetic, does not read a committed fixture, or does not withhold publication - the gate runs **before** a single document is written |
| 6 | **Re-check the written record against the publication gate**, then `git add`, commit, push | `.github/workflows/engine-run.yml` | a record that became ineligible between steps 5 and 6, and an index that does not list the run - both before `git add`, so a refused run leaves the branch untouched |

Step 6's commit message names the run and the dispatch (`engine: publish the <asset> run <run_id> from dispatch
<dispatch> [skip ci]`, where `<dispatch>` is `github.run_id`), so the Pages rebuild and the record are the same event.
`publish: false` runs step 4 alone: the engine executes and prints, and nothing is written - a rehearsal that cannot
be mistaken for a published result.

### Publication controls, stated as the gate

A dispatched run may publish **only** a synthetic demonstration over a committed fixture. The publisher's gate
returns a code per reason, and each one is asserted alone by `tests/engine_publish.test.js`, so a refusal names a
fact rather than a sentence:

| Code | Refuses |
| --- | --- |
| `not_synthetic` | a record whose top-level `labels.synthetic` is not `true` |
| `backtest_not_synthetic` | a record whose own backtest identity is not synthetic (and, separately, one that claims `production`) |
| `dataset_not_synthetic` | a dataset that is not declared synthetic |
| `dataset_not_a_committed_fixture` | a dataset path outside `backtester/fixtures/` - so a tape under `backtester/tmp/` can never be published, whatever the record says |
| `publication_not_withheld` | a record whose `scoring.published` is not `false`, i.e. one that asks to be read as a published result |
| `record_carries_candles` | a record carrying a price tape inside `decisions` - the committed records carry the fixture's *input values*, never a candle array and never licensed data |
| `out_of_tree` | an output directory that is neither the published directory nor a temporary directory *outside the checkout* - so a caller cannot write this route's files into `docs/`, a fixture tree or a checkout beside it, and a checkout that itself sits under the temporary directory (a CI container, or a verification worktree) does not exempt its own tree |

The record itself is the evidence: `identity.dataset.path` and its digest, the ten compared counts in
`analysis.json`'s `reconciliation`, and `reopen.json`'s `identity_reproduces`. Nothing in the published tree is a
claim the repository cannot re-derive; `scripts/verify_usd_l1_changed_paths.js` leg 1 re-derives every figure in
the committed tape record from prices, lots and the declared rates.

### Where a different Layer 1 would arrive

Layer 1 is the **decision workflow** - the half that holds a rule - and the controller is the half that holds none.
The seam is `registry.registerAsset({ adapter })`: an asset declares a loader, and everything downstream (the run,
the identity digest, the save, the reopen, the analysis) reads the declaration instead of a constant inside a script.
A run of a *different* Layer 1 - the deployed n8n pair, or a future approved rule artefact - arrives as **another
registered adapter**, not as a change to the controller. What it does not do is arrive silently: a research asset
needs an executable rule set and an approved claim, and neither exists yet (`C2`), which is why the three committed
registrations are all `kind: "fixture"` with `published: false` and none is listed in `model_registry.js`.

### Why a dispatch, and not an endpoint the page posts to

A button on the published page that runs the engine would need a server the page can reach, a credential to protect
it, and an authentication story for an endpoint that executes code on request. The repository already has an
authenticated execution authority whose every run leaves a log, so the route above adds no endpoint and no secret.
Authorisation is repository write access, which GitHub enforces before the job starts; nothing in the workflow can be
reached without it.

## L. The changed paths, deployed and local

`scripts/verify_usd_l1_changed_paths.js` answers the question in three legs; its verdict is **45 checks, 0 failed**
(`data/usd-layer1-backtester/n8n/cloud-changed-paths-20261210.json`):

| Leg | What it establishes | How |
| --- | --- | --- |
| 1. Local | trade simulation, currency conversion and the period carry **work**, and every figure can be re-derived | the engine runs `usd-tape-demo` and the script recomputes each row from prices, lots and the declared rate: `gross = abs(exit - entry) x lots x contract`, `net = gross - cost`, `net_account = net / rate`, `equity_after = opening + net_account`, and each morning opening on the previous close. Closes at **103,583.72** and **105,718.09 GBP** from 100,000, at 1.25 then 1.30 |
| 2. Bundle | the **deployed source** reports the path state and walks nothing | `automation/n8n/usd-l1-cloud-runtime.js` - whose `BUNDLE_SHA256` equals the deployment manifest's pin - is asked the same morning as leg 1 with a tape attached: the call and the state match the checkout's controller, `trade_paths` is absent, and no `closing_equity`, `net_account` or `account_currency` appears anywhere in the answer |
| 3. Live (`--live`) | the **deployed pair** answers the same way | one POST of that morning, as a dataset URL, to the deployed webhook: **parent execution 7830, child 7832** - `2024-01-10`, challenger v1, `allowed`, `BULLISH / 2`, `l2l_full_5r=scored`, `l2l_half_3r=scored`, **no** `trade_paths` block, no monetary field, `bundle_sha256 4488ec74...`, parent deactivated afterwards. Four checks applied to the response itself, all pass |

The boundary, in one sentence: **the deployed n8n pair computes the call, the conviction and each module's state;
the trade simulation, the currency conversion and the period account carry execute in Node under
`run_store.executeRun`, reached by `run_l1_engine.js` - from the control room, the CLI or the `engine-run` dispatch -
and the Cloud pair is not claimed to cover them.**

## M. Final acceptance statements

Each statement is given its own verdict, because they are four different claims and blurring them is what made the
earlier version read as one.

| Statement | Verdict | The exact remaining gap |
| --- | --- | --- |
| **Engine functionality** (the controller, the trade path, the currencies, the carry, the record, the reopen, the analysis) | **yes, ready** | none in this lane: A1-A20 hold; the only stated limits are the labelled fixture cost schedule, the refusal of money without a declared conversion, and the documented rule running on a fixture rather than on real history |
| **User-accessible visual execution** | **yes, as a handoff, not a remote control panel** | the published page reads the register and now states the exact dispatch command for the chosen declaration - including the arming scope, which it requires for a selection that runs the documented rule rather than defaulting - deep-links the local panel with that declaration (and scope) in the query, and re-reads the register after a dispatch (`journey.json`, `build_engine_journey.js`, `backtest-engine-v2-journey.js`). Starting a run is the `engine-run` dispatch (GitHub Actions, Node 22); the panel's own *live* progress stays local and needs `npm run preview:engine`. There is no unsecured execution endpoint, and the page says so |
| **Integrated control from the hosted page** (choose, press, watch progress, cancel, read the result - on the published host) | **no, and still open** | the hosted page generates a command and a local deep link; it cannot start, cancel or watch a run itself, because GitHub Pages is static and the repository deliberately holds no execution endpoint. The arming selector closes the *parameter* half of the gap - the handoff can now name a scope and the local room runs it - and it does not close the control half. Closing that needs an authenticated execution surface with a kill switch and an audit trail, which is a deployment decision, not a page change |
| **The documented L2L reclaim executes** | **yes, on a labelled acceptance fixture** | `l2l_reclaim.js` version `l2l-reclaim-backtest-v1`, asset `usd-documented-l2l`: held/left/reclaimed on closed M5, limit only after the arming close, next line as target, reward/5 (reward/3 on the half grid) stop, session bound, cancel-before-fill. Nine tests compute the expectation independently. It is a fixture proof, not a distribution or edge claim |
| **A synthetic demonstration, executable in public** | **yes, demonstrated** | none: dispatch **48531526875** ran green and committed **`dd74a978d`** (run `370be61a7351234a`), the live page then read two runs with `0` page errors, and `usd-tape-demo` executes both frozen path mechanics on its committed tape fixture |
| **A real USD candidate runnable** | **no, and not claimed** | a `candidate` claim stays refused until the research owner supplies the approved rule (`C2`). A real documented-reclaim run is blocked by **D1** (an M5 bid/ask tape) and **D2** (a ladder archived before the session); the one strategy-semantics choice still open is the arming scope (`C1`: per line or one setup per pair). XAG/WTI/GBP (`C3`), the 42-session DXY gap (`D3`), the H.10 tail (`D4`) and stamped prints (`D6`) do **not** block the selected USD tests |
| **Changed deployed paths verified** | **yes, at the stated boundary** | the deployed pair answers the call and the state and returns no execution, account or currency (45 checks, legs 1-3, the third live on execution 7830); the simulation, conversion and carry are verified in the service that executes them and are **not** claimed as Cloud coverage |

### Per test, what is executable today and what is not

That "a real candidate is not runnable" is not uniform - it is a different blocker per test, and a reader deciding
what to do next needs the split rather than the verdict.

| Test | On the committed synthetic fixtures | On real history | The exact blocker for a real run |
| --- | --- | --- | --- |
| 1. `dxy_direction_broker_cfd` | **executes** (`usd-engine-demo`, eight synthetic sessions) | **already scored** on the 479 DXY-priced sessions of `run-v1`; the challenger and parity read-backs reproduce it | only the named 42-session 05:00 gap (`D3`), which is arithmetic and is reported, not hidden - the test is not blocked |
| 2. `four_markets` | **executes** (`usd-engine-demo`, agreed markets EURUSD / XAUUSD / BTCUSD / NAS100) | **scored** on run-v1; XAG/WTI/GBP sit in the broader matrix and are recorded apart, never pooled with the agreed four | nothing for the agreed four. `C3` (the distribution decision) touches only the three broader markets |
| 3. `l2l_full_5r` | **executes** on `usd-tape-demo` - two synthetic mornings, one 5R target and one stop, both re-derived by `verify_usd_l1_changed_paths.js` | `blocked_on_history`: 0 usable sessions | **D1** (an M5 bid/ask tape), **D2** (a pre-session ladder), **C1** (the closed-M5 reclaim on that tape, the arming moment, and one line versus every line). The geometry itself is *not* missing: 1R = (target - entry) / 5 |
| 4. `l2l_half_3r` | **executes** on `usd-tape-demo`, including every adjacent midpoint | `blocked_on_history`: 0 usable sessions | the same three as test 3, plus the fact that lane 2 is `enabled: false` on the account until it exists and the wording is answered - the *backtest* geometry is documented (`--r-multiple 3`), the *live* enablement is not given |

### The exact unresolved question, restated

The earlier version of this section asked it as: *which line is armed - the nearest to the 05:00 price, the first
traded through, a line the call selects, or all of them - and against which line is the stop placed - one step on the
ladder, one R, or the previous session's extreme?* **That framing was wrong on the stop and wrong on the choices.**
The strategy record answers the stop (a fifth of the entry-to-target distance, a third on the half grid) and it
answers which line (the one that deviated and was reclaimed, and it stays that line while the trade stands); it does
not offer "the nearest line", "the first traded through" or "the previous session's extreme" as alternatives, and
neither does anything else in the record. The question that actually remains is the three-part one in `C1`:

> **1.** On a tape that does not carry many closed 5-minute candles - the engine's fixture has four per morning, and
> the real archive is three sessions in a git-ignored directory - what completes the deviation the rule names, given
> that a wick through is explicitly *not* confirmation?
> **2.** At which moment does a line become armed, and therefore how does a dataset declare it, when a dataset's
> `setups[]` today carries only `{entry, stop}`?
> **3.** Does a backtest score every declared line independently (a distribution over lines, which is what the engine
> does) or the one deviation the rule would have taken per session (the strategy)?

What is already decided, so the answer need not re-open it: the geometry (entry at the deviated level, the next marked
line as the target, risk = reward / 5 for `l2l_full_5r` and / 3 for `l2l_half_3r`) and the conservative resolution
rules (a stop before a target on a contested candle, a gap through the stop exits at the open, an unfilled path is not
a trade). What is not decided is how the trigger is read on a historical tape and when a line is armed - which is why
the engine takes both `{entry, stop}` from a dataset and refuses to choose a line.

References, so this needs no further hunt: `C1` above (the document-by-document search, and *why* the live deviation
rule is not imported into the backtest as-is), `docs/live-trading/STRATEGY_LIVE.md` §10 and §40 (the approved rule in
the user's own words), `docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md` §1-§2 (the deviation sequence),
`docs/live-trading/SECOND_LANE_HALF_L2L.md` §1 (the half grid and the third), `lib/layer1_backtesting/l2l_simulation.js`
(the geometry and the resolution rules), `backtester/lib/usd_layer1_backtester/contracts.js` (`TESTS` 3 and 4,
`ACCOUNT.position_limits`), and `backtester/lib/layer1_engine/trade_path_run.js` (where the answer is consumed: one
`{entry, stop}` per armed line).

### What the deviation rule changed in the shared fixtures, and what was left to the other lane

So the fixtures were rebuilt to carry the held leg the rule requires, and **no assertion was weakened or removed**:

- `barsEndingAt` in `l2l_strategy.test.js` now emits `held -> excursion -> reclaim`, and `barsReclaiming(level, side)`
  in `l2l_half_grid.test.js` replaces the two-close crossing. The reclaimed level, the entry, the target, the 1R stop,
  the midpoints and the 1/3 and 1/5 ratios are all asserted exactly as before.
- The three `crossedSince` cases were given the held leg as well, and now also assert the `deviation` block
  (`left`, `bar`, `excursion`) the reader is shown. The window, the one-point grid margin and the forming-candle cases
  keep their original intent.
- Two cases gained assertions they did not have: the stale-block case now pins that the judged legs are the two in
  the confirming candle's own session, and the "two lines at once" case pins that the reclaim is of 85000.

Result: `l2l_strategy` 38/38, `l2l_half_grid` 12/12, `l2l_levels` 50/50.

**Deliberately not touched:** `tests/live_trading_lane2.test.js` (10) and `tests/live_trading_deviation_sequence.test.js`
(1) fail at `HEAD` for the *same* reason - their fixtures are first crossings - and they belong to the live-trading
lane, which owns those files and is working in them. A fixture change there fixed 9 of the 10 and perturbed the
tenth's day-count assertion, so it was reverted rather than left half-right. They are recorded here as that lane's
open work, with the cause named. Also pre-existing and outside this lane: `tests/data_gatherer_n8n_workflow.test.js` (3,
that lane's bundle). `tests/usd_l1_fresh_call.test.js` (2) was **this** lane's and is closed above in `B`: the proof
artefact was stale against the changed bundle and has been rebuilt from a new captured execution.

Full local unit suite at this commit: **1863 tests, 1843 pass, 16 fail, 4 skipped** - and all 16 are the pre-existing
failures named above. Before this pass the same suite had 38.

## N. The operator's guide, in the order a person uses it

`K` states the route as a table of answers; this is the same route walked as steps, so an operator does not have to
assemble it from the table. Every step names what it can refuse, because a refusal is the outcome that needs a
decision.

**1. See what has been run.** Open
`https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtest-engine-v2.html` and read the *Published
runs* block. One row per published run, read from `data/usd-layer1-backtester/engine-runs/index.json`: asset key,
dataset, the test modules that ran, the period, the final state, the claim, and each published balance. The panel's
own controls stay disabled on the published copy (`data-run-state="detached"`) - that is by design, not a fault: the
page reads artefacts and computes nothing. Each row links its `reopen.json` and `analysis.json`.

**2. Start one.** Open
`https://github.com/kevincreedycars-debug/trading-agent-dashboard/actions/workflows/engine-run.yml`, press *Run
workflow*, and choose:

| Input | What to choose for a demonstration | What a wrong choice does |
| --- | --- | --- |
| `asset` | `usd-tape-demo` - the only registered asset whose dataset carries a tape, so both path rules execute | a key that is not registered is not on the list; the form cannot offer one |
| `dataset` | `standard` (the `dst` variant exists only on `chf-engine-demo`) | a dataset the asset does not register is refused by the registry, naming what it does register |
| `tests` | `asset default` | a module the asset does not declare is refused, never substituted or defaulted |
| `validation` | `structural` | `receipted` refuses loudly where a print has no stamp - correct, and not a defect |
| `abort_after` | leave blank for the whole period | a number stops after that many mornings and saves the record as `cancelled` |
| `publish` | `true` (to publish) | `false` rehearses: the engine runs and prints, and nothing is written |

Pressing *Run workflow* **is** the authorisation: repository write access, no token to paste, no endpoint to call.

**3. Watch it.** The job log runs in the order of `K`'s call path: the branch guard, then the engine, then the
re-check, then the commit. For a published run the job summary carries one JSON block - `run_id`, `checked`, `out`,
`published_runs`, the `eligibility` (`eligible`, `basis`) and the index `entry` (asset, tests, state, labels,
accounting) - so the run's identity is readable without opening the log. A rehearsal (`publish: false`) carries the
engine's own `run_id` and nothing else, because the publisher's fields do not exist when nothing was published.

**4. Cancel, if you must.** *Cancel workflow* kills the job; assume it leaves nothing behind. To keep a partial
record, dispatch again with `abort_after N` - that is the engine's cooperative stop and the only cancellation this
route promises a record from.

**5. Read the result.** After the job, the run has three documents under
`data/usd-layer1-backtester/engine-runs/<run_id>/`:

| Document | What to read first |
| --- | --- |
| `record.json` | `identity` (the dataset path, its digest, the adapter) and `labels` - the record states what ran and whether it may be published. The reason it was admitted at all is the publisher's `eligibility.basis`, which is printed in the job summary and in the publisher's own output; it is not written into the record |
| `reopen.json` | `reopen.identity_reproduces` - the engine recomputed the identity from the record alone; `complete` states whether the run reached its end |
| `analysis.json` | `reconciliation.matches` and the ten compared counts - the analysis either reconciles or names what did not |

**6. Publish a record you already have.** A record saved locally goes through the same gate:
`node scripts/publish_engine_run.js --record <record.json> [--out <dir>]`. It is the same `publish()` the dispatch
calls, so it writes exactly what the dispatch would write and refuses exactly what the dispatch would refuse;
`tests/engine_publish.test.js` asserts that the committed tape record republished this way reproduces the committed
`run_id`.

**7. Verify what is published without trusting it.**
`node scripts/publish_engine_run.js --check --asset usd-tape-demo` recomputes the declaration and compares it with the
committed files and the index entry; a stale published run fails. `node scripts/verify_usd_l1_changed_paths.js`
re-derives every figure of the committed tape record from prices, lots and the declared rates.

**8. Run the same thing without GitHub** (the interactive route, unchanged): `npm run preview:engine` serves
`scripts/serve_engine_control_room.js`, and the page's own panel then has live progress, cancel, save, reopen and
analyse. The CLI equivalents are `node backtester/scripts/run_l1_engine.js --asset <key> [--tests ...]`,
`--open <record>` and `--analyse <record>`.

**Exit codes, because a refusal must be distinguishable from a failure:**

| Code | Meaning | Where it comes from |
| --- | --- | --- |
| `0` | the run was published, or `--check` agreed with the committed files | `publish()` / `checkRun()` |
| `1` | `--check` disagreed: a stale document, an index that does not list the run, a reconciliation mismatch, or a reopen that does not reproduce the identity | `checkRun()`, printed as `ok: false` with `problems[]` |
| `2` | `publication_refused` - an ineligible record, with every reason in `problems[]`; `bad_argument` - a flag that cannot be honoured; `publish_refused` - the engine's own CLI refused the run (see `ENGINE_CLI_DECLARATIONS_20261210.md` §4's refusal ladder) | `publish()`, `parseArgs()`, the engine CLI |

A `2` is never a crash: nothing was written, and the reasons say who has to act - `dataset_not_a_committed_fixture`
and `not_synthetic` are the data lane's and the research owner's, `test_module_undeclared` is a dispatch choice, and
`out_of_tree` is a caller's mistake.
