# Backtest Results - the page that prints the backtest artefacts

Written 2026-12-27, branch `dashboard/backtest-results-20261227`. Research only.

`backtest-results.html` is a page of its own. It prints three things and keeps them apart by name (see **The three
names**, the last section): the **Equal-Weighted Programmatic Baseline** - the USD 25-factor engine's sealed results -
the **independent Astra analysis** (V1 over a twenty-morning diagnostic, V2 over its own sample), each in its own
experiment and its own dataset version, and it names the **research-led programmatic candidate**, which is not built and
prints no figure. It keeps the standalone L2L results, the equity curves and the trade replay gallery in sections of
their own rather than folding them into one table. Every figure is read from a committed artefact when the page opens;
nothing is typed into the page and nothing is fetched from a vendor, a broker or a model.

## How it is reached

- **The control room.** `backtest-engine-v2.html` carries a **View Backtest Results** button in its header, above the
  asset and backtest selectors, in gold rather than the panel blue so a reader looking for the numbers finds it before
  the workflow diagram. Its stylesheet is `backtester/assets/backtest-engine-v2.css` (`.cr-results-cta`).
- **The navigation.** The shared rail carries the same link as an outbound entry, in both variants, on every page:
  `View Backtest Results` sits in the Evidence group between `Backtest Engine v2` and `Task Board`. The rail is written
  from `backtester/partials/shared_nav.html` by `backtester/scripts/build_shared_nav.js`, which now knows seventeen
  published pages and eleven outbound entries.

## The sections

| # | Section | What it prints |
| --- | --- | --- |
| 01 | Performance overview | Directional accuracy, trades, win rate, net R and drawdown, each card naming the experiment its figure comes from: the four-market range over the sealed window, the DXY benchmark, the Astra V1 diagnostic, the two L2L simulations and their drawdowns |
| 02 | Analysis engine comparison | The Equal-Weighted Programmatic Baseline, the independent Astra analysis V1 and the independent Astra analysis V2 side by side on the one experiment that put them on the same mornings: DXY scored, accuracy, Wilson lower bound, NO_CALL, cost; what Astra V1 did with the engine's misses and hits; the conviction bands; the three other benchmarks; the token and rate table of the one request |
| 03 | Market performance | DXY, EUR/USD, gold, Nasdaq and BTC/USD, each on its own denominator, frozen flat band and Wilson lower bound, with the engine's window accuracy beside the diagnostic's twenty-morning accuracy and the two L2L results per traded lane |
| 04 | Strategy performance | Standalone Full L2L 5R and Half L2L 3R, pooled and per market, with orders, trades, win rate, net R and drawdown; the direction-filtered variants named and shown as not run; the second source (OANDA price=BA) filed apart and never blended; the counts defined in the artefact's own words |
| 05 | Equity curves | Cumulative R from 100 units in date order: the pooled curve and one per market, every strategy on each chart, drawn straight from the artefact behind it (the Phase 22 simulation or the expanded-grid pass) with nothing smoothed and nothing rescaled to money |
| 06 | Trade replay gallery | Every filled L2L path, one card each: the reclaim line, entry, stop, target and exit drawn to scale from the published prices with the armed, fill and exit marks, filterable by outcome and paged in batches of eighteen |
| 07 | Session-level evidence | The four testing conditions, one chip each: the Equal-Weighted Programmatic Baseline's sealed per-morning record (521 mornings) and Astra V2's own answers on its own sample (64 mornings) for condition 1, the four mapped markets for condition 2, the Full L2L 5R and Half L2L 3R trades for conditions 3 and 4; one row per morning - or per morning and market - carrying direction, net score, band, gate, the checks it passed or failed and its outcome, filterable by model, market and trade-and-outcome, paged twenty-four at a time, and each morning opening onto the 25-factor register; the per-morning replay and the factor-level audit, published 2026-12-28, are validated against the sealed dataset and then drawn |
| 08 | Four-engine comparison | The Equal-Weighted Programmatic Baseline, the research-led candidate, the live USD Layer 1 24H call and Astra's runs 8310 and 8308 on the Data Gatherer's comparative package: a directional table (mornings in frame, mornings with a record, calls, scored, hit, miss, flat, no outcome, accuracy, Wilson lower bound, trade-approved mornings) and an execution table (orders, filled, target, stop, open, unfilled, resolved, execution win rate, net R, max drawdown R and per cent), with nine filters - engine, frame or 32/32 cohort, market, direction, conviction band, Full L2L 5R or Half L2L 3R, maximum-opportunity or native trade approval, trade outcome and venue - and the reviewed comparative PDF linked prominently the moment it is published |
| 09 | Standalone Layer 1 baseline | Four standalone Layer 1 models - EUR, Gold, Nasdaq and Bitcoin - each on its own market, each on its own published basis and its own conviction bands, with the Full L2L 5R and Half 3R blocks and their own per-trade rows, the same-date comparison against the USD-only directional model, and the pending-audits review statement the package carries; three artefacts of its own under data/standalone-layer1-inputs/ |
| 10 | Arrival statistics - the 521 sealed mornings | The morning funnel, the two gates and the gate states, the outcome by failed check, the conviction bands, the frozen splits, the four published testing conditions and what was missing when the report was built; re-added from the four-condition report's own counts |
| 11 | The four USD models - three frames, five markets | Models A to D - the live USD Layer 1 24H call, the Equal-Weighted Programmatic Baseline, the research-led candidate v0.2.1 and Astra run 8310 - on the 88-morning identical-date union, the 521-morning period and the 455 live-supported mornings, across DXY, EUR/USD, Gold, Nasdaq and BTC/USD, each on its own denominator and in a fixed A to D order; run 8308 kept apart |
| 12 | The ladder ledger - simulation, replay and the 64 matched mornings | The 521-morning historical simulation on the expanded fixed grid (480 of those mornings retrospective), the 41-morning live-fidelity replay on the archived pre-session ladder, and the 64 mornings on which the engine and Astra V2 were given the same grid; the direction-filtered source and the unfiltered control never pooled |
| 13 | The order-row gallery - every card is a ledger row | The ledger's own order rows, one card each, on the source, ladder, market and outcome the reader picks, newest first, with the 64 matched mornings printed one row each below |
| 14 | The four artefacts read, the checks and the limits | The four committed files the five sections above read, the twenty-nine reconciliations re-run in the browser, and what each record refuses to claim |
| 15 | Astra execution 8310 - the first reading and the live-rule revision | The four published conditions (Full 5R and Half 3R, model-approved and predicted direction) on the 88 Astra mornings, the first reading kept as history beside the live-rule revision: orders, filled trades, positive and negative R outcomes, win rate, realised reward-to-risk, net R and drawdown, pooled and per market, with the change between the two readings |
| 16 | The direction tables on the live rules - the session, the horizon and the bands | The 05:00 Europe/London session rebuilt from the calendar rule on 521 sessions, the four UK clock changes, the measured outcome horizon and its classes, the 270-of-270 inverse EUR/USD against DXY check, the own-basis and common-basis direction tables, the 24-hour against Friday-to-Monday split, each model's native confidence bands, the five live Layer 1 baselines, call coverage and the balanced 32/32 cohorts |
| 17 | The live-rules update read - the checks and the limits | The two further committed files sections 15 and 16 read, the twenty-eight reconciliations re-run in the browser, and what each record refuses to claim |
| 18 | The final four-model comparison - the identical 88 mornings, the identical 26, and each model's own | The decisive finding first - on Astra's 26 selected mornings A, C and D issued identical directions and generated identical revised v2 trade outcomes, so the improvement those mornings show is associated with Astra's selection of trading days and not with superior directional predictions on them - then all four models across the identical 88 Astra assessment mornings, across the identical 26 Astra-selected mornings and on each model's own trade-recommended mornings, Full 5R and Half 3R on separate tables: morning counts, orders, fills, the R-sign split, win rate, realised reward-to-risk, net R and drawdown, with the direction agreement on the 26, the directional accuracy and its Wilson lower bound, the unique trading mornings behind Astra's 129 and 321 fills, and the record's own limits and provisional labels |

## The filters

| Filter | Options | What it does |
| --- | --- | --- |
| Dataset version | `12 · seal h1-v12` only | One option, and the page says so: no other version has published results on it and nothing is shown under another version's name |
| Analysis engine | All three, each on its own denominator; Equal-Weighted Programmatic Baseline (`programmatic_25f`), Independent Astra analysis · V1 (gpt-6.3-astra, twenty-morning diagnostic), Independent Astra analysis · V2 (gpt-6.3-astra, its own sample) | An Astra selection drops the baseline's own L2L, curve and gallery figures and states why; the option values stay `all`, `programmatic_25f`, `astra_v1`, `astra_v2` |
| Market | All five, DXY, EUR/USD, gold, Nasdaq, BTC/USD | Narrows the markets table, the strategy rows, the charts and the gallery together; DXY has an accuracy and no L2L row, and every L2L surface says so rather than borrowing a figure |
| Strategy | All six, the two archived rules, the two direction-filtered rules and the two expanded-grid standalone rules | Narrows the strategy rows, the charts and the gallery; a selection with no published pass shows the reason it has no result |

A market or strategy change resets the gallery's outcome chip, so a reader is never left on a stale slice.

## Where every figure comes from

| Artefact | What the page reads from it |
| --- | --- |
| `data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json` | The four-market directional comparison including BTC/USD, the two L2L simulations over the 41 ladder-eligible sessions (pooled and per market), every path and every equity curve, the second source, the definitions, the limits and what is not claimed |
| `data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json` | Condition 1's DXY benchmark over the sealed window (109 calls, 84 scored, 44.05 %, Wilson lower 33.92 %) |
| `data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json` | The Astra V1 twenty-session diagnostic, and the Astra V2 proposal's own state as the artefact carries it (`engines[2]`: proposed, not run) |
| `data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json` (optional) | The direction-filtered Full L2L 5R and Half L2L 3R passes and the expanded fixed grid over 521 sessions; read when present, and the rows read not run with the reason when it is absent |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json` (optional) | Astra V2's results - 47 of 64 scored, 34.04 % on DXY, Wilson lower 22.17 %, 17 NO_CALL - and the matched-session comparison against the baseline; read when present |
| `data/usd-layer1-inputs/usd-25f-intended-executable-v12.json` (optional) | The Equal-Weighted Programmatic Baseline's sealed per-morning record, 521 mornings: direction, net score, band, gate and its RG-4 reading, the checks it passed or failed, usable signals and usable families; section 07's own source |
| `data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json` (optional) | The 25-factor register as the requirements state it - code, name, role and source for every factor; the register a morning opens onto |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json` (optional) | Astra V2's own per-morning answers on its 64-morning sample: its direction, its own band, its trade yes or no, the factors its answer names and its rationale; drawn as its own and never added to the baseline |
| `data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json` (optional) | The per-morning replay of both models and the five markets' outcomes; validated against the sealed dataset before a cell is drawn and published on 2026-12-28, so its own words fill section 07's outcome cells (contract: section 7 of `BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`) |
| `data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json` (optional) | The factor-level audit: one row per factor per morning (`factor_mornings`, 13,025), the field cells (12,504), the factor and field indexes; validated against the sealed record and published 2026-12-28, so every morning opens onto its 25 factors in the audit's own classes and contributions |
| `data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json` (optional) | The Data Gatherer's four-engine comparison: three frames and ten 32/32 cohorts, five arms' tallies, trade approvals and conviction distributions, the per-session rows and the expanded-grid L2L blocks per engine, venue, rule and trade gate; section 08's source (contract: section 8) |
| `data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json` (optional) | The shared summary: the 1,035 directional and 848 execution rows the page draws and the comparative evidence PDF reads, built by `scripts/build_usd_l1_comparison_summary.js`; the page compares it row for row on every open |
| `data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json` (optional) | The hand-over manifest: the crosswalk, the eight schema differences and their adapters, the adapted 8310 results block and the digest of every frozen original |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json`, `…-record.json`, `usd-llm-challenger-v2-cohort-results-v1.json` (optional) | Astra's own 88-morning answers under execution 8310, the run record, and the same arm filed in the section 2 results shape (69 calls, 64 scored, 27 hit, 42.19 % on DXY); the 64-morning run 8308 keeps its own file and the two are never merged |
| `data/usd-layer1-inputs/model-comparison-v1.json` | The Data Gatherer's final four-model USD comparison on the sealed live-fidelity v2 rules, section 18's only source: the three frames (88 Astra assessment mornings, 26 Astra-selected mornings, each model's own trade-recommended mornings), every cell of the three comparisons (order, fill and exit counts, day counts, the R-sign split, win rate, realised reward-to-risk, net R, drawdown and the date lists), the 521-window reconciliation cells, the direction agreement on the 26, the trading days behind Astra's 129 and 321 fills, the anchors, the record's own checks, the sealed inputs and the limits; sealed at sha256 `603ae681d51082057ca078af8edcbc6c1320dc6652c5a1eeecf2f663a2d816b0`, 613,117 bytes, as the package manifest names it |
| `docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf` (link only) | The Designer's reviewed comparative evidence PDF; asked for with a HEAD request and linked prominently from section 08 the moment it exists, and named as awaited until then. The written report beside it (`docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.md`) is linked from section 08 today |

The Phase 22 and four-condition artefacts are the same ones the Required inputs card prints; that card is untouched by
this work and this page duplicates none of its checklist.

## The Astra V1 diagnostic, and the words that keep it in its place

The diagnostic is **execution 8307** of the disabled manual workflow `eq30UyF6VaISpVur`: one `gpt-6.3-astra` request
over the OpenAI Responses API at high reasoning with no tools, twenty sealed weekday mornings, compared with the frozen
intended 25-factor engine under one polarity and one flat band. It is a twenty-session stratified diagnostic - ten engine
misses and ten engine hits, drawn by digest - and not full-period performance: the engine's 10 of 20 is the design of the
sample.

| | 25-factor engine | Astra V1 |
| --- | --- | --- |
| DXY hit / miss / NO_CALL | 10 / 10 / 0 | 8 / 10 / 2 (S08, S16) |
| DXY scored | 20 | 18 |
| DXY accuracy | 50.00 % | 44.44 % |
| Wilson 95 % lower bound | 29.93 % | 24.56 % |
| Engine misses recovered | - | 0 of 10 |
| Engine hits retained | - | 8 of 10 |
| Direction agreement | - | 17 of 20 |
| Conviction band identical | - | 7 of 18, mean absolute difference 0.72 |
| Trade answer agreement | - | 16 of 20 |
| Cost of the run | no API cost, the sealed run | $0.249004 for one request |

The record of that run - `docs/research/usd-session/llm-challenger-v1/LLM_CHALLENGER_V1_BUILD_20261227.md` - is committed
on `research/usd-llm-challenger-v1-20261227` and is **not merged into this branch**, so it is not in this tree. The
artefact is a transcription of it, built by `scripts/build_usd_llm_challenger_v1_diagnostic.js`, which re-adds every
count, recomputes each accuracy and each Wilson lower bound with the sealed controller's own `wilsonLowerBound` and
refuses to write if any of them disagrees with the record. Its provenance block pins the record's path, branch, commit,
blob and sha256. When this artefact was built Astra V2 was carried as a proposal only: proposed, not approved, not built,
not registered, no call made. That statement is now the artefact's own `engines[2]` block and the page quotes it as
committed; the V2 run itself is published in `usd-llm-challenger-v2-results-v1.json` (see **Published 2026-12-27**).

## What is deliberately absent

- **A direction-filtered L2L pass.** The Phase 22 simulation armed direction `both` on the one archival ladder and the
  private five-minute tapes a direction-filtered pass needs are not in this repository. The two direction-filtered
  strategies are in the filter, and each surface that would print them says they are not run instead of showing a number.
- **An L2L trade, equity curve or R multiple for either Astra analysis.** Astra V1 answered a direction, a band and a
  trade yes or no on twenty mornings and Astra V2 answered the same on its own sample of 64; neither carries an entry,
  stop, target or R, so neither has an L2L pass, a curve or a path here.
- **The private tapes.** The page draws each trade's schematic from the prices the artefact publishes and says that the
  shape between the marks is not drawn because the intraday tape is not in the repository.

## Guards

| File | What it holds |
| --- | --- |
| `tests/usd_llm_challenger_v1_diagnostic.test.js` | 7 tests: the artefact's identity and provenance, the one paid request, the sample, the DXY figures and every re-derivation, the bands and the cost, the absence of any challenger L2L claim, and the builder's `--check` and its refusals |
| `tests/backtest_results.test.js` | 10 tests: the nine sections in order with their own hosts, the sixteen USD artefact URLs the page script names and no other, the script tags once each, the four filters, the direction-filtered and diagnostic wording, the shared navigation and the rail entry, the control-room button and its stylesheet, and the nav builder's `--check` |
| `tests/backtest_results.browser.test.js` | 11 tests: the page over the repository's own server - requests, bar and rail, eighteen sections, caveat, comparison, markets, strategies, curves and gallery figures; the filters on every section; the gallery's outcome chips and paging; section 07's chips, paging, published replay and audit, 25-factor register and rejected-replay branch; section 08's tables, filters, cohort cell, shared-summary line and the reviewed-PDF link when published; sections 15 to 17's first reading beside its live-rule revision, direction tables and limits; section 18's decisive finding, three comparisons, provisional labels, accuracy, trading days and limits |
| `tests/backtest_results_session_evidence.test.js` | 11 tests: section 07's four conditions counted from the artefacts alone, the rows and their order, the filters and the paging, the awaiting wording for a morning the artefacts do not explain, the replay's and the audit's validation against the sealed dataset, the rejected branch, and the absence of any computed band, score or contribution |
| `tests/backtest_results_comparison.test.js` | 11 tests: the eighteen reconciliation checks, the published directional and execution figures, the ten cohorts, the direction and band arithmetic, the outcome filter and the unattributable unfilled order, the shared summary on disk, the independent verification script, the refusal path, and the absence of eval, innerHTML, fetch or network |
| `tests/backtest_results_selection.test.js` | 4 tests: section 06's five wins and five losses per market, rule and pass, chosen by digest and stable across runs |
| `tests/backtest_results_section_review.test.js` | 8 tests: the review module's four paths, schemas and exports; the awaiting and rejected branches; the committed four-artefact package at twenty-nine checks; one perturbation per check; the five hosts painted over a stub document; and the page wiring, its contents entries and its styles |
| `tests/backtest_results_live_rules.test.js` | 8 tests: the live-rules module's two paths, schemas and exports; awaiting and rejected; the committed two-artefact package at twenty-eight checks; one perturbation per check; the three hosts painted over a stub document; and the page wiring for sections 15 to 17, its contents entries and its styles |
| `tests/backtest_results_model_comparison.test.js` | 12 tests: the comparison module's one path, schema, seal and exports; awaiting and rejected; the committed record at twenty-three checks; the three books of each frame re-read by hand; the agreement, the trading days, the accuracy and the limits; one perturbation per check; the two hosts painted over a stub document for the awaiting, rejected and published branches; and the page wiring for section 18, its contents entry and its styles |
| `backtester/tests/site_nav_consistency.browser.test.js` | Updated: seventeen pages, eleven outbound entries, the new outbound link pinned in both rail variants |

## What is not claimed

No edge, no approval, no rule change, no model change, and no verdict on Astra. The engine's sealed record, its seal, the
four-condition report, the Required inputs card and the live trading systems are unchanged.

## Added after the first publication (2026-12-27, same day)

The page was published to `main` in pull request 113 and then gained the working the owner asked for alongside it. The
artefact contracts for what is still to come are in
`docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`:

- section 01 prints **the four testing conditions counted apart**, and a table of **the words the page uses**
  (directional call, abstention, blocked morning, execution trade, win/loss/open, win rate, cumulative R, drawdown);
- section 02 adds a **side-by-side comparison**, one column for the Equal-Weighted Programmatic Baseline, Astra V1 and
  Astra V2, each on its own denominator (V2's column was drawn awaiting its results artefact and is now filled from it);
- the two optional artefacts (`usd-25f-v12-direction-filtered-l2l-v1.json`, `usd-llm-challenger-v2-results-v1.json`)
  are read when published, so the direction-filtered Full L2L 5R and Half L2L 3R comparisons and Astra V2's results
  land without a structural change; a browser test serves a fixture at each URL today;
- section 06 adds **five wins and five losses per market, rule and pass, selected by digest**
  (`backtest-results-selection.js`), the reclaim formation on every card, and a pointer to the **authorised private
  candle preview** (`npm run preview:private-replay`), which draws the actual M5 candles, the committed ladder levels
  and the path's marks on loopback only;
- the Required inputs card reads the accepted sealed dataset version 12's own seal record for coverage and quotes the
  phase 12 ledger's version 10 count as the ledger's own.

## Published 2026-12-27: the expanded grid, the four runs and Astra V2

The two optional artefacts both exist now, so the awaiting wording is gone from the page without a structural change.

- **The expanded grid.** `data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json`: the same two hand-marked
  anchors and the same spacing per lane, every integer step that covers the 521-session window's recorded price range
  plus one rung of headroom each way, the half grid as the midpoint of every adjacent pair, and each rung's origin
  (`seed`, `snapshot_rung`, `live_file_rung`, `gap_filled`, `extended`). 245 full and 486 half rungs over the four lanes.
- **Four runs, two passes, never blended.** `data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json` carries
  the programmatic 25-factor direction-filtered Full L2L 5R and Half L2L 3R (`sources[role = primary]`, the engine's
  109 calls) and the standalone Full L2L 5R and Half L2L 3R with direction both (`sources[role = standalone]`, all 521
  sessions), each pooled and per market with every path and curve. The filter gains two **Standalone ... · expanded
  fixed grid** strategies, six in all, and the overview gains an **Expanded grid** card group beside the archived one.
- **The retrospective label.** `reconstruction.label` is **retrospective fixed-grid reconstruction**; 480 of the 521
  sessions opened before the anchors' date (2026-10-05) and 41 did not. The words are printed on every expanded row, in
  the section 04 note, in the caveat box and in the overview card's basis; the 41-session archived-snapshot results
  stay in their own rows and are quoted in the artefact as `preserved_historical_results`.
- **Matched sessions.** Section 04 gains a **Matched sessions** panel: Astra V2's 64 assessments and the engine's own
  call on the same 64 mornings on the same grid and the same mechanics, four arms (engine and Astra, each under its
  directional and its trade gate), with the 64-row exchange of what each arm said.
- **Astra V2 published.** `data/usd-llm-challenger-v2-results-v1.json` is a transcription of the challenger lane's
  report (`usd-llm-challenger-v2-report.json`, execution 8308 of workflow `V43a5gWNOy585o74`) and its run record. The
  side-by-side table gains a **Sample** row; V2's cells read `of 64` (47 scored, 34.04 %, Wilson lower 22.17 %, 17
  NO_CALL, $1.059764 for one request) while V1 keeps `of 20`. The engine filter's V2 label is no longer "(upcoming)".
- **Guards.** `tests/usd_25f_v12_l2l_expanded_grid.test.js`, `tests/usd_25f_v12_l2l_expanded_results.test.js` and
  `tests/usd_llm_challenger_v2_results.test.js` are new (17 tests); `tests/backtest_results.browser.test.js` now
  describes the published state: 30 strategy rows, 30 curve paths, 4505 gallery trades (746 targets, 3344 stops, 415
  open) and the matched-session panel.

## The three names (2026-12-27, display labels only)

The owner named three different things on 2026-12-27 and this page now labels each one by name so that no reader has to
guess which is which. Nothing else moved: no weight, aggregation, threshold, factor treatment, published figure or sealed
artefact changes, and the artefacts are not edited - the page reads them as committed. A new block in section 01,
**"The three things this page names, and keeps apart"** (`#brNamingTitle` / `#brNamingBody`, drawn by `renderNaming()`
from the `NAMING` table in `backtester/assets/backtest-results.js`), prints one row per name:

| Name | What it is | Where it is on this page |
| --- | --- | --- |
| **Equal-Weighted Programmatic Baseline** (`programmatic_25f`) | The frozen intended 25-factor engine as the two frozen books state it: twelve voting signals in six voting families, one unit of say per family, then the deadband, the band lookup and the trade formula | Every card, column and row that does not name Astra: the sealed version 12 record, the Phase 22 L2L simulations, the expanded-grid runs and the matched-session comparison |
| **Independent Astra analysis** (`astra_v1`, `astra_v2`) | gpt-6.3-astra's own answers on the same mornings, produced independently of the frozen rules: V1 over the twenty-morning stratified diagnostic, V2 over a freshly drawn sample of its own, each run once | The Astra V1 and Astra V2 cards, columns and rows only, each on its own denominator; never added to the baseline or to each other |
| **Research-led programmatic candidate** (no id) | A programmatic rule set to be built from the research programme's own factor adjudications - a different construction, not a re-weighting. The one candidate artefact that exists is a proposal, status `PROPOSED_NOT_RATIFIED` | Nowhere: it is not built, no run exists, the page reads no candidate artefact, and no figure on the page belongs to it |

- **The equal weighting is the book's own, not this page's choice.** IR-8 of `config/usd_l1_factor_rulebook_v1.json`
  reads "Six families, one unit each." and each of the six voting families of `config/usd_l1_decision_rules_v1.json`
  (`rates`, `risk`, `usd`, `commodities`, `cross_asset`, `event`) carries `"weight": 1`, with the family vote fixed as the
  mean of its usable signal votes. The block quotes both, and the diagnostic artefact's own words for the baseline
  (`engines[0].what`: "the frozen intended 25-factor engine, the sealed record's own answers: twelve voting signals,
  equal family weights, the deadband, the band lookup and the trade formula"). `tests/backtest_results.test.js` holds the
  two config files to 6 families of weight 1 and 12 signals, so the label cannot drift from the frozen books.
- **The names the reader meets first.** The page title and description, the lede, the section notes of 02, 04 and 06
  and the engine filter's option text all use the same three names; the filter's option text for "all" reads
  "All three, each on its own denominator". The filter's option **values** stay `all`, `programmatic_25f`, `astra_v1`,
  `astra_v2` - they key the artefacts, not the labels - and `tests/backtest_results.browser.test.js` asserts both the
  labels and the values.
- **"V2 is a proposal" is gone from the prose.** Astra V2 is published (47 of 64 scored, 34.04 % on DXY), so the module
  header, the section 01 caveat and the section 05 note now say that both Astra analyses answered a direction and a trade
  yes or no on their own samples and that neither carries an entry, stop, target or R. The proposal wording remains only
  in the branches that still need it: when an optional artefact is absent the page still prints the proposal state and
  no figure, and the diagnostic artefact's own `engines[2]` block is quoted as committed.
- **Results-page only, by decision.** The control room (`backtest-engine-v2.html`, its
  `backtester/assets/backtest-engine-v2.manifest.json` requirements block and `backtester/tests/required_inputs_intended.test.js`)
  keeps its own labelling; the rename is not mirrored there. The control room prints the Required inputs checklist and the
  workflow, not the results comparison, and changing it would move a second page's tests for no gain in what this page
  says. If the owner wants the same three names on the control room, that is a separate change with its own record.
- **Guards.** `tests/backtest_results.test.js` gains one test (the three `ENGINES` labels, the three `NAMING` labels, the
  one host inside section 01, `renderNaming()` wired, the candidate row's "not built", the 6 x weight 1 / 12-signal
  provenance and the IR-8 quote); `tests/backtest_results.browser.test.js` asserts the three rendered rows, that the
  candidate row carries no percentage, and the filter's labels against its values.

## Added 2026-12-27: section 07, session-level evidence

The page now has seven sections. Section 07 (`#section-evidence`, the nav entry "Session-level evidence", script
`backtester/assets/backtest-results-session-evidence.js`) draws the evidence behind each of the four testing conditions
morning by morning, from the artefacts alone:

| Chip | Rows drawn from | What one row is |
| --- | --- | --- |
| 01 Original gated directional analysis | `usd-25f-intended-executable-v12.json` and `usd-llm-challenger-v2-assessment-export.json` | One baseline row per morning over all 521 (newest `2026-11-30`) and one Astra V2 row per morning of its own 64-morning sample (newest `2026-11-06`): direction, net score, the band, the gate and its RG-4 reading, the checks passed or failed, usable signals and families, and the outcome where the replay publishes one. Astra V1 published counts only and no per-morning record, so no V1 row is drawn |
| 02 Unfiltered directional diagnostic | The same two artefacts, fanned out over EUR/USD, XAU/USD, NAS100 and BTC/USD | One row per morning and mapped market, for the mornings that carry a call - an abstention is scored on no market. DXY is not in this view, because it is condition 1's benchmark |
| 03 Full L2L 5R performance | `usd-25f-v12-direction-filtered-l2l-v1.json` | One row per filled trade of the expanded-grid pass - direction-filtered and standalone - priced by the retrospective expanded ladder before `2026-10-05` and the archived snapshot from that date on. The Phase 22 simulation of the 41 ladder-eligible sessions stays section 04's historical record and is not recast |
| 04 Half L2L 3R performance | The same artefact, the Half L2L 3R rule | The same, on the Half L2L 3R rule and the same archive boundary |

- **Filters.** Model (or ladder pass, in the two L2L views), market, and trade-and-outcome - the option values are
  `status:allowed`, `status:blocked`, `status:abstained`, `status:target`, `status:stop`, `status:open` and
  `outcome:<word>` as the artefacts spell it, so a filter states the count it narrowed to
  (`status:allowed` -> 17 rows in condition 1). Pages of twenty-four rows, newest first.
- **Each morning opens onto the 25-factor register.** Code, name, role, source, timestamp, freshness class
  (`available`, `missing`, `older_but_valid`, `rejected_stale`) and contribution, in the register's order, from the
  factor audit where it publishes the morning and otherwise from the requirements' own row
  (`usd-25f-implementation-requirements-v1.json`) with the audit's cells reading awaiting - never a zero and never a
  fill. The L2L views are trade rows and say so: the register opens on the directional views' mornings.
- **Astra V2 is its own.** Where its assessment export publishes no band, the cell reads `Not published for this
  model` and the net score reads `-`. Where it does publish one, the cell says the band is its own answer and that no
  calibration is published for the model, so it is never read as a probability. Nothing of Astra V2 is added to the
  baseline, and the checks column quotes its own abstention reason beside the baseline's on the same morning.
- **No invented evidence.** Nothing on the page computes an outcome, a score, a band or a contribution: every cell is
  the artefact's own word or number, and where the artefacts disagree the disagreement is printed rather than smoothed
  over.
- **Awaiting, in words.** `usd-l1-research-led-replay-v1.json` and `usd-l1-research-led-factor-audit-v1.json` are not
  committed on this branch. The pill above the table reads `Awaiting` and names the path, the newest baseline morning
  reads "No call ... no band ... Awaiting the per-morning replay" rather than an outcome, and the contract for both
  files is section 7 of `BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`. A replay that is published with a different
  seal is `Rejected`, the problem is printed and the cells fall back to awaiting. When the Data Gatherer publishes the
  two files under `data/usd-layer1-inputs/`, the section fills without a structural change.
- **Guards.** `tests/backtest_results_session_evidence.test.js` (11 tests) holds the conditions, the rows and their
  order, the filters and the paging, the awaiting wording, the validation of the replay and the audit against the
  sealed dataset, the rejected branch and the absence of any computed figure; `tests/backtest_results.browser.test.js`
  (7 tests) renders the section over the repository's own server, serves a replay fixture at its URL and a stale-sha
  variant to hold both branches, and opens a morning onto the register.

## Added 2026-12-28: section 08, the four-engine comparative package

- **An eighth section.** **08 Four-engine comparison** (`#section-four-engine`, host `#brFourEngineBody`, nav entry
  "Four-engine comparison, section 08 ↓") is drawn by `backtester/assets/backtest-results-comparison.js`, loaded before
  `backtest-results.js` and called from `applyState()`. The page reads sixteen data artefacts; each is optional except
  the three it always required, and the summary, the comparison, the transfer manifest and the three Astra 8310 files are
  read the same way as the others.
- **One comparison, five arms.** The Equal-Weighted Programmatic Baseline, the research-led candidate, the live USD
  Layer 1 24H call (its exported node replayed offline) and Astra's runs 8310 (88 mornings) and 8308 (64 mornings, kept
  apart) are tabulated on the Data Gatherer's own frames: the 521-morning full period, the 88-morning identical-date
  union, the 455 live-supported mornings and the ten 32/32 cohorts.
- **Nine filters and two tables.** Engine, frame or cohort, market, direction, conviction band, Full L2L 5R or Half L2L
  3R, maximum-opportunity (direction-matched) or native trade approval, trade outcome (winning, losing, open, unfilled)
  and venue. The directional table prints mornings in frame, mornings with a record, directional calls, scored, hit,
  miss, flat, no outcome, accuracy, Wilson lower bound and trade-approved mornings; the execution table prints orders,
  filled, target, stop, open, unfilled, resolved, execution win rate, net R, max drawdown R and per cent. DXY carries no
  ladder path and a cohort carries no L2L aggregate, and the section says so rather than borrowing a figure.
- **Reconciled on load.** Eighteen checks run before a row is drawn - every replay outcome cell (5,210), every
  identical-date cell (1,760), every frame tally and conviction distribution (three frames x five arms x five markets),
  every cohort cell (ten x five), every L2L aggregate, by-market block and equity-curve row (80 blocks, 15,217 rows),
  the rule objects, the trade sides and the subset relation between the two gates, the candidate's absent band and the
  missing live inputs. An artefact that fails any of them reads `Rejected` and draws nothing.
- **One summary for the table and the PDF.**
  `data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json` is written by
  `scripts/build_usd_l1_comparison_summary.js` from the same module; the page compares its own rows with it on every
  open and prints whether they are identical, with the comparison artefact's SHA-256 beside it.
- **The reviewed PDF.** `docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf` is asked for
  with a HEAD request and linked prominently at the top of section 08 the moment it is published; until then the section
  names the path and links the Data Gatherer's written report, which quotes the same figures.
- **Guards.** `tests/backtest_results_comparison.test.js` (11 tests), `tests/backtest_results.browser.test.js` (9),
  `tests/backtest_results.test.js` (10) and `tests/backtest_results_session_evidence.test.js` (11) pass together: 45
  tests, 0 failures, with `node scripts/verify_usd_l1_four_engine_comparison.js` at 18/18.

## Added 2026-12-29: sections 10 to 14, the four-artefact review

- **Five more sections on one package.** Sections 10 to 14 (`#section-review-arrival`, `#section-review-models`,
  `#section-review-ledger`, `#section-review-gallery`, `#section-review-limits`; hosts `#brReviewArrivalBody` to
  `#brReviewStatusBody`) are drawn by `backtester/assets/backtest-results-section-review.js`, loaded after section 09's
  module and mounted on DOMContentLoaded. The module reads exactly four committed artefacts under
  `data/usd-layer1-inputs/` and no other file: `usd-25f-v12-four-condition-report-v1.json` (the arrival record: the
  morning funnel, the gate reconciliation, the conviction bands and the completeness split),
  `usd-l1-four-engine-comparison-summary-v1.json` (the four USD models on three frames and five markets),
  `usd-25f-v12-direction-filtered-l2l-v1.json` (the ladder ledger: the two gates, the Full 5R and Half 3R ladders, the
  41-session live-fidelity replay, the 521-session historical simulation and the artefact's own per-trade rows) and
  `usd-25f-v12-l2l-expanded-grid-v1.json` (the rung counts the simulation was priced on). Two of the four are read a
  second time, from the module's own read, rather than borrowed from the sections above; the expanded grid is the
  review's alone.
- **Two vocabularies, fixed by the review note.** The gates print as "All eligible setups in the predicted direction"
  and "Only when the model recommends trading"; the ladders as Full 5R and Half 3R. A model's own string is quoted only
  inside the technical detail, attributed.
- **Reconciled on load.** Twenty-nine checks run before a figure is drawn: the funnel sums to the window, the two
  directions to the calls, the abstentions to their split, the five conviction bands to the calls, the gate union and
  the gate states close the window, the failed-check matrix sums to it, the completeness split divides the calls, the
  four conditions are published, the benchmark accuracy and its Wilson lower bound re-derive; every directional row of
  the four models on three frames and five markets re-derives its accuracy and interval; both ladder sources, eight lane
  blocks and the pooled totals re-add, the replay is filed apart from the simulation, the direction filter is named, the
  64 matched sessions reconcile, the rung counts re-derive and the limits are stated. A package failing any one reads
  `Rejected`, prints the failed checks in full and draws no figure; an absent package reads `Awaiting`, names its four
  files and prints no zero and no placeholder.
- **The claim under review, stated.** Section 14 quotes the artefacts' own limits and states that a figure of "Astra
  +49.48 R" cannot be verified against the four files and none of these five sections prints it from them; the figure is
  reconciled from its own package in section 15.
- **Guards.** `tests/backtest_results_section_review.test.js` (8 tests, one perturbation per check),
  `tests/backtest_results.browser.test.js` (10) and `tests/backtest_results.test.js` (10) pass together.

## Added 2026-12-29: sections 15 to 17, the live-rules update

- **Two records, three more sections.** Sections 15 to 17 (`#section-live-rules-v2`, `#section-live-rules-direction`,
  `#section-live-rules-status`; hosts `#brLiveRulesV2Body`, `#brLiveRulesDirectionBody`, `#brLiveRulesStatusBody`) are
  drawn by `backtester/assets/backtest-results-live-rules.js`, loaded after the review module. It reads two further
  committed artefacts under `data/usd-layer1-inputs/` and no other file:
  `usd-l1-astra-headline-reconciliation-v1.json` (Astra execution 8310: the four published conditions reconciled v1
  against v2, pooled and per market, with the exits and the change between them) and
  `usd-l1-direction-tables-live-v1.json` (Phase 3 of the five-phase Layer 1 USD comparison on the live rules). Neither
  carries a price path, a candle or a tape: both are counts and averages, and the page prints them only as such.
- **The first reading kept as history.** Section 15 prints the first reading (v1) beside the live-rule revision (v2) of
  the same 88 Astra mornings and never replaces it silently: Full 5R model-approved +49.4789 R becomes +25.9474 R on 262
  orders and 220 filled trades against 182 orders and 129 filled trades; Half 3R model-approved +0.0811 R becomes
  +17.3245 R; Full 5R predicted direction -84.7310 R becomes -65.4326 R; Half 3R predicted direction -101.9885 R becomes
  -44.9683 R. Every row prints orders, filled trades, positive and negative R outcomes, exactly zero R, still open at
  the end, win rate, realised reward-to-risk, net R and drawdown, each defined from the record's own metric
  definitions; the exits, the per-market block and the change between the two readings are printed apart, and the four
  markets' drawdowns are never added to the pooled drawdown.
- **The direction tables on the live rules.** Section 16 prints the 05:00 Europe/London session rebuilt from the
  calendar rule on 521 sessions (521 of 521 matching the three records that store it; 221 at 05:00Z and 300 at 04:00Z;
  four UK clock changes inside the window; 0 sessions crossing one), the measured outcome horizon (24 h x377, 48 h x4,
  71 h x2, 72 h x90, 73 h x2, 96 h x2, with the class partition and the EUR/USD Friday gap in the record's own words),
  the 270-of-270 inverse EUR/USD against DXY check with its Pearson r, the standalone engines' own-basis table, the four
  USD models on their own basis on both frames, the common basis on both frames, the Monday-to-Thursday against Friday
  split, each model's native confidence bands (none invented for the model that emits none), the five live Layer 1
  baselines in one table, call coverage with exact correct and incorrect counts, and the five balanced 32/32 cohorts.
- **Reconciled on load.** Twenty-eight checks run before a figure is drawn: the schemas and the research-only flags, the
  88-morning frame, the order and fill split, the sign split, the exit identities, the win rate, the target-hit rate,
  the averages, the realised reward-to-risk and the net R, the per-instrument sums, the delta as v2 less v1, the
  reconciled headline and the record's own checks and limits; the session cutoff rebuild, the clock-change count, the
  horizon counts and the class partition, the outcome availability per market and class, the inverse pair, the own-basis
  and common-basis accuracies and Wilson intervals, the horizon split additivity, the band sums, the five baselines
  against the tables they come from, call coverage and the balanced cohorts. Section 17 prints the two files read, the
  twenty-eight reconciliations and the records' own limits and not-claimed lists.
- **Guards.** `tests/backtest_results_live_rules.test.js` (8 tests, one perturbation per check),
  `tests/backtest_results.browser.test.js` (10) and `tests/backtest_results.test.js` (10) pass together with the
  review's 8: 36 tests, 0 failures.


## Added 2026-12-29: section 18, the final four-model comparison

- **One more section, the last on the page.** Section 18 (`#section-model-comparison`, host `#brModelComparisonBody`
  and `#brModelComparisonStatusBody`) is drawn by `backtester/assets/backtest-results-model-comparison.js`, loaded after
  the live-rules module and mounted on DOMContentLoaded. It reads one committed artefact under
  `data/usd-layer1-inputs/` and no other file: `model-comparison-v1.json`, the Data Gatherer's final four-model USD
  comparison on the sealed live-fidelity v2 rules - A the existing live USD Layer 1, B the equal-weighted programmatic
  baseline, C the research-led programmatic model (v021 rules) and D Astra 8310. Sections 1 to 17 are untouched.
- **Delivered byte-exact and sealed.** The file was copied from the Data Gatherer's package
  (`.local/final-model-comparison-20261229/model-comparison-v1.json`) without modification: 613,117 bytes, sha256
  `603ae681d51082057ca078af8edcbc6c1320dc6652c5a1eeecf2f663a2d816b0`, the digest the package manifest names for it. All
  ten files in that package - the three artefacts, the six builders and the manifest - were hashed against the manifest
  before the copy and matched; the accompanying verification report records 20 of 20 checks passed. The page prints that
  seal in section 18's status host and the test suite holds the printed constant to the committed file's own hash. The
  artefact is counts, averages and date lists only: no price path, no candle and no tape.
- **The decisive finding, printed first.** On Astra's 26 selected mornings the existing live Layer 1 (A), the
  research-led model (C) and Astra 8310 (D) called the same side on every one of the 26 dates - the record's own
  pairwise difference counts are 0 for A against C, A against D and C against D, and 1 each for the three pairs with B -
  and produced identical revised v2 books: 182 orders, 129 fills, 44 positive and 85 negative R outcomes, 34.11 % win
  rate, realised reward-to-risk 2.5161, +25.9474 R net and 17.2529 R drawdown on Full 5R; 459 orders, 321 fills, 164 and
  157, 51.09 %, 1.0637, +17.3245 R and 23.8844 R on Half 3R. The section states, in those terms, that the improvement
  on those mornings is associated with Astra's selection of trading days and not with superior directional predictions
  on those mornings, and quotes the record's own refusal to call it a verdict on which model is best.
- **The three comparisons.** Comparison 1, all four models across the identical 88 Astra assessment mornings, on both
  arms (predicted direction and own trade approval): A -32.1986 / -61.1707 R, B -16.4994 / -7.0821 R, C -2.5690 /
  +15.4779 R, D -65.4326 / -44.9683 R on the direction arm, with D's own-approval arm the +25.9474 / +17.3245 R book.
  Comparison 2, the identical 26 Astra-selected mornings with Astra's mask on every model: A, C and D the same book
  above; B, one date different, 180 orders, 127 fills, +25.3102 R Full 5R and +20.0597 R Half 3R; B approves on 7 of the
  26 and C on 25. Comparison 3, each model on its own trade-recommended mornings: masks A 85 of 88, B 14, C 77, D 26,
  with A -32.1986 / -61.1707 R, B +9.3522 / +6.7892 R, C +17.7880 / +16.9322 R and D +25.9474 / +17.3245 R. Every
  table prints mornings in frame, approved mornings, mornings armed, mornings filled, exit dates, orders, fills, the
  positive / negative / zero / open split, win rate, realised reward-to-risk, net R and drawdown - Full 5R and Half 3R
  always on separate tables and never added.
- **The accuracy, the trading days and the provisional label.** The accuracy table prints all twelve model-frame
  blocks - A 136/266 = 51.13 % (Wilson lower 45.15) on the 88 mornings, D 99/217 = 45.62 % (39.13), A, C and D 44/83 =
  53.01 % and B 45/83 = 54.22 % on the 26, B 26/46 = 56.52 % on its own 14 - with the note that no cell's Wilson lower
  bound clears 50 %. The trading-day table prints the unique mornings behind Astra's fills: 129 Full 5R fills on 23
  fill dates (23 armed, 39 exit dates, 104 closed on their own fill morning, 25 later) and 321 Half 3R fills on 26 (25
  armed, 40 exit dates, 302 and 19), with 0 fill dates outside the 88. Every Half 3R surface carries a `Provisional`
  pill and the record's own reason: lane 2's standing "bounded" rule is declared and not built.
- **Reconciled on load.** Twenty-three checks run before a figure is drawn: the schema and the research-only flag; the
  four models in their fixed A to D order; the 88 and 26 frames, the 26 inside the 88; every cell's mask against its
  frame (88, 26, or the model's own approvals); the order split, the R-sign split, the three order events summing to
  orders, the win rate, the date lists against their day counts, the exit kinds, the average win and loss R and the
  realised reward-to-risk, net R and net R per filled trade over the 40 comparison cells; the twelve accuracy blocks,
  their Wilson lower bounds and coverage, and the pooled cell as the four traded markets added up; the decisive check
  that A, C and D print one book on the 26 and that the agreement counts say so; the 26-morning mask under Astra's
  selection for all four models; comparison 3 as comparison 1's own-approval arm; the Astra trading-day block against
  the D own-approval cell's own date lists; the sixteen 521-window cells (kept for the reconciliation only, never
  printed); the record's anchors (16/16, 16/16, 20/20), its own 13 checks, its 6 limits and 3 not-claimed lines and its
  13 sealed inputs. A record failing any check reads `Rejected`, prints the failed checks in full and draws no figure;
  an absent record reads `Awaiting`, names its path and prints no figure, no zero and no placeholder.
- **Guards.** `tests/backtest_results_model_comparison.test.js` (12 tests, one perturbation per check),
  `tests/backtest_results.browser.test.js` (11 tests, section 18's rendered text and its own request bucket) and the
  seven other `backtest_results` files pass together: 81 tests, 0 failures.
