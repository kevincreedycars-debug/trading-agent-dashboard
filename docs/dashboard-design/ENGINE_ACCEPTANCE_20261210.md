# Layer 1 engine - acceptance table

Written 2026-12-10 by the coordinator lane, and rewritten the same day at the end of the pass that closed
period-wide accounting, currency conversion, the page's execution path, the reclaim-rule test debt and the
candidate/level research questions.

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
| A11 | **A static copy of the page claims nothing.** Served without the engine, the panel says it is static, names `npm run preview:engine`, and disables every control | `backtest-engine-v2-run.js` `detached()` | The browser test's 3rd case: `data-run-state="detached"`, all five buttons disabled, the asset select disabled, and the evidence drawing still renders 10 cards |
| A12 | **Both frozen path rules execute**, with conservative resolution (the stop first on a contested candle, a gap through the stop exits at the open, an unfilled path is not a trade) | `lib/layer1_backtesting/l2l_simulation.js` + `trade_path_run` | `layer1_engine_trade_paths.test.js` 10/10, including the gap and the same-candle stop-and-target |
| A13 | **The extension seam.** A fifth module can be registered, selected, executed, saved, reopened and analysed without editing the controller; it is never defaulted | `test_modules.EXTENSIONS`, `registry` | `layer1_engine_trade_paths.test.js`: the probe's paths are byte-identical to test 4's on the same morning |
| A14 | **Both committed demonstration records still reproduce byte for byte** after the accounting and identity changes, because a dataset that declares no accounting policy adds no key | `run_store.datasetDigest`, `buildIdentity` (both conditional) | `layer1_engine_registry.test.js` 5/5: `e6fb57611ce722c0` (USD) and `eee618cd679843d9` (CHF) rebuild from their declarations unchanged |

## B. Remaining engine defects

**None known in this lane at this commit.** Four used to be listed here, and each is closed by a row above: the
per-morning account (A1/A2), the 1:1 currency assumption (A4-A7), the page being a status viewer (A9-A11), and the
absence of a save/reopen proof for the account (A8).

Two limits are stated rather than fixed, because they are not defects in the engine:

- The account's cost schedule is a **labelled fixture** (`fixture_costs`), not a broker's schedule, which is not in
  this checkout. Every money figure above carries that label beside it.
- A dataset that declares no accounting policy still runs and still reports R; it simply cannot state money. That
  is the refusal working, not a gap.

## C. Missing approved research decisions

### C1. Which level is armed, and against which line (tests 3 and 4) - **still undefined**

This was searched for, not assumed, and it is not in the backtest documentation. What the documented material does
define is the *geometry*: the original level ladder, entry on a trade through the armed level, a 1R stop and a 5R
target (`l2l_simulation.RULES.full_5r`), or the originals plus every adjacent midpoint with a 3R target
(`half_3r`). What no backtest document defines is **which** of those lines a morning arms, and **which** line the
stop sits behind.

The exact unanswered question:

> For tests 3 and 4, on a morning whose ladder is archived and whose tape exists, **which line of the ladder is
> armed** - the nearest line to the 05:00 price, the line the session first trades through, a line the call selects,
> or all of them as separate set-ups - and **against which line is that set-up's stop placed** - one step on the
> ladder, one R of a fixed distance, or the previous session's extreme?

Documents read, and what each does and does not settle:

| Reference | What it settles | What it leaves open |
| --- | --- | --- |
| `lib/layer1_backtesting/l2l_simulation.js` (module header) | "entry on a touch of the level, a 1R stop behind the entry and a 5R target"; the conservative resolution rules | says nothing about which level to arm - it takes the level as given |
| `backtester/lib/usd_layer1_backtester/contracts.js` (`TESTS` 3 and 4, `ACCOUNT.position_limits`) | the two rules' questions, and "one position per line, one live order per line" | the rule that *chooses* the line is not named |
| `docs/BACKTESTING_NATIVE_TAB.md` | the L2L cells' provenance and the 2026-11-05/06 EUR/USD execution demo (6 fills / 7R at 5R; 10 fills / 8R at the midpoints) | a demo of a journey, not an arming rule |
| `docs/USD_L1_BACKTEST_CONTROLLER_V1.md`, `docs/backtester_master_logic.md` | the controller's order, the gates and the scoring | no level-arming rule at all |
| `docs/strategy/BACKTEST_AUDIT.md`, `docs/strategy/BACKTEST_HANDOFF_FOR_COORDINATOR.md` | the artefacts and their denominators | no level-arming rule |
| `docs/research/usd-session/v1/layer1_backtest_report.md` (line 544) | "No compounding, sizing or execution is modelled anywhere in this area; a trade flag is not a trade" | says the area never modelled execution, so it cannot have decided arming |
| `docs/live-trading/LIVE_L2L_BLIND_RULESET.md` (Â§4-Â§5), `docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md` | the **live** rule: a three-leg reclaim (held, left, reclaimed) at one of two watched rungs, limit back at the rung, target the next original line | **not imported**: it is a live-lane rule with its own watch list, its own session and its own order type. Importing it into tests 3/4 would make the backtest answer a question the research owner has not asked, and would silently turn a historical grid into a live watch list |

What the engine does meanwhile, and why that is the honest answer: a dataset declares its `setups[]` (`{entry, stop}`
per line, optionally with a direction); the engine walks exactly those and refuses a setup off the ladder, a setup
that contradicts the call's direction, or a dataset with no setups (`setups_declared: 0`, `blocked_on_history`). It
never chooses a line. Tests affected by the answer once it exists: `layer1_engine_trade_paths.test.js` (the walked
set-ups), `test_modules.js` (the `l2l_full_5r` / `l2l_half_3r` module reasons), and every screen cell that reads a
`blocked_on_history` state.

### C2. The candidate's own rule - **still undefined**

`USD-L1-LONDON-PIT-CONDITIONAL` has `rule_defined: false` and `CONFIG_BLOCKED` (X-06, X-07, X-11, TGT-03). A
`candidate` scoring claim is refused at the controller's scoring gate rather than answered with a proxy number
under that name - which is the engine refusing correctly, not a defect.

### C3. The distribution decision for XAG / WTI / GBP - **owner's**

The direction cells for those markets stay blocked until the research owner decides the distribution the score is
computed on.

## D. Missing real data

**D1. No 5-minute bid/ask tape and no pre-setup level ladder for EURUSD, XAUUSD, BTCUSD or NAS100.** The engine
walks both rules over a declared tape and declares nothing when there is none, which is why every committed
morning reports `blocked_on_history`. `data/usd-layer1-backtester/m5-archive-status.json` and
`level-snapshots/index.json` are the artefacts that say so.

**D2. DXY - what is held, and what the selected outcome contract actually needs.** The ICE licence is *not* a
precondition for the engine to run test 1 as selected, and the engine does not need one to be built:

| Question | Answer, measured |
| --- | --- |
| Is there an official ICE cash DXY series here? | **No.** No ICE value is held anywhere in the repository or its cache. The `ice.json` file's own bytes say `provider: FTMO Global Markets Ltd`, `instrument: DXY.cash (spot CFD)`, `kind: broker_cfd`, `is_official_cash_dxy: false` - the name is the input-lane key, not provenance (`25_EXISTING_DXY_DATA_AUDIT_20261210.md` Â§1-Â§2) |
| Is a broker proxy permitted? | **Yes, as a labelled proxy test.** Test 1's selected outcome contract is `dxy_direction_broker_cfd` (amendment H1-A01): "Did the DXY.cash tape move in the direction called, from 05:00 London to 05:00 the next local calendar day?", marked `is_official_cash_dxy: false` |
| Is that contract already computed? | **Yes.** `data/usd-layer1-backtester/h1-v1/candidate-dxy-cash.json`: 480 window sessions, **360 priced**, 284 directional (139 hits, 145 misses) = **48.94%**, 95% lower bound 43.18%, 70 flat inside the 0.086% band, 119 with no admissible price at a boundary. The tape it reads is present in this checkout at `backtester/tmp/ftmo_dxy_cash_h1.csv`, 770,380 bytes, sha256 `c68757cb...`, 10,052 bars - the digest and the count pinned inside `ice.json` |
| What may not be claimed | No figure from that tape may be reported as test 1's **official** answer. The official ICE lane stays blocked (D2 in the data-gatherer's register) and stays unscored with its reason |
| What is genuinely missing | The 42 of 521 candidate-window sessions with no admissible 05:00 read (7 before the tape starts, the 16-session June 2025 export hole, 6 venue closures, 13 after the export ends) and the H.10 tail (43 published weekdays already captured but not imported). None of it needs a purchase |

**D3. Stamped prints for the `receipted` gate.** The committed replay is `structural` on **725 of 725** mornings and
`receipted` on **0 of 725**, because most macro prints are saved with a date only. Those figures are a *legacy*
count on the 725-session replay population and are not the candidate's denominator: the candidate's confirmed
window is **521 sessions**, and a historical reconstruction uses its declared availability policy (479 of 521
priced on the broker tape; 486 of 521 for the broad dollar) rather than requiring an original receipt for every
morning. The two counts are never mixed.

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
| `data/usd-layer1-backtester/parity-v1.json` | `BACKTEST_ENGINE_V2_STATUS_CONTRACT.md` Â§1: timestamp field "none published (`verified_at: null`)" | the artefact carries no `verified_at` field by design, so the page prints "read - no timestamp published", which is accurate. A **deployed read-back now exists** (E1, execution 7816, one morning, one model) and is committed beside the artefact. A stamp covering all 725 mornings and all three models is not claimed: that is a full deployed sweep, not this pass |
| `data/usd-layer1-backtester/model-comparison-v1.json` | same contract row | the artefact is committed and carries no timestamp field; it is a model-to-model comparison, and nothing in this pass changed any model, so there is nothing new to verify |

No timestamp was written into either artefact: adding a field the producer does not emit would break the contract
the page reads, and writing a value into a field that does not exist is not a receipt. The evidence lives beside
them, at the three paths above, and is referenced here.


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
owner's three-leg reclaim, documented in `docs/live-trading/LIVE_L2L_BLIND_RULESET.md` Â§4-Â§5 and
`L2L_DEVIATION_AUDIT_20261113.md`:

> `99 -> 98 -> 101` at a line of 100 -> **nothing**. The line was only ever approached from the far side, so it was
> never held: a first crossing, not a reclaim.
> A reclaim has three legs, and every leg is a closed M5 candle's close, on one symbol, at one watched line: held,
> left, reclaimed.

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
open work, with the cause named. Also pre-existing and outside this lane: `tests/usd_l1_fresh_call.test.js` (2, the
captured-execution proof artefacts) and `tests/data_gatherer_n8n_workflow.test.js` (3, that lane's bundle).

Full local unit suite at this commit: **1863 tests, 1843 pass, 16 fail, 4 skipped** - and all 16 are the pre-existing
failures named above. Before this pass the same suite had 38.

## H. What was run for this pass

| Check | Result |
| --- | --- |
| `tests/execution_accounting.test.js` | 14/14 (same-currency, cross-currency, missing conversion, rate binding, carry, refusal) |
| `backtester/tests/layer1_engine_trade_paths.test.js` | 10/10 (two-morning period, two modules, currency, refusal, save/reopen) |
| `backtester/tests/layer1_engine_registry.test.js` | 5/5, including both committed records reproducing byte for byte |
| `layer1_engine_analysis`, `layer1_engine_journey`, `test_modules` | 22/22 unchanged |
| `tests/l2l_strategy`, `tests/l2l_half_grid`, `tests/l2l_levels` | 38/38, 12/12, 50/50 |
| `backtester/tests/backtest_engine_v2.run.browser.test.js` (Chromium) | 3/3 - the page drives the engine |
| `backtest_engine_v2.browser.test.js` + `backtest_engine_v2.build_tree.browser.test.js` (Chromium) | 23/23 - the drawing still presents, at five widths including 390px |
| `npm run test:unit` | 1863 tests, 1843 pass, 16 pre-existing failures |
| `report:layer1:check`, `screen:backtesting:check`, `check:usd-l1-market-readiness` | all reproduce |
| `npm run build:usd-l1-n8n` | bundle rebuilt deterministically, `BUNDLE_SHA256 4488ec74...` |
| `node scripts/verify_usd_l1_test_selection.js --upload` | deployed the three children and the parent, two bounded calls, verdict **pass**, parent deactivated; transcript `data/usd-layer1-backtester/n8n/test-selection-verification-20261210.json` |
| Deployed-source read-back | all Code nodes byte-identical to the checkout; `cloud-deployed-source-20261210.json` |
| Candidate refusal on the deployed pair | execution **7811** refused the claim with its reason; `cloud-candidate-refusal-20261210.json` |
| Deployed parity read-back | execution **7816** reproduces `run-v1.json`'s `2024-01-10` challenger v1 call; `cloud-parity-readback-20261210.json` |

## I. Where the guide is

- Onboarding, run guide, refusal ladder and the new page/API connection:
  `docs/dashboard-design/ENGINE_CLI_DECLARATIONS_20261210.md` (Â§3 run guide and exit contract, Â§4 refusal ladder, Â§7
  new-currency checklist, Â§10 adding a tape asset, Â§11 the page's engine panel and its endpoints).
- This table: `docs/dashboard-design/ENGINE_ACCEPTANCE_20261210.md`.
- The page's own contract: `docs/dashboard-design/BACKTEST_ENGINE_V2_STATUS_CONTRACT.md`.

## J. What remains outside this lane

| Deliverable | Owner | Where the engine receives it |
| --- | --- | --- |
| The level-arming rule for tests 3 and 4 (C1) | research owner | a dataset's `trade_paths[market].setups[]`, one `{entry, stop}` per armed line; the engine walks exactly those |
| The candidate's own rule and approval (C2) | research owner | a registered rule artefact with an approval and a digest, read by the scoring gate; until then a `candidate` claim is refused |
| The distribution decision for XAG / WTI / GBP (C3) | research owner | the market matrix's `outcome_units` and the screen's readiness cells |
| A 5-minute bid/ask tape and a pre-setup level ladder (D1) | data lane | `session.trade_paths[market].candles` and `.levels`; until then both path modules report `blocked_on_history` |
| The 42 missing sessions and the H.10 tail (D2) | data lane | the DXY series a run reads; no purchase needed |
| Stamped prints for the `receipted` gate (D3) | data lane | `session.input_meta[][observed_at]`; the gate refuses a morning without one |
| A full deployed parity sweep (E2) | ops / this lane, on request | `run-v1.json` versus the deployed pair; one morning is verified today (execution 7816) |


