# Changelog
## 2026-12-28 (Backtest Results: section 08, the four-engine comparative package, and the two section 07 artefacts published)

- **An eighth section, four engines on one comparison.** `backtest-results.html` gains **08 Four-engine comparison**
  (`#section-four-engine`, the nav entry "Four-engine comparison, section 08", host `#brFourEngineBody`), drawn by the
  new `backtester/assets/backtest-results-comparison.js` and called from `applyState()` in
  `backtester/assets/backtest-results.js`. The page now reads sixteen data artefacts: the three it always read, the seven
  optional ones of the earlier sections and six more from the Data Gatherer's comparative package.
- **The package, promoted with its digests checked.** `usd-l1-four-engine-comparison-v1.json` (5,677,539 bytes,
  `fb91657fff06…`), `usd-l1-research-led-replay-v1.json` (755,878, `9280ac79e7d6…`),
  `usd-l1-research-led-factor-audit-v1.json` (10,571,952, `c134040a1c93…`),
  `usd-l1-research-led-coordinator-transfer-v1.json` (20,515, `a14525243812…`), Astra's run-8310 answers and record
  (`32955829057f…`, `7759bc048336…`) and the written report `docs/research/usd-session/comparative/
  USD_L1_FOUR_ENGINE_COMPARISON_20261228.md` (`29b611b65221…`) all hash to the digests the hand-over manifest pins.
- **Astra run 8310 filed, not merged.** `scripts/build_usd_llm_challenger_v2_cohort_results.js` files the transfer
  manifest's adapted 88-morning block, verbatim, as `usd-llm-challenger-v2-cohort-results-v1.json`: the published
  64-morning `usd-llm-challenger-v2-results-v1.json` keeps its own arm, and the two are never combined. The block's DXY
  cell (69 calls, 64 scored, 27 hit, 42.19 %) is checked to equal the comparison artefact's identical-date frame.
- **One summary behind the table and the PDF.** `scripts/build_usd_l1_comparison_summary.js` writes
  `usd-l1-four-engine-comparison-summary-v1.json` (872,218 bytes: 1,035 directional rows, 848 execution rows) from the
  same module the page loads, with the digests of the comparison, the replay and the module pinned inside it. The page
  compares its own rows with the published summary on every open and prints whether they are identical.
- **Nine filters over the published cells.** Analysis engine, frame (521-morning full period, 88-morning identical-date
  union, 455 live-supported mornings, or one of the ten 32/32 market cohorts), market, direction, conviction band,
  Full L2L 5R or Half L2L 3R, maximum-opportunity or native trade approval, trade outcome (winning, losing, open,
  unfilled) and execution venue. Every row carries its own counts and denominators: directional calls, scored, hit,
  miss, flat, no outcome, accuracy and Wilson lower bound; orders, filled, target, stop, open, unfilled, resolved,
  execution win rate, net R, max drawdown R and per cent.
- **Reconciled before it is drawn, or not drawn at all.** The module runs eighteen checks on load - 5,210 replay cells,
  1,760 identical-date cells, three frames x five arms x five markets of tallies, ten 32/32 cohorts, 80 L2L blocks and
  15,217 equity-curve rows, order counts, win rates, mean R, drawdowns and the by-market sums - and an artefact that
  fails any of them is printed as `Rejected` with every problem named and no figure drawn. Nothing is simulated: the
  direction and band filters count the artefact's own per-morning cells with its own flat bands and market-side mapping,
  and unfilled orders are never attributed to a direction or a band.
- **Section 07's two artefacts are published and validate.** The replay passes the page's sealed-dataset guard (521
  mornings, one collapse, `h1-v12`, `set_sha256`), so its own words fill the outcome cells; the factor audit was
  published in the `factor_mornings`/`field_cells` shape, so `validateFactorAudit` now reads either shape, groups the
  published rows by morning, prints the artefact's own class (`FRESH`, `OLDER_BUT_VALID`, `STALE`, `MISSING`,
  `UNAVAILABLE`, `CONTEXT_ONLY_NO_FIELD`, `CONTEXT_IN_FORCE`) and reads its four counts from those classes. The audit
  pins the seal file the replay pins rather than a set digest, and it is accepted only when that digest matches and the
  audit's own checks name the same seal.
- **The independent verification script.** `scripts/verify_usd_l1_four_engine_comparison.js` re-derives everything it can
  without the page's module: session dates and outcome definitions, trade counts, identical execution mechanics, every
  equity curve, dashboard/PDF figure equality, the uncalibrated candidate against the live node's ten-point buckets, the
  missing live inputs and the absence of any private tape row or credential (18/18 checks pass).
- **Guards.** `tests/backtest_results_comparison.test.js` (new, 11 tests); `tests/backtest_results.browser.test.js` (9
  tests, adding section 08's tables, filters, cohort cell and the published-PDF link);
  `tests/backtest_results.test.js` (eight sections, sixteen artefact URLs, the comparison script tag);
  `tests/backtest_results_session_evidence.test.js` (the audit's published shape and the seal-file identity). Run
  together: 45 tests, 0 failures.
- **What is not done.** The Designer's reviewed comparative PDF is not in this repository yet: section 08 links it
  prominently at `docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf` the moment it is
  published and until then names the path and links the written report. No live-trading system is touched.
## 2026-12-27 (Backtest Results: section 07, session-level evidence drawn from the committed artefacts only)

- **A seventh section, morning by morning.** `backtest-results.html` gains **07 Session-level evidence**
  (`#section-evidence`, the nav entry "Session-level evidence", host `#brSessionEvidenceBody`), drawn by the new
  `backtester/assets/backtest-results-session-evidence.js` (wired after `backtest-results-selection.js` and called from
  `applyState()` in `backtester/assets/backtest-results.js`). The page now reads ten artefacts at every open - the three
  committed ones it always read and seven optional ones - each recorded as present or absent in `artifactPresent()` and
  named in the fail-list and the footer.
- **Four chips, one per testing condition.** Condition 1 "Original gated directional analysis" lists the
  Equal-Weighted Programmatic Baseline's sealed per-morning record (`usd-25f-intended-executable-v12.json`, 521 mornings
  `2024-12-02` to `2026-11-30`, 110 call mornings, 17 allowed, 318 blocked, 186 abstained) with Astra V2's own answers
  from `usd-llm-challenger-v2-assessment-export.json` as the second model on its own denominator (64 rows, 47 calls,
  newest `2026-11-06`); condition 2 "Unfiltered directional diagnostic" fans the same calls over EUR/USD, XAU/USD,
  NAS100 and BTC/USD, one row per morning and market, DXY left out because it is condition 1's benchmark; conditions 3 and
  4 "Full L2L 5R performance" and "Half L2L 3R performance" list one row per filled trade of
  `usd-25f-v12-direction-filtered-l2l-v1.json` for the direction-filtered and standalone passes, each row naming its
  ladder (retrospective expanded grid before `2026-10-05`, archived snapshot from that date on).
- **Each row is the artefact's own words.** Direction, net score, the band and what kind of band it is (the frozen lookup
  on agreement and participation for the baseline; its own stated band for Astra V2, with no calibration published for
  that model, so never read as a probability), the gate reading, the checks it passed or failed (E1 to E6 named),
  usable signals and families, and the outcome where the per-morning replay publishes one.
- **Filters that narrow, never widen.** Model (or ladder pass in the two L2L views), market, and trade-and-outcome, the
  option values being `status:allowed`, `status:blocked`, `status:abstained`, `status:target`, `status:stop`,
  `status:open` and `outcome:<word>` as the artefacts spell it, with a sentence stating the count narrowed to
  (`status:allowed` -> 17 rows in condition 1). Twenty-four rows to a page, newest first.
- **A morning opens onto the 25-factor register.** Code, name, role, source, timestamp, freshness class (`available`,
  `missing`, `older_but_valid`, `rejected_stale`) and contribution, in the register's order, from the factor audit where
  it publishes that morning and otherwise from the requirements' own row
  (`usd-25f-implementation-requirements-v1.json`) - 25 rows, every cell awaiting where the audit is absent, never a zero
  and never a filled band. The L2L views say they are trade rows and that the register opens on the directional views'
  mornings.
- **Astra V2 is never added to the baseline.** Where its export publishes no band the cell reads
  `Not published for this model` and the net score reads `-`; its checks column prints its own abstention reason beside
  the baseline's on the same morning; its key factors and rationale are quoted as its own.
- **Nothing is computed.** No band, score, contribution, weight or outcome is derived on the page, and no algorithm,
  threshold or artefact is changed: every cell is the artefact's own word or number, and no backtest is rerun.
- **Awaiting, in words, until two files are published.** `data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json` and
  `data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json` are not committed on this branch, so the replay pill
  reads `Awaiting` and names the path, the newest baseline morning reads "No call ... no band ... Awaiting the
  per-morning replay" rather than an outcome, and the outcome column says awaiting rather than showing an empty cell.
  Both files are validated before a cell is drawn - the sealed dataset's identity (`h1-v12`, `set_sha256`), the 521
  unique mornings, the five markets on both models, the 25 register codes with a freshness class and a contribution -
  and a published artefact that fails any check is `Rejected`, its problem printed and its figures kept off the table.
- **The contract is written down.** Section 7 of `docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`
  states both shapes and the validation rules; `docs/dashboard-design/BACKTEST_RESULTS_DASHBOARD_20261227.md` now lists
  seven sections, the further artefacts the page reads and section 07's own record, and its guard table is brought up to
  date.
- **Guards.** `tests/backtest_results_session_evidence.test.js` (new, 11 tests): the four conditions counted from the
  artefacts alone, the rows and their order, the filters and the paging, the awaiting wording, the replay's and the
  audit's validation against the sealed dataset, the rejected branch, and the absence of any computed band, score or
  contribution. `tests/backtest_results.browser.test.js` (7 tests): section 07 over the repository's own server - the
  chip list, both awaiting pills, the 521-row count, the newest baseline row's wording, the register opened on a
  morning (25 rows, all awaiting), the `status:allowed` filter to 17 rows and the Astra V2 filter to 64 rows - plus a
  replay fixture served at its URL through `page.route()` and a stale-sha variant asserting `Rejected` and the fall-back
  to awaiting. `tests/backtest_results.test.js` (10 tests) now asserts seven sections, three committed and seven
  optional URLs (ten sorted) and the single session-evidence script tag. `tests/backtest_results.test.js`,
  `tests/backtest_results_selection.test.js`, `tests/backtest_results.browser.test.js` and
  `tests/backtest_results_session_evidence.test.js` pass together: 32 tests, 0 failures.
## 2026-12-27 (Backtest Results: the three things the page names, and keeps apart - labels only)

- **Three names, one row each.** Section 01 of `backtest-results.html` gains **"The three things this page names, and
  keeps apart"** (`#brNamingTitle`, `#brNamingBody`), drawn by `renderNaming()` from the `NAMING` table in
  `backtester/assets/backtest-results.js`: the **Equal-Weighted Programmatic Baseline** (the frozen intended 25-factor
  engine: twelve voting signals in six voting families, one unit of say per family, then the deadband, the band lookup
  and the trade formula), the **independent Astra analysis** (gpt-6.3-astra's own answers - V1 over the twenty-morning
  diagnostic, V2 over its own sample, each on its own denominator) and the **research-led programmatic candidate** (a
  different construction from the frozen baseline, not a re-weighting; the one candidate artefact is a proposal, status
  `PROPOSED_NOT_RATIFIED` - it is not built, the page reads no candidate artefact and no figure on the page belongs to
  it). The block quotes the diagnostic artefact's own `engines[0].what`.
- **The equal weighting is the book's own, and the page says where it comes from.** IR-8 of
  `config/usd_l1_factor_rulebook_v1.json` reads "Six families, one unit each." and all six voting families of
  `config/usd_l1_decision_rules_v1.json` (`rates`, `risk`, `usd`, `commodities`, `cross_asset`, `event`) carry
  `"weight": 1`, with the family vote fixed as the mean of its usable signal votes. No weight, aggregation, threshold,
  factor treatment or published figure is changed anywhere by this work: it is prose and labels, and every artefact stays
  exactly as committed.
- **The engine filter wears the same names, the same ids.** `ENGINES` labels become "Equal-Weighted Programmatic Baseline
  (`programmatic_25f`)", "Independent Astra analysis · V1 (gpt-6.3-astra, twenty-morning diagnostic)" and "Independent
  Astra analysis · V2 (gpt-6.3-astra, its own sample)", and the "all" option reads "All three, each on its own
  denominator". The option values stay `all`, `programmatic_25f`, `astra_v1`, `astra_v2`: they key the artefacts.
- **"V2 is a proposal" leaves the prose.** Astra V2 is published, so the module header, the section 01 caveat and the
  section 05 note now say that both Astra analyses answered a direction and a trade yes or no on their own samples and
  that neither carries an entry, stop, target or R. Two empty-state messages that still called the Astra analyses
  "challenger" now read "Neither Astra analysis has an L2L result ..." and "No trades are replayed for either Astra
  analysis ...", and the empty state points at the Equal-Weighted Programmatic Baseline rather than "the 25-factor
  engine, or ... all three engines". The proposal wording survives only where it is still true: the
  branches for an absent optional artefact (the page still prints the proposal state and no figure when
  `usd-llm-challenger-v2-results-v1.json` is missing) and the diagnostic artefact's own `engines[2]` block, quoted as
  committed. The page title, description,
  lede and the section 02, 04 and 05 notes now name the three things; the section 05 note also says a curve comes from
  the artefact behind each strategy (the Phase 22 simulation or the expanded-grid pass).
- **Results-page only, by decision.** The rename is not mirrored into the control room
  (`backtest-engine-v2.html`, `backtester/assets/backtest-engine-v2.manifest.json`, `backtester/tests/required_inputs_intended.test.js`):
  that page prints the Required inputs checklist and the workflow, not the results comparison. Mirroring it would move a
  second page's tests for no gain in what this page says and is a separate change if the owner wants it.
- **Guards.** `tests/backtest_results.test.js` gains one test (10 in all): the three `ENGINES` labels, the three `NAMING`
  labels, one `#brNamingBody` host inside section 01, `renderNaming()` wired into the render check, the candidate row's
  "not built" and its "no figure here belongs to it", the 6-families-of-weight-1 / 12-signal provenance read from the
  frozen config, the IR-8 quote, and that no visible string still calls the Astra analysis a challenger.
  `tests/backtest_results.browser.test.js` asserts the three rendered rows, that the
  candidate row carries no percentage, and the filter's labels against its values. `tests/backtest_results.test.js` (10),
  `tests/backtest_results_selection.test.js` (4), `tests/backtest_results.browser.test.js` (5),
  `tests/usd_25f_v12_l2l_expanded_grid.test.js`, `tests/usd_25f_v12_l2l_expanded_results.test.js` and
  `tests/usd_llm_challenger_v2_results.test.js` (17 together) all pass. Record:
  `docs/dashboard-design/BACKTEST_RESULTS_DASHBOARD_20261227.md` ("The three names") and section 6 of
  `docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`.

## 2026-12-27 (the L2L grid extended mechanically over 521 sessions, the four runs published, Astra V2 published and matched)

- **The L2L grid is extended mechanically, not re-anchored.** `scripts/build_usd_25f_v12_l2l_expanded_grid.js` reads the
  two hand-marked anchors and the established spacing of each lane, and generates every integer step
  `price(step) = anchor_low + step * spacing` from one rung below the window's lowest bid low to one rung above its
  highest ask high - plus one full rung of headroom each way - with the half grid as the midpoint of every adjacent
  pair. 245 full and 486 half rungs over the four lanes (EUR/USD -30..22, gold -23..22, NAS100 -53..12, BTC/USD
  -48..31); the archived 22 rungs are all reproduced at their own prices and each rung records its origin (`seed`,
  `snapshot_rung`, `live_file_rung`, `gap_filled`, `extended`). Missing rungs and recorded market closures are kept
  apart: gold 2025-04-18 and 2026-04-03 and Nasdaq 2025-04-18 are named, never filled.
  `data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json`, built by `scripts/build_usd_25f_v12_l2l_expanded_grid.js --package <dir>`.
- **Four runs over the whole window.** `scripts/build_usd_25f_v12_l2l_expanded_results.js` executes the documented
  reclaim on the private two-sided M5 tapes (`l2l_reclaim.js` + `l2l_reclaim_bid_ask.js`, arming `first_per_pair`) on
  the expanded grid: Standalone Full L2L 5R (1826 orders, 1712 filled, 11.60 %, -180.8295 R), Standalone Half L2L 3R
  (2022 orders, 1830 filled, 22.94 %, -86.8830 R), the programmatic 25-factor direction-filtered Full L2L 5R (375
  orders, 345 filled, 15.65 %, +29.3742 R) and Half L2L 3R (420 orders, 364 filled, 24.93 %, +10.7604 R), pooled and
  per market with every path and equity curve. The direction filter is the engine's own call (109 calls; a blocked
  morning is not a call). `data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json`.
- **The 41-session results are preserved and the reconstruction is labelled.** `reconstruction.label` is
  **retrospective fixed-grid reconstruction** for the 480 sessions that opened before the anchors' date, the 41-session
  archived-snapshot results stay the only as-of-ladder result (quoted in the artefact and still printed in their own
  rows), and no generated rung is represented as a historical mark.
- **Astra V2 is published and its two filenames reconciled.** `scripts/build_usd_llm_challenger_v2_results.js`
  transcribes the challenger lane's Coordinator report (execution 8308 of workflow `V43a5gWNOy585o74`) and its run
  record into `data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json`: 64 mornings (54 balanced primary), 47
  scored, 34.04 % on DXY, Wilson lower 22.17 %, 17 NO_CALL, 13 would trade, $1.059764 for one request. Every digest
  the report pins is recomputed; `intake.naming` reconciles the lane's filename with the one the page reads.
- **Matched-session comparison, same grid and same mechanics.** The results artefact carries `matched_sessions`:
  Astra V2's 64 assessments and the engine on the same 64 sessions, four arms (directional and trade gates), 225/244
  engine orders against 162/179 Astra orders, pooled and per market, with the 64-row exchange.
- **The page draws all of it.** Six strategies in the filter (the two archived rules, the two direction-filtered rules,
  the two expanded-grid standalone rules), an Expanded grid card group in section 01, the matched-session panel in
  section 04, a Sample row and `of 64` cells for V2 in section 02, the retrospective caveat above the sections, and
  the expanded grid in the sources table.
- **Guards.** `tests/usd_25f_v12_l2l_expanded_grid.test.js` (7), `tests/usd_25f_v12_l2l_expanded_results.test.js` (6)
  and `tests/usd_llm_challenger_v2_results.test.js` (4) are new; `tests/backtest_results.browser.test.js` covers the
  published state. Record: `docs/research/usd-session/v12/L2L_EXPANDED_GRID_RECONSTRUCTION_20261227.md`.

## 2026-12-27 (Backtest Results: the four conditions separated, the engines side by side, digest-selected examples, the private candle preview, and the Required inputs card on the accepted dataset)

- **The Required inputs card now counts the accepted dataset, not the historical v10 statuses.**
  `backtester/assets/required-inputs-intended.js` reads coverage from the accepted sealed dataset version 12's own
  seal record - added to the card's manifest as a seventh artefact - and reads the phase 12 gap ledger only for the
  source access states, gap codes, blockers and next action it alone records. The three layers now read 4582 of 4689
  requested input-sessions present in the accepted sealed dataset v12 (h1-v12), 107 absent (2.28 %), with the
  ledger's 135 stale sessions named as the ledger's own on v10; ten rows have every declared input present in v12
  against seven in the ledger's v10; every row and leg states the v12 count first and the ledger's v10 count after
  it. The manifest's stale execution wording - 0 of 521 allowed, 114 research calls, dataset version 11 - is corrected
  to the accepted v12 run: 17 of 521 allowed, 109 research calls, 17 trades, 24 of 24 fields.
- **The four testing conditions are printed apart.** Section 01 gains `The four testing conditions, counted apart`:
  conditions 1 and 2 (directional accuracy, a genuine call scored against a declared benchmark) carry their own
  figures, denominators and boundaries, and conditions 3 and 4 (the two L2L mechanics tests) read blocked with the
  coverage the report says they lack. The paragraph states that the Phase 22 simulation on the 41 ladder-eligible
  sessions is not a scoring of conditions 3 and 4.
- **The three engines are compared side by side, one column each.** Section 02 keeps the one-engine-per-row table
  and adds `Measure | 25-factor engine | Astra V1 | Astra V2 (awaiting)` covering state, DXY scored, accuracy, Wilson
  lower bound, NO_CALL, direction answered, trade answer, why only the engine has L2L figures, and cost.
- **The page is ready for the results that are still to come, with no architectural change.**
  `data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json` and
  `data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json` are read when they exist and their absence is the
  awaiting state; the contracts are in `docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`. A new
  browser test serves a fixture at each URL and exercises the path: 20 strategy rows, 20 curve paths, 508 gallery
  trades, 16 example groups, the published V2 column and its figures.
- **Five wins and five losses per market, rule and pass, selected by digest.**
  `backtester/assets/backtest-results-selection.js` picks the five targets and five stops with the smallest SHA-256 of
  `<rule>|<market>|<date>|<direction>|<line>`, prints the first eight hex characters under each example, and lists
  every example a short group has rather than padding it. The module's SHA-256 is held to `node:crypto`, and the
  selection is recomputed from the artefact independently.
- **The words the page uses are stated in one table.** Directional call, abstention, blocked morning, execution
  trade, win/loss/open, win rate, cumulative R, drawdown and the two bases, each with its figure - 109 calls (54
  bullish, 55 bearish), 186 abstentions (94 + 92), 318 blocked, 17 allowed, 122/132 filled orders, 43 targets, 191
  stops, 20 open.
- **The trade replay gallery gains the reclaim formation and a private candle preview.**
  `scripts/serve_private_replay_preview.js` (`npm run preview:private-replay`, 127.0.0.1 only) serves one private M5
  tape after three gates - the committed authorisation record
  (`usd-25f-v12-private-replay-preview-authorisation-v1.json`), the 41 ladder-eligible sessions of four markets, and
  the tape's sha256 against the accepted package manifest. `backtester/private/replay-preview.html` draws the actual
  M5 candles, the committed ladder levels that cross the session, the reclaim formation, the entry, the stop, the
  target and the exit. No tape is committed or published.

## 2026-12-27 (Backtest Results: a page of its own that prints the artefacts, with the Astra V1 diagnostic beside the engine)

- **The results are now a page, not a paragraph.** `backtest-results.html` prints the sealed USD 25-factor engine's own
  results and the Astra V1 challenger diagnostic in six sections of their own: performance overview, analysis engine
  comparison, market performance, strategy performance, equity curves and the trade replay gallery. Every figure is read
  from a committed artefact when the page opens - the Phase 22 results, the four-condition report and a new diagnostic
  artefact - and nothing is typed into the page.
- **The Analysis engine comparison carries the completed Astra V1 diagnostic, labelled as what it is.** Execution 8307 of
  the disabled manual workflow `eq30UyF6VaISpVur`, one `gpt-6.3-astra` request at high reasoning with no tools, twenty
  sealed mornings: the engine answered 10 of 20 DXY calls correctly (50.00 %) and Astra 8 of 18 scored (44.44 %) with 2
  NO_CALL, the engine's ten misses were recovered 0 times and its ten hits kept 8 times, direction agreement 17 of 20,
  and the one request cost $0.249004. A twenty-session stratified diagnostic is not full-period performance, and the page
  says so above the sections: the sample was ten engine misses and ten engine hits by design. Astra V2 is shown as a
  proposal only - nothing built, registered, called or paid.
- **The diagnostic is an artefact with provenance, not a transcription typed into a page.**
  `data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json` is written by
  `scripts/build_usd_llm_challenger_v1_diagnostic.js`, which re-adds every count, recomputes each accuracy and each
  Wilson lower bound with the sealed controller's own `wilsonLowerBound`, and refuses to write if any figure disagrees
  with the challenger lane's build record. That record lives on `research/usd-llm-challenger-v1-20261227` and is not
  merged here, so the artefact pins its branch, commit, blob and sha256 and says the record is not in this tree.
- **Nothing is borrowed where no result exists.** The direction-filtered Full L2L 5R and Half L2L 3R are named in the
  strategy filter and shown as not run, because the Phase 22 simulation armed direction `both` and the private
  five-minute tapes a direction-filtered pass needs are not in the repository; neither challenger carries an entry, stop,
  target or R, so no L2L trade, equity curve or R multiple is printed for either. DXY carries an accuracy and no L2L row,
  and every surface says so rather than borrowing a figure.
- **Four filters narrow every section**: dataset version (one option, version 12, and the page says so), analysis engine,
  market and strategy. The trade replay gallery adds outcome chips and pages its filled paths eighteen at a time, each
  card a schematic drawn to scale from the published prices with the armed, fill and exit marks - the intraday shape is
  not drawn because the private tape is not in the repository.
- **Reachable from the control room and from the rail on every page.** `backtest-engine-v2.html` gains a gold
  **View Backtest Results** button above its selectors, and the shared rail gains `View Backtest Results` as an outbound
  entry in the Evidence group between `Backtest Engine v2` and `Task Board`, in both variants. The nav builder now knows
  seventeen pages and eleven outbound entries; the nav guard's pins moved with it and still passes 7 of 7.
- **Guarded.** `tests/usd_llm_challenger_v1_diagnostic.test.js` (7 tests), `tests/backtest_results.test.js` (8 tests) and
  `tests/backtest_results.browser.test.js` (4 tests, over the repository's own server) hold the figures, the filters, the
  wording and the separation of the experiments. The Required inputs card, the sealed record, its seal, the four-condition
  report and the live trading systems are untouched.
## 2026-12-11 (the architecture document is now a manual a reader can follow, and a promise an agent can test)

- **The Backtest Engine architecture SSOT was rewritten, not re-worded.** `docs/backtester-architecture/backtest-engine-architecture-v2.0.html`
  (thirty landscape pages, rendered beside it as `backtest-engine-architecture-v2.0.pdf`) replaces the fourteen-page
  technical document with a main guide written for the reader and appendices written for the build. The narrative now
  follows a reader's questions - what the engine does, the process, the choices, the data, one day, the tests, the
  period, the results, operating it, errors, extending it, open items - and no file name, hash, command line or
  internal identifier appears anywhere in pages 1 to 24. Version 1.0 and its 1.1 revision remain in the folder,
  unedited, as the technical record behind the rewrite.
- **Every behaviour now carries a label and a reference.** Forty promises - `R-A1` to `R-L1` - each appear once, in a
  green box on the page that owns them, and once in Appendix 3 beside the code that keeps them and the suite that
  exercises them. Each is also labelled `Working now`, `Still to build`, `Waiting for data` or `Decision needed`, so
  an agreed behaviour that is not implemented is visible rather than blurred; nothing was rewritten to match the
  implementation, and no settled rule was reopened.
- **Every number is now checkable with one command.** `scripts/check-backtest-engine-manual-claims.js` re-reads all
  forty-four counts the manual prints from the six artefacts that publish them, prints a line per claim, writes
  `evidence/claims-v2.0.json`, and fails when one has moved; it also proves all nineteen task-board cards the manual
  cites still exist. It reports `44 of 44 claims hold; 19 of 19 cited cards exist`.
- **The rewrite is guarded, so it cannot quietly become technical again.** `tests/backtest_engine_manual.test.js` 5/5
  holds four things: the document is complete (thirty closed pages, a footer and a number on each, the printed count
  matching the page count), every one of the thirteen figures is captioned and numbered in order with its image on
  disk, the main guide carries no file name, path, URL, hash, code span or internal identifier, and the references in
  the green boxes are exactly the rows of Appendix 3 with no duplicates on either side. The fifth test runs the claims
  script, so a drifted number fails here rather than in a reader's head.
- **The figures are reused and honestly labelled.** The same seven captures of the live dashboard are cropped to the
  part under discussion and annotated with numbered callouts keyed to the caption; six paragraphs that were doing a
  diagram's job became drawn diagrams, and every caption says which it is. The build still refuses to write the PDF if
  a page overflows, a footer is missing, content runs behind the footer, or an image failed to load; the report is
  `evidence/pdf-report-v2.0.json`, `problems: []`, thirty pages, thirteen figures.
- **Reachable from the index, and from the PDF.** `docs/ARCHITECTURE.md` now names v2.0 as the current SSOT with v1.0
  kept as history, and `docs/backtester-architecture/README.md` names the source, the rendered PDF, the claims report
  and the page images, so a reader lands on the current version rather than the archived one.
## 2026-12-11 (the work that is left has one page, and that page is generated)

- **The remaining work is one read-only page, generated from eight lane-owned files.** `backtest-engine-board.html`
  carries all 31 cards - 6 to do, 1 in progress, 7 waiting on you, 5 blocked, 1 ready to verify, 11 done - in six
  status columns, with the counts, the seven cards that block the first real run and the seven that need a decision
  from the reader stated above the board. Each card opens to say why it matters, what happens next, what acceptance
  means, what the reader has to answer and where the evidence is; every evidence path is a committed file.
  `scripts/build_backtest_engine_board.js` reads `data/backtest-engine-board/lanes/*.json` (one owner per file),
  merges them into `data/backtest-engine-board/register.json`, and refuses a register that would mislead a reader:
  a duplicate id, a title carrying a file name, prose that does not end as a sentence, an acceptance list under two
  lines, an evidence path that does not exist, a field holding a 32-character token or a credential, a blocked card
  that names no dependency, a user action on a card that is not waiting on you, a completion record on a card that
  is not done. It renders the page between five `BOARD:` regions in the page's own line endings, so a rebuild
  changes the sentence that moved and nothing else, and `npm run board:check` fails when the page or the register is
  behind the lanes. The page filters by owner, workstream, backtest scope and first-run need with inline JavaScript
  that fetches nothing and saves nothing; with scripting off every card still renders and the page says so.
- **The board is reachable from every published page.** `backtester/partials/shared_nav.html` gained a `Task Board`
  outbound rail entry beside `Backtest Engine v2` in both rail variants, `backtester/scripts/build_shared_nav.js`
  registered the page as the sixteenth, and `--write` placed the block: `--check` reads
  `16 pages, 21 rail entries, 10 outbound, 0 change(s)`. `backtester/tests/site_nav_consistency.browser.test.js` now
  pins both outbound hrefs and the sixteen-page report, and fails a page that mixes line endings.
- **Two guards hold the page: what it says, and how it behaves.** `tests/backtest_engine_board.test.js` 5/5 builds in a
  temporary workspace and tests the committed register against the committed page, checks one lane per card, one card
  per id and one region per name, and refuses 22 hand-built registers card by card. `tests/backtest_engine_board.browser.test.js`
  4/4 opens the page in Chromium and holds the shared bar and rail, the card count against the register, the per-status
  columns, the action list, zero page errors and no request beyond the page's own files and its fonts, an opening card's
  five labelled fields with its evidence links, the filter narrowing/counting/resetting, the board with JavaScript off,
  and five widths from 1440px to 390px with no horizontal scroll. `--check` was run after the build and after the
  navigation write, and the engine page's own eighteen-test guard still passes with the new rail entry in place.

## 2026-12-10 (the handoff can name its arming scope, and a run's identity covers its tape)

- **The hosted handoff names the arming scope, and refuses to guess it.** `engine-run.yml` already took `arming`,
  and the CLI, the store, the controller and the record already carried it - but the published page could not say
  which scope it wanted, so the journey's hand-off could only ever ask for the dataset's declaration. The journey
  panel now has an *Arming scope* select, filled from the registry (`registry.armingScope`: the scopes reachable by
  the asset's own declared documented modules, derived from `test_modules`, never typed into the page). A selection
  that runs the documented L2L rule states **no** command and offers **no** deep link until a scope is chosen;
  `{arming}` in the command template expands to ` -f arming="<scope>"` and to nothing for every other asset, so the
  argument is omitted where it is irrelevant rather than sent as a no-op. The scope does not carry across assets, and
  `datasetDigest`-style defaults are not invented for it. The local control room gained the same select and reads
  `arming=` from the deep link, so the handed-off choice runs exactly the run the command line would produce.
  `backtest_engine_v2.run.browser.test.js` 5/5 (both scope paths and the irrelevant-asset path, static and attached),
  `engine_journey_bridge.test.js` 4/4. **The hosted control requirement is still open** and now says so: the page
  hands a declaration to an authorised route; it does not start, cancel or watch a run on the published host.
- **A run's identity now covers what it executed over, and the publish route compares digests instead of assuming
  them.** `datasetDigest` covers the model's feed and the accounting policy, and is deliberately blind to the tape a
  path rule walks, the ladder it arms at, the grid point and the setup declaration - so two runs over different tapes
  could share an id, and `--check` reported `dataset_digest_matches: null` for every published run because the
  reopen was never given the asset. Both are fixed: `dataset.execution_digest` is bound (only when the fixture carries
  execution inputs, so every earlier published id and both committed demonstration records still reproduce), the
  publisher passes `--asset`/`--dataset` to `--open`, a mismatch refuses publication, and `--check` treats "not
  compared" as a problem instead of a match. `engine_identity_execution_inputs.test.js` 3/3 proves a tape candle, a
  ladder level, the grid point, the fixture's arming declaration and a conversion rate each move the run id, that a
  model input moves the dataset digest instead, and that reopening against a re-taped fixture reports
  `execution_digest_matches: false` while the dataset digest still matches. Republished: `81173c1f3181935f`
  (`per_line`), `cb5d77ee3174cb9e` (`first_per_pair`), `49f2091ab175fa29` (`usd-tape-demo`), all
  `dataset_digest_matches: true` / `execution_digest_matches: true`, `--check` ok.
- **Three status questions were answered from the merged tree rather than from a comment.** The pre-setup ladder is
  recoverable for the 2026-10-05 London cutoff and nothing earlier, because `data/l2l-levels.json` is committed with
  its own history (zero levels on 2026-10-01, BTCUSD only on 2026-10-03, all four on 2026-10-04) while removals and
  pre-2026-11-21 availability are unrecoverable. The Cloud pair is **behind** the merged repository again: deployed
  `4488ec74…` (09:22Z), merged `96049572…` (#103), rebuilt `b81c7088…` with this change - reported, not deployed. And an
  approved executable research model now exists (`usd_l1_25f_h1`, #103) but is not an engine asset and carries no
  trade authority; the missing artefacts are the F11/F12/F7-F25 rule definitions and the calendar gate.
- **The published host was read over HTTP after the merge, not inferred from the checkout.** The live `index.json`
  lists six runs and the three new ones carry `dataset_digest_matches: true` / `execution_digest_matches: true`; the
  live `journey.json` template carries `{arming}` and only `usd-documented-l2l` exposes scopes; the live page serves
  both selects; and a headless Chromium read of the published page shows the documented asset withholding the command
  and the deep link until a scope is chosen, then stating `-f arming="first_per_pair"` and a link carrying
  `arming=first_per_pair`, with the two scoped rows reading `per_line (named by the run)` and
  `first_per_pair (named by the run)` and **0** page errors - while the engine controls stay disabled on that host.
  **Hosted integrated control is still open**: the page hands off, it does not drive. The three runs published before
  this change keep `dataset_digest_matches: null` and are left as they were: "not checked when published" is not a
  match, and rewriting artefacts an earlier pass signed would not make it one.

## 2026-12-10 (the published page has a route, and the deployed paths have a boundary)

- **A published page can run the engine without a local process.** `backtest-engine-v2.html` was detached on GitHub
  Pages - correctly, because Pages runs no Node - but that left no route at all. `.github/workflows/engine-run.yml`
  is that route: `workflow_dispatch` only, `contents: write`, Node 22, six inputs (asset, dataset, tests, validation,
  `abort_after`, publish), **no secret**, and `[skip ci]` on the commit it makes. It runs
  `scripts/publish_engine_run.js`, which runs the engine's own command line (`--save`, then `--open`, then
  `--analyse`) and commits `<run_id>/record.json`, `<run_id>/reopen.json`, `<run_id>/analysis.json` and one entry in
  `data/usd-layer1-backtester/engine-runs/index.json`. The page gains a *Published runs* block that reads that index,
  links each run's three documents and states no number of its own. `tests/engine_publish.test.js` 6/6 (the
  committed run is what the checkout reproduces, no machine path reaches a published file, a republication keeps one
  entry, a mutated index fails `--check`, the workflow is dispatch-only with no secret, the page reads the register);
  the Chromium journey test renders one row per published run and compares the balance with the record's.
- **What the deployed pair does *not* compute is now measured, not assumed.** `scripts/verify_usd_l1_changed_paths.js`
  runs three legs and 45 checks, 0 failed: the checkout walks both frozen path rules over the committed tape,
  converts each trade at its morning's own declared rate and carries the balance - every figure re-derived from
  prices, lots and rates (`gross = |exit - entry| x lots x contract`, `net = gross - cost`, `net_account = net / rate`,
  `equity_after = opening + net_account`) - closing at **103,583.72** and **105,718.09 GBP** from 100,000 at 1.25 then
  1.30; the deployed runtime's own source, asked the same morning with a tape attached, returns the call and
  `state: scored` with **no** `trade_paths`, `closing_equity`, `net_account` or `account_currency`; and one live call
  to the deployed webhook (activated for the call, deactivated after) is checked the same way. The boundary:
  simulation, conversion and carry execute in Node under `run_store.executeRun`, never in n8n Cloud.
- **The route was then exercised, and the live leg added.** Dispatch **48531526875** (usd-engine-demo, our_markets) ran green and committed **dd74a978d** (run 370be61a7351234a); GitHub Pages served an index with two runs, and a headless read of the live page returned HTTP 200 with the panel detached, every control disabled, **2** published rows (103583.72 GBP / 105718.09 GBP for the tape run) and **0** page errors. The live leg of the changed-paths check spent one execution on the deployed pair (parent **7830**, child 7832): llowed, BULLISH / 2, both modules scored, no 	rade_paths, no monetary field, undle_sha256 4488ec74..., deactivated afterwards.
- **The stale fresh-call proof is repaired.** `fresh-call-v1.json` still named the pre-change bundle
  (`70ec9b3a...`) while the checkout and the deployment were both `4488ec74...`, which is why
  `tests/usd_l1_fresh_call.test.js` failed 2 of 7. One execution was captured from the deployed pair (execution
  **7818**, children 7819/7820, recorded in `execution-7818-fresh-call.json`) and the proof rebuilt from it:
  7/7 now, with the deployment corroborated by an execution that ran it rather than by a claim.
- **The remaining-dependency register is separated.** The acceptance table's data section no longer groups a tape, a
  ladder, a DXY session gap and an H.10 tail: `D1` is the five-minute tape per instrument and session (3 sessions x 4
  instruments of mid-price bars, **0** bid/ask series), `D2` the ladder that must be marked before the session it
  prices (one snapshot, dated a month early), `D3` the 42 sessions with no admissible 05:00 read, `D4` the H.10 tail
  (43 weekdays captured, not imported), `D6` stamped prints - and `C3` now records that the XAG/WTI/GBP distribution
  decision does **not** block the selected tests, because the agreed four are EURUSD, XAUUSD, BTCUSD and NAS100 and
  the three are broader-matrix markets recorded apart.

## 2026-12-10 (the illustrated rulebook shows the first live replacement, as a draft for approval)

- **Version 1.11 of the SOP, published as a draft.** `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.11_20261210.pdf`
  - 37 pages, 34 charts, 4,269,731 bytes, sha256 `95bddeb31a8024b3e328a5c3ae88383ead830e1adae77cf0fab7da8ad1b36695`,
  built by `scripts/build-trade-model-sop-pdf.js` with `problems: []` and status `ok` - adds **page 28, *The first
  replacement the market gave, and how it ended***: one chart of the four recorded instants (confirmation on the 07:50
  bar, placement at `07:56:35.043Z` on request `3357631286` / order `208606573`, the target `1.08519` reached at an ask of
  `1.08517` on the 08:15 bar, and the cancel at `08:16:34.978Z`), the selected line and its target in their own rows apart
  from the permitted entry boundaries `1.08519` to `1.09361`, and two notes - the live replacement path and the pre-fill
  target-invalidation path it walks, and what the event is not (no executed trade, no post-fill stop management, no
  evidence for or against the rule), and its chart caption calling the candles illustrative while the four recorded
  instants stay apart. No rule changed.
- **The pages around it.** Page 35 gains one FTMO 2 checklist line, page 37 one bullet under *What this document could not
  verify*, the cover reads 1.11 / 10 December 2026 with a *Charts* line excepting page 28, the contents move to
  `20-29` / `30-34` / `35-37`, every footer reads `version 1.11 · 10 December 2026`, and the six page references past the
  new page move on by one. The approved v1.9 copy and its draft are untouched, and the 9 December draft is archived beside
  the new one rather than rebuilt over.
- **The dashboard's link follows.** `LIVE_TRADE_LOGIC_SOP.next_href` in `script.js` now opens v1.11 labelled *draft for
  approval*, `index.html` carries the cache key `20261210-sop-v111-draft`, and `node --test
  tests/live_trade_logic_tab.browser.test.js` reads 5 of 5 with the draft still asserted by href beside the approved copy.
- **The duplicate `US100.cash` selection row is closed without a test trade.** Lane 1's state file at
  `2026-12-10T09:11:32.541Z` still holds the identical pair and no third row, and the six selections written since are one
  row each; the deployed `409592f2…` / `980d3081…` file keeps the rows it establishes in its own list and leaves the
  writing to `runOnce` (`SESSION_SELECTION_DEPLOY_20261209.md` §6).
- **Nothing live moved.** No code, configuration, task, lane file or account was touched for this version; the pages
  describe the rule the three lanes already run, and the one observation they add is the market's own.

## 2026-12-10 (the engine's account is one account, its money has a currency, and the page runs it)

- **The period, not the morning.** `execution_accounting.accountFor` now takes the state a previous morning ended in
  (`opening`) and returns the state this one ends in (`closed`), so `run_store.executeRun` carries one balance from a
  run's first fill to its last, and `runBacktest` does the same inside a single multi-date call. Sizing is 1% of that
  running balance, which is what `contracts.ACCOUNT.sizing_rule` always said ("never of the starting balance"). Each
  selected test module carries its own balance, so two rules never share an equity curve. Hand-checked across two
  mornings of the tape fixture: 5R then a stop is GBP 100,000 -> 104,820 -> **103,583.72**; 3R then 3R is
  100,000 -> 102,820 -> **105,718.09**.
- **The currency, not a 1:1 assumption.** A market now declares `pnl_currency` (all four committed markets are
  USD-quoted), the account holds `contracts.ACCOUNT.currency` (GBP), and the conversion between them is a *declared*
  input - `{pair, base, quote, rate, as_of, source}` - with the latest rate at or before the morning's own cutoff
  used and the policy bound into the dataset digest and the run identity. A missing, undated or malformed conversion
  **refuses the monetary result** for that account (no equity, no drawdown, no balance, `monetary.status: refused`)
  and leaves the R column standing; nothing is ever converted at 1:1. The tape fixture declares two dated rates
  (1.25 then 1.30) so the binding is visible: USD 6,250 gross less USD 225 cost is USD 6,025 = **GBP 4,820**, with R
  unchanged at 4.82.
- **The page runs the engine.** `backtest-engine-v2.html` gains a panel whose controls call
  `scripts/serve_engine_control_room.js`, which calls the same functions the command line calls: selection, dataset,
  test selection, start, progress, cancel, save, reopen and analysis. Served as a static copy the panel says it is
  static, names `npm run preview:engine` and disables every control. `backtest_engine_v2.run.browser.test.js`
  (Chromium, 3/3) drives the real journey and compares the page's run id with `run_l1_engine.js`'s for the same
  declaration; it also proves that a cancelled run's partial record saves while its completed twin's save is refused
  with `record_would_be_overwritten`.
- **The reclaim-rule test debt is paid.** The 22 assertions failing at `HEAD` in `tests/l2l_strategy.test.js` (15) and
  `tests/l2l_half_grid.test.js` (7) were obsolete expectations of the pre-reclaim reading, not defective code: the
  module implements the owner's three-leg reclaim documented in `LIVE_L2L_BLIND_RULESET.md` §4-§5. The fixtures now
  carry the held leg the rule requires (`held -> excursion -> reclaim`) and no assertion was weakened - several were
  added, on the deviation legs the reader is shown. `l2l_strategy` 38/38, `l2l_half_grid` 12/12, `l2l_levels` 50/50.
  The live-trading lane's own `live_trading_lane2` / `live_trading_deviation_sequence` fixtures have the same cause
  and are left to that lane, with the reason recorded.
- **What was searched for and not found, so it stays a question.** No backtest document defines *which* ladder line a
  morning arms, or which line its stop sits behind; the live lane's reclaim-at-two-watched-rungs rule is deliberately
  not imported. The exact question, the references read and the tests it will move are in
  `ENGINE_ACCEPTANCE_20261210.md` §C1.
- **DXY, measured rather than assumed.** The ICE licence is not a precondition for test 1 as selected: its outcome
  contract is the labelled broker-CFD proxy (`dxy_direction_broker_cfd`, H1-A01), already computed at 284 directional
  sessions / 48.94% with a 43.18% lower bound, over a tape whose digest is pinned in `ice.json`. The official ICE lane
  stays blocked and unscored. `receipted` remains 0 of 725 on the *legacy* replay population, which is not the
  candidate's 521-session denominator and is never mixed with it.
- **Delivery corrected.** The earlier claim that the merge had reached `main` was wrong: the merge lived only on
  `codex/challenger-input-consumer`. `origin/main` (`0ffb966ec`) was merged into that branch and the branch was pushed
  for a pull request; the deployed-source identity is unchanged (`BUNDLE_SHA256 4488ec74...`, rebuilt, **not
  deployed** - no Cloud credential in this environment). No `verified_at` was filled: an offline reproduction is not a
  deployment receipt.

## 2026-12-10 (FTMO 2's replacement fix has fired for real: one EURUSD replacement, twenty-seven minutes after the copy)

- **The event the record was waiting on arrived at 07:56:35.043Z.** Lane 2's `place` row reads `event`
  `replacement-of-standing-level`: EURUSD short at 1.087295, stop 1.087997, target 1.08519, risk 0.000702 at `r_multiple`
  3, `replaced_standing` level 1.08098 with ticket `206654059` (placed `2026-12-04T04:36:35.540Z`). The request left at
  07:56:34.959Z as a sell limit for 0.01 lots and the account answered `TRADE_RETCODE_DONE`, order `208606573`; the
  published copy of that tick carried `status` `placed`.
- **It ended inside the rules already in force, without filling.** The limit was never hit; the ask reached 1.08517 at the
  08:15 bar, past the row's own 1.08519 target, and the 08:16:32Z tick cancelled ticket `208606573` under the target-reached
  rule (`basis` `target-reached`, `reached_at_utc` 08:15:00Z, `action` 8, `TRADE_RETCODE_DONE` at 08:16:34.978Z, published
  `status` `cancelled`, `invalidations.outcomes` `{"cancel-confirmed": 1}`). The market confirmed the replacement's prices;
  the order was never the thing that traded, so a replacement that fills is still unobserved.
- **The frozen range is what judged it, and the row carries the range's own numbers.** Today's EURUSD row, written at
  05:01:31.973Z from the 05:00 opening bar: 1.08768, nearest main line 1.0894, spacing 0.00421, entries 1.08519 to 1.09361.
  The replaced level 1.08098 sits below that range - it was the lower end of the 9 December range, a level the market had
  left - and the new line is the exact midpoint of 1.0894 and 1.08519, with risk half the 0.001403 the pair carried on the
  full grid on 4 December.
- **Nothing was cancelled to make room, and no other lane moved.** The lane read `orders 0, positions 0` before the placement
  (the make-room question), and 08:01:34Z / 08:06:33Z / 08:11:34Z / 08:16:33Z each carry `orders_open` 1,
  `positions_open` 0 with the new limit in the snapshot. Lane 1 kept its state mtime 07:06:32.940Z and its XAUUSD limit
  `315318278`; lane 3 kept 04:56:33.697Z while its XAUUSD buy left the account on the account's side (no close row, 9,783.97
  to 9,769.66). The deploy was re-read at 08:11:30Z-08:11:32Z in all three status files, all three published copies and three
  on-disk files: blob `409592f2...`, sha256 `980d3081...`.
- **What remains owed is observation, not work:** a replacement that fills and carries a position, and the range rule's two
  boundary instants, which have not occurred live. Record: `docs/live-trading/STANDING_REPLACEMENT_FIX_20261210.md` §8 and
  §9, `TRADE_MODEL_SOP.md` §4.13 and §4.15, `STRATEGY_LIVE.md` §62.
## 2026-12-10 (FTMO 2's replacement fix is deployed, and every lane reads it back)

- **The copy is made, over the host's own SSH route, behind a blob gate.** `scripts/run-live-trading-trader.js` blob
  `409592f236ea4f51130a03a59d851664c6a25d6c` (sha256 `980d3081525c2235e61bc7d1c11ed15355a393beabbc2869128c308b8398a29a`,
  390,260 bytes) was written into `C:\live-trading\runtime`, `C:\ftmo2` and `C:\ftmo3` at 07:29:33Z as
  `git checkout origin/main -- scripts/run-live-trading-trader.js`, after a `git fetch` that had to resolve
  `origin/main:scripts/run-live-trading-trader.js` to that same blob. Each lane's previous file was kept first at
  `tmp\rollback-20261210-072933\run-live-trading-trader.js` (387,289 bytes, sha256 `f970c99b…`), and after the copy each
  lane was re-read: blob, sha256, size and `node --check` exit 0.
- **The first attempt was refused, and it was the same mistake this change is about.** At 07:28:53Z the gate asked for
  commit `a12fc546a` and all three lanes refused because `origin/main` was `b562f1c61`, the merge commit whose tree holds
  that file. A commit label is not a version. The gate now compares the file's blob identity, which is the number every
  checkout states the same way, and nothing in a lane other than that one file changes.
- **Two ticks read the new version back out of the files the dashboard reads.** At 07:36:30Z and 07:46:30Z every lane's
  `tmp\live-trading-trader-status.json`, and the three published copies `C:\live-trading\publisher\data\live-trading-trader.ftmo-{1,2,3}.json`,
  state `code.git_blob` `409592f2…` and `code.sha256` `980d3081…`, `status` `nothing_to_place`, and the `strategy` blocks
  unchanged (lane 1 `full`/5R/`rule` call/not blind/`session_expiry` false, lane 2 `half`/3R/`identity_checked` true, lane 3
  `full`/5R/`rule` blind/`session_expiry` true). No state file was rewritten on
  either tick - mtimes still 07:06:32Z, 05:01:33Z and 04:56:33Z - so no placement, cancellation, close, move, fill, lock
  or selection row was written, and lane 1's duplicate `US100.cash | 2026-12-09 | short | 26377.49` row pair gained no
  third row.
- **FTMO 2's own ladder is now stated in tests, not assumed.** Three cases in `tests/live_trading_trader.test.js` call
  `strategyReadings()` with the lane's own arguments (`grid: "half"`, `rMultiple: 3`, `requireDeviation: true`) instead of
  handing `decide()` a reading built in the file: a midpoint takes the pair from a main line (84000, targeting the marked
  84500, stop 83833.33 at 3R), a main line takes it back from a midpoint (83500, targeting 84000), a sequence the candles
  never completed prices nothing, and a target retired in an earlier session retires nothing today. The file reads 106 of
  106. No live replacement has been made - neither tick found a confirmed set-up - so the claim stays where §5 of
  `docs/live-trading/STANDING_REPLACEMENT_FIX_20261210.md` puts it, with §7 carrying the digests and the read-back.
- **Nothing else in a lane moved, and the local suite is reported as it ran.** Each lane's whole change set was read on
  both sides of the copy - sixteen entries in `C:\live-trading\runtime`, six in each of `C:\ftmo2` and `C:\ftmo3`, the same
  entries with the same staged states - and the only blob that moved is the trader's; `config/live-trading-lanes.json`
  still reads `c331e693…` and `lib/l2l_strategy.js` `a4033e47…`. The whole local suite reads 1,972 passing, 47 failing, 4
  skipped, and the two largest live-trading groups were measured against the pre-copy file (`93fd0f59…`) with the same
  counts, so the fix and the copy move none of them.


## 2026-12-10 (both frozen path rules execute, and a partial run can no longer be saved over)

- **The two L2L simulators now actually run.** They were implemented and unit-tested, and nothing in a run ever called
  them: a `trade_paths` module's state was read from the *presence* of a candle array, so "scored" meant "a file said so".
  `backtester/lib/layer1_engine/trade_path_run.js` walks each declared setup through
  `l2l_simulation.simulateSessionPath` for the selected rule, checks the entry is on the rule's own ladder (originals for
  `full_5r`, originals plus adjacent midpoints for `half_3r`), derives the traded direction from the documented test-2
  sign (`usd_bullish_predicts`, so a BULLISH call sells EURUSD), and hands the filled paths to
  `execution_accounting.accountFor` for 1% sizing, the declared cost schedule, equity and drawdown.
  `backtest_controller.decideMorning` records the result as `decision.tests.trade_paths`, and only when the dataset
  declares a tape - so every committed record is byte-identical to before this change.
- **A tape the engine can execute, clearly not a market.** `backtester/fixtures/engine-demo/trade-path-dataset-v1.json`
  declares two synthetic mornings with a pre-setup ladder and a 5-minute tape, and `usd-tape-demo` registers it with its
  own fixture model (`backtester/lib/layer1_engine/tape_demo_model.js`). 30 March, BULLISH: short 1.1020, 5R target 1.0970
  (+5R, 3 candles) and 3R target 1.0990 (+3R, 2 candles). 31 March, BEARISH: long 1.1020, the 5R target never prints and
  the stop does (-1R), while the 3R target prints (+3R). Accounted: 10 lots from the 1% budget, 180 of cost (spread,
  slippage and round-turn commission charged **once**, in the account, not again in the rule), +4,820 net on the 5R
  winner; the stopped morning steps down to 9.99 lots and -1,178.82 net because its stop distance floats a hair under
  0.0010. Every figure is re-derived by hand in `backtester/tests/layer1_engine_trade_paths.test.js`.
- **The catalogue can be extended without touching the controller.** `test_modules.EXTENSIONS` holds
  `extension_probe_half_3r`: selectable, executable, **never** in `MODULE_IDS` or `DEFAULT_SELECTION` (a fifth entry in
  the agreed four would have changed the id of both committed records). The probe reuses the frozen 3R geometry instead
  of inventing a rule, and the test proves its paths are byte-identical to `l2l_half_3r`'s on the same morning, then
  saves, reopens and analyses the record it produces.
- **A partial run is no longer silently overwritten.** A run's `run_id` is its identity, not its state, so a cancelled
  run and the completed run of the same declaration share one id and `--save` used to replace the first file with the
  second. `saveRunRecord` now refuses that (`record_would_be_overwritten`, stage `save`) and names both states, so an
  analysed partial result survives; re-saving the same state is still allowed, because a deterministic re-run writes the
  same bytes. The command line also prints a refusal's structured `detail`, which it used to drop.
- **A whole journey, through the interface.** `backtester/tests/layer1_engine_journey.test.js` drives `main()` itself:
  list, dataset, test selection, `receipted` validation (and the bare `--validation` refusal), start, per-morning
  progress, cancellation, saving a cancelled record, reopening it (not complete, still explained), analysing it (nothing
  to cross-check, and it says so), completing, saving, reopening, analysing (reconciliation checked and matching) and
  comparing - including the refusal to compare two different questions. `npm run test:layer1-engine` is now 19 tests over
  four files.
- **The Cloud bundle was regenerated from source, not deployed.** Editing the controller and the module catalogue made
  `automation/n8n/usd-l1-cloud-runtime.js` stale, which its own test catches; it is rebuilt deterministically
  (`BUNDLE_SHA256 75a2eb16…`, 218,409 bytes) and all eleven workflow tests pass, including the candidate refusal at parent
  and child. No workflow was activated or published, and the pinned child ids are unchanged.
- **Acceptance, element by element.** `docs/dashboard-design/ENGINE_ACCEPTANCE_20261210.md` covers the ten build-tree
  elements, the twelve artefacts, the four agreed tests plus the extension probe, the eleven journey stages, and the gap
  register split into engine, research decision, data and deployment. It also records what is *not* claimed: the account
  is per morning (no compounding across a run's period), `execution_accounting` adds quote-currency PnL to a GBP balance
  without an FX conversion, no real 5-minute tape or pre-setup ladder exists for any market, and 22 assertions in
  `tests/l2l_strategy.test.js`, `tests/l2l_levels.test.js` and `tests/l2l_half_grid.test.js` already fail at `HEAD` in
  the canonical checkout, outside this lane.
## 2026-12-10 (the Layer 1 engine runs from a declaration, and a saved run can be read without being re-run)

- **A currency is a declaration, not a script.** `backtester/lib/layer1_engine/registry.js` registers an asset, its
  fixture model loader, the datasets it may read and the test selections it may ask for, and everything downstream - the
  run, the identity digest, the save, the reopen and the analysis - reads that declaration instead of a constant inside a
  runner. `registrationProblems` reports a whole broken declaration at once; `registerAsset` refuses a duplicate key; and
  a registration may not relabel a dataset or a result, because `pairing_refused` reads `asset` and `backtest.id` from the
  dataset the declaration points at. Only a registered dataset is opened (`dataset_unregistered`), only a declared test
  module runs (`test_module_undeclared`), and no command line supplies a default asset (`asset_not_named`).
- **One command line over both records.** `backtester/scripts/run_l1_engine.js`: `--list` (`--adapters` to load them),
  `--asset --dataset --tests --from --to --dates --validation --backtest --abort-after --repeat --save --run-dir
  --open --analyse --compare/--against --help`, one JSON document on stdout. Exit 0 for a document, 1 for a refusal of
  the data or the pairing (`refused: true`, with `kind` and `stage`), 2 for an argument it did not understand
  (`refused: false`). `--save --run-dir <dir>` reports `saved` as the path, so `--open <run_id> --run-dir <dir>` finds it
  again. The CLI keeps its own parser, so both existing demonstration command lines are byte-for-byte unchanged.
- **A saved run can be described without being re-run.** `backtester/lib/layer1_engine/analysis.js` decomposes a record
  into per-morning, per-market, per-module and pooled counts, carries the published summary verbatim, and cross-checks it
  over 34 named facts, naming each mismatch (`scope`, `field`, `derived`, `stored`) instead of repairing it. A blocked
  morning contributes no market counter, a `NO_CALL` morning contributes `no_call`, and an unrecognised outcome or status
  lands in its own bucket. `compareRuns` compares two records only when they read the same mornings under the same
  backtest and the same selection, carries `not_a_benchmark`, and refuses five differences in the fixture case.
- **Both committed records reproduce from their declarations, byte for byte.** `layer1_engine_registry.test.js` test 3
  rebuilds `e6fb57611ce722c0` (USD) and `eee618cd679843d9` (CHF) through `resolve`/`execute` and compares the serialised
  record, so a drift in a model, a dataset or the controller fails as a described difference. The daylight-saving `dst`
  dataset is read through the same path: `07:00Z` before the March change, `06:00Z` after it, `06:00Z` before the October
  change, `07:00Z` after it, with `contract_cutoff_at_utc` equal to `cutoff_at_utc` on every morning.
- **Tests and scripts.** `npm run test:layer1-engine` (11/11: `layer1_engine_registry.test.js` 5, and
  `layer1_engine_analysis.test.js` 6, which corrects the count recorded in the section below - that file was 4 tests when
  it was read there) and `npm run engine:l1`. The two demonstration suites and the portability suite are unchanged at
  25/25. Record: `docs/dashboard-design/ENGINE_CLI_DECLARATIONS_20261210.md`.
- **Not published, not benchmarked, not live.** Both fixtures stay `synthetic`, `published_selection` is false and
  `model_registry.js` still owns the only registry a published artefact iterates; the 5R and 3R trade-path modules remain
  `blocked_on_history` on all eight mornings in both records, and nothing here supplies the 5-minute tape or the level
  ladder they need.
## 2026-12-10 (FTMO 2's approved replacement is reachable from a live reading)

- **The guard asks the reading, not the ticket.** `standingReplacement` in `scripts/run-live-trading-trader.js` compared
  `plan.stage` to `"confirmed"`, but `buildPlan()` in `lib/l2l_strategy.js` writes the stage, the confirmation and the
  deviation on the **reading** and puts a stageless ticket under `plan`, so the comparison was `undefined !==
  "confirmed"` on every live FTMO 2 tick and the owner's approved 2026-12-08 replacement rule could not fire - silently.
  `confirmedSetUp(reading, plan = null)` now requires the reading's own stage, a ticket from `reading.plan || plan`,
  ticket-stage agreement where a ticket states one, and all three legs individually; `standingReplacement` passes the
  reading only, prices `reading.level.price` with `confirmed.entry` as its fallback, and refuses unconfirmed readings
  silently with no note. A tightening, not a loosening.
- **The tests were restated so they can fail.** `tests/live_trading_trader.test.js` builds its readings with
  `buildPlan()` over the loop's own ladder and bars, reads the morning range with `morningBoundary()` from the same bars,
  and runs four end-to-end `decide()` cases - a confirmed set-up taking the pair (asserting `reading.stage`,
  `reading.plan.stage === undefined`, all three legs, the placed row and its candle), an unconfirmed reading pricing
  nothing and asking no range question, a short at the range's upper end, and a pair already carrying exposure (open
  position, own working ticket, restart on a spent confirming bar). `tests/live_trading_lane1_session.test.js` asserts the
  fix where it asserted the gap, and its `live` fixture was renamed `liveReading`. Trader suite 103/103, lane 1 session
  12/12, and the whole local suite taken twice, reading 1,822 and 1,826 tests with 37 failures on both: 36 the known
  stale-fixture and stale-artefact ones, re-read on the commit before this change at the same counts, and one in an
  untracked, uncommitted `backtester/tests/layer1_engine_analysis.test.js` that passes 4 of 4 on its own.
- **Not deployed, and no live replacement is claimed.** The lanes still run the 9 December file; the copy, rollback
  copies, hash and `node --check` gate and the `code.sha256` read-back are written out for the deployment step. Records:
  `docs/live-trading/STANDING_REPLACEMENT_FIX_20261210.md`, `TRADE_MODEL_SOP.md` §4.15, `STRATEGY_LIVE.md` §61, and the
  dated correction in `SESSION_SELECTION_DEPLOY_20261209.md` §6.
## 2026-12-09 (the merged controller is deployed, and a fresh execution records its own build)

- **Bounded deployment of the merged source, verified and corroborated.** With PR #82 merged (`a2da93fe2`),
  `node scripts/verify_usd_l1_test_selection.js --upload` PUT the three child workflows and the parent from that tree,
  spent two bounded runs (`four_markets` 7754/7756, the path selection 7758/7760), deactivated the webhook and wrote
  `data/usd-layer1-backtester/n8n/test-selection-verification-20261209.json` (`verdict: pass`). The parent is left
  **inactive** (`active: false`).
- **A fresh execution was captured and it names its own build.** `capture:usd-l1-fresh-call --date 2024-01-10` spent
  execution **7762** (children 7763/7764); both children returned the call and the per-market results the local
  recomputation derives, and the capture's `identity.code` records `70ec9b3a…` - the merged bundle. The fresh-call
  proof and the execution evidence were regenerated, so `deployed_build` is now observed from the upload record at
  `2026-12-09T19:47:06.778Z`, corroborated by that execution, with the 2026-12-08 deployment (`e858d15d…`) kept in
  `observations` rather than overwritten.
- **The evidence builders no longer read a fixed filename.** A deployment is an event, so both builders now take the
  newest `test-selection-verification-*.json` and `deployment-verification-*.json` and follow the capture named by
  `fresh-call-live-v1.json`. The earlier fixed paths would have kept reporting the 2026-12-08 deployment after this one
  was verified - the same mislabelling, one step removed.
- **Candidate still refused, by its own register.** `scoringGate({ claim: "candidate" })` still throws
  `ScoringRefused` before a decision exists ("a candidate claim requires an adapter registered as
  USD-L1-LONDON-PIT-CONDITIONAL with is_the_candidate: true"; X-06 and TGT-01 unresolved). No rule was supplied, and
  the deployment does not change that.
## 2026-12-09 (the second-currency work is integrated on main, and build, deployment and execution are separated)

- **CHF runs the unchanged controller, by adapter, registration and one declaration.**
  `backtester/lib/layer1_chf/chf_demo_model.js` is a fixture adapter beside its own runner - absent from
  `model_registry.js`, so no published selection can name it - and `backtester/scripts/run_chf_l1_engine_demo.js`
  supplies three things: that adapter, a labelled synthetic dataset and the `four_markets` selection. Argument
  handling, the identity digest, both gates, market scoring, the Wilson interval, the refusal, the save and the reopen
  are the shared path. The staged work was never committed on any branch or reflog, so it was re-applied here from its
  index: the same 19 paths, `+3199/-61` against `3f4b5bc88`.
- **A session is a declaration, not a default.** `usd_session_engine_interface.js` gained `resolveSessionInContract`
  and a declared `Europe/Zurich` transition table; `backtest_controller.js` gained `sessionContractFor`,
  `datasetSessionProblems` and a `sessionContract` argument threaded through `decideMorning`/`validateSnapshot`. A
  dataset that declares nothing keeps the committed 05:00 Europe/London contract, so every published USD artefact
  resolves exactly as before; a dataset that names another asset and declares no contract is refused, and so is a
  contract that cannot be resolved (a malformed `HH:MM`, an unknown zone, no declared transition for the year, an
  endpoint in another zone, a window that is not one local day). The CHF fixture now declares `08:00 Europe/Zurich`,
  so its cutoffs are `07:00Z` (CET) rather than `05:00Z`, and the declared contract is bound into the run identity
  (`identity.configuration.session_contract`) so two decision times cannot share a run id.
- **The default that made a second currency a USD run is gone.** `datasetMarketProblems` refuses a dataset that names
  an asset other than USD but carries no `market_matrix` (previously scored against the committed
  `EURUSD`/`XAUUSD`/`NAS100`/`BTCUSD`), a matrix entry whose `usd_bullish_predicts` is not `UP` or `DOWN` (previously
  every morning recorded as a miss), a matrix with no scored market, a market with no key, and - new here - a market
  whose declared `quote_direction` is missing or contradicts its declared sign, or whose `outcome_units` are
  undeclared. `run_store.js` adds the same problems to `refusalProblems`, so the refusal is decided before any
  progress event, and `runBacktest` refuses again at the execution entry. `usd_bullish_predicts` keeps its name on
  purpose and the dataset records why; what changed is that it is never defaulted.
- **A proxy refusal now says whose claim it is refusing.** `scoringGate` takes the run's asset, so a CHF run's refusal
  reads "that candidate is a USD book and this run's asset is CHF, so the run can neither support nor borrow its
  claim". The scoring claim is kept twice and only twice: the configuration in `identity.configuration.scoring` and
  the controller's claim in `result.scoring` (the fix `17dc95c4c` put on main). The extra copy the staged branch had
  added to `binding` was dropped after checking its consumers and the reopen path - nothing reads it, `result` already
  carries the claim, and the committed USD record stays byte-identical to the one on main as a result.
- **The CHF records are committed and reproduce.** `run-record-chf-v1.json` (eight January sessions, five calls,
  three abstentions, pooled 10 hit / 8 miss / 1 flat / 1 missing outcome over 18 scored, 0.5556, Wilson lower 95%
  0.3372, participation 0.625) was regenerated for the declared contract: same numbers, new cutoffs, new digest, new
  run id `eee618cd679843d9`. The receipted mode stays selective: only `2026-01-12` carries full instants, seven
  mornings are blocked as `receipted_incomplete`, and the survivor is scored on its own.
- **Portability is tested, not asserted.** `backtester/tests/chf_l1_portability.test.js` 5/5, through the controller
  and the save/reopen path: a declared decision time two hours and one zone away from the committed one (and the
  refusal of a morning that disagrees with it, naming `09:00 Europe/Zurich` rather than London); both 2026 EU
  daylight-saving boundaries, on a new `second-currency-dst-dataset-v1.json` whose eight sessions resolve to
  `07:00Z`/`06:00Z` for spring and `06:00Z`/`07:00Z` for autumn while the declared wall clock stays at 08:00; declared
  units and quote directions, with four contradictions refused; six missing or incompatible session declarations
  refused at all three entry points with no progress event; and the saved DST run reopening with its per-morning
  explanations across both boundaries. Live-trading boundary tests are a separate surface and were not used as a
  substitute.
- **Build, deployment and execution are three identities now.** `prove_usd_l1_fresh_call.js` no longer derives
  `deployed_identity` from the local manifest: the record carries `local_build` (this checkout, `70ec9b3a…`,
  214,086 bytes), `deployed_build` (`e858d15d…`, 193,875 bytes, observed `2026-12-08T13:40:41.379Z` from the upload
  record, and saying that the recorded response bodies are truncated) and `execution_builds` (7260/7261/7262 ran
  `9c722a0e…`, read from the capture's own `identity.code`). `n8n-execution-evidence-v1.json` gained the same
  `build_identities` block, and its `reproduction.cloud_bundle` - the 1,450-decision replay wearing today's hash - is
  now `reproduction.replay_build` with `execution_build: "unknown"`. The four stored case executions record `unknown`
  rather than borrowing the manifest's hash, and the dashboard card that read the old key reads the replay now.
- **Generated artefacts rebuilt, and the USD numbers did not move.** `build:usd-l1-n8n` regenerated the bundle
  (`70ec9b3a…`, 214,086 bytes) and the workflow hashes; `prove:usd-l1-fresh-call --write` and `evidence:usd-l1-n8n`
  regenerated their records; `input:reconciliation` rebuilt `input-reconciliation-v1.json`, which resolves the
  `sources`/`components` mismatch that made `input:reconciliation:check` fail before this change.
  `docs/research/usd-session/v1/layer1_backtest_report.md` reproduces unchanged (`97d04591…`).
- **Not claimed.** The 55.56% pooled figure counts a synthetic fixture's own calls against synthetic outcomes; it is
  not a CHF model's accuracy, not the USD candidate's and not a historical performance claim. No CHF rule set, receipt
  clock or collected value was supplied, nothing here changes USD readiness, and the intended candidate still has no
  approved rule. The evidence record's captured execution is still one morning, and the deployment it names is the one
  observed on 2026-12-08, not this checkout. Records:
  `docs/dashboard-design/ENGINE_DEMO_SECOND_CURRENCY_20261208.md` (demonstration, portability and the candidate's own
  dependencies) and `docs/dashboard-design/ENGINE_DEMO_SYNTHETIC_RUN_20261207.md` section 5 (onboarding).
## 2026-12-08 (one controller behind the checkout and the deployed Cloud pair, and a refusal that is a refusal)

- **The receipted refusal is decided before the adapter, and the deployed workflow now runs that same source.**
  `backtester/lib/usd_layer1_backtester/backtest_controller.js` was reaching `node:fs`, `node:path` and `__dirname`
  while it loaded, so the n8n Cloud Code node could never load it and the instance was left carrying an older
  hand-built copy (`d55ab212…`, 2026-12-03). The reader and the candidate register path are now resolved only when a
  candidate claim is made: a runtime with no filesystem resolves no scoring root and refuses a candidate claim
  instead of throwing at load. One source therefore serves the local controller, the tests and the deployed bundle.
- **Deployed and verified, rather than assumed.** All three children and the parent were uploaded through the
  established path (`node scripts/verify_usd_l1_test_selection.js --upload`, which PUTs the generated workflows,
  activates the parent for the bounded call and deactivates it again). Every deployed Code node is byte-identical to
  this checkout and carries bundle `usd-l1-cloud-runtime-v3` / `e858d15d…` (193,875 bytes). Live executions
  `7721`/`7722`/`7723` returned `blocked`, `NO_CALL`, `results: null`, `receipted_incomplete` for both challengers on
  `2024-01-10`; `7725`/`7726`/`7727` returned the structural call; the transcript is
  `data/usd-layer1-backtester/n8n/deployment-verification-20261208.json` and the parent is deactivated.
- **A candidate claim is refused in Cloud, clearly and at the gate.** The runtime used to drop a `claim`, so a caller
  asking for the candidate's own score was silently answered with a proxy number. The bundle now forwards the claim,
  `scoringGate` turns an unreachable rule-evidence reader into `ScoringRefused` naming the missing register and reader
  (never a filesystem error and never a proxy fallback), and the parent's "Run configuration" node refuses any
  non-proxy claim before a child is asked. Live execution `7729` is that refusal, with the message "this run may only
  make the proxy claim…", and no child execution followed it.
- **The ledger carries a refusal as a refusal, and the trace says so.** `preGateFields()` is extracted and exported in
  `lib/backtesting_n8n_run_ledger.js` and used by `verifyRecord`, so a refused morning is verified as a refusal rather
  than as a failed call; `lib/backtesting_morning_trace.js` gains a `superseded` block and reports a reproduced
  refusal as `reproduced: true` with its own summary text.
- **Tests.** `test:usd-l1-n8n` 46/46 (including a vm sandbox that loads the shipped bundle with no `require`, no
  filesystem and no `__dirname`, and refuses a candidate claim there), `test:usd-l1-controller` 27/27,
  `check:usd-l1-ledger`, `check:usd-l1-fresh-call`, `check:usd-l1-platform`, `check:usd-l1-controller:parity`,
  `report:layer1:check`, `report:morning:check` and `screen:backtesting:check` all reproduce;
  `test:usd-l1-platform` 61/62 with only the pre-existing readiness-provenance failure.
- **Not claimed.** The sandbox proves the bundle runs where the deployed workflow runs; the byte comparison and live
  executions prove the instance serves it. Neither proves a full 725-morning Cloud batch, and no edge is claimed.
- **The readiness provenance now follows the screen it describes.** `46a99141` regenerated
  `data/usd-layer1-backtester/backtesting-screen-v1.json` (its source list gained
  `lib/layer1_backtesting/scoring_eligibility.js`) without re-running
  `npm run build:usd-l1-market-readiness`, so the committed provenance still named the previous screen:
  `check:usd-l1-market-readiness` failed in a clean worktree of `6390c024`, and the platform suite inherited the
  same failure (61/62) once this branch reached `main`. Rebuilding changes the provenance only - `screen_sha256`,
  `screen_bytes` and `readiness_sha256` - and the check, `screen:backtesting:check` and `test:usd-l1-platform`
  (62/62) reproduce.
## 2026-12-07 (third pass: a requirement blocks by its scope, and the gate sits in the scoring entry point)

- **A requirement blocks by the scope the register declares, not because its status is open.**
  `lib/layer1_backtesting/scoring_eligibility.js` now reads all 62 rows and places each one in the part of the run it
  governs, recording the basis on the row itself: `X-06` is a `model_artefact`, so an open `X-06` means the model cannot
  execute; the `evaluation` rows (`X-07`, `X-09`, `X-10`, `X-11`) and the `TGT` family (`TGT-01`..`TGT-05`) mean a result
  cannot be evaluated; `X-12` is the shadow-collection declaration, so a result produced under it may not be published;
  and the `CH-F`, `EV-` and `LED-` rows are *inputs*. An open input is not a universal blocker, because the register has
  already declared what an absent value means: `X-02` (quarantine a failed optional feature, invalidate a failed
  required one), `TGT-06` (an unscorable label), `LED-06`/`LED-08` (retain and report). In this checkout that is
  **11 blockers** (execution 1, evaluation 9, publication 1) and **26 open input rows deferred** to those rules - not 37
  blockers - and if any of the four missing-data rows stops being `FIXED`, the deferred inputs are promoted to blockers
  rather than being handed to a rule the register no longer carries. `CH-F20` is `CONDITIONAL` and the register names no
  field deciding when it applies, so it is reported under `unstated_applicability` with its own note and is not silently
  dropped or silently counted. A row whose `category` the module cannot place is reported as unclassified and blocks.
- **A rule-based design is held to its own schema, and neither design is approved because its fields exist.** A fitted
  design is still held to `X-06`'s list (`mu_j`, `sigma_j>0`, `intercept/beta/gamma`, `THETA_DOWN/THETA_UP`, gate
  artefact, `FALLBACK_PRIORITY`, model hashes); a `rule_based` design is held to the schema its own artefact declares,
  so a frozen voting rule is never asked for coefficients it does not have - and an artefact that declares no schema has
  nothing to check, which is refused rather than passed. Every artefact must also carry an `APPROVED` state naming who
  approved it and when, be named by the register at that exact version, and have a digest **recomputed from the file**.
  `admissible()` re-reads all of it, including the record's own `problems` list, so an `eligible: true` flag cannot
  certify itself.
- **The check now sits in the scoring entry point, not only in the consumer's displayed verdict.**
  `backtester/lib/usd_layer1_backtester/backtest_controller.js#runBacktest` (and `compareBacktests`, which delegates to
  it) evaluates the claim *before* the first morning is scored. A run that claims nothing is labelled on its own report
  as a proxy measurement (`scoring.allowed: false`, `published: false`) and no number from it may be reported as the
  candidate's; a `scoring: { claim: "candidate" }` run must also be using an adapter registered as the candidate, must
  pass the register, and must pass an artefact with a reproduced digest and an approval plus a frozen evaluation plan -
  otherwise it throws `ScoringRefused` (stage `scoring`) with every problem, and `--claim candidate` on the CLI exits 1
  with those problems printed. Dataset acceptance is untouched by this: `assessScoringGate` now asks the same scoped
  question, so a dataset is accepted while scoring is refused.
- **Tests.** `tests/scoring_eligibility.test.js` 15/15 (scope blocking and non-blocking, the unclassified row, both
  designs, approval, version and digest, the promoted inputs, the frozen plan, the self-certifying record);
  `tests/accept_gatherer_dataset.test.js` 8/8 (including a dataset accepted while scoring is refused);
  `backtester/tests/scoring_entry_gate.test.js` 8/8 (proxy labelling, refusal before a result, a fully registered
  candidate run, a changed artefact, an unfrozen plan, a reopened blocking row, an unknown claim, the CLI's exit code);
  `test:usd-l1-controller` 25/25 and `test:usd-session` 312/312.
- **Nothing consumed, nothing scored, nothing resolved.** No version-6 package is counted, the published consumption
  record is unchanged, `scoring.allowed` stays `false`, and `X-06`, `X-07`, `X-11`, `TGT-03` stay `UNRESOLVED`. The
  gatherer's own branch now carries a version-6 seal (`datasets/front.v6.seal.json`: component `us_2y_yield`,
  `package_count: 521`, manifest `4b988fb8…`), but the two engine-facing deliverables are still absent: no republished
  `gatherer-status-v2.json` / `gatherer-assignment-v1.json` naming version 6 with 521 manifest rows, and no
  `front.v6.json` export or private route the engine can read.

## 2026-12-07 (second pass: progress is keyed twice, and a resolved register does not enable scoring)

- **Progress is published in the gatherer's own schema, and research is keyed separately from data.** The designer
  handoff (`docs/dashboard-design/REQUIRED_INPUTS_PANEL_HANDOFF_20261206.md`) no longer defines a private ladder of five
  collection states and three research states. It reuses what the gatherer already publishes: the `usd-l1-data-progress-v1`
  block (`gatherer-status-v2.json#progress`, built by `data_sources.js#progress`) with its `state`, `need`/`have`,
  `missing.series[].access` (`present`/`open`/`licensed`/`absent`), `missing.series[].collection`
  (`partial`/`none`/`not_reported`) and `engine.connected`/`consumed`; `data-gatherer-session-status-v1` for one
  session's `input_completeness`/`input_verification`/`decision_status`/`label_availability`; and the register's own
  `status` values (`UNRESOLVED`/`CONDITIONAL`/`FIXED`) for the research question. Two keys are stated and kept apart:
  **research progress is keyed to the selected candidate and requirements version** (`v0.1.2`, 62 requirements, 25
  chains) and does not depend on the dataset version the engine consumes, so the card may read research *in progress*
  while the engine still reads version 3; **collection, verification and consumption are keyed to the exact component
  and dataset version** and name it beside the claim. The page can therefore print three lines at once: source research
  in progress, a new dataset delivered and awaiting engine acceptance, and the last validated engine input at version 3.
  The `progress.model` block names `usd_l1_25f_h1`, and the note says so: the schema and counters are reused, the subject
  is not.
- **A resolved register is not a scorable model.** `scripts/accept_gatherer_dataset.js#assessScoringGate` still reads the
  four rule rows from the register, and now reads every applicable requirement with them: an `allowed: true` verdict is
  refused while any other row is open (32 of them are, plus one `CONDITIONAL`), and it is refused unless it arrives with
  `usd-l1-scoring-eligibility-v1` evidence. `lib/layer1_backtesting/scoring_eligibility.js` is the evaluator behind that
  evidence: it holds the rule artefact to its registered version and to a digest **recomputed from the file**, answers
  every field `X-06` names (centring and scaling constants, coefficients, ordered thresholds, gate artefact, fallback
  priority, model hashes), validates the split, margins and label against `X-07`, `X-11` and `TGT-03`'s own field lists
  (including a holdout that begins after validation ends and a nonnegative `EPS_LABEL`), and requires the model to
  declare a rule. `admissible()` re-reads that record rather than trusting an `eligible: true` flag. Dataset acceptance
  and scoring remain separate: acceptance still passes with the four rows resolved and the consumer still refusing.
  `tests/scoring_eligibility.test.js` is 9/9 and `tests/accept_gatherer_dataset.test.js` is 7/7; both are in
  `test:usd-session`.
- **Nothing consumed, nothing scored, nothing resolved.** No version-6 package is counted on either page, the published
  consumption record is unchanged, `scoring.allowed` stays `false` on every version, and `X-06`, `X-07`, `X-11` and
  `TGT-03` stay `UNRESOLVED`. What still blocks the next milestone is unchanged and is the gatherer's: republish the 521
  version-6 identities through the status builder, and point the engine at an existing private export or transfer route.
## 2026-12-07 (three corrections: the gate reads the register, progress gets a vocabulary, and the export is asked for as a route)

- **The scoring check is conditional, not permanent.** `scripts/accept_gatherer_dataset.js` no longer asserts that
  `X-06`, `X-07`, `X-11` and `TGT-03` are unresolved. It reads the register (`requirements.register.json`): while a row
  is `UNRESOLVED`, `scoring.allowed` must be `false` and that requirement must be named among the blockers; once the
  register carries a resolution for all four, the verdict is reported as the rules' own evidence, a stale citation of a
  resolved requirement is recorded rather than hidden, and the dataset is accepted either way. Dataset acceptance is
  not model-rule approval in either direction - it neither requires a decision to stay open nor stands in for one.
  The check is `scoring_gate`; `tests/accept_gatherer_dataset.test.js` is 7/7, with a case that resolves all four rows
  and asserts that acceptance still passes and that the consumer's verdict is reported, not flipped.
- **Progress has a vocabulary, and "in progress" is not "collected".** The designer handoff
  (`docs/dashboard-design/REQUIRED_INPUTS_PANEL_HANDOFF_20261206.md`) now defines five collection states - `declared`,
  `in progress`, `collected`, `verified`, `engine-connected` - and three research states - `proposed`, `reviewed`,
  `registered` - and says where each is read from: **the gatherer's latest compatible evidence**, meaning the newest
  artefact that names the dataset version the registration names. Evidence naming an unrepublished version is
  *delivered, not counted*, which is version 6's position today.
- **The gatherer request asks for a route, not for data.** `V4_RECONCILIATION_REQUEST_20261206.md` names three private
  routes the gatherer already owns (an existing export placed where a private transfer works, a time-limited read from
  its own tooling, or a copy delivered out of band into `.local/engine-input/gatherer/`), states that no credential
  travels in a message, and states that no raw dataset is committed, attached to a pull request or copied into `data/`.
  Its §9 record of what has arrived - the version-6 seal, the warm-up cause, retention - is unchanged; what it still
  asks for is the republication of the 521 identities.
- **The Astra brief carries three corrections**, in the same direction: the holdout audit now separates coverage work
  from reading an outcome, records *whether outcomes were inspected* and *whether they were used to select this
  candidate's rules* as two separate exposures, and marks unrecorded exposure `UNVERIFIED` rather than calling a fetch
  contamination; model design is stated as the expected answer across all four rows, with fabricated support and silent
  inheritance as the prohibitions and an admitted prior as a usable proposal; and dataset acceptance is separated from
  model-rule approval.
- **Nothing consumed, nothing scored, nothing resolved.** No version-6 package is counted on either page,
  `challenger-input-consumption-v1.json` is byte-identical after `check:consume-gatherer-dataset`, the version-6
  acceptance probe still fails closed (`verdict: not accepted`; `scoring_gate` passes; record untouched), and
  `X-06`, `X-07`, `X-11` and `TGT-03` remain unresolved.
## 2026-12-07 (one end-to-end engine demonstration: a labelled synthetic dataset, a separately registered test model, and a saved run that reopens)

- **The engine now has one demonstrated run, end to end.** A labelled synthetic dataset
  (`backtester/fixtures/engine-demo/synthetic-dataset-v1.json`, eight trading days, 05:00 London cuts resolved through
  the committed session contract rather than typed) runs through a separately registered test model
  (`backtester/lib/usd_layer1_backtester/demo_model.js`) on the existing controller, and the result is saved with the
  identity it was run under and reopened later. Nothing in the controller, the registry or the dashboard was
  redesigned: the demonstration is the missing connections, not a second engine
  (`backtester/lib/usd_layer1_backtester/run_store.js`, `backtester/scripts/run_usd_l1_engine_demo.js`).
- **The test model is registered beside the runner, not in the registry.** A registry entry would put a fixture
  inside every published selection list and every evidence artefact that iterates the registry, so it stays out:
  `registry.MODEL_IDS`, `DEFAULT_SELECTION` and `CLOUD_SELECTION` do not include it and a test asserts that. Its
  contract is explicit and small: a five-day broad-dollar signal outside a declared +/-0.20% dead band, a 20-day
  warm-up input whose absence abstains, a missing signal input that abstains, and a Monday-to-Friday boundary the
  controller refuses before the model is called. A missing input abstains rather than blocks because the data gate
  owns presence and the model owns its opinion about the values it did receive.
- **A run binds its identity before anything computes.** `run_id` is a digest of the asset, backtest, model and
  version, requirement set and version, dataset digest, period, validation mode and test modules. The dataset
  digest covers the selected mornings' values, cutoffs, outcomes and input metadata, so a rebuilt file under the
  same name is a different run. The run holds its adapter and dataset, so a dashboard selection that moves mid-run
  changes nothing, and reopening a saved result under another backtest is refused rather than relabelled.
- **Progress and cancellation are recorded, not estimated.** Each trading day is one controller call, and its
  event carries the index, date, status and direction; a cancelled run keeps the mornings that ran, publishes no
  summary, and says so in its note, its `state`, its `progress.cancelled` and after a reopen.
- **The refusals happen before execution.** A fixture may not run on a dataset that is not labelled synthetic, a
  research model may not score the synthetic dataset, the dataset may not be run under another backtest, the claim
  may not be anything but `proxy`, and an unknown validation mode is refused. No refusal emits a progress event and
  none produces a decision.
- **Nothing here is evidence.** The record's `labels.synthetic` is true, `labels.excluded_from` names production
  readiness, collection coverage and historical performance, and the run's own scoring declaration is
  `{ claim: "proxy", published: false }` with no argument that turns publication on. The committed record
  (`backtester/fixtures/engine-demo/run-record-v1.json`) belongs to `usd-l1-engine-demo-synthetic`; a test fails if
  it mentions `usd-25-factor-research` at all, so the 88.89% pooled figure cannot be read as the USD model's result.
- **The record is reproducible.** It carries no timestamp and no elapsed time, so the same declaration produces the
  same record, and `usd_l1_engine_demo.test.js` re-runs the engine and fails if the committed record stops
  reproducing - which is what keeps a saved result honest after the code moves.
- **Tests.** `usd_l1_engine_demo.test.js` 12/12: identity, the run's report equal to the controller's own report
  field for field, progress, cancellation, the boundary/warm-up/missing-input/dead-band contract and the receipted
  refusal, save and reopen with per-day explanations, repeatability, mid-run retarget and reopen-under-another-
  backtest refusal, five pre-execution refusals, the committed record, and the command line. The whole
  `backtester/tests` suite 269/275 with only the pre-existing `evaluation_pipeline` SQL case failing, which needs a
  warehouse-linked checkout (`Cannot find project ref. Have you run supabase link?`) and reads none of these files; `tests/backtesting_n8n_run_ledger.test.js` and `tests/test_modules.test.js`
  19/19.
## 2026-12-07 (one requirements area above the drawing: press a card, press a requirement, and read the three answers)

- **Every card now opens the same thing, in the same place.** Pressing any card on the Backtest Engine v2 drawing
  opens that card's requirements directly above the diagram - one area, hidden until asked for, replaced when another
  card is pressed, closed by its own button, by Escape or by pressing the card again. The right-hand detail drawer is
  no longer opened by a card at all: it is one more press, from the card's *Open this step's evidence* button, so the
  step's artefacts stay available without standing in the way (`backtester/assets/backtest-engine-v2.js`).
- **One requirement is one press.** The component-requirements panel is now a list, not a three-column table: each
  item is its short name and an evidence-backed status word, and pressing it opens *what is missing*, *the next
  action* and *who handles it* - the register's own sentence, the register's own owner. The readings per row and the
  register's rules sit behind one closed *Technical details* disclosure
  (`backtester/assets/component-requirements.js`, `component-requirements.register.json`). Owner labels are the
  familiar ones: Data gathering agent, Astra, Coordinator, Owner.
- **The Required inputs card keeps its 25 factor rows and nothing else.** Four columns - Factor name | Source |
  Engine input | Responsible agent - with three source words (Identified, In progress, Not identified) and two engine
  words (Ready, Not ready). "In progress" is the gatherer's own progress record, matched by factor code, not a guess
  from an id; a factor no artefact reports reads "Not yet reported" rather than as a negative measurement, and no
  source word claims a value was collected, permitted, verified or loaded. Pressing a row gives *Missing* and *Next
  action*, with the declared series, the register requirement behind it and the artefacts it was read from behind one
  closed *Technical details* (`backtester/assets/required-inputs-checklist.js`,
  `backtester/assets/backtest-engine-v2.manifest.json#build.assets[USD].backtests[usd-25-factor-research].requirements`).
- **The clutter is gone from the open card, not from the record.** The three summary cards, the duplicate
  requirements table, the source-route list, the storage/export/loading sentences, the coverage layers, the loader
  finding and every repeated count now sit inside that one closed disclosure; the build's own three parts (engine
  software, complete dataset, completed backtest) moved into the evidence drawer. No new page, registry or status
  system was added.
- **Time is stated in trading days.** The page defines the day once - *Each trading day runs from 05:00 London to
  05:00 the following day* - and the sentences that count them say trading days. The stored field names, the calendar
  eligibility and the 521-trading-day denominator are unchanged.
- **Nothing new is read by opening a card.** `component_requirements.browser.test.js` still records every request an
  opened panel causes and fails on anything but a GET on this page's own origin; opening, expanding and copying start
  no collection, queue no run and compute no score.
- **Tests.** `backtest_engine_v2.browser.test.js` 17/17, `component_requirements.browser.test.js` 6/6,
  `backtest_engine_v2.build_tree.browser.test.js` 5/5, `component_requirements.test.js` 15/15,
  `required_inputs_identity.test.js` and `required_inputs_dataset_reconciliation.test.js` 6/6 and 7/7,
  `backtest_engine_v2.presentation.test.js`, `backtest_engine_v2.build_tree.test.js`; the whole `backtester/tests`
  suite 257/263 with only the pre-existing `evaluation_pipeline` SQL case failing, which fails identically on the
  unmodified checkout.
## 2026-12-07 (the delivered dataset is dated and kept out of the engine's input, and the acceptance step that decides when it may stop being kept out)

- **The delivery figures left the page and became a record.** `usd-l1-conditional-status.html` no longer types the
  gatherer's version-6 measurement; it reads `data/usd-layer1-inputs/gatherer-delivery-note-v1.json`, which is dated
  2026-12-07, names the section it transcribes (`V4_RECONCILIATION_REQUEST_20261206.md` §9) and carries
  `counts_as_engine_input: false`. When the note is absent, or names the version the record already consumed, the page
  prints *"no delivery beyond version N is recorded"* rather than a figure. A note that went stale would now be a
  wrong note, not a wrong page.
- **The panel stopped typing a version number and a package total.** The register intro names the card and the note
  instead. `backtester/tests/component_requirements.test.js` fails if `version <n>` or `<n> packages` is typed back in,
  and `tests/usd_l1_conditional_status.browser.test.js` fails if the note's version line, its prepared-value count or
  its stored/declared line appears in the page's own text - the note is the only place a version this page has not
  consumed is described.
- **An acceptance step now stands between a delivered version and the record.** `npm run accept:gatherer-dataset`
  (`scripts/accept_gatherer_dataset.js`) checks the candidate, the executable model, the 62-requirement/25-chain
  register, the confirmed period, the dataset version in `identity.dataset.version`,
  `package_identity.dataset_version` and `runtime_evidence.manifest.dataset_version`, the manifest rows, the stored
  package identities and their reproduced digests, and only then reads through the consumer. It writes nothing;
  `--write` regenerates `challenger-input-consumption-v1.json` and is refused unless every check passes, and
  `scoring.allowed` must still be `false` with `X-06`, `X-07`, `X-11` and `TGT-03` named among the blockers.
- **Probed on this checkout, both answers are refusals.** Version 6 is not accepted (the status names version 3 and
  `front.v6.json` is absent, so the consumer refuses at the dataset stage); version 3 is not accepted either (six
  records for a 521-session period). `tests/accept_gatherer_dataset.test.js` also holds the accept path, on a store
  whose manifest rows carry the gatherer's own digest field name.
- **The manifest's digest field is joined by name.** `lib/layer1_backtesting/gatherer_dataset.js` compares the row's
  `sha256` as well as `content_sha256`, because that is what the gatherer's manifest carries; a row with neither is
  unidentified, not matched. The published consumption record is byte-identical: `check:consume-gatherer-dataset`
  unchanged, `check:usd-l1-target-identity` unchanged.
- **Published, and what it is not.** PR #60 merged into `main` at `e17f6ae4` (2026-12-07T10:13:20Z) after merging
  current `main` into the branch twice without conflict; GitHub Pages serves the page and the note as `200`.
  Historical data integration is **still pending**: no version-6 package is consumed on either page, nothing scores,
  and `X-06`, `X-07`, `X-11` and `TGT-03` remain unresolved. Tests: `test:usd-session` 294/294,
  `component_requirements.test.js` 14/14, `component_requirements.browser.test.js` 6/6,
  `backtest_engine_v2.browser.test.js` 16/16, `usd_l1_conditional_status.browser.test.js` 4/4,
  `historical_data_checklist.browser.test.js` 1/1, `accept_gatherer_dataset.test.js` 5/5.
## 2026-12-06 (SOP 1.7 is linked from the Live Trade Logic tab, and stays labelled a draft)

- **The link.** `renderLiveTradeLogic` (`script.js`) now closes the tab with one more card, *The written rulebook, as a
  PDF*, whose single anchor is `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.7_20261206.pdf`. Nothing is
  copied into the page: the document stays the one place the rule is written out, so the two cannot drift. Cache-busters
  in `index.html` are `script.js?v=20261206-sop-draft-pdf-link` and `styles.css?v=20261206-sop-draft-pdf-link`.
- **The status is draft, in the words a reader sees.** The card's tag reads *Draft, not approved* and its footnote names
  the one open figure: FTMO 2's trailing distance runs at 1.5R of its own risk (0.00063) without being approved, so
  decision A on page 33 is 0.00063 as it runs against 0.00075, and the document is not presented as approved while that
  stands. No price distance was invented for the card and no lane row was touched.
- **Read-only still holds.** The tab's anchor is a file in this repository and reaches no order path; `tests/
  live_trade_logic_tab.browser.test.js` now counts buttons and fields separately from links and holds the view to
  exactly one anchor - the PDF's own `href` - so a second link, or a link to anywhere else, fails the case. Cards 9
  rather than 8 in the same case, and the link is measured at 1440, 900 and 390px with the page still not scrolling
  sideways. Suite 5/5; `node --test tests/live_trading_lane_rungs.test.js tests/live_trading_post_fill.test.js` 27/27,
  because no trading code changed.
- **Checked against the file it links.** A local server serving the repository root hands the anchor's `href` back as
  `200 application/pdf` (4,050,655 bytes), which is the v1.7 deliverable `docs/live-trading/sop/README.md` names.
## 2026-12-06 (later the same evening; the blind lane's direction, and SOP 1.6) - the page said "buy the lower line, sell the upper"; the lane has always asked all four, and nothing about a level carries a side

- **The question, and the answer.** Asked whether "buys the lower line and sells the upper line" described how the
  blind lane picks a candidate or a restriction it enforces, and held to the owner's rule - bullish above → below →
  above is a buy, bearish below → above → below is a sell - the answer is that the sentence was **a drafting error in
  the documents**. `blindPlan` (`lib/l2l_strategy.js`) asks `buildPlan` **both directions on both watched rungs**, four
  probes per instrument per run, and `levelWasLeft` decides the legs; the only restriction the lane adds is
  `watch: [rung.price]`, which says *where* a ticket may be stated, never which way a line faces. Audit and the four
  priced readings: `docs/live-trading/BLIND_DIRECTION_AUDIT_20261206.md` §1.
- **It was already live.** On 2026-11-19 lane 3 placed EURUSD **short at 1.09782** - the pair's *lower* line
  (`BLIND_STOP_OUT_DEPLOY_20261119.md`) - a reading the old sentence ruled out and the deployed build took anyway.
  Nothing was noticed at the time because the row, not the page, was read.
- **Where it was wrong, and what it says now.** `LIVE_L2L_BLIND_RULESET.md` §1 and §4 (the "buy limit at the lower
  line, a sell limit at the upper line" paragraph) and §9's closing note; `TRADE_MODEL_SOP.md` §1, §2.2 and §2.3 (whose
  "held from below / held from above" named the far side); SOP pages 3, 4, 14, 24 and 32, and the two charts' labels
  that printed "buy here" and "sell here" on the two lines. All now state the pattern as the direction and the pair as
  the bound on eligible lines.
- **Tests.** `tests/live_trading_blind_lane.test.js`: one new reading - "either watched line can be bought or sold: the
  upper line bought, the lower line sold" (buy limit 1.12 → target 1.14; sell limit 1.10 → target 1.08) - and one
  fixture repaired: the expiry test passed `nowMs` without `sessionExpiry`, so `buildPlan` had no switch to hang the
  session on and read Friday's legs as live. Suite 17/17, previously 15/1.
- **Illustrated copy: 1.6.** `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.6_20261206.pdf`, 34 pages,
  33 charts, `problems: []`, 4,048,494 bytes, sha256 `97947cda…b71d42a6`; the sign-off table's stale "1.4" is corrected
  to the version the cover and footers carry. v1.5 stays committed as the record of what was published before the
  correction. Nothing was deployed, no lane was read, no order, position or stop was touched, and FTMO 2's trailing
  distance (`0.00063` in force, `0.00075` set aside) is still owed one line from the owner.

## 2026-12-06 (evening; the session is 05:00 to 05:00 London) - the owner answered the boundary question, and all three lanes now read the whole session, opening bar included

- **The question, and the answer.** No recorded instruction defined the live session: `Europe/Prague` had been written
  into the module on 2026-11-13 as the broker's own calendar day, and the 05:00 London window in the repository belonged
  to the USD research, which `VPS_DEPLOYMENT_STATUS_20261024.md` says in terms is "deliberately **not** part of live
  execution and nothing on the host reads it". Asked plainly - midnight to midnight London, or 05:00 to 05:00 - the
  owner answered **05:00 to 05:00 London, for both the target-already-hit check and the session the levels are judged
  in**. Trace: `docs/live-trading/SESSION_BOUNDARY_TRACE_20261206.md` §1-2.
- **One window, resolved from the calendar.** `lib/l2l_strategy.js`: `SESSION_TIMEZONE = "Europe/London"`,
  `SESSION_START_HOUR = 5`, `SESSION_BASIS = "london-05:00"`; `tradingSessionKey` is the local date the 05:00 boundary
  fell on; `sessionStartMs`/`sessionEndMs` resolve both ends from the calendar and verify them back through the same
  formatter; `sessionWindow()` states key, basis and both instants. Winter opens 05:00Z, summer 04:00Z, and the two
  changeover sessions measure 23 and 25 hours. `tradeDayKey` in the trader delegates to the module, so the daily counter
  and the retirement check cannot be two different days, and each tick now states `trade_day_start_hour`,
  `trade_day_basis` and `trade_day_window.start_utc`/`.end_utc` beside `trade_day` and `trade_day_timezone`.
- **The opening bar is read.** `sessionStartMs` no longer walks back from the caller's own instant: a run at
  `17:51:31.400Z` used to open the window at `23:01:31.400Z` and never read the bar that opened at `23:00Z`. The window
  now starts at the boundary itself, so a run that starts a minute or three hours late reads the same session, opening
  bar included. The permissive hole the previous entry left open is closed.
- **Retirement rows carry the definition they were written under** (`session_basis`, `session_end_utc`), and a row
  written before the change is migrated by the instant it carries rather than by its key - 23:30Z on 6 December was
  session `2026-12-07` then and is `2026-12-06` now - so a retirement in force keeps its force and lapses at the new
  boundary. No row had to be migrated in production: all three lanes read back empty `state.retired` and
  `state.invalidation` at 18:52Z.
- **Silence is not "untouched".** A session window with no bars is read from the snapshot: another pair printing in the
  same stretch means this pair's history is the hole (`pair-missing`); no bar anywhere is a market closure
  (`market-shut`, not a hole); a snapshot beginning after the session opened with no other pair printing is
  `unexplained`. Hole reasons now say in words that they are not a statement that the target was untouched.
- **Tests.** New `tests/live_trading_session_boundary.test.js` (8): the boundary in both offsets, a target touched only
  in the opening bar, runs starting minutes late, the 23- and 25-hour changeovers, restart recovery, migration of an
  old-definition row, silence versus missing history, and post-fill stop history staying separate from session history.
  The suites that pinned the old boundary were restated: `live_trading_trader` 86/86, `live_trading_post_fill` 20/20,
  `live_trading_deviation_sequence` 74/1 (the same pre-existing failure), `live_trading_blind_lane` 15/1 (the same). Full
  local suite: 1,860 tests, 1,809 pass, 46 fail, 5 skipped; the 46 are the known moving set (browser, report and
  stale-fixture suites) and none of the touched suites fails except those two pre-existing ones - a baseline run of the
  same suite on the pre-change commit reported 51 failing names, so the count moves between runs by itself.
- **Deployed, lane by lane, and read back.** `lib/l2l_strategy.js` `b4d50272…de48677` (103,065 bytes) and
  `scripts/run-live-trading-trader.js` `c7c62987…b723f5a3` (337,315 bytes) copied into each lane from `0f56fce7`;
  `node --check` exit 0 on all three; each lane's next tick reports that hash and
  `trade_day_timezone Europe/London`, `trade_day_basis london-05:00`, `trade_day_window 05:00Z..05:00Z` - FTMO 1 at
  19:11:30Z, FTMO 2 at 19:11:31Z, FTMO 3 at 19:16:30Z. Record: `INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md` §12.
  No order was placed, cancelled or amended, no position was closed and no test trade was opened; lane 3's two
  positions stay `keep` with their fill instants unchanged.
- **The illustrated copy is version 1.5**, `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.5_20261206.pdf`
  (34 pages, 4,052,686 bytes, sha256 `0aea89d2…dee0ea4f`, `problems: []`, status `ok`): page 23 states the London window
  and says in one sentence why the earlier pages said Prague, and the cover and footers move to 1.5. v1.4 and earlier
  stay committed unchanged.
- **Still owed, unchanged:** one line choosing FTMO 2's trailing distance (`0.00063`, in force, or `0.00075`), decision A
  in `TRADE_MODEL_SOP.md` 4.5 R2c.
## 2026-12-06 (SOP v1.4 re-issued; the trading day and Decision A traced) - Page 29 no longer says the trailing distance was settled, and the record now states where the trading day begins and what the lanes read back

- **One sentence removed from page 29, and why.** The first v1.4 said decision A was "settled 5 December 2026". The
  search for the instruction that settled it found none: the review of 2026-12-05 says the trailing distance was
  "halved consistently to 1.5R" and its own R2c left the distance as a question, so the 1.5R reading was inferred from
  the word "halved" rather than chosen by the owner. The page now badges the box "In force 6 December 2026" and asks for
  the one line that would make it the owner's word. The bullet above that calls decision A "closed" is corrected by this
  entry; nothing else on the page moved.
- **The choice, in one number.** Lane 2's trail first overtakes its floor at `1.25113` (2.7R). At `0.00063` (1.5R of
  FTMO 2's own R, live since 6 December) the stop can still move inside the last `0.00012` before the `1.25125` target;
  at `0.00075` (half lane 1's price distance, 1.8R on FTMO 2) it cannot - its first move lands exactly on the target,
  which is the situation the review asked to end.
- **The trading day, traced and written down.** `docs/live-trading/SESSION_BOUNDARY_TRACE_20261206.md`: the day is the
  broker server's `Europe/Prague` calendar day, which is the same instant as UK midnight - 23:00 UK to 23:00 UK, opening
  23:00Z in winter and 22:00Z in summer, with no special case for the changeovers because Prague and London shift
  together. One key (`SESSION_TIMEZONE`, `lib/l2l_strategy.js:311`) decides the daily counters, the deviation and
  put-back windows and the retirement check, and every lane states it three ways in its tick (`caps.trade_day`,
  `caps.trade_day_timezone`, `crossing.since_utc` with `since_basis: "session"`).
- **One narrow hole, stated rather than fixed.** `sessionStartMs` walks back from the caller's own instant, so a run at
  17:51:31.400Z opens the window at 23:01:31.400Z and the bar that opens at 23:00Z is never read by the retirement
  check. A target touched only inside that first bar cannot retire a set-up. It is permissive, it does not touch the
  2026-12-04 BTCUSD example (both touches are later in the day), and it is left alone because the fix would change what
  the running check reads.
- **What the lanes read back, in one table.** `docs/live-trading/INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md` §10:
  each lane's head, the three file hashes on disk, its effective rungs and gate, its invalid-fill close flag, its task
  trigger and last run, and its tick's own `session` / `trade_day` / `retired` / `fills_held` line. Lane 1 and lane 2
  are flat; lane 3 holds `206998898` (filled 2026-12-04T19:44:37Z) and `207120766` (filled 2026-12-06T13:05:34Z), both
  tracked from their fill instants, both `keep` because neither has reached 2R.
- **What is still unproved** is §11 of the same file: no retirement row on any lane, no FTMO 2 stop moved by its
  `1 / 1.5 / 1.5` rungs, the closure deployed and unexercised (`invalidations.reviewed: 0`), and the schedule known
  from the task's own trigger rather than from an uptime measurement.
- **The rebuild.** `npm run sop:pdf` again reports 34 pages, 33 charts, `problems: []`, status `ok`, writing
  `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.4_20261206.pdf` at 4,051,155 bytes, sha256
  `0ac9a045...`. The earlier build of the same day was 4,050,815 bytes, sha256 `919e1705...`, and was the copy the
  Pages URL served; the replacement is pushed and the served copy is compared against the committed file afterwards.
  `docs/live-trading/sop/README.md`, `TRADE_MODEL_SOP.md` 4.5 R2c and 4.10 all name the new hash and say which is which.
- **The local suite, and what its failures are.** `npm test` reads 1,852 tests: 1,801 pass, 46 fail, 5 skipped, and the
  failures are the machine baseline this repository already records (about 45 known, in `live_trading_lane2`, the
  browser suites and a CRLF artefact), none of them in a file this change touched - the commit moves eight documentation
  and PDF paths and no code. A second run of the same tree reported 52 failures, so the count itself moves between runs;
  no test reads the SOP HTML or PDF at all.
## 2026-12-06 (SOP v1.4, published) - The illustrated SOP stops saying "prepared, not deployed": version 1.4 says what each lane reads back, and one version number now runs from the cover to the last footer

- **What moved, and why it had to.** Versions 1.2 and 1.3 were written while the closure sat on a branch, so pages 23,
  29 and 33 told a reader the rules were prepared and pending. The deployment of 6 December is on the
  record (`docs/live-trading/INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md`, merge `a0eea055`, eleven files per lane,
  trader `50b4ee61…` on all three), so the pages now state the deployment instead of the intention: page 23 says the
  invalid-fill closure is deployed on all three lanes, page 33's four rows read "deployed 6 December 2026" with each
  lane's own read-back (lane 1 `2 / 3 / 3`, lane 2 `1 / 1.5 / 1.5` with the sequence gate on its task, lane 3 the
  trader's defaults), and page 34's closing line and sign-off row carry 1.4.
- **Decision A is closed rather than open.** Page 29's box was a `div.decision` asking for a ruling; it is a plain note
  now, head-badged "Settled 5 December 2026": FTMO 2's trailing distance is **1.5R in its own R** (`0.00063`), and the
  reading that was rejected - half of FTMO 1's `0.00150` price distance, `0.00075` = 1.8R on FTMO 2, which would put the
  trail's first move exactly at the target - is kept on the page with the reason, so the next reader does not re-open it.
- **Three version numbers disagreed before this change**: the cover read 1.1, the sign-off table 1.3 and every page
  footer 1.2. They read 1.4 and "6 December 2026" everywhere now.
- **What did not move.** No chart, rule, threshold or written procedure changed; no code, configuration, workflow, task or
  account was touched by this reconciliation, and no test trade was opened. v1.0 to v1.3 stay committed beside v1.4 as
  records of what was approved at the time (`docs/live-trading/sop/README.md` says which is which).
- **The build.** `npm run sop:pdf` reports 34 pages, 33 charts, `problems: []`, status `ok`, and writes
  `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.4_20261206.pdf` (4,050,815 bytes, sha256 `919e1705…`);
  `scripts/build-trade-model-sop-pdf.js`'s default output name moved to that file. Two runs of identical HTML give the
  same byte count and a different hash because Chromium stamps the PDF, so the README says to read the report and not
  compare hashes.
- **Where the prose points.** `docs/live-trading/TRADE_MODEL_SOP.md` §4.9's P3 row says lane 2 was deployed 2026-12-06 and
  lanes 1 and 3 are unchanged, §4.10 names the v1.4 PDF, the two cross-references to the illustrated copy say "(v1.4)",
  and §6's file index gains the two 6 December audits and the v1.4 PDF.
## 2026-12-06 (deployed, all three lanes) - The invalid-late-fill closure, the fill-based rungs and lane 2's gate reached FTMO 1, FTMO 2 and FTMO 3, and the fault in the first copy is on the record

- **Merged and published first.** `live-trading/post-fill-stop-and-session-retirement-20261205` was merged with
  `origin/main` `006c6241` in `a0eea055` (three docs conflicts, both sides kept), the seven affected suites read
  **154 passing, 0 failing** on the merged tree, and `git push origin HEAD:main` fast-forwarded `origin/main` to
  `a0eea055`. The canonical checkout's `main` ref was moved to it by `update-ref`; its working tree was not switched.
- **Deployed from the merged commit, lane by lane, FTMO 1 → FTMO 2 → FTMO 3.** Eleven files - the trader and its whole
  runtime closure (`lib/l2l_strategy.js`, `lib/l2l_coverage.js`, `lib/l2l_levels_store.js`,
  `lib/live_trading_close_request.js`, `scripts/publish-live-trading-feed.js`, `scripts/ensure-l2l-coverage.js`,
  `scripts/validate_live_trading_feed.js`), `config/live-trading-lanes.json`, `tools/mt5-bridge/live-trading-order.py`
  and the registration script - copied into each lane with `git checkout origin/main -- <paths>` after rollback copies.
  `git diff --quiet origin/main` is empty on all eleven paths on all three lanes; the trader is `50B4EE61…` (328,565 B)
  and `lib/l2l_strategy.js` is `3F288763…` (97,463 B) on all three; `node --check` and `ast.parse` exit 0; **every state
  file hash is unchanged**, so nothing was reset, re-placed or loosened.
- **Lane 2's put-back gate is now lane 1's**, and it is the only thing that changed in its wrapper: the task was
  re-registered from its own row with `-ReentrySequence`, so `--reentry-crossing` became `--reentry-sequence` and every
  other token - the chained feed, the terminal, the magic, the grid, the 3:1 multiple, the identity file, the publisher
  and `--max-per-day unlimited` - is byte-identical. Its 16:31:31Z tick reads `reentry: sequence` and
  `rungs 1/1.5/1.5` from its own row.
- **One fault, recorded rather than smoothed.** The first pass copied four files and left the modules the trader
  requires, so the ticks from 15:54Z to 16:29Z failed with `status: error`, `strategy.sessionStartMs is not a function`.
  No ticket was placed, cancelled or closed in that window - the error is raised before any send is built, and
  `close_requests.published` stayed 0 - and lane 3's two open positions kept the stops placed with them. The full
  closure was copied at 16:29Z and an unarmed run of each lane then read `status: planned`, no error, with its own rung
  set; the 16:36:30Z lane 3 tick is the first fully-new run and reads `nothing_to_place` with both positions `keep`.
- **What each lane runs now**: `code.sha256 = 50b4ee61…` on all three, `rungs 2/3/3` from its own row on FTMO 1,
  `rungs 1/1.5/1.5` from its own row on FTMO 2, the trader's defaults (which are 2/3/3) on FTMO 3, and `sequence` on both
  called lanes.
- **Still unproved**: no invalid late fill has been closed on an account, no stop has been amended by this build on a
  live position (lane 3's two positions are short and neither has reached 2R), FTMO 2's 1R/1.5R rungs have not yet moved
  a stop (its account was flat), and the parity's live evidence is lane 2's next entry rather than a fill. The record is
  `docs/live-trading/INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md`.

## 2026-12-06 (engine consumer) - The engine reads the gatherer's prepared packages under the corrected identity, records exactly what it consumed, and refuses to score

- Why: the handoff between the gatherer and the engine was a document, not a consumer. The only run that had touched
  stored packages was the legacy book's development run, and it recorded its own refusal under `usd_candidate_25f_v1`.
  Nothing read the DGS2 slice for the target identity, so nothing could say which package versions the controller
  consumed or why no morning is ready.
- `lib/layer1_backtesting/challenger_input_consumer.js`: the engine-side half of the handoff. `verifyIdentity` checks
  the whole selection before a value is read - candidate `USD-L1-LONDON-PIT-CONDITIONAL` 0.1.0, executable
  `usd-layer1-challenger-v1`, assignment `usd-l1-london-pit-conditional` v0.1.2 (62 requirements, 25 chains), dataset
  `dgs2-session-package-v1` v3, the requested period 2024-12-01 to 2026-11-30 at 521 sessions, and the three evidence
  timestamps - and returns every disagreement as `{field, expected, received, why}` rather than a boolean. A wrong
  model, a missing status or a period that has moved draws no row: `refused.stage` names the gate.
- The packages are read through `gatherer_dataset.resolve`, the loader the input path already uses, and the values on
  the rows are the gatherer's prepared values. This module transforms nothing, computes no five-day change, fills no
  gap and calls no model. A caller may pass a document in place of the stored dataset only when it is labelled a
  fixture, and `write` refuses to publish a fixture record, so a test cannot become the published evidence.
- `openRun` holds the identity digest a job started under and `sealRun` refuses to finish under another, so a selection
  that moves while a read is in flight cannot write its rows under the new selection.
- `data/usd-layer1-inputs/challenger-input-consumption-v1.json`: six stored packages, all six joined to the controller's
  consumption record on session date, package id **and** content digest (`matched: 6`, `digest_mismatched: 0`), zero
  prepared values (each package says how far behind the reading is and that sentence is carried verbatim), six rows
  whose `clock_verified` is false. Four readiness answers are published apart: collection `PARTIAL` 6 of 521,
  verification `PARTIAL`, consumption `CONSUMED`, model `BLOCKED`, and **no morning is ready**. `scoring.allowed` is
  false with `X-06`, `X-07`, `X-11` and `TGT-03` named, because a score here would be a rule the research never wrote.
- Five gaps are recorded rather than implemented, each with an owner: the challenger's per-input preparation contract
  for `us_2y_d5_bps` has no accepted declaration anywhere (the H1 contract and the unratified draft are refused
  substitutes), so the rung ladder is not run on a borrowed contract; the uncomputed value, the bounded release clock,
  the version-3 package-identity overlap (`overlap: 0`) and the 515 remaining sessions stay with the gatherer's own
  plan.
- `scripts/consume_gatherer_dataset.js` plus `consume:gatherer-dataset` / `check:consume-gatherer-dataset`; `--check`
  rebuilds in memory and compares bytes. `tests/challenger_input_consumer.test.js` is 15 of 15 and proves the
  boundaries: another model's status is refused with no row, a missing identity is reported rather than defaulted, a
  dataset version the loader does not hold is refused before scoring, a labelled fixture is consumed but never counted
  as coverage or a result (and cannot be written), an unlabelled document cannot bypass the loader, switching
  selection leaves no previous row, a run cannot seal under a different identity, and the module requires `fs`,
  `path` and four local modules - no network, no store, no scoring - so opening a dashboard panel collects nothing.
- Next: table 8 of the resolution log ("exact requested period bounds, eligible-start population and holiday policy -
  owner and Astra") is the one open question this consumer cannot close, and `X-06` is still what stops
  `CONFIG_BLOCKED`. The Astra brief for `X-06`, `X-07`, `X-11` and `TGT-03` is
  `docs/research/usd-session/v2/ASTRA_BRIEF_CANDIDATE_RULES_20261206.md`.

## 2026-12-06 (the invalid late fill is closed) - Decision D settled: a fill that won the race to a cancellation is closed at the market, and only when the order of events is established

- **The owner settled decision D on 2026-12-06.** A position that fills between a set-up's ending and the
  cancellation that follows it is **closed at the market** rather than left reported-only, because its set-up had
  already been answered before the position existed. The same message authorised closing an existing directional
  position when a direction change invalidates it, and stated that blind L2L must not inherit a Layer 1 direction
  requirement. Two sentences of the ruling are as binding as the closure itself: an ordering the run cannot establish
  is **not** an invalidation, and a target the market reached **after** a valid fill is the ordinary way a trade wins
  and is never closed as an invalid one.
- **Implemented as one act in three parts, not as a new strategy.** `reviewPendings` states why a set-up ended
  (`basis`, `target`, `reached_at_utc`) and `runOnce` writes an `invalidation` row into the state file **before** the
  cancellation is sent, so a run that dies between the send and the reconciliation leaves the row for the next tick.
  `reconcileInvalidations` then reads the account once and decides, per outstanding ticket, which of the three shapes
  it has: a working order (the cancellation did not land - the next review asks again), a position (the cancellation
  lost the race), or neither (the cancellation landed, or the ticket filled and has already finished, which the
  account's own closed trades say). A lost race is closed with the tool's `close` on **that exact ticket**, behind a
  gate that requires this lane's magic, the row's symbol and the row's side; the close is then **verified against the
  account** by a second read, and a close the terminal still shows is reported as a failed send rather than as an exit.
- **Event ordering is read, not assumed.** `targetOrdering` asks whether the target was reached before the fill, over
  the session window `targetTouchedInSession` already reads (Europe/Prague midnight, §4.8 of the SOP). A touch before
  the fill closes; no touch before a covered fill means the fill is valid and is left to its own stop and target; a
  history that begins after the session opened, or a fill instant the snapshot cannot date, is `ordering-unknown` and
  closes nothing. A fill instant that cannot be stated at all still closes when the target was reached before the
  set-up was decided, because a fill cannot precede its own cancellation decision.
- **Retries and protection while a closure is outstanding.** One close attempt per ticket per run; a rejection, an
  unverified close or an unreadable terminal leaves the row `waiting` with `attempts` and asks again on the next tick,
  and a row that is `done` is history that is never re-sent. A position on its way out is not amended - it travels in
  `stopReview`'s `closing` list and `reviewPositions` does not judge it for a second exit - so its existing stop and
  target stand until the closure lands. The run record gains `record.invalidations` (rows, closes, verification,
  `outcomes`, `unresolved`) and the heartbeat a one-line summary of it.
- **Validation.** `node --test` on the affected suites: trader 86/86, post-fill 20/20, lane rungs 7/7,
  **invalidation race 15/15**, effective-config read-back 6/6, task registration 7/7, lane isolation 13/13 (154). The
  four trader tests that state the exact tool call sequence now read `status, cancel, status`: the reconciliation's own
  read is the new third call, and the removal itself is unchanged.
- **Deployed later the same day.** The bullet above records the branch as it stood when this entry was written; the
  deployment of 2026-12-06 (the entry above this one) merged it into `main` as `a0eea055` and put it on all three
  lanes. No task, wrapper, state file or account moved *by this commit*.
## 2026-12-05 (lane rungs and lane 2's put-back gate) - Each lane states its own stop rungs and lane 2 re-enters on lane 1's gate, with registration refusing a command line that disagrees

- **What changed in the code, on this branch only.** `config/live-trading-lanes.json` states `strategy.rungs`
  (`breakeven_r`, `trail_from_r`, `trail_behind_r`) on lanes 1 and 2 and `strategy.reentry` on the same two rows;
  `scripts/run-live-trading-trader.js` reads the row through `laneRungs`, where an **omitted** key takes the file's
  default and a **stated** value that is not a positive number, or a trail that starts before the breakeven move, is a
  refusal with nothing sent. FTMO 1 states 2 / 3 / 3 and FTMO 2 states 1 / 1.5 / 1.5 in its own R; lane 3's row states
  none, so it trades the defaults, which are lane 1's.
- **The parity is a value, and a registration is where it is enforced.** Both called rows state the session-wide
  `sequence` gate, and `scripts/register-live-trading-trader-task.ps1` derives the gate a registration would write from
  `-ReentrySequence` / `-ReentryCrossing` and refuses when it disagrees with the row - so a lane 2 task carrying the
  2026-11-11 `--reentry-crossing`, or carrying no gate at all, is never written, and the message names the flag to pass.
  An unknown value in the row is refused rather than defaulted.
- **The read-back states both rather than inferring either.** The exporter's `behaviour` block gains
  `entry_deviation`, `entry_reentry_crossing`, `entry_reentry_sequence`, `entry_blind`, the derived `put_back_gate` and
  the row's own `lanes_reentry`, plus `rungs_breakeven_r` / `rungs_trail_from_r` / `rungs_trail_behind_r` - `null`
  where the row states none, never the defaults written down as if the lane had chosen them. Two lanes can agree on the
  derived word while carrying different flags, which is why the booleans are stated beside it.
- **A stop the terminal already holds is never walked back.** The trail's level is compared with the stop the terminal
  actually holds: at or past that level the run keeps what stands (`keep`, `new_stop: null`) and says so, and no price
  reading moves a stop backwards, long or short.
- **Validation.** `node --test` on the affected suites: trader 86/86, post-fill 20/20, lane rungs 7/7, effective-config
  read-back 6/6, task registration 7/7, lane isolation 13/13. The full local suite reads 1,770 tests: 1,719 pass, 46
  fail, 5 skipped, and **none of the 46 is attributable to this change**: with the branch's three source files set
  aside the same file-level failures reproduce (44 in the same files), and the two remaining are page tests that fail in
  isolation on either side.
- **Not deployed.** No task, wrapper, state file, scheduled run, account or published page moved: every lane still runs
  what §4.3 of `docs/live-trading/TRADE_MODEL_SOP.md` records, and the new rows take effect only when each lane is
  registered from them, lane by lane, read back by name. Decision D (a fill between a target check and its cancellation)
  remains open and unchanged: such a fill is reported as a late fill and left to its own stop and target.

## 2026-12-05 (post-fill stops and session retirement) - Two live-trading defects confirmed from the records, both fixes prepared on their own branch, and SOP v1.2 issued as draft for approval

- **The defect the owner saw is real and it is in the trader.** `stopReview` measured a stop's rungs from
  `placement.placed_at_utc` - the instant the order was sent - and from `placement.entry`, the level the order asked
  for. A limit that waited hours under the market therefore arrived at its fill with the high it printed *before* the
  fill already counted. Confirmed early amendments: FTMO 1 12 of 89, FTMO 2 1 of 26, FTMO 3 12 of 166. Three FTMO 1
  timelines: 313565343 (filled 12-04 08:00:30Z at 26924.68, breakeven landed 08:11:34Z, the 27037.058 trigger already
  printed at 27051.53 before the fill, and nothing after the fill past 26971.93), 313642570 (filled 11:05:29Z,
  amended 11:16:34Z, trigger 51688.468 met pre-fill at 51873.54, post-fill high 51384.82) and 312967673 (filled
  09:57:26Z, amended 10:06:34Z, trigger 27421.806 met pre-fill at 27566.83, post-fill high 27221.53).
- **The BTCUSD case is real too.** In the 2026-12-04 session (opened 23:01Z) the long's target 52561.39 was touched at
  23:05Z and last at 13:40Z; the ticket was placed at 14:56:33Z and filled at 15:10:13Z, 90 minutes after the last
  touch, and the re-entry at 15:56:34Z filled at 16:00:01Z. Same-session target touches before an entry that then
  filled: FTMO 1 6, FTMO 2 13, FTMO 3 13, plus one order touched while pending. `reviewPendings` had a window
  starting at the ticket's own placement, and `decide` had no target check at all.
- **Fixes prepared, not deployed**, on `live-trading/post-fill-stop-and-session-retirement-20261205`: `fillReading`
  resolves the fill instant (snapshot UTC, else the feed's `opened.time_utc`, else the broker clock converted with the
  feed's `server_offset_seconds`, else the state's first sighting), `fillRisk` fixes R as fill minus the original
  stop, `marketExtreme`/`marketHasReached` take that instant and treat an undated window as no bars at all, `decide`
  refuses a fresh entry and a re-entry whose session has already reached the target and records `state.retired`,
  `reviewPendings` judges a standing limit over the session, and `blindWatchPairs` re-selects away from lines whose
  both sides are retired. `tools/mt5-bridge/live-trading-order.py status` now states `opened_server`.
- Tests: new `tests/live_trading_post_fill.test.js` (13), two added to `tests/live_trading_trader.test.js` (86/86),
  and `tests/live_trading_lane_isolation.test.js` 13/13; the pre-existing failures in `live_trading_lane2`,
  `live_trading_blind_lane`, `live_trading_deviation_sequence` and `l2l_strategy` (12 and 15) are the same names
  before and after the change, checked against `main` in a separate worktree.
- **SOP v1.2**: `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.2_20261205.pdf`, 34 A4 pages,
  4,049,219 bytes, sha256 `e7dde52aâ€¦ffd4`, still marked draft for approval. New page 9 "Tracking starts at the
  actual fill" (with a chart that shades the pre-fill stretch) and new page 23 "A target already reached in the
  session retires the set-up"; pages 4 and 8 now say R is the fill against the original stop; the approval page
  carries both rules as settled and the decisions are renumbered A-D (A FTMO 2's trailing distance, B no expiry,
  C no daily cap, D new: a fill between a target check and its cancel). Versions 1.0 and 1.1 are kept beside it,
  byte-unchanged. Published to `main` as documents only; no trader, test or tool change was published with it.
- Evidence and handover: `docs/live-trading/POST_FILL_AND_SESSION_TARGET_AUDIT_20261205.md`; the two rules are recorded
  as dated intent in `docs/live-trading/TRADE_MODEL_SOP.md` Â§4.6, Â§4.7 and Â§4.8. Nothing live moved: no strategy,
  configuration, workflow, task or account was touched, and no position was opened or closed.

## 2026-12-06 (component panels) - Every card says what it needs, what happens next and who handles it, and no card prints another model's readiness

- Why: the panel behind each card answered "what does this need, and is it there" but not "what happens next" or "who
  handles it", and its table carried three columns. Worse, the Required inputs head printed the gatherer status's
  `progress` block, and that block counts `usd_l1_25f_h1` - the H1 package - so another model's series list, session
  counts and scored figures stood under the USD 25-factor backtest as if they were its readiness.
- `backtester/assets/backtest-engine-v2.js`: `renderProgress` now reads the model the progress block names and compares
  it with `build.gatherer.identity.executable_model`. When they differ, no readiness count, win rate, outcome count or
  legacy-consumption line is printed; the head says "No readiness count is printed: the published progress figures
  name usd_l1_25f_h1, and this backtest's model is usd-layer1-challenger-v1", and the disclosure says whose figures
  they are. The checklist below still draws this backtest's own 25 registered chains from its own requirement set, and
  the requirements panel still mounts under the table, so nothing is hidden that belongs to this backtest.
- `backtester/assets/component-requirements.register.json`: the table is now the four columns asked for -
  `What is needed | Status | Next action | Who handles it` - and all 35 rows state a next action; the title and intro
  say these are the step's component tasks, not a second factor list (the Required inputs checklist stays primary);
  `empty` supplies "Select a backtest.", "Backtest identity mismatch.", "Requirements not yet defined" and "Not yet
  reported.", each with a next action and the agent who answers for it. User-facing names are "USD 25-factor backtest"
  and "USD 25-factor model"; no technical id moved (`usd-25-factor-research`, `USD-L1-LONDON-PIT-CONDITIONAL` 0.1.0,
  `usd-layer1-challenger-v1` frozen 2026-11-10, `usd-l1-london-pit-conditional` v0.1.2, 25 chains / 62 requirements,
  dataset `dgs2-session-package-v1` v3, 521 sessions 2024-12-01 to 2026-11-30).
- `backtester/assets/component-requirements.js`: the four-column table keeps `data-label` on every cell so the phone
  layout stacks with the column names; a dependency the page has not read prints "Not yet reported." rather than a
  guessed action; an empty panel names the next action and the owner and never reads as ready; `evaluate` separates a
  missing selection from an identity mismatch instead of defaulting to a model; every panel carries the backtest and
  model it answers for; the brief adds the dataset and period, the specific action, the evidence, and a deliverable and
  completion check per task.
- `backtester/assets/backtest-engine-v2.js`: a card opened with no registered backtest now mounts the same panel, so the
  reader is told "Select a backtest." and who answers for it rather than meeting an empty box. Opening a panel still
  starts no collection, queues no run and computes no score.
- `backtester/assets/backtest-engine-v2.manifest.json` labels the one research backtest "USD 25-factor backtest" and
  records `model_label` "USD 25-factor model" beside the unchanged identity block.
- Tests: `backtester/tests/component_requirements.test.js` 14 of 14 and
  `backtester/tests/component_requirements.browser.test.js` 6 of 6 (every card, the four columns, the phone stack,
  switching between two registrations of the same asset where the second inherits no row and the factor checklist
  refuses it too, and a delayed register read that cannot paint the panel the reader has left). The engine suites and
  `required_inputs_identity.test.js` are 68 of 68, and `backtest_engine_v2.browser.test.js` now asserts the refused H1
  counts instead of asserting them as this backtest's readiness. The local unit suite runs 1571 of 1611 in both runs of
  this change, with the same 36 failures in six files this change does not touch (`l2l_strategy`, `live_trading_lane2`,
  `l2l_half_grid`, `data_gatherer_n8n_workflow`, `live_trading_blind_lane`, `live_trading_deviation_sequence`).
- Next: the data gatherer owes a progress block for `usd-layer1-challenger-v1` (its own declared series and session
  counts), which is the only way the head can publish a readiness count again; Astra owes the decision on the
  candidate's unresolved rows `X-06`, `X-07`, `X-11` and `TGT-03`, without which "Ready" cannot be claimed for the
  rulebook task on the Strategy card.
## 2026-12-05 (identity correction) - The target is the candidate and its frozen vehicle, and the candidate has no complete rule

- Why: the delivery pack had drifted into treating the twenty-five-factor book as the intended candidate. The owner's
  clarification of 2026-12-05 corrects the identity: the target is `USD-L1-LONDON-PIT-CONDITIONAL` (specification
  0.1.0) run through `usd-layer1-challenger-v1`, frozen 2026-11-10. The book with the 23-input table and the nine-series
  H1 package are separate work, not substitutes for the challenger, however many voting rules they carry.
- `lib/layer1_backtesting/target_model_identity.js`: the identity is imported from the modules the backtester already
  uses - the candidate's id, status and unresolved list from `model_identity.js`, the vehicle's version, parent, frozen
  date, nine mechanisms, seven families, nine inputs and every inherited threshold from `challenger_v1.js`. It throws if
  the challenger names a different candidate or specification, and it throws if the candidate ever declares executable
  rules, so the correction cannot be inherited by accident.
- `data/usd-layer1-inputs/target-model-identity-v1.json` and
  `docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md`, built by
  `node scripts/build_target_model_identity.js [--check]`: the answer to whether the target has complete executable
  rules is **no**, and the missing rules are the candidate's own register's rows, verbatim - `X-06` (centring/scaling
  constants, coefficients, `THETA_DOWN/THETA_UP`, gate artefact, `FALLBACK_PRIORITY`, model hashes), `X-07` (sample,
  split, holdout, exposure registry, warm-up), `X-11` (`DELTA_MIN`, equivalence margin, coverage floor, calibration
  criterion) and `TGT-03` (`EPS_LABEL`), all `UNRESOLVED`. `usd-layer1-challenger-v1` executes on challenger v0's
  inherited thresholds, so it is a labelled research proxy and not the candidate's rule.
- Two refusals are recorded with the files they quote, and the builder fails when those files move: the draft rulebook
  is refused while it is `DRAFT_UNAPPROVED_NOT_FROZEN` with ratification `PENDING`, and the H1 package is refused on its
  own sentence that its choices "change the model relative to the original intended specification".
- `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json` gains a `scope_binding`: the four grants apply to
  the candidate through `usd-layer1-challenger-v1` for requirement `CH-F2`, they do not transfer to
  `usd_candidate_25f_v1`/`usd-l1-factor-rulebook-v2.0.0-draft` or `usd_l1_25f_h1`/`USD-L1-25F-H1-v0.1.0`, and a
  different model needs its own request and its own recorded authorisation. No grant changes.
- The DGS2 request is rebound, not re-collected: a `target_model` block names the candidate, the vehicle, the
  requirement `CH-F2` on `live.f2-us-2y-delta` (also named by `CH-F3`, `CH-F18`, `CH-F21` - four of 62 requirements),
  `compatible: true` and `recollection.required: false`. `scopeOf` refuses a record with no scope binding or one bound
  to another model; `assessRequest` refuses a request whose model binding does not hold. Acceptance A5 now says one
  series is not the model because four requirements read DGS2, rather than because "DGS2 is one of the nine declared
  H1 inputs". Request sha256 `1cb37e52…f9de4`; status still `AUTHORISED_NOT_STARTED`, `collected: false`, 515 of 521
  sessions, dataset version 4.
- Corrected in place rather than rewritten: `DECISION_PACK_20261205.md` gains an identity-correction section that
  supersedes D-1's identity claim and reclassifies D-2 as separate work; `CANDIDATE_MODEL_RULES_20261205.md` gains a
  banner saying it is not the target; `docs/data-gatherer/README.md` stops calling DGS2 "one of nine declared inputs
  and one of the 25 factors". D-11 (independent review before headline accuracy publication) is recorded as already
  given - a standing constraint, not a permission request.
- Validation: `tests/target_model_identity.test.js` 8/8 (new), `tests/gatherer_collection_request.test.js` 10/10
  (9 -> 10), `tests/model_candidate_v2_review.test.js` 9/9 after its consumer scan learned that the identity module
  names the draft only to refuse it, and `npm run test:usd-session` 263/263 (245 -> 263). `node
  scripts/build_target_model_identity.js --check` and `node scripts/build_gatherer_collection_request.js --check`
  reproduce both artefacts; `npm run data-gatherer:check` passes v0.1.0/v0.1.1/v0.1.2. The backtesting screen is
  rebuilt (`52ca6ab6…`, was `edb99dbe…`) because its package scan indexes `lib/layer1_backtesting`, where the new
  module now names the H1 package in its refusal, and the three artefacts that chain the screen digest moved with it
  (`input-status-v1.json`, `input-reconciliation-v1.json`, `market-readiness-v1.json` - digests and byte counts only,
  no count or status). `npm test` is 1702 of 1746: the 40 failures are the pre-existing live-trading, l2l and browser
  suites, none of them in a file this change touches. No FRED or ALFRED call, no storage write, no deployment and no
  purchase.

## 2026-12-05 (later the same day) - The collection authorisation is recorded where it was given, and the 521 sessions are one dataset rather than 6 plus 515

- Why: the request was staged because the reviewed configuration of 2026-12-01 withholds four flags, but the owner
  had already given the instruction the flags stand for - full-window DGS2 collection, existing access, raw values
  private. Re-asking for it would have been the wrong move and rewriting the reviewed configuration would have
  erased what the review authorised, so the instruction is recorded beside it.
- `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json`: one dated record, attribution
  `OWNER_INSTRUCTION` of 2026-12-05, the four grants (`deployment_authorised`,
  `network_collection_authorised`, `bulk_collection_authorised`, `supabase_write_authorised`) each with a plain
  English statement of what it permits and the technical requirement that still has to hold at run time, seven
  conditions and seven things it does not authorise - no purchase, no subscription, no schema change, no Historical
  data interface change, no other series, no raw redistribution, no readiness or accuracy claim.
- The status is computed from both records and neither is assumed: a flag is effective when the configuration sets
  it or the instruction grants it, so the request is `AUTHORISED_NOT_STARTED` with `collected: false`, and deleting
  the record - or one grant in it - puts it back to `STAGED_NOT_AUTHORISED` naming exactly what is missing. v0.1.2
  is untouched and keeps its own flags false.
- New `union` block, because "the 515 remaining sessions" is not the dataset: version 4 is one dataset of 521
  sessions, the six stored sessions are re-derived in the same run under the same vintage bound rather than copied
  in beside newly collected ones (two ALFRED bounds inside one dataset is not one dataset), a 515-session export is
  named as the increment and refused as a complete dataset, and the warm-up is stated - the observation range
  starting 2024-11-25 gives the first session the five prior observations its six-observation five-interval
  transform needs, with the assignment's 20-business-day warm-up from 2024-10-28 retained beside it and not scored.
  `assessRequest` now refuses a request whose union is not held plus to-collect equals 521, whose stored dates are
  not the sealed ones, or whose to-collect count is the whole window.
- `tests/gatherer_collection_request.test.js` 8 -> 9: the staged test became the authorised test (with the record
  removed, one grant removed, and the configuration-only path all asserted), and a new test pins the union
  arithmetic and the warm-up. The refusals say authorisation is not execution and that the stored sessions are not
  copied into version 4.
- Validation: `node scripts/build_gatherer_collection_request.js --check` reproduces both files; 9/9 tests pass;
  `build_gatherer_seal`, `build_backtesting_screen` (`edb99dbe…`, unchanged), `build_input_status`,
  `build_input_reconciliation`, `build_usd_l1_market_readiness` (`2ceef0a3…`) and `npm run data-gatherer:check` all
  still reproduce, so no payload was republished for this change. No FRED or ALFRED call, no storage write, no
  package, no deployment and no purchase: the authorisation is recorded, the collection has not run.


## 2026-12-05 (latest) - The full-window DGS2 collection is requested and staged, not run: 515 of 521 sessions, version 4, with the checks that come with them

- Why: dataset version 3 is sealed to six sessions of the 521 the owner asked for, and the next step is not another
  six-session slice but the window. The reviewed assignment configuration withholds
  `deployment_authorised`, `network_collection_authorised`, `bulk_collection_authorised` and
  `supabase_write_authorised`, so this repository cannot collect it; what it can do is state exactly what it is asking
  the owning gatherer for and what it will check when the set lands, instead of leaving the ask as "collect the
  window".
- The request, derived rather than typed (`lib/layer1_backtesting/gatherer_collection_request.js`,
  `scripts/build_gatherer_collection_request.js`,
  `data/usd-layer1-inputs/gatherer-collection-request-v1.json`,
  `docs/research/usd-session/v2/DGS2_FULL_WINDOW_COLLECTION_REQUEST_20261205.md`,
  `tests/gatherer_collection_request.test.js` 8 of 8): 521 sessions of 2024-12-02..2026-11-30, of which 6 are sealed
  and 515 are missing (2024: 22, 2025: 261, 2026: 232), addressed to the gatherer's `data_gatherer_ingest_slice` write
  path. The ALFRED bound is computed by the slice's own rule rather than typed - DGS2 observations from 2024-11-25,
  realtime start 2024-12-02, the vintage window closing on the last session's 05:00 Europe/London cutoff - and the
  three leads already in the repository (7-day observation lead, 30-day window collection lead, 20-business-day
  warm-up from 2024-10-28) are reported side by side and none is widened.
- Staged, and saying why (`status: STAGED_NOT_AUTHORISED`, `collected: false`): the status is computed from the
  configuration's own flags, so authorising them in a copy of the config moves the request to
  `AUTHORISED_NOT_STARTED` without the builder being edited, and one flag left false keeps it staged and names that
  flag alone. The command is printed, never run: it needs live FRED and Supabase credentials plus an authorisation
  that does not exist yet.
- What acceptance means, written before the data arrives: nine checks - every requested session packaged, the stored
  level present rather than the derived transform, the five-interval change computed or null with a reason and never
  zero-filled, `clock_verified` still false unless the H.15 publication instant is recorded, `is_complete_dataset`
  still false for one of the nine declared inputs, the write going to version 4 while versions 1-3 stay readable, the
  seal reproducing from a fresh storage read, the status republished from the seal and packaging not printed as
  readiness, and the cutoff honoured per session. The refusals are named too: version 3 is not overwritten, no value
  is invented for a session the source does not cover, and `front.v3.json` is not rewritten by hand. Three open
  questions go to the gatherer - whether one 521-package payload is accepted or the write must be chunked under one
  run receipt, whether a chunked write keeps the whole window's vintage bound, and whether the H.15 publication
  instant can be captured - because each changes what the arriving set will mean.
- The screen payload republished again, for the same reason as below and by the same rebuild-only route
  (`data/usd-layer1-backtester/backtesting-screen-v1.json`, then `input-status-v1.json`,
  `input-reconciliation-v1.json`, `market-readiness-v1.json`): one new `lib/layer1_backtesting` module joined the
  screen's live package search, so the committed payload was no longer reproducible and
  `tests/backtesting_screen.test.js` would have gone red. The rebuild moved that one search entry and the screen
  digest (`6d91c09a…` → `edb99dbe…`); no prose, readiness figure, band or count moved. No published
  Required-inputs row, band, floor, cap, threshold or decision rule was touched.

## 2026-12-05 (later) - The 25-factor book is the candidate, its 23 units are on the table for review, and the package mismatch is settled against storage

- Why: the owner ratified the objective (all 25 research factors, not the nine-input H1 contract) and asked for the
  actual 23-row units-and-operand table, a draft v2 rulebook that could be tested while unapproved, the gold and
  dollar-reference choices prepared and labelled, the release-calendar collection advanced, the last 35 outcome
  sessions fetched, the package mismatch reconciled against storage, and the declared-versus-verified clock split
  kept honest. Every one of those is a preparation step; none of them ratifies a model choice.
- The 23-row table and the draft rulebook (`scripts/build_usd_l1_units_and_operands.js`,
  `data/usd-layer1-inputs/units-and-operands-v2-review.json`,
  `docs/research/usd-session/v2/UNITS_AND_OPERANDS_REVIEW_20261205.md`, `config/usd_l1_factor_rulebook_v2_draft.json`,
  `tests/model_candidate_v2_review.test.js` 7 of 7): one row per input with its unit, operand depth, calculation,
  required history (the v1 age profile joined to that depth), publication-clock category and the v1 rows that
  consume it. Every cell is derived from the proposal, rulebook v1 and the retrieval artefact - nothing is retyped,
  and the builder's `--check` reproduces all three outputs. The draft rulebook carries the table beside the 25
  unchanged v1 rows and is marked `DRAFT_UNAPPROVED_NOT_FROZEN` with `engine_consumable: false`; a test scans
  `lib/`, `backtester/` and `scripts/` and fails if any consumer reads it. Version 1 stays frozen and unedited.
- Timing kept apart, per input (`data/usd-layer1-inputs/units-and-operands-v2-review.json`): 4 inputs verified, 13
  declared-only, 6 not measured in the retrieval artefact at all (the six EUR/USD session features). The 2,070
  verified and 4,154 declared-only counts in `input-retrieval-v1.json` belong to the nine declared H1 inputs, not to
  this 23-input book, and no artefact calls a declared-only value verified.
- Gold and the scoring reference (`data/usd-layer1-inputs/gold-and-scoring-reference-v1.json`,
  `tests/collection_records_20261205.test.js` 8 of 8): XAU/USD is carried as `PROPOSED_F6_INPUT` with `proxy: true`,
  `is_lbma_auction: false` and an empty interchangeable list, its research basis cited to the three factor research
  folders and to the gold-source probes, and the H1 gold input (LBMA PM auction) kept as a different instrument. The
  dollar label names ICE DXY as intended and `DXY.cash` as a broker proxy under a different label
  (`PROXY_BROKER_DXY` vs `ICE_DXY`), never pooled. Both paid routes - the ICE fixing history and an IBA licence for
  the LBMA history - are recorded `FLAG_BEFORE_PURCHASE` with `spend_authorised: false` and an unconfirmed cost.
- The last 35 outcome sessions fetched (`scripts/fetch_oanda_outcome_tapes.js`,
  `data/usd-layer1-backtester/h1-v1/oanda-outcome-tape-fetch-2026-12-05T16-44-37-234Z.json`): OANDA v20 H1 mid
  candles for XAU/USD, NAS100/USD and EUR/USD, appended to the gitignored local tapes only, with the provenance
  record committed. The 35 sessions are the requested ones after run-v1's last outcome (2026-10-13..2026-11-30);
  `--from` continues from the tape's last candle and `--to` is `2026-12-01T05:00Z`, the last session's own end
  boundary, so 35 of 35 start boundaries carry a candle. 27 of 35 end boundaries do, and the other eight are the
  seven Friday-into-Saturday closes plus the final closing hour: an absent print, not a missing fetch. 782 / 779 /
  820 rows appended; 2024-12-01..2026-11-30 stays the requested window and no session is dropped.
- Release calendar advanced, no row invented (`data/usd-layer1-backtester/release-calendar-collection-v1.json`):
  the four authorised sources all answer (BLS CPI and employment-situation schedule pages, the BEA schedule, the
  FOMC calendar), the two BLS pages carry only the 2026 and 2027 schedule years, and none of the four exposes a
  dated row this client can extract. So no release row is staged, the pre-cutoff knowledge rule and its
  schedule-change handling are written down, band 5 stays unreachable, and the next milestone is the vintage
  archive rather than a purchase.
- Package mismatch settled against storage (`docs/research/usd-session/v2/PACKAGE_IDENTITY_RECONCILIATION_20261205.md`,
  `docs/research/usd-session/v2/DECISION_PACK_20261205.md`): one read-only query at 2026-12-05T16:35:06.986Z returned
  the six v3 rows storage holds (`96a35cb2…`, `08193fab…`, `09036924…`, `d85fba9d…`, `5145c62c…`, `61a25084…`, one
  `created_at` 2026-12-03T06:52:28.693128Z) - the same six the engine-facing `front.v3.json` carries, 6 of 6. The
  execution manifest and the published status name a disjoint set (`831060ae…`, `9211aee8…`, `ad41aee9…`,
  `c9d439c2…`, `f89d7b64…`, `d44ae9ff…`), 0 of 6. The earlier seal fix (`317b3e70`, `a2fac051`) is only on
  `agent/gatherer-input-path-v3`, and it sealed v3 to the run record rather than to storage. Verdict: the export is
  current, the run record is not, the fix is incomplete and off-branch. Nothing was recollected, rewritten or
  "corrected"; storage was read, not written.
- `records_with_a_value: 0` explained rather than inherited (same note): it counts the derived transform, not stored
  data and not redaction - `stored_level.value` is a number and `value_present` true on 6 of 6, while the declared
  six-interval change is null on 6 of 6 because each session holds 2-5 observations. The gatherer reconciliation note
  now says so instead of reading as though values were absent.
- Sealed to storage, not to the run record (`lib/layer1_backtesting/gatherer_seal.js`,
  `data/usd-layer1-backtester/gatherer/front.v3.seal.json`,
  `data/usd-layer1-inputs/gatherer-dataset-identity-finding-v1.json`,
  `docs/research/usd-session/v2/GATHERER_IDENTITY_SEAL_20261205.md`, `scripts/build_gatherer_seal.js`): the seal names
  the six identities the storage read returned and digests that set (`24f6fc13…`), keeps the run record's six
  (`abb357c9…`) inside the same file as `SUPERSEDED_NOT_STORAGE` with an overlap of 0, and leaves `front.v3.json`
  untouched, byte for byte. `gatherer-status-v2.json` is now republished from the seal - the DGS2 rows carry the
  storage ids with `package_ids_source: "storage_read"` and the run record's six beside them as
  `superseded_package_ids` - and the status refuses to build against a seal whose identities no longer reproduce,
  whose point_at is not `storage`, or whose sets intersect. The earlier fix (`317b3e70`, `a2fac051`) was not merged
  unchanged, because it seals the set storage has never held; the finding says so by name, with both digests.
- U10 calculation table corrected (`lib/layer1_backtesting/units_and_operands_v2.js`,
  `tests/units_and_operands_sampling.test.js`): seven operands were counted in a unit the transform does not consume -
  a one-observation change against a cached H1 tape is one hour, 120 returns are 121 closes, a range in pips is a
  price span until 0.0001 is named, a ratio had no long window, and a cross-calendar spread counted observations of
  two series instead of aligned dates. Each row now states its sampling, operand, formula, alignment calendar and
  required history, and the builder prints every correction beside the table and refuses one whose stated depth no
  longer matches the proposal.
- The 35 outcome sessions audited for scorability, per market (`scripts/build_usd_l1_outcome_scorability.js`,
  `data/usd-layer1-backtester/h1-v1/outcome-session-scorability-v1.json`,
  `docs/research/usd-session/v2/OUTCOME_SESSION_SCORABILITY_20261205.md`): a session is scorable only where both
  boundaries carry a print in the market's own H1 tape, the start price taken from the bar opening at the start
  boundary and the endpoint price from the bar closing into the end boundary, so nothing reads a bar that opens after
  the session ends. All three markets are scorable on 28 of 35 sessions; the seven Fridays lose the closing hour
  because the next session's first bar lies outside the requested window. The fetch record's 27 is a rule
  difference, not a data gap: it counts a bar opening at the end boundary, and the two rules disagree on exactly one
  session, 2026-11-30. A scorable count is a data-sufficiency statement, not an accuracy claim.
- The screen payload republished instead of left stale (`data/usd-layer1-backtester/backtesting-screen-v1.json`, then
  `input-status-v1.json`, `input-reconciliation-v1.json` and `market-readiness-v1.json`): the screen's package search
  is a live read of `config`, `docs/research/usd-session/v1`, `exports`, `data` and `lib/layer1_backtesting`, so the
  three lib modules and the draft rulebook config added since it was last built left the committed payload
  unreproducible and `tests/backtesting_screen.test.js` red. Rebuilding changed nothing but that search list and the
  screen digest, and the three artefacts that hash the screen were rebuilt with it - no prose, readiness figure, band
  or count moved.
- Tests: `tests/model_candidate_v2_review.test.js` and `tests/units_and_operands_sampling.test.js` 14 of 14,
  `tests/gatherer_seal.test.js` 13 of 13, `tests/outcome_session_scorability.test.js` 6 of 6,
  `tests/gatherer_status.test.js` and `tests/collection_records_20261205.test.js` 19 of 19 together. No published
  Required-inputs row, band, floor, cap, threshold or decision rule was touched.

## 2026-12-05 - Historical reconstruction stops owing a receipt, the model is written out factor by factor, the gatherer is reconciled, and the stale History snapshot is fixed

- Why: the Required inputs card still failed on an empty capture corpus, which asked a reconstruction to produce a
  receipt made years ago for every historical morning; the candidate model existed as a frozen rulebook with no
  unit or operand depth per input, so its rule could not be checked against a stored record; and the two build-tree
  browser cases had been failing on committed evidence drift since the gatherer was bound to the History card.
- Availability rule (`lib/layer1_backtesting/input_retrieval.js`, `input_sources.js`,
  `data/usd-layer1-backtester/input-retrieval-v1.json`, `backtester/assets/backtest-engine-v2.manifest.json`): a
  value is now evidenced in three separable ways. A *contemporaneous capture* needs a capture taken at or before the
  05:00 cutoff that matches the replayed value and carries a receipt. A *historical reconstruction* is admissible on
  its source's declared publication clock - the declared lag, or, for a release that publishes on a schedule rather
  than after a fixed lag (the H.10 weekly Monday release), the minimum staleness the inventory actually observed -
  and owes no receipt. A capture taken **after** the cutoff is a *recent download*: it is recorded, it is never
  evidence, and it is never back-dated. Declared timing is never printed as verified: the artefact counts verified
  clocks and declared-only clocks separately. A derived key with no staleness row of its own inherits its older
  parent's age, which is the rule the catalogue already stated in its revision note. The German 2Y leg is now a
  registered base source instead of an unknown key. Result on the committed panel: all 6,224 present
  challenger values are `published_before_cutoff` (4,154 declared clocks, 2,070 verified H.10 clocks), 0 receipts,
  0 undetermined, and the model state is `historical_availability_supported` rather than `not_established`. The
  morning-trace artefact carries the same catalogue, so it now records each source's observed staleness bound and a
  derived spread leg's inherited date; it reproduces from the committed inputs like the other three.
- What the page says now: the `captures` row is relabelled **Availability at the 05:00 cutoff** and completes on
  either receipted or reconstruction evidence; it blocks on `recent_download_only` and on `not_established`, and the
  sentence states that a reconstruction owes no receipt and that a later download counts for nothing. The Source
  retrieval node's data dimension reads the same two states. Because that row is now green, the Required inputs card
  reads **In progress** (availability green, gatherer deployment green, dataset explicitly building) instead of
  Element missing - a state change caused by the evidence, not by a relaxed rule: the six-signal/four-family floor,
- Candidate model, written out (`data/usd-layer1-inputs/model-candidate-v2-proposal.json`,
  `docs/research/usd-session/v2/CANDIDATE_MODEL_RULES_20261205.md`, `tests/model_candidate_v2_proposal.test.js`
  9 of 9): one object per factor for all twenty-five chains - what it does, its exact calculation, its vote, its
  evidence tag and its missing-data behaviour - plus the twenty-three staged inputs with **unit and operand depth**
  (the versioned change contract U10 asks for), the combination rule (six families, one unit of say each,
  agreement/participation, five bands, two caps), the four no-call kinds and five missing-data rules, six inherited
  thresholds each with its ablation, and eleven open decisions each with a recommendation, an alternative and what it
  closes. Nothing is presented as validated: every sign is `mechanism_only`, every structural duplicate is
  `structural_identity`, and no threshold claims measured support. The frozen v1 configs are unchanged; the proposal
  is what a ratified version 2 would be written from.
- Gatherer reconciled (`docs/research/usd-session/v2/GATHERER_INTEGRATION_RECONCILIATION_20261205.md`,
  `tests/gatherer_integration_reconciliation.test.js` 7 of 7): the controller's own loader
  (`input_preparation.js#prepareInputs`, judged by `input_validation.js#validateInputs`) selects `{ front: 3 }` and
  reads six packages for 2026-11-23..2026-11-30 through `supabase:data_gatherer_current_session_packages`; every
  other declared input still reads `h1-v1`. What remains unverified is stated plainly: `clock_verified: false` on all
  six (availability bounded by the ALFRED vintage, not the H.15 intraday instant), `records_with_a_value: 0` (six
  observations needed, 2-5 available), `is_complete_dataset: false` (1 of 9 inputs), 6 of 521 sessions, and dataset
  version 3 is **not** a content identity across records - all six sessions carry different package ids and digests in
  the execution manifest than in the engine-facing file, which the input-path check records as C4 closed (0 matched,
  6 not named). No collection was restarted, no sealed dataset rewritten, no local record "corrected".
- Checklist handoff agreed (`docs/dashboard-design/REQUIRED_INPUTS_CHECKLIST_HANDOFF_CONTRACT.md`,
  `tests/required_inputs_handoff_contract.test.js` 5 of 5): the selection tuple (asset, backtest, model id/version,
  dataset id/version, confirmed period), the shared row fields, the two rules neither side may re-implement
  (availability is decided once; readiness is counted in gates), the additive integration sequence and the safeguards
  that travel with it. The checklist workstream's files are untouched.
- Stale History snapshot fixed, not worked around (`backtester/tests/backtest_engine_v2.build_tree.browser.test.js`
  5 of 5, unit file 15 of 15): the history card's rows are pinned by id - panel and cutoff available, receipts
  missing, gatherer available, gatherer-data in progress - instead of by counts. The two stale expectations that sat
  behind the first failure (the tree's `required` status and the inspector's two gatherer rows) were corrected the
  same way. No readiness check was edited to make a test pass; the status artefact moved and the expectations
  followed it. Recorded in `docs/dashboard-design/BUILD_TREE_HISTORY_DEPENDENCY_DRIFT_20261205.md#resolution`.
- Guards: `node --check` on every edited script and test, the manifest re-parsed, the platform artefacts reproduced
  byte for byte (`node scripts/build_usd_l1_platform_evidence.js --check`: spec-check, input-retrieval, coverage and
  morning-traces all reproduce), `tests/input_retrieval_availability.test.js` 8 of 8 (both directions: a declared
  clock admits a reconstruction and a late capture does not become a receipt), the earlier retrieval, data-source,
  input-path, gatherer and platform suites 45 of 45 and 38 of 38, the USD session suites 128 of 128 and 49 of 49, and
  both Backtest Engine v2 browser files 9 of 9 and 5 of 5.


  the band set, the caps, the age rules and every evidence path are untouched.

## 2026-12-05 (visual SOP v1.1) - The reviewed draft is revised: FTMO 1 is the reference model, FTMO 2's stop steps become 1R and 1.5R, and the chart numerals are legible

- New: `docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.1_20261205.pdf`, 32 A4 pages, 3,712,458 bytes,
  sha256 `2087c945…64ca`, version 1.1, dated 5 December 2026, built from the same source by the same `npm run sop:pdf`.
  Version 1.0 is kept beside it, byte-unchanged, as the record of what was first reviewed. The rebuild is
  content-identical rather than byte-identical: Chromium stamps a creation instant into each file, so two builds of the
  same source hash differently while printing the same pages (observed: three builds, three hashes, same size),
  and the committed hash is the identity a published copy is checked against.
- **FTMO 1 is named the reference model.** FTMO 2 now uses the same three-leg requirement, confirmation/placement/fill
  sequence, sequence consumption, re-arming, re-entry-after-a-stop and signal-reset rules on its half grid, with no
  crossing-after-the-exit window. Page 24, which used to show the two lanes reading one morning differently, now shows
  the single rule with the owner's dated words; the decision that page used to ask is withdrawn. Model-specific grid,
  initial risk and target are preserved, and the page says plainly that "half of FTMO 1" is about the grid, not the
  volume, the money or every setting.
- **FTMO 2's stop management is restated in its own R:** floor at 1R, trail from 1.5R, trailing distance 1.5R behind the
  best price (half of 3 is 1.5). Two pages were added to section 6: page 26 works those rungs through with a chart and
  the numbers (R = 0.00042, floor 1.25050, trail on at 1.25063, trail first leads at 1.25113 = 2.7R against a 3R
  target), and page 27 puts the two models side by side on one ladder to show that halving a threshold in the model's own
  R is not halving a price distance (FTMO 2's R is 0.83 of FTMO 1's, so its 1R trigger is 42% of FTMO 1's 2R).
  The trailing *distance* reading is left as the one open question on that page (decision A): 1.5R versus half of
  FTMO 1's price distance, which would put the trail's first move exactly at the target.
- The money floor is untouched and stated as such: at least +0.25 in account currency after applicable costs, the same on
  all three lanes, no fixed point allowance, never loosening a stop. The size stays the instrument's minimum.
- **Chart numerals are lighter.** The white numerals inside the numbered markers are drawn at normal weight with no
  white outline, in `candleChart()` and in the `.events` list badges, so they read at viewing size instead of
  thickening. Size, colour, position and every other style are unchanged. The stepped-stop path also now carries its
  last level to the right-hand edge of the plot, so a final step reads as a level the stop holds rather than a stray
  tick.
- Checklist and decision pages rewritten: pages 30-32 carry A (FTMO 2's trailing distance), B (does a stop-out end a
  level on the called lanes), C (trigger from the order price, floor from the fill), D (no timed expiry), E (no daily
  cap). The withdrawn questions are recorded as settled rather than deleted.
- Recorded as intent, not deployment: `docs/live-trading/TRADE_MODEL_SOP.md` gains §4.5 (R1, R2, R2a-R2c, R3, all dated,
  with what each changes and its state), §2.5 and §2.6 point at it, and D1 now reads as superseded intent with the code
  still running lane 2's crossing window. Nothing live moved: no strategy, configuration, workflow, task or account was
  touched and no test trade was opened.
- Validation: `npm run sop:pdf` clean (32 pages, 31 charts, 0 problems, `%PDF-`), every changed page rendered to PNG and
  read, and the repeated rules checked against each other (floor 1.25050 = 1.2R on FTMO 2 and 1.0R on FTMO 1; trail
  switch-over 2.7R vs 4R; target 3R vs 5R on the same ladder).

## 2026-12-05 (visual SOP) - The three models have an owner-facing illustrated draft rulebook, built from source rather than described

- New `docs/live-trading/sop/`: `trade-model-sop.html` is the editable source; the rendered deliverable is
  `Trading_Model_SOP_Draft_for_Approval_v1.0_20261205.pdf`, 30 A4 pages, 3,920,002 bytes, sha256
  `371ea8fcfa19a79932db17c49a11720c5869977efbef472124616500479301e5`, headed "Trading Model SOP | Draft for
  approval", version 1.0, dated 5 December 2026. `README.md` records the build and how to edit both.
- Every chart is inline SVG drawn from the numbers in the same file (`SCENES` + `candleChart()`): no images, no
  randomness, so the same numbers always give the same picture. One `<section class="page">` is exactly one A4 page,
  and the footer's "Page n of m" is computed at render time.
- Contents: model overview with the cTrader copier kept apart as a downstream relay; basic concepts (buy/sell, the
  level, close versus wick, entry/stop/target, 1R, moving a stop); each model step by step with the confirming
  candle, the order being placed and the fill drawn as separate events; valid and invalid entries in both
  directions; re-entry (allowed, blocked, consumed bar, signal change, target, blind re-selection, put-back versus
  replacement, and the lane-1/lane-2 window difference marked "Decision required"); stop movement with the exact
  thresholds and the +$0.25-after-costs worked example; the approval checklist and six numbered decisions.
- New `scripts/build-trade-model-sop-pdf.js` and `npm run sop:pdf`: renders through Playwright/Chromium and refuses to
  write a PDF when a page overflows its A4 box, runs into the footer band, has a chart that failed to draw, or when
  the file does not begin `%PDF-`. All 30 pages were also rendered to PNG and inspected page by page; the final
  build reports 0 problems.
- Nothing live moved: no strategy, configuration, workflow, task or account was touched, and no test trade was
  opened. `TRADE_MODEL_SOP.md` remains the normative technical reference until the owner approves this version; §7
  of the PDF lists the six decisions (lane-1 versus lane-2 re-entry window, whether a stop-out ends a level, the
  twice-the-risk trigger measured from the order price while the floor is measured from the fill, no timed expiry,
  no daily cap, and FTMO 2's trail) that must be answered before anything is reconciled.

## 2026-12-05 (deploy) - The net floor is on all three lanes, the models have one SOP, and re-entry is audited

- Deployed: `scripts/run-live-trading-trader.js` (sha256 `63aac364…9dc6`, 251,259 bytes, commit `74d5e837`) is now the
  running file in `C:\live-trading\runtime`, `C:\ftmo2` and `C:\ftmo3` on the host. Every lane was read first (all
  three were on the 2026-12-03 file `33966df9…58`, which is `b016efe2` with CRLF), a rollback copy per lane was taken
  with a `.txt` naming its commit, `git fetch origin main` ran in each checkout, the commit's blob was hashed out of
  the host's own object store, and the copy was gated on no trader process and no lock. Each lane's next tick read
  `code.sha256 = 63aac364…` back at 15:16:30Z; state files byte-identical; no task, wrapper, order or `modify` touched.
- Observed on a live position: lane 3's XAUUSD `206998898` re-derived its floor 3782.44 -> 3782.64 (costs 0.53 ->
  0.33 because the allowance is gone), held stop 3797.41 untouched, decision `keep`. No stop has yet been amended by
  this build, so broker acceptance and realised net after costs remain open.
- New: `docs/live-trading/TRADE_MODEL_SOP.md` is the normative reference - the three models side by side, then their
  lifecycle step by step, then intended (I1-I10, dated), implemented (functions), deployed-and-verified (host hashes)
  and open discrepancies in separate sections, with the cTrader copier kept apart as a downstream relay. A strategy
  change updates it in the same commit.
- New: `docs/live-trading/REENTRY_AFTER_STOP_AUDIT_20261205.md`. 43 of 46, 45 of 48 and 97 of 98 stop-outs on the
  three lanes were followed by another ticket on the pair (mostly the same level put back); the seven exceptions are
  each accounted for by a recorded rule, not by a defect, and the two reporting gaps it found are handed to the report
  agent with fields and example tickets.
- Corrected: `BREAKEVEN_FLOOR_NET_20261205.md` §2 now says 84500 -> 84550 is 50 **price units** (5,000 broker points
  at `point 0.01`), not 50 points, and states that the implementation works in price, with `point` only as the grid
  step; §5's totals are the measured 1,649 = 1,602 pass + 42 fail + 5 skipped, with all 42 failures re-run on
  `993fa5aa` and found identical; §7 and §8 now record the deployment instead of leaving it pending, and a duplicated
  block was removed.
- Docs: `CURRENT_STATE.md`, `CURRENT_TASK.md` and this entry; the deploy has its own page
  (`BREAKEVEN_FLOOR_DEPLOY_20261205.md`) so the arithmetic record and the deployment record can each be read alone.


## 2026-12-05 - The five required-data cards become one table the drawing opens, and the nine rows are labelled as the model's declared inputs

- Why: the Backtest Engine v2 page answered "what data do we need, and what have we got" in five separate cards that
  each restated the same progress line, so the page opened on a wall of state instead of on the drawing. The rows were
  also unlabelled by scope: a reader could take nine declared inputs for the 25 research factors or for the finished
  requirement set of the intended model, and one of the rows read "Requirement not yet defined" for an input the audit
  simply does not measure.
- What changed (`backtest-engine-v2.html`, `backtester/assets/backtest-engine-v2.{js,css,manifest.json}`): the five cards
  are replaced by one table - Required input | Collected | Still missing | Responsible agent - which is `hidden` at load
  and opened from the `required` card in the drawing. The card carries `aria-expanded`, the cue reads `Show table` /
  `Hide table`, and the panel carries its own close button; Escape closes the table first and returns focus to the card.
  Any selection in the drawing, or any asset or backtest change, closes it again, so the table is never left standing
  under an answer to a different question. Every body cell carries `data-label`, and the one `@media(max-width:620px)`
  block stacks the rows with those labels, so the table never sends a 390-pixel reader sideways.
- What the nine rows are, in the page's own words: the data inputs the model this backtest runs declares - nine inputs
  named by the model itself. The caption states they are not the 25 research factors and not a complete requirement set
  for the intended production model. No row, count or state word was invented: every count is the gatherer's own record
  from `data/usd-layer1-inputs/gatherer-status-v2.json`.
- "Not yet reported" and "Requirement not yet defined" are kept apart. A row with no measurement now reads "Not yet
  reported" in both the Collected and Still missing columns; the row becomes "Requirement not yet defined" only when the
  status record itself says `requirement_defined: false` (or `requirement: "undefined"`), which is the one form the page
  accepts. The published record carries no such statement, so `ice_dxy_0500_fixing` reads "Not yet reported" with "Not
  measured by the audit, so no session is counted: the audit measures DXY.cash, not US Dollar Index spot", and its owner
  stays the model owner because naming which measured series answers the declared input is a model decision. Missing
  collection evidence is not read as an undefined requirement.
- The Required inputs card's own state was not touched and cannot turn green because data exists: it is still the worst
  of its four published dependencies - source catalogue, captures, gatherer deployment and gatherer dataset - so a green
  card still requires the catalogue, a capture receipt, a verified deployment and a dataset whose identity, confirmed
  period, every model-required series and session record all hold. A count of packaged sessions cannot satisfy any of
  those, and none of the readiness rules, thresholds or evidence paths changed in this delivery. Read on the published
  page today, the card is `Element missing` with `catalogue: available`, `captures: missing`, `gatherer: available` and
  `gatherer-data: in progress`.
- Kept open for the work that is being done elsewhere: the factor-level checklist and the Historical data page redesign
  are not implemented or overwritten here. The table stays manifest-driven (`build.progress.table` supplies the title,
  caption, columns, state words, notes and owner rules; rows come from `progress.missing.series`), so the checklist can
  publish its rows and any extra column without editing the page script, and the page links to the Historical data panel
  (`View required data and progress` -> `backtesting.html#datasources`, `data-target="historical-data-panel"`) instead of
  re-implementing it. `build.progress.link`/`link_note` remain the seam, with the seam documented at the renderer, and
  the page-scoped `table.not_ready` line points at the panel that names every reason rather than at the nine rows.
- Guards: `node --check` on the page script and the test, the manifest re-parsed, and
  `backtester/tests/backtest_engine_v2.browser.test.js` 9 of 9 - the new ninth test rewrites two rows of the served
  status in flight to prove that a missing measurement reads "Not yet reported" while an explicit
  `requirement_defined: false` is the only thing that prints "Requirement not yet defined". The table is also opened at
  each of 1440, 1180, 860, 768 and 390 pixels inside the existing width loop, and at 1440 and 390 outside it, with no
  horizontal overflow and no page error. Two failures in `backtester/tests/backtest_engine_v2.build_tree.browser.test.js`
  (17 of 19 across the build-tree pair) were reproduced on a clean worktree of `HEAD` before this delivery and are
  recorded separately: they read `[data-node="history"] .cr-dep[data-status="in_progress"]` as `expected 0, actual 1`,
  which is committed evidence drift in the history dependency, not a regression from this table. The failure, its
  cause and an independent reproduction on a clean worktree are recorded in
  `docs/dashboard-design/BUILD_TREE_HISTORY_DEPENDENCY_DRIFT_20261205.md`.

## 2026-12-05 (later) - The breakeven floor is the trade's own costs and +0.25, with the 20-point allowance removed


- Why: the floor merged earlier today added a fixed 20-point execution allowance to the breakeven calculation. The
  owner removed it: *"For our USD accounts, the breakeven stop must target at least +$0.25 net profit … after all
  applicable trade costs. For another account currency, use +0.25 in that account currency. There must be no additional
  fixed 20-point, pip or basis-point allowance in the breakeven stop calculation."* The rule now reads, on the page and
  in the docs: **breakeven targets at least +0.25 in the account currency after all applicable trade costs.**
- What changed in `scripts/run-live-trading-trader.js`: `BREAKEVEN_SLIPPAGE_POINTS` deleted (constant and export), and
  the `slippage` term removed from `breakevenFloor()` - the level is the round-trip commission the account's own closed
  trades state for the pair, plus any negative swap, plus the +0.25, rounded up to the symbol's next whole step and
  re-checked after the digits so it can only leave more. A fee the account's records do not state now **refuses** the
  move in words (`commissionObserved`) instead of being counted as zero, and a pair the snapshot prices in another
  currency is refused because nothing here converts. The entry is still the terminal's own `price_open`, the volume is
  still the position's remaining volume, the 2R activation and the 3R trail are untouched, a stop already ahead of the
  floor is never walked back, and the tool's `--deviation 20` and the symbol's `stops_level` remain execution settings
  rather than part of the number.
- What changed on the page: the Live trade logic stop step is rewritten around the owner's sentence, names no allowance
  of points, says that slippage or a gap at the exit can still take the realised result either side of the figure, and
  `index.html` bumps the token to `script.js?v=20261205-breakeven-net`. Read back cache-busted from the published site:
  `index.html` HTTP 200 serving that token, `script.js` HTTP 200, 1,216,228 bytes, the new sentence once, the slippage
  note once, and the old allowance wording **zero** times.
- Tests: `tests/live_trading_trader.test.js` 84 of 84 (the floor's cases rewritten around a stated 0.25 fee - 84550
  past a 84500 fill - plus a stated zero, an unstated fee refused, a foreign currency refused, EURUSD's 100,000-a-lot
  size, a 0.03-lot size, a requirement that rounds up, and a stop already ahead of the floor left alone),
  `tests/live_trading_lane_isolation.test.js` 13 of 13 with its fixture stating GBPUSD's own 0.06 round trip (level
  1.25031), `tests/live_trading_lane2.test.js` 9 pass with its same 10 clock-and-fixture failures (level 102.5 from the
  index's stated 0.00 commission), and `tests/live_trade_logic_tab.browser.test.js` 5 of 5, which now also asserts the
  loop carries no `BREAKEVEN_SLIPPAGE_POINTS`. Full local suite on the corrected tree: 1,649 tests, 1,601 pass, 43 fail,
  none of them in a file this change touches.
- Not proved: no live position has been stopped at this level, `stops.reviewed` is still 0 and no `modify` carrying the
  floor has been sent; no test trade was opened. The corrected file is on `main` (`74d5e837`) but **not yet copied into
  the three lane checkouts** - they still run the 2026-12-03 file at `33966df9…58`, so nothing is loosened and the old
  arithmetic is what the accounts would use until that copy is made.
  Record: `docs/live-trading/BREAKEVEN_FLOOR_NET_20261205.md` - the calculation, a worked example with gross, costs
  and net, the fee-reading argument, the page read-back, the tests, the lane table and the deploy that is pending.
## 2026-12-05 - The breakeven floor is merged into `main`, and the page that states it is published

- Why: the live-trading lane's breakeven work (`live-trading/breakeven-cost-20261203`, head `34a401b0`) was complete
  and tested on its own branch but not on `main`, and the wording the owner asked for could not be read by anyone
  until the page that serves it was rebuilt.
- What was merged: merge commit `342b4b50` on base `e3406286`, then `6350a2e5` to bring in two automated data
  publishes that had landed under the push (eight `data/*.json` files, 404 insertions and 404 deletions); `origin/main`
  is `6350a2e5`. Footprint 22 files, of which the executable ones are `script.js`, `index.html` and the branch's own
  commit content.
- Conflicts, all documentary or one cache-buster: the three docs keep `main`'s newest entry first, then the branch's
  2026-12-03 breakeven entry, then the history below it; `index.html` takes `script.js?v=20261203-breakeven-floor`;
  `script.js` had no conflict and differs from the `main` it was merged onto by 2 insertions and 2 deletions - the two
  Live Trade Logic strings the branch rewrote - so `main`'s own work in that file survived.
- Published and read back from the live page, cache-busted: `index.html` serves the new cache-buster (the first poll
  still served `?v=20261123-ladder-coverage-row`, the second served the new one), and the served `script.js` (200,
  1,215,792 bytes) carries `still leaves 25 cents after the round-trip commission`, `never sits behind that breakeven
  level` and `a small profit rather than the entry` once each. The Pages builds API answers 404 for this repository, so
  the evidence is the served assets rather than a build record.
- Not proved: no live position has stood at the floor, so `stops.reviewed` is still 0 and no `modify` carrying the
  floor has been sent; no test trade was opened; nothing was deployed by this merge (the 2026-12-03 host copies at
  sha256 `33966df9…58` are what run). The one check rerun on the merged tree is the tab's own browser test, which
  passes 5 of 5 and is the artefact this merge changed; no executable line was resolved by hand, so the rest of the
  branch's evidence stands rather than being restated.
  Record: `docs/live-trading/BREAKEVEN_MERGE_AND_PUBLISH_20261205.md` - the merge, the read-back, the lane-by-lane
  stop-rule table, the blind-lane divergence diagnosis and the capture plan for the first eligible position.

## 2026-12-03 (later) - The six stored packages are read by the engine's own loader, and the deployment stays active on demand

- Why: the owner asked for the connection to be proved on the loader the dashboard actually uses rather than on an
  adapter, for the authenticated on-demand workflow to be left deployed and described accurately, and for one
  coverage sentence to replace the drifted ones.
- What changed here: `scripts/export_engine_input_dataset.js` reads the six stored packages from
  `data_gatherer_current_session_packages`, re-derives each `content_sha256` from the stored document before
  exporting (6 of 6 reproduced) and writes `data/usd-layer1-backtester/gatherer/front.v3.json` in the dashboard
  loader's own bundle shape. `scripts/build_data_gatherer_dgs2_workflow.js` now records the deployment as
  `ACTIVE_ON_DEMAND` with a `deployment.verified` block, the slice vocabulary gained that third state, and the
  committed workflow's sticky note states the deployment correctly. `09_COLLECTION_EXPANSION_DECISIONS.md` is new:
  one row per source with the exact data, the recommended provider, what access proves, the unresolved rights and
  the decision plus recommendation, with DGS2 approval (D1) separable from ICE (D2), consensus (D3) and the rest.
- What is proved: the loader selected dataset version 3, read all six packages, recorded six
  `us_2y_yield-<16 hex>` ids with 64-character digests, all six reproduced, and the panel's own validator read
  those six records and refused the bundle with twelve named errors - the shortfall is the data, not the wiring.
  What is not proved: any morning ready, any call, any label, or the period. **DGS2: six sessions packaged out of
  521 requested**; complete-model coverage **0 of 521 sessions ready**; complete-model factor mapping taken from
  `requirements.register.json` (requirement `CH-F2` on `live.f2-us-2y-delta`).
- What is corrected: the workflow is deployed active (`GET /api/v1/workflows/Bt1TfA0XXUNqiysi` returned
  `active: true`, `updatedAt 2026-12-03T06:47:30.452Z`, manual and webhook triggers only, zero schedule nodes,
  header auth on credential `sG8ABbaxGzT3tQiL`), so the earlier plan to deactivate it is withdrawn at the owner's
  instruction. Its name still says "disabled"; that conflict is published, not edited on a live workflow. And
  dataset version 3 has held two different package sets (storage at 2026-12-03T06:52:28Z versus the published
  status of 2026-12-02), so the next write must be version 4.
- Guards: `npm run check:data-gatherer-dgs2` ok with bundle `5192452de48f92e67eed1669e246878929f0aa5d4349dcf0d0de7cf44607fcf8`;
  workflow and slice tests 46/46; and in the dashboard repository `npm run verify:gatherer-input-path` (C1-C3 held,
  C4 closed by the version-3 drift), `tests/gatherer_input_path.test.js` 6/6, related suites 71/71, and
  `input:contract:check`, `input:status:check`, `input:reconciliation:check`, `status:gatherer:check` all byte-identical.

## 2026-12-03 - The DGS2 first slice is stored at version 3, reads back, and publishes no source value

- Why: the slice had been a plan, a fixture and a disabled workflow. The open questions were whether n8n
  actually executes this workflow, whether Supabase stores what it returns, whether that can be read back
  independently, and whether anything consumes it. The evidence file also carried raw source values.
- What was delivered: six sessions of one component (`us_2y_yield`, FRED `DGS2`) for 2026-11-23 to
  2026-11-30, stored at dataset version 3 beside versions 1 and 2 - 18 packages, one run
  `e185b357-ec4c-43de-8ffb-f1ff3dc0758b`, executions 7536 (six inserts) and 7537 (six skips, nothing
  inserted). Eight webhook attempts are recorded in
  `automation/n8n/data-gatherer-dgs2-first-slice.executions.json`; the six refusals name the node, the HTTP
  status and the body, and every attempt records `workflow_active_at_request: true`, so the deployment
  tested is the deployment that exists.
- Two deliberate divergences, both recorded rather than smoothed over: the workflow is deployed active
  while the committed artefact still builds inactive and the manifest records `DISABLED_MANUAL`; and the run
  row keeps `execution_id 7535`, the refused attempt that created it, because the ingest upserts a run by
  `run_key` and never rewrites that column.
- The version-aware ingest
  (`supabase/migrations/20261203120000_data_gatherer_dgs2_ingest_version_aware_skip.sql`) stores a
  deliberate version bump over unchanged evidence instead of silently skipping it, and still refuses a
  changed document at an existing version - which is why 7537 inserted nothing and skipped six.
- No source value is published: `sessionSummary()` in `scripts/trigger_data_gatherer_dgs2_first_slice.js`
  records thirteen decision fields plus `value_present`, the twelve numbers already written were replaced,
  and the replacement is logged in the evidence file's own `redactions` block. `npm run
  test:data-gatherer-dgs2` reads the committed file and fails if a `source_value` key or a value returns.
- Measured: read-back 14/14 on the six version-3 documents, execution verifier 23/23 against 7537
  (including the replay inserting nothing and the row counts unchanged), workflow bundle `371c3ced…`,
  offline suite 81/81, package checker green on v0.1.0, v0.1.1 and v0.1.2.
- Not established: the selected engine consumes none of the stored dataset versions; 6 of 521 requested
  session starts and 1 of 25 factor inputs are covered; `is_complete_dataset` is `false` on every package;
  the source plan remains `PROPOSED_PENDING_SAMPLE_VERIFICATION` with the ICE and Trading Economics
  enquiries unsent; nothing is scheduled; the 521-session backfill has not been run.

## 2026-12-03 - Breakeven is a profit, not the entry, on every live lane

- Why: the 2R rung moved a stop to the entry the trade was placed with, and the account's own fee, the swap a
  position has already paid and the slippage of a stop fill turn that level into a small loss - a winner booked as a
  loser. The owner's instruction was one shared level that leaves at least +$0.25 after those costs, with a 20-point
  execution allowance, on lane 1, lane 2 and the blind lane alike.
- What changed in the loop: `scripts/run-live-trading-trader.js` gains `MIN_BREAKEVEN_NET = 0.25`,
  `BREAKEVEN_SLIPPAGE_POINTS = 20`, `priceStep`, `roundTripCommission`, `stopClearsMarket` and `breakevenFloor`, and
  `stopReview` takes the snapshot's `closedTrades` at its one call site. The floor is measured from the terminal's
  own `price_open`, priced with the snapshot's `contract_size` times the position's volume, charged the median
  `|commission| / volume` of that pair's closed trades, the swap only when negative, and the 20-point allowance;
  it rounds away from the entry on the symbol's grid and is rechecked after the rounding. A position whose breakeven
  rung is already spent but whose stop stands behind the floor is raised once (`topped_up: true`, no rung spent), the
  3R trail is floored by the same level, and one amendment per position per run is unchanged.
- What a reader sees: every `record.stops` row carries `fill`, `breakeven_stop`, `breakeven_net`,
  `net_at_held_stop` and `breakeven_costs`, and a missing side, fill, volume, `contract_size` or price grid produces
  a refusal in words instead of a guessed level.
- What changed on the dashboard: the Live Trade Logic tab's stop step now states the floor - a step past the entry
  that leaves 25 cents after the commission, the swap and a 20-point allowance, and a trail that never sits behind it
  - and `index.html` carries `script.js?v=20261203-breakeven-floor`.
- Boundaries: no order, size, target, ladder, session, call or feed changed, and the lane separation by magic is
  untouched; nothing was sent to a broker.
- Deployed and read back, as its own step: the committed file (sha256 `33966df9…58`, 247,622 bytes) was copied into
  the three checkouts the three lane tasks actually run in - `C:\live-trading\runtime` (lane 1,
  `LiveTradingTraderTick019`), `C:\ftmo2` (lane 2) and `C:\ftmo3` (the blind lane) - each with a byte-identity hash
  check, a backup under `C:\live-trading\state\` and `node --check` clean. Lanes 2 and 3 had been running the
  2026-11-22 file `74b0cd18…` and lane 1 `ee2410f2…`; all three now hash `33966df9…` with `MIN_BREAKEVEN_NET` five
  times. The first tick after the copy (files written 22:26:41Z; the 22:41:30Z tick, 22:41:31Z on lane 2) wrote
  `code.sha256 33966df9…` in each lane's status file, `nothing_to_place`, `armed: true`, 0 positions and 0 of ours,
  at checkout heads `411d141a` (lane 1) and `e3406286` (lanes 2 and 3). The checkout heads were left where
  they were, so `scripts/run-live-trading-trader.js` reads as one modified file in each - the same one-file deploy
  drift as 2026-11-05. Not proved yet: no live position stands at this level, so `stops.reviewed` is 0 and no stop
  move at the floor has been seen on the account.
- Guards: `tests/live_trading_trader.test.js` 84 of 84, `tests/live_trading_lane_isolation.test.js` 13 of 13,
  `tests/live_trade_logic_tab.browser.test.js` 5 of 5 (both numbers read out of the loop),
  `tests/live_trading_lane2.test.js` 9 pass with the same 10 clock-and-fixture failures it has at base commit
  `e0450dcd`, and the full local suite fails the same 49 of 1,315 that the base tree fails of its 1,313 - the two
  extra cases are the new ones here, and the failing names match one for one.
  Documented in `docs/live-trading/STRATEGY_LIVE.md` section 60 and
  `docs/live-trading/LIVE_L2L_BLIND_RULESET.md` section 6 with both worked examples recomputed.

## 2026-11-20 - The n8n controller runs a bounded date range and a restart cannot duplicate a morning

- Why: the accepted n8n integration covered four hand-picked mornings. The open milestone was a small date
  range through the same controller with persisted, independently re-checked results, proven invalid-input
  rejection and proven restart recovery.
- What changed in the workflow: the same parent (`89uk5JnPbWPL5lGD`) accepts `dates` (up to 40 mornings) as
  well as `date`. Selection emits one item per morning, both `executeWorkflow` branches run per item, a new
  Merge node waits for both children before pairing, and the combiner returns one paired record per date. A
  missing child answer is emitted as `usd-l1-n8n-technical-failure-v1` so it is rejected loudly, never
  guessed. The child contract is unchanged; the bundle is byte-identical (`e1e7ecb0…`, 90,011 bytes).
- What changed in the ledger: `lib/backtesting_n8n_run_ledger.js` keys a result by `validation_mode|date`,
  re-verifies every row before saving it (dataset join, local replay of the same model, four-market outcome
  arithmetic from the stored call and the panel, two child execution ids, the recorded gate and the
  `same_direction` comparison), and merges idempotently. `scripts/persist_usd_l1_n8n_runs.js`
  (`npm run persist:usd-l1-n8n`, `npm run status:usd-l1-n8n`) ingests captures and exposes the restart plan.
- Recorded runs, all read back from stored executions: 5505 (2024-01-02…04, 3 structural mornings, all
  abstained), 5512 (2024-01-02…09, 6 mornings, 1 allowed and 5 abstained, 3 rows already held), 5525
  (2024-01-10…11 receipted, both blocked `receipted_incomplete`), 5530 (2024-01-06 absent from the panel,
  blocked `not_in_dataset`) and 5534 (`2024-13-01` refused at "Run configuration" with `date is not a real
  calendar day`).
- Measured ledger state: 9 rows (7 structural, 2 receipted), 9 of 9 independently verified, 0 failed checks,
  4 runs, 3 duplicate results prevented by the restart. Re-ingesting the restart capture added 0 rows and left
  the ledger byte-identical; `--check` reports `ledger reproduces`, 0 added, 12 duplicates skipped.
- What changed on the dashboard: `backtesting.html#n8nmap` now renders "Batch runs, restart recovery and
  independent checks" from the ledger - persisted and verified counts, duplicate results prevented, the
  structural and receipted tables, the run history and direct links to executions 5505, 5512, 5525 and 5530.
  The shared heading, sidebar and existing model/case selection are unchanged.
- Boundaries: the temporary header-auth credential created for the capture window was deleted, the instance
  workflow was restored from the checked-in JSON and deactivated, and no schedule, order, stop, size, feed or
  runtime table was touched. The strategy/H1 lane is untouched: `ready` stays 0 of 725.
- Guards: `npm run test:usd-l1-n8n` 24 of 24 (including a 3D-free browser read of the ledger panel),
  `npm run test:usd-l1-controller`, `npm run test:usd-session`, the three `--check` builders and
  `npm run check:h1-a02` are run on the merged tree; the completion checklist is
  `docs/research/usd-session/v1/PLATFORM_COMPLETION_CHECKLIST.md`.

## 2026-11-20 - Six of the nine H1 evidence inputs are acquired from the agencies that publish them

- Why: the H1 ladder was blocked at 1 of 9 inputs (the amended `ice` tape), and every morning failed on
  eight absent files. Import validation alone proved nothing about eligible mornings, so the next step had
  to be real acquisition: the series the supplied `inputs.json` names, read from the publisher.
- What changed: `scripts/acquire_h1_evidence.js` and `lib/layer1_backtesting/h1_acquire.js` fetch, parse
  and stamp five inputs and hand them to the existing importer, which stays the only writer into `data/`.
  `vix` (Cboe `VIX_History.csv`), `front` (H.15 `RIFLGFCY02_N.B`), `real` (Treasury real yield curve 10 YR),
  `broad` (H.10 weekly `1) BROAD`, 153 weekly pages including 18 holiday releases read on the Tuesday) and
  `qqq` (Nasdaq official closes) now carry 725 records each; with `ice` that is 4,080 records, 6 of 9
  inputs, every one `received_at_utc: null`.
- The clock rule, stated once and recorded on every record: a historical reconstruction has no receipt, so
  the publication clock is the publisher's own stated release time on the stated release day, and the margin
  to the 05:00 London cutoff is published (7.75h minimum, 79.75h for the daily inputs, 175.75h for the
  weekly broad dollar). Observed ≤ published ≤ cutoff is enforced when the record is built.
- `H1-A02` (contract v0.1.2, `proposed_pending_owner`): the supplied `real` row cites the Federal Reserve
  H.15 for `DFII10`, but H.15 publishes nominal yields only — the fetched matrix is the evidence. The
  amendment names the U.S. Treasury as publisher of record and leaves the instrument, the transform and the
  96-hour window untouched. Two amendments now compose, oldest version first.
- Measured coverage after the import: `vix`, `front`, `real`, `qqq` 725 of 725 eligible; `broad` 564 of 725
  (its freshness rung is the only failure); `ice` 455 of 725; `spread`, `gold` and `calendar` still 0.
  **Ready mornings stay 0 of 725 and `earliest_eligible` stays `null`.** The morning of 2024-03-26 now names
  four blockers rather than nine.
- Still blocked, each with a named next action: `gold` (LBMA price host answers 403 to every request from
  this environment), `spread` (both operands readable, no citable Bundesbank release time, so no
  publication clock), `calendar` (archives readable, but a schedule published months ahead can never pass a
  24-hour freshness window). The H.10 cadence leaves Monday mornings 224 to 248 hours behind, past the
  192-hour window: both freshness rules are recorded as candidates for a decision, not patched here.
- Tests: `tests/h1_acquire.test.js` (12 offline cases: DST clock arithmetic, five parsers, the
  first-publication rule, the lookback refusal, the H.10 holiday fallbacks). `test:usd-session` is 102/102.
  Four existing assertions that encoded "no evidence exists" now assert the measured counts instead; no
  assertion was removed and none of the thresholds moved.
- Regenerated: screen payload `63a526c2…`, morning run `2f584719…`, the candidate artefact and the morning
  markdown. `report:layer1` is unchanged at `a458d02a…`. The acceptance package's digests are the ones it
  was signed against; this work records its own. The screen digest also moved when this note and the
  acquisition note were added to `docs/research/usd-session/v1/`, because the payload embeds the file list
  its identity scan searched — the open item the acceptance package already carries, demonstrated here.

## 2026-11-20 - The Layer 1 n8n backtester gets an acceptance package, and the screen payload is regenerated to match

- Why: the workflow, swap and reproduction evidence existed across a manifest, an evidence file and a
  screen, but no single artefact said what had been accepted and what had not. Separately,
  `npm run screen:backtesting:check` failed on this checkout because the payload embeds the file paths the
  package-identity search looked at, and a new live-copier data file had appeared in `data/`.
- What changed: `docs/research/usd-session/v1/ACCEPTANCE_LAYER1_N8N.md` records the verdict per acceptance
  class, the workflow ids and links, the two invoked identities and the two deliberately not invoked, the
  four recorded mornings (5471-5482, all `success`), the 2024-03-26 replay with its three model outcomes and
  nine H1 blockers, the audit and integrity counts (541 blocked, 0 with a direction, 0 with a trade, 0
  scored; the legacy 75 directions and 21 trade flags preserved as labelled audit evidence only), per-test
  readiness, and the reproduction checks with digests. `backtesting-screen-v1.json` was regenerated:
  `2d8ec033…` → `951788c5…`, a diff of 7 insertions and 1 deletion, all inside the search/hit lists and the
  digest; no model, morning, count, readiness or test field changed.
- What it says: accepted — deterministic workflow identity (15/15), the swap on four recorded mornings,
  reproduction (1,450/1,450 Cloud decisions, 2,175/2,175 decisions and 8,700/8,700 results locally), and the
  audit counts. Not accepted — an edge (pooled accuracy 51.93 / 49.74 / 49.93 per cent, every interval
  spanning 50), strict or receipted validity (0 of 725; clock and identity rungs pass on 0 mornings),
  late-print rejection (untested), H1 readiness (0 of 725 eligible, `earliest_eligible: null`), and live use
  (nothing scheduled, no order, stop, size, feed or runtime table touched).
- Fixed while validating: the two markdown-reproduction tests compared raw bytes, so a Windows checkout with
  `core.autocrlf=true` failed them even though the content matched. They now compare canonical text, the same
  rule the builders' `--check` already applies; `npm run test:usd-session` is 90/90 with no assertion
  removed.
- Delivery: committed on the scoped branch `backtesting/usd-l1-n8n-acceptance-20261120` and pushed with a pull
  request against `origin/main`; see the pull-request link on that branch. Not merged and not published — the
  live dashboard still serves the 2026-11-19 build. The stale local `main` (8 commits dated 2026-09-07) is
  untouched: back it up and compare with the remote before any merge or reset. Delivery through a separate
  branch is unaffected by that.

## 2026-11-19 - The USD Layer 1 backtest runs as two swappable n8n Cloud workflows, and the map proves it

- Why: the two existing n8n wrappers use the `Execute Command` node, which n8n Cloud does not offer, so
  neither could run on the Cloud instance. A claimed "workflow version" also could not be swapped
  without editing the morning, the gate and the scoring.
- What was built: a deterministic Cloud bundle of the controller library
  (`automation/n8n/usd-l1-cloud-runtime.js`, 90,011 bytes, `bundle_sha256` pinned in
  `automation/n8n/usd-l1-cloud-workflows.manifest.json`), one pinned child per model version
  (`usd-l1-challenger-v0`, `usd-l1-challenger-v1`), a paired controller that binds both children by
  workflow id and combines their answers, and a builder (`scripts/build_usd_l1_n8n_cloud_workflows.js`)
  that rewrites the same bytes from the manifest. The parent has no schedule, no provider node and no
  Supabase node, and its webhook is header-authenticated. `lib/backtesting_n8n_map.js` plus a new default
  `#n8nmap` tab on `backtesting.html` render the four recorded mornings as a filterable node map with a
  model swap that changes the selected child's rules and call without changing the morning.
- What it says: on 2026-11-19 the parent `89uk5JnPbWPL5lGD` ran four controlled mornings in success -
  5471 structural (both children `allowed`, BULLISH, conviction 2), 5474 receipted (both `blocked`),
  5477 missing date (both `blocked`), 5480 missing inputs (both `abstained`) - with children 5472/5473,
  5475/5476, 5478/5479 and 5481/5482, each carrying its own workflow id, identity, `model_version`,
  direction and conviction. The Cloud bundle reproduced the Node controller for both challengers over
  all 725 mornings (1,450 decisions, 0 mismatches), and local controller parity stays 2,175/2,175
  decisions and 8,700/8,700 results. The shared gate and the per-model decisions are visibly separate;
  H1 is drawn as `not_invoked` and is not substituted for either challenger.
- Guards: `tests/usd_l1_n8n_cloud_workflows.test.js` 5/5 (bundle is a deterministic build of the pinned
  sources with no host filesystem or `process` access; each child pins one model and cannot self-start;
  the parent binds both children by id, has no schedule/provider node and is not `active`; the recorded
  evidence is the real swap with distinct execution ids and validation parity; the map changes the model
  without changing the morning or gate), `tests/backtesting_n8n_map.test.js` 10/10,
  `tests/backtesting_n8n_map.browser.test.js` 1/1 (the map is visible, filterable and linked to the
  recorded executions at 1440 and 390 pixels), `backtester/tests/usd_l1_backtest_controller.test.js`
  17/17 and `tests/architecture_map_usd_l1_controller.test.js` 6/6. Not claimed: any edge (structural
  accuracies are gross replays of a frozen panel), receipted validity on history (0 of 725 mornings),
  late-print rejection (untested on history) and a full n8n batch (four controlled dates only). Nothing
  scheduled, no order, stop, size, feed or runtime table was touched. Detail in
  `docs/USD_L1_N8N_CLOUD_WORKFLOWS.md`.
- Published: PR #11 (`80a50536`), merged to `main` as `719bc1b2`, and read back from
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtesting.html#n8nmap` the same evening.
  The published page answered 200 at 75,024 bytes with four `n8nmap` references, its evidence file answered
  200 at 62,511 bytes with sha256 `17dd410c...` - identical to the checkout - and a headless read passed 18
  of 18 checks (map as the default view, 725/725, 0/725 and 2,175/2,175, both model versions, four recorded
  cases, execution links 5472 and 5473, the blocked receipted case, no page error, no failed response).
- Fixed after publication: a fresh Windows checkout returned the runtime translated by `core.autocrlf`
  (91,896 bytes), so `bundle_bytes` no longer described the checked-in file and the bundle guard failed.
  `automation/n8n/usd-l1-cloud-runtime.js` is now pinned with `-text` in `.gitattributes` and re-added with
  its published 90,011 bytes, and the guard compares the bundle's code canonically with the source-set hash
  masked and accepts a pinned source hash in either line-ending form. A pristine clone of `origin/main`
  returns 90,011 bytes with 96 CR and passes the Cloud guard 5/5, an LF copy of the same files passes 5/5, and
  the guard set is 22/22 with `validate_architecture_map.js` exit 0. PR #13, merged as `856dbcfe`; no workflow
  JSON, manifest value, evidence byte or page changed.
## 2026-11-15 - The verified-mornings answer leads the Backtesting tab

- Why: the owner asked one question of the tab - on how many of the 725 historical mornings can we prove the intended
  25-factor USD agent had every input it needed by 05:00 London and applied the final adjudicator's logic - and the
  answer existed only inside the run artefact's `validity_gate`, spread over a ladder, six placeholder lists and a
  validator that never ran in the browser.
- What was built: `lib/backtesting_native.js` gains `verification(run, engine)`, which reads `run-v1.json`'s
  `validity_gate` and returns the count (`0 / 725`), the four-rung ladder (present 618, fresh 617, clocked 0,
  identified 0), the outcome buckets for verified mornings, the six blockers with the dates each touches and the file
  that closes it, the four tests with a zero verified denominator beside the artefact's experimental numbers, and one
  blocked morning to open. No figure is recomputed: the rungs and the blocker dates are the gate's own rows, and the
  per-input counts inside the fixes are read from `validity_gate.days` rather than typed. `script.js` adds
  `renderBacktestingVerification()`, a strip above the three columns that leads with `0 / 725`, names the intended
  candidate's `CONFIG_BLOCKED` / `rule_defined: false` state, and labels every implemented-book number experimental.
- What it says: no morning can be proved, because the intended candidate's rule is undefined (725 of 725 are
  undefined-rule mornings) and no print carries a receipt that puts it before 05:00 London (718 mornings name an
  unclocked input; the ladder's clocked rung is 0 of 725). The blockers overlap and are not additive - 725 fail at
  least one data rung - and the strip prints that reconciliation instead of a sum. The nearest blocked morning,
  `2024-02-06`, is linked with its full trace; no verified morning exists to link, and the strip says so.
- Guards: `tests/backtesting_native.test.js` 18/18 (the gate's own zero, the rungs and blocker dates re-derived from
  `validity_gate.days`, every named path exists on disk, the blocked exemplar is a stored morning, the four tests'
  matched dates reconcile, and an absent gate reports unavailable rather than zero) and
  `tests/backtesting_native.browser.test.js` 8/8 (the strip's lead, outcomes, rungs, blockers, tests, exemplar link and
  no overflow at 390 pixels).
- Published: PR #8, merged to `main` as `35315dac` (feature commit `31dd5f97`), and live at
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/index.html#backtesting`. The Pages build for that
  merge completed at 18:56 UTC; read back through `tmp/probe-live-verify.js` at 1440 and 390 pixels, the strip leads
  with `0 / 725`, the rungs read 618 / 617 / 0 / 0, all six blockers and four test denominators print, and the
  exemplar link opens `#backtesting/four_markets/EURUSD/2024-02-06` as BULLISH, abstained at E6 with E1-E5 passed and
  all 25 factor rows. No page error is raised and nothing overflows 390 pixels.
- Layout: the strip is a card list, not a table, so the long fixes stack on a phone; `styles.css` gains the
  `.bt-verify` block and a 720-pixel rule, and the local probe reads no page error, no document overflow and a
  370-pixel strip at 390 pixels.
## 2026-11-15 - The USD Layer 1 backtester becomes the Backtesting tab

- Why: the 10 November release had to cut the panel onto a standalone page, `usd-layer1-backtester.html`, because
  the published `main` did not carry it. The owner asked for it inside the dashboard, reachable from the normal menu.
- What was built: `index.html#backtesting` (`data-tab="usd-layer1-backtester"`, so saved navigation still resolves),
  a deep-link grammar `#backtesting/<test>/<market>/<date>` kept in step with the reader's selection, and the panel
  itself - the engine's morning states and the frozen book, the four tests, the map, the printed path, the fail-safes,
  the 25-row factor ledger and the asset and infrastructure sections - rendered from the two committed artefacts and
  nothing else. `lib/backtesting_native.js` adds `staleInputs()`, the rows the engine refused with the reading that
  broke them, and `voteRegister()`, the recorded vote symbol per direction row with its state and a tally. No family
  `net_score` is printed: the artefacts store one vote symbol per row, so a net would be the tab's arithmetic.
- Phone: below 620 pixels the vote and fail-safe tables print as stacked cards, and the map canvas is held absolutely
  at `inset: 0` so its wide drawing buffer cannot stretch the panel; no section, panel, table or wrapper overflows.
- Guards: `tests/backtesting_native.test.js` 13/13 (every link target, the fail-safe statuses against the fired-rule
  log, the ledger against the stored strings, the refused inputs against the engine's own E3 sentence, the deep
  links), `tests/backtesting_native.browser.test.js` 7/7 (normal menu, the three columns, a scored and a blocked
  morning with all 25 factors, a deep link, 390 pixels with no sideways scroll, and the 12 October miss and
  9 October no call read from the rendered tab at both widths).
- Published: PR #6, merged to `main` as `a289a259` (feature commit `cd5ce545`), and live at
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/index.html#backtesting`. The branch was rebased
  onto `main` after the architecture-map work, so `index.html` and `script.js` carry both sides - the system map's
  loader and stylesheet beside the backtesting scripts and render block - and `system_factory`, `system_map` and
  `validate_architecture_map` read 16/16 with `backtesting_native` at 20/20 after the union.
- Read back from the live site at 1440 and 390 pixels, reached both by clicking the top menu's `Backtesting` link and
  by the deep links: `#backtesting/four_markets/EURUSD/2026-10-12` is a miss with EUR/USD `-0.3194%` and E5 `passed`,
  and `.../2026-10-09` is excluded from directional accuracy with E5 `abstained`, the refused rows `live.f5-dxy-delta`
  and `risk.usd-safe-haven-demand` named with the unclocked-print reason and a tally of 3 bullish, 2 bearish, 4 flat
  and 2 rows unable to vote. `lib/backtesting_native.js` and both artefacts return 200 at both widths, the map draws
  in WebGL, no page error is raised and nothing overflows 390 pixels.
- Guards: `tests/backtesting_native.test.js` 13/13 and `tests/backtesting_native.browser.test.js` 7/7. The full suite
  reads 914 tests, 902 pass, 8 fail, and none of the 8 is this work: six already fail on `origin/main` (nav drift in
  `index.html`, chart pan, chart zoom, the old release board's `Backtest Engine` selector, the research-library browser
  file), and the other two depend on the published feed files and the wall clock -
  `live_trading_publication_monitor` 1 of 10 and `refresh_progress.browser.test.js` 1 of 26 in the run, both 10/10 and
  25/26 or better when run alone, and a clean worktree of `origin/main` fails 2 of the same 26 at the same moment.

## 2026-11-10 - USD Layer 1 Backtester published as a page of its own

- Why: the panel was finished on `research/usd-session-20261013`, but the published dashboard is served from
  `main`, which does not carry it, so a reader of the live site could not open the work at all. The owner chose
  a standalone page cut from current `main` over a merge of the research branch.
- What was built: `usd-layer1-backtester.html` and `usd-l1-panel.js`. The panel is the dashboard's own code,
  moved unchanged: the renderers, the five small helpers they call, and a boot hook. The rules stay in
  `lib/usd_l1_votes.js`, the candle replay in `lib/usd_l1_replay.js` with the vendored Three.js build and its
  2D fallback, and the numbers in `data/usd-layer1-backtester/run-v1.json`, pinned at 2,653,887 bytes, sha256
  `53c1cf1e8ef939c53c4c40d0825abc13ff5c6c75c8eeec7660d4f935bd50e68a`. Because the docs quote that hash and the
  page reads the file as saved, `data/usd-layer1-backtester/** -text` was added so line endings are never
  rewritten in either direction.
- What the page shows: the North Star above the panel and a visible "Preliminary challenger v0" stamp; one
  saved run read only, 725 dates processed stated alone, a separate scored count per test, the four tests as
  tabs, every percentage a button that opens the dates behind it with its numerator and denominator, one
  disagreeing call shown end to end and re-run from its saved inputs, and test ① and ②'s DXY-confirmed column
  and tests ③ and ④ shown with their exact blockers instead of a number.
- Navigation: `index.html` gains a `USD L1 Backtester` entry in the top bar list and in the side rail, both
  pointing at the new page. Nothing else on the dashboard changed.
- Tests: fresh-browser check of the page as served from the site root. The panel states 725 dates; the stamp
  and the North Star are visible; EUR/USD's reported 49.86% opens 367 dates with the arithmetic
  "183 correct / 367 scored"; the challenger's 261 opens its own 261; a conviction cell opens its own dates;
  the worked 2024-01-18 call re-runs to "identical to the stored call"; the artefact's sha256 is unchanged
  before and after; no uncaught error and every asset the page references loads. No sideways scroll at 1440px
  or 414px, and the first table's header and body column widths match at both. Guards on the research branch
  stay green: `npm run test:usd-layer1` 27 of 27.
- Deployed as `d04ad2a7` on `main`, which is what the published site serves. Live page
  `usd-layer1-backtester.html` and live data `data/usd-layer1-backtester/run-v1.json` both answer 200, the
  served artefact is the pinned bytes (2,653,887 bytes, same sha256), `index.html` carries the page twice (top
  bar and side rail), and a fresh browser on the live page opens the reported EUR/USD 49.86% into its 367 dated
  rows with the arithmetic above and no uncaught error.

## 2026-11-03 - Research Library: upload and download with no research-account sign-in

- Why: the owner asked for the simplest workflow - open the published dashboard, sign nothing in, download
  an existing report, upload a Markdown file against a stage, refresh, download it back, and reach the parent
  document a later stage needs - because the research-account sign-in was unreliable and blocking research.
- What was built: one Supabase Edge Function, `supabase/functions/research-library/index.ts`, in the same
  project. It is the only code that touches the private bucket or the table, and the project's service key is
  injected into it by the runtime, so no privileged credential is in the page or the repository and no RLS
  policy was loosened. Four operations: list the stored rows, upload one Markdown file, mint a short-lived
  private link, and a metadata-only status. The function re-checks the fingerprint, assigns the version,
  enforces the chain/stage/parent shape, refuses non-text or over 1 MB, refuses bytes already stored, caps
  uploads at 40 per rolling hour and cannot update or delete a stored row.
- Access is a purpose-specific key (`RESEARCH_LIBRARY_KEY` secret, mirrored in `script.js` as
  `researchLibraryAccessKey`). It is deliberately not a Supabase credential and it grants only those four
  operations, but because the page is public it is not secret: the docs say so plainly and rotation is one
  secret plus one line.
- `lib/research_upload_client.js`: open-access mode for list, upload and signed link, chosen when a gateway
  address and key are configured; the signed-in path is untouched. `lib/research_upload_adapter.js`:
  `available()` replaces `signedIn()` at every upload, download and store-read gate, and the account block
  reads "Open access" instead of asking for a password. `script.js`: the page configures the gateway, every
  store gate asks `available()`, and a page served from this machine that has its own service token keeps the
  offline developer path exactly as it was. `index.html` cache-busters are `20261103-open-access-v1`.
- Tests: upload client 22/22 (the gateway contract: one call per operation, no bearer token, base64 payload,
  refusals in plain words), upload adapter 21/21 (a full no-session upload/list/download round trip against a
  faithful gateway fake, plus a guard that the page carries no service-role key), library browser 1/1 (the
  published account block offers Open access, and the suite now refuses the live gateway on every context so a
  test run can never read or write the real store). Full local suite 750/751, the one failure being the
  pre-existing `live_trading_levels_visibility` chart case.
- Deployed as `7ca34b45`; the function was deployed with `npm run research-library:deploy`. Live verification
  on the published page with no session at all, 18 of 18 PASS: a clean browser and a browser holding a stale
  local-service endpoint and token both downloaded the VIX report as `VIX_USD_Research_Report.md`, 84,056 bytes,
  sha256 `e4151937411e`, through the gateway with no loopback request; the red-team stage's **Download inputs**
  returned the same bytes; a 239-byte Markdown file uploaded to `usd-factor-live-f10-equity-versus-usd` stage 1
  read `UPLOADED` after a reload and downloaded back under its own name with the same sha256. Live refusals:
  no key 401, binary bytes 415, stage 2 with no parent 400, a path outside the object pattern 400, existing
  bytes 409. Store unchanged: two rows, two objects, one member, both objects matching their recorded hashes.
  No factor status, weight, threshold, prompt, chain association, registry hash or live call moved.
- Closed by the owner on 2026-11-03 and preserved as it stands, with these decisions not to be revisited
  without the owner: keep the gateway architecture; the browser gateway key is public by design and is not
  an authentication secret; keep the server-side validation, append-only storage, upload limits and private
  bucket; add no run-time key fetching, since it would not buy meaningful secrecy; leave the hidden sign-in
  code untouched for now; and do no further work in this lane unless a security or functionality issue is
  identified. Research execution is the priority from here.

## 2026-11-03 - Research Library: a stored document never asks the local machine for its bytes

- What was wrong: the download repaired on 2026-11-02 still fell back to the local service at
  `127.0.0.1:8791` for a record whose bytes are in the private store when the click did not resolve to a
  stored row. A browser that had used the local service earlier keeps its endpoint and token, so the
  published page believed a service existed and asked it. The owner's device showed the committed VIX
  report failing with "... could not be downloaded: Failed to fetch"; reproduced here against the
  published page, where the click asked `http://127.0.0.1:8791/health` and
  `http://127.0.0.1:8791/documents/usd-baseline-audit-01-vix-usd-report/versions/1`, both
  `net::ERR_CONNECTION_REFUSED`.
- The rule now: a page that is not served from this machine never asks the loopback service for a stored
  record. A signed-in reader gets one fresh store read when the rows were missing, and the stored record
  holding the same sha256 is downloaded through the store; a reader who is not signed in is asked to sign
  in; a store that cannot be read says so. The loopback path stays for a page served from `localhost`,
  `127.0.0.1` or a file, so the local workflow is unchanged.
- A download whose page-side read-back fails now still hands the browser the signed link, which carries
  the file itself; a view keeps the strict read-and-check path.
- Files: `script.js`, `lib/research_upload_adapter.js`, `index.html` (cache-busters
  `20261102-research-download-v2` and `20261102-research-download-v8`),
  `tests/research_upload_adapter.test.js` (18 tests) and `tests/research_library.browser.test.js`, which
  now proves a published page makes no loopback request for a stored record.
- Deployed as `40533e0e`. Live verification on the published page, every step PASS: with a stale endpoint
  and token in place the click shows the sign-in message and makes no loopback request; signed in with a
  throwaway member the VIX report downloads as `VIX_USD_Research_Report.md`, 84,056 bytes, sha256
  `e4151937411e`, again after a refresh in the same browser, and again through the red-team stage's
  **Download inputs**; a store read that is refused returns an honest message and still no loopback. The
  store is unchanged: two rows (`d7b8eb40-...` VIX 84,056 `e4151937`, `1b64468d-...` f5 DXY 47,576
  `9048e897`), one member, no row or object added or altered, and the throwaway account removed.
- The local suite passes except one pre-existing failure, in
  `tests/live_trading_levels_visibility.browser.test.js` ("NQ draws 1 marked lines below its bars"), which
  fails identically at `44e4c070` with none of this work applied.

## 2026-11-02 - Research Library: Download streams the stored file instead of a page-held blob

- What was wrong: a saved download was built in page memory (`Blob` + `URL.createObjectURL` + an anchor) and the
  object URL was revoked seconds later, so a phone or a slow link could lose the file after the click; and any
  `library_object` record that the page had not merged from the store - the committed VIX report, an input-package
  entry named by registry id - fell through to the loopback service at `127.0.0.1:8791`, which a reader on the
  published page does not have.
- The private link now carries `download=<the name the reader uploaded>`, which the store answers with
  `Content-Disposition: attachment`. The page reads the bytes once, re-checks the recorded sha256, then hands the
  link to the browser, which streams the original file itself: nothing is held in page memory and no timer can cut
  the download short.
- A registry record and a stored record are resolved to each other by exact sha256, so a document registered before
  the store existed downloads from the store rather than failing at the local service; when its bytes are genuinely
  not in the store the page says so instead of reporting a request to a machine it never contacted.
- Files: `lib/research_upload_client.js`, `lib/research_upload_adapter.js`, `script.js`, `index.html` (cache-busters
  `20261102-research-download-v7` and `20261102-research-download-v1`) and the two upload test files (33 tests).
  Nothing in storage, the registry, the v3.2.0 prompts or the 25 chains changed: `research-library:check` reports
  catalogue, registry, repo hashes, chains and chain prompts ok.
- Closed 2026-11-02 after the owner accepted the structural fix: the chain card stays the only place a document is
  downloaded from, nothing is added to the registry record, and the implementation is kept as it is. The live
  read-back on the published page is recorded in `docs/research-library/UPLOAD_BACKEND.md`; the owner's own device
  check is the only open item and would start new work only if it fails.

## 2026-10-25 (integration lane) - Every factor asks its own questions: `research-prompt-v3.1.0` on `main`

- `d6cff707` from `workstream/c-research-programme` was ported onto the deployed builder rather than merged or
  cherry-picked whole. Its base is 1,526 commits behind `origin/main`; taking its `lib/research_library.js`,
  `script.js` or prompt files would have reverted the hosted upload path, the `Uploaded` label,
  `original_filename`, the `GBP`-last asset order, the cited-brief prompts, the five evidence kinds and the five
  allowed conclusions.
- What was taken is the content: each of the 25 factor entries owns its four questions in a `FACTOR_PROBES`
  block, a group label keeps only its one or two shared questions, stages 2 and 3 re-ask the factor's own
  questions, a chain whose role is a gate is asked what it changes about the call, and abstention is judged on
  directional accuracy, coverage and skipped sessions against a benchmark of always calling. The builder now
  refuses a chain whose factor has no authored questions, so a chain cannot silently borrow a sibling's.
- The catalogue carries `prompt_template.version` = `research-prompt-v3.1.0` and
  `prompt_source.template_version` on every stage, with the same `prompt_sha256`/`prompt_bytes` discipline as
  before, plus a derived `assets[].catalogue`: USD `dispatchable` (25 entries, 25 chains, 78 prompts, 25
  briefs), the other seven `profile_only` with `remaining` and `open_decisions`. Every generated prompt names the
  version; the page cache-buster is `20261025-research-prompt-v310`.
- Seven chains no longer carry another factor's question and `live.f4-real-yield-delta` no longer asks its own
  question back at itself; 78 of 78 prompts carry the version and every stage carries its chain's questions.
  `docs/research-library/PROMPT_TEMPLATE_INTEGRATION.md` records the defect table, the port decision, the review
  check, the per-stage VIX hashes and the automation handoff.
- The registry moved once, for documentation: `docs/research-library/README.md` was corrected (it still said the
  VIX brief was reproduced in full and gave an old asset order), so `research-library-readme` is version 12,
  21,972 bytes, sha256 `85982bb4d63dbafce7545d01fed0647f636ee14ea51dac850ed5f45e5ee6d8f0`, with version 11 kept
  immutable. No report, review or adjudication was edited, re-registered or re-versioned; the VIX report stays
  version 1, 84,056 bytes, sha256 `e4151937…`; no factor status, weight, threshold or live call moved; the final
  chain stays `usd-final-asset-analysis`, `locked` at `0/25`; the seven non-USD assets stay `profile_only`.
- Guards: `chains --check`, `topics --check`, `catalog --check` and `verify` clean; library unit 35/35 with three
  new guards (per-factor questions through all three stages, the gate and abstention treatment, the catalogue
  states); library unit plus export 41/41; library plus pipeline plus handoff 66/66; `test:unit` 609 with 0
  failures. The library browser test fails waiting for a download event, and fails identically on untouched
  `origin/main` `9c618d22` in a fresh worktree, so it is pre-existing and environmental rather than caused here.
- Nothing was published to a model, dispatched or uploaded, and no allowance was spent.
- Deployed as `65ec66aa` and read back from the public site: the live catalogue is 319,477 bytes, sha256
  `aa249c41…`, byte-identical to the committed file, and the three live VIX prompts hash to
  `596a6530…`, `78d66cda…` and `c2e7312a…`, the catalogue's values. The dispatcher's preview reports the same
  `prompt_sha256` for the prompt it would send, so the manual copy and the automated dispatch read one file.

## 2026-10-25 (integration lane) - Astra route integrated, the supervisor reads chains, probes specified

### Integrated from `workstream/b-dashboard-interface`

- `lib/research_pipeline.js` (the unattended supervisor), `scripts/research-pipeline.js`, its 15 guards and
  `docs/research/pipeline/EXECUTION_ROUTE.md` are on `main` as `eff87b6b` and `a122544e`, cherry-picked rather
  than merged so the branch's unrelated 923-file divergence stays out.
- The supervisor was written against a catalogue whose topics carried the three stages. `main` keeps the stages
  on the factor chain, so against `data/research-library/catalog.json` the first version read zero stages and
  nothing was runnable. `3ad0700a` resolves a topic to its chains, requires `--chain` when a topic groups more
  than one chain, and derives the job key and document id from the chain. Read-only check against the committed
  catalogue: 75 stages, 25 runnable, 1 delivered (the VIX research report), no dispatch, no allowance spent.

### Specified, not changed

- `docs/research/programme/PROBE_SPEC_20261025.md`: the seven chains whose probes do not fit the factor, the
  exact probes to add and the group probes to keep, the abstention rule (coverage, the withheld-call score and a
  coverage-matched comparison on comparable sessions, reported together), and the guards the prompt lane adds.
  DeepSeek's prompt lane owns the generator; this lane reviews and accepts. No prompt changed.
- `docs/research/programme/LANES_20261025.md`: owner, branch, commit, integration state and next action per
  workstream, including that the internal research and automation lanes are additional sessions rather than the
  owner's, and that the automation lane's "no supported route" conclusion is superseded.

### Verified

- The automation lane's carrier evidence is corroborated here from the artifacts on this PC: 6,179-byte return,
  sha256 `0621219e…`, byte-identical stored object, registry row `gpt-6-astra` / `library_object`, one dispatch in
  `usage.json`, one `turn.completed` with 269,333 input and 1,632 output tokens, `auth_mode: chatgpt`.
- `node --test tests/research_pipeline.test.js` 15/15. Full `npm test` 686 with 683 passing: the library browser
  failure is the fresh-worktree one (no private objects), and the two `refresh_progress` browser tests pass 26/26
  alone on both `f54b34f7` and this commit, so they are load-sensitive rather than new.


## 2026-10-25 (interactive coordinator, research programme, round two) - briefs de-duplicated, positive conclusion allowed, asset order aligned

### Changed

- `scripts/build_research_library.js`: the VIX stage-1 prompt no longer pastes the dispatched brief and the
  stage-2 prompt no longer pastes the step-2 brief. Both are cited by path and sha256, and a sentence states that
  their four-step and card language belongs to a workflow the three-stage chain does not use. Two requirements
  only the brief carried - primary sources with disagreement handling, cross-asset carriers with calendar
  conditioning - are kept as explicit bullets. Stage 1 falls from 25,290 to 16,156 characters, stage 2 from
  19,048 to 13,473.
- A fifth permitted conclusion, **a potentially useful input or interaction**, marked unvalidated, in the
  generator and in `docs/research/programme/SHARED_CONTRACT.md` section 4: a supported directional finding stays
  inside the contract.
- The asset strip order is the owner's expansion order, `USD, EUR, GOLD, SILVER, NQ, BTC, WTI, GBP`; GBP moved to
  the end and nothing else about any asset changed.
- The 78 prompts and `data/research-library/catalog.json` regenerated together with `catalog --write`;
  cache-buster `20261025-research-programme-v3` in `script.js` and `index.html`. The strip order lives in `ASSET_ORDER` and in the catalogue's `asset_order` field, both changed, with a test that fails if either drifts.
- `docs/research/programme/PROMPT_AUDIT_20261025.md` records the five defects the round found and what replaced
  them; `CURRENT_TASK.md`, `ACTIVE_MILESTONE.md` and `SESSION_NOTES.md` carry the handoff.

### Guards

- `tests/research_library.test.js`: the 51 deciding prompts must name all five conclusions including the
  unvalidated positive one, and no prompt may contain any of nine superseded phrases (step 1 of four, a research
  card is step 3, the same four steps apply, the per-card hypothesis limit, "none may be proposed", the brief
  markers, the legacy upload instruction).
- `tests/research_library.browser.test.js`: the copied stage-1 prompt must cite the brief by path, must not paste
  its opening sentence, must carry both blocks, and must be between 12,000 and 20,000 characters.

### Unchanged, and checked

- The VIX report is still `usd-baseline-audit-01-vix-usd-report` v1, 84,056 bytes, sha256 `e4151937â€¦`, with
  stage 2's parent link and (empty) stage 3 unchanged; the final chain is still locked at 0/25.
- Both source briefs are byte-identical: a sent brief is a record, and the fix was to stop copying it, not to
  rewrite it.
- No factor status, weight, threshold, sign, live call, workflow or data file moved.


## 2026-10-25 (interactive coordinator, research programme) - shared contract, two owned lanes, cleaned prompt set

### Added

- `docs/research/programme/README.md`, `SHARED_CONTRACT.md`, `INTERFACES.md` and `PROMPT_AUDIT_20261025.md`: the
  owner's session and instrument rules, the five evidence kinds and the four permitted conclusions, the states a
  document passes through, the preserve-then-supplement rule, the asset gate, asset expansion, change control, the
  lane map and the hand-off objects between the lanes.
- Two authored blocks in `scripts/build_research_library.js` - the five evidence kinds, emitted into all six stage
  types, and the permitted conclusions, emitted into research, adjudication and final analysis - plus one extra
  attack in each red-team stage.
- A guard in `tests/research_library.test.js`: every one of the 78 prompts must carry the five kinds and each of the
  51 deciding prompts must name all four permitted conclusions.

### Changed

- The 78 generated prompts and `data/research-library/catalog.json` were regenerated together with
  `node scripts/build_research_library.js catalog --write`, so each prompt and its recorded hash still agree.
- The catalogue cache-buster moved to `20261025-research-programme-v1` and `index.html` loads `script.js` with the
  same version, so a returning reader does not keep a cached catalogue whose prompt hashes no longer match the
  served prompts.

### Unchanged, and checked

- The stored VIX report, its version, hash and parent links; the factor statuses (22 research ready, 3 blocked,
  review pending and backtest not tested everywhere); the chain states (VIX research delivered, red team awaiting a
  file, adjudication not started) and the final chain still locked at 0/25. Checks: `chains --check` clean,
  `verify` clean, library unit 30/30, `test:research-library` 37/37 including the browser scenario.

## 2026-10-24 (interactive coordinator, hosted final chain) - the asset-level final chain stores in the private store

### Changed

- `script.js` hands the asset-level final chain to the private store like any factor chain: the `isFinalChain && !client` guard is gone from the stage upload, `researchLibraryStageUploadForm` no longer holds the final chain back for the local service, and the reader is told to sign in rather than pointed at a loopback address. The local service remains an optional route only when no member is signed in.
- The final chain's return is uploaded with its whole factor input package: `inputPackage` carries every input document's id, version, sha256, role and role stage, plus the time the package was read, so a reviewer can check a final stage against the evidence it actually judged.
- `lib/research_upload_client.js` stores that package in the `notes` column behind `research-input-package:v1` because the hosted table has no column for it, and `rowsToDocuments` restores it per version, so a later version that recorded no package does not inherit an earlier one. `listAll()` reads the whole store in one request (limit 1000).
- `lib/research_upload_adapter.js` gains `refreshAll()`, which merges every stored chain in one read and returns `-1` when the store could not be read, so the page never claims a library it has not seen.
- `script.js` reads the whole store once per signed-in session (`researchLibraryLoadHostedLibrary`, wired into the render), so the factor chains and the final-chain gate see what is stored without each chain being opened first.
- Cache-busters: `research_upload_client.js` and `research_upload_adapter.js` at `20261024-research-upload-v4`, `script.js` at `20261024-research-upload-hosted-v9`.

### Verified

- Guards: upload client 12/12, adapter 12/12 (including the package round trip, a later version with no package, one whole-store read, and a source guard that the final chain is no longer held back for the local service), `test:research-library` 36/36 including the browser test, `research-library:check` unchanged with the final chain `locked` at `0/25`.
- Full `npm test` 612/614 with the two live-trading browser failures (the read-only section's order-like control and the closed-window refusal case) reproduced with this work stashed, so they are not from this change. The library registry gained one version: `research-library-readme` moved to version 2 because the README text changed, and `research-library:check` is clean again after `registry --write`.
- Not verified: no hosted final-chain run has happened, because the gate is closed at `0/25` factor chains and no factor status is to be moved to open it; the page check needs a live account (`CHECK_EMAIL`/`CHECK_PASSWORD` or `--provision`) and the published page.

## 2026-10-24 (interactive coordinator, storage and phone handoff) - where documents live, remembered sign-in, and a repeatable page check

### Added

- `scripts/research_library_page_check.js` (`npm run research-library:page-check`, `:mobile`) drives the published page at desktop width or as an iPhone 13 and asserts each reader-visible step: sign-in, one file input and no model field, the pill going Uploaded, the session and record surviving a reload, stage 2 naming and returning its parent byte-for-byte, View, Download, no loopback request, no page error. It can provision its own disposable member (`--provision`) and always removes the rows, objects and account it created.
- `scripts/research_library_export.js` (`npm run research-library:export`) writes every hosted document and a `manifest.json` with the recorded metadata and a per-file sha256 re-check into `.local/research-library-export/`, which Git ignores. It refuses a row whose topic, stage, version or hash could write outside the export folder.
- `tests/research_library_export.test.js` pins the export path rules, the refusal cases and when a copy counts as verified (6 tests).
- `docs/research-library/PAGE_CHECK_RUNBOOK.md` answers where the bytes are, what signs in, what still needs a PC, how to keep local copies, whether a GitHub backup is worth adding, the VIX id-versus-hash question and how to re-run the check, including a five-step real-phone check.

### Changed

- `docs/research-library/UPLOAD_BACKEND.md` records the export route, the GitHub-metadata boundary, that the email provider is the only sign-in, and the committed page check instead of the ad-hoc `tmp` script.
- `docs/research-library/README.md` no longer describes the hosted store as a future step: it states the private bucket and table as the live path for factor chains, and keeps the loopback service as the final chain's route.
- `package.json` gains `research-library:export`, `research-library:page-check` and `research-library:page-check:mobile`, and `test:research-library` now includes the export test.

### Verified

- Phone-sized emulation with the local service stopped: sign-in, one file input, no model field, upload, Uploaded, reload, same record, parent retrieval byte-for-byte, View, Download, no loopback host, no page error; desktop width reported the same. Both runs removed their own row, object and disposable member.
- The store holds one member (the owner), one document (`d7b8eb40-…`, `VIX_USD_Research_Report.md`, 84,056 bytes, sha256 `e4151937…`) and one object; the exported copy re-hashes to the same value.
- Guards: export 6/6, library 29/29, upload client 9/9, adapter 9/9, library browser 1/1. No factor status, weight, threshold, sign, live call, workflow, feed or committed hash moved.



## 2026-10-24 (interactive coordinator, live upload repair) - one file is the whole upload, the stage reads Uploaded, and the published page keeps it

### Fixed

- The published Research Library upload no longer asks for a model or session label before it will take a file. The field is removed from the form and from the record; the page writes the file name, SHA-256, bytes, upload time, asset, factor, chain, stage, document type, version and parent linkage itself.
- A session that had silently expired no longer reads as a broken upload: `lib/research_upload_client.js` swaps the stored refresh token for a fresh access token before a request and asks for the password again only when that token is refused, then explains the state in the account block.
- A 409 from the bucket is treated as the bytes already being stored, so a retry finishes the registration instead of failing on a file that is already there.
- The account block no longer offers an email-link sign-in to an owner address with no inbox; it signs in with the email and password and remembers only the address, in that browser.
- Signing in with a local library service absent no longer points the reader at a loopback address: the panel says the local service is optional and that the private store takes the file.

### Changed

- A stored stage reads **Uploaded** instead of "Delivered", and shows the upload time beside the file name, hash and version.
- Factor-stage cards expose `data-rl-view`: View opens the stored bytes in a new tab from a short-lived private link after a fingerprint re-check, and Download saves the same bytes under the uploaded file name.
- Cache-busters: `research_library.js?v=20261024-research-library-v5`, `research_upload_client.js` and `research_upload_adapter.js?v=20261024-research-upload-v3`, `script.js?v=20261024-research-upload-hosted-v8`.
- `docs/research-library/UPLOAD_BACKEND.md` records the one-file upload, the Uploaded terminology, the refresh behaviour and a new section on checking the published page.

### Added

- `docs/research-library/test-uploads/TEST-RESEARCH-LIBRARY-UPLOAD-20261024.md`: the registered scripted fixture the page check uploads, so the checked file is a catalogued document rather than a stray local file. It is not research evidence and it approves nothing.

### Guards

- Library unit 29/29, upload client 9/9, adapter 9/9, library browser 1/1 (now asserting three View controls, adjudication disabled and research enabled), full `npm test` 600/602 with the two live-trading browser failures unchanged on a pristine `origin/main` checkout.
- Deployed on `main` as `32489f9b` on top of the live-feed snapshot `470eb344`. Scripted read of the published page: sign-in, one file chosen into `usd-factor-live-f8-fed-bias` stage 1, pill flipped to Uploaded in about 1.3 seconds, the same record after a reload, View opened the bytes, Download saved 286 identical bytes, no model field, no loopback address. The check's rows, objects and disposable account were removed afterwards, and no factor status, weight, threshold, sign, live call, workflow or feed moved.

## 2026-10-19 (interactive coordinator, factor-chain cycle) - the Research Library becomes twenty-five factor chains with a gated three-stage final chain, and hosted uploads are repaired

### Added

- `data/research-library/catalog.json`: twenty-five `factor_chains`, each with a `chain_id`, `factor_id`, `topic_id`, `slug` and three stages (research, red team, adjudication). The six topics remain grouping labels; they own no stage and no document.
- `final_chain` `usd-final-asset-analysis` with `final_analysis`, `final_red_team` and `final_adjudication`, gated by the registry. On the committed registry it reads `0/25` factor chains complete, `0/3` final stages and `state=locked`, so no final stage is rendered until every factor chain is complete against current parent versions.
- Seventy-eight generated prompts: seventy-five under `docs/research/factors/usd/<factor-slug>/` and three under `docs/research/final/usd/final-asset-analysis/`. `chains --check` (with `topics --check` as an alias) and `verify` fail on drift.
- Hosted-upload coverage for final stages: a row is owned by its chain id rather than its display topic, the final stage name survives the hosted table's numeric `stage` and `kind` columns, and `model` plus `note` round-trip with the document.

### Changed

- The Research Library panel is now a single 25-row factor table. Each row opens in place on click or Enter/Space to its three stage controls (Copy prompt, prompt download, inputs download, result download and one Markdown upload), and the stage markup carries the chain, stage, exact input document/version/hash and registered result document/version/hash. A row is green and exposes `data-rl-ready-for-synthesis="true"` only when all three stages are delivered against current parents; the gated final chain and whole-engine evidence stay below the table. The legacy topic chips, chain cards, progress cards, filter row, factor detail, task section and upload form are removed from the view, while their records remain in `catalog.tasks`. Cache-busters are `20261019-research-library-factor-table-v6`.
- The registry and store record `chain_id`/`factor_id`, refuse a stage that breaks parent linkage, and flag a stage stale when its parent version or any final input-package entry changes. Each final stage records the exact `input_documents` it judged.
- The shared navigation carries Research Library under Evidence and the existing Live Trade Logic tab under System: 13 pages, 19 rail entries and 3 outbound entries, with `--check` reporting zero changes. The Live Trade Logic entry is navigation copy for an existing read-only tab and changes no trading code or call.
- Browser fixtures now use the current labels, provenance wording and clock, and the hosted adapter tests assert chain ownership and final-stage round-trip.

### Verified

- Full local suite `npm test`: 596 of 596 pass, 0 fail. `node --check script.js` is clean; the Live Trade Logic browser guard is 5 of 5; `node scripts/build_research_library.js verify` reports catalog, registry, repo hashes, chains and chain prompts ok; nav `--check` reports 13 pages, 19 rail entries, 3 outbound, 0 changes.
- VIX evidence is unchanged: `usd-baseline-audit-01-vix-usd-report` is still version 1 at 84,056 bytes with sha256 `e4151937411eb1e9235c21e4942327b2d24486e405887d70a90a8f5367eb381d`; the stored object re-hashes to the same value; the VIX chain reads research delivered, red team awaiting the file and adjudication not started, while its sibling reads `0/3`.
- The branch merges current `origin/main` (`48ee6a5f`) without conflicts. `data/live-trading.json`, `data/layer1.json` and `data/layer2.json` are byte-identical to `origin/main`; no live script, workflow, export, feed or database file appears in the diff.

### Not claimed

- No factor status, weight, threshold, sign, live call or workflow changed. Nothing was uploaded, reviewed, accepted, scored, merged or deployed, and no trading edge is claimed. The VIX red-team file is still the next manual step, at `usd-factor-live-f1-vix-level` stage 2.

## 2026-10-15 (interactive coordinator, pilot-dispatch cycle) - the dispatched VIX pilot is pinned by version and hash beside the archive, the missing-quote policy stays proposed and the pilot stays bundle-only

### Added

- `docs/research/handoff/usd/v1/pilot/PILOT_DISPATCH_RECORD.md`: the exact package handed to the manual Astra pilot, so the returned card is registered against the bytes that produced it - pilot 1 of package `1.0.0` for factor `live.f1-vix-level` (task `USD-BASELINE-AUDIT-01`), pack version `2.0.0`, context version `usd-session-context-20261014.1`, card schema `usd-session-research-card-v3`, generated 2026-10-15 on `research/usd-session-20261013` at `d07af11166ea1d39e5f4184e85a993e03bcb7137`. The archive `pilot/usd-vix-pilot-v1.zip` is pinned at 46,619 bytes and sha256 `1a4dfbeaa0a98987b074c376aade6a7d64c32a77292ecd788bd3d558b2e8451f`, with its four flat members individually: `f1-vix-level.md` 14,724 / `808dc01ada48798e01561ef31fd19899dffc0eac9fee826bf9dacd067e499842`, `RESEARCH_OUTPUT_TEMPLATE.md` 8,582 / `cbea6e9efd5b9b3baacc34c675b6d6b183e5a0ac41ab24c530e45d1b8aa0bc0a`, `research_card.schema.json` 17,060 / `43b549d0279817b88c76863c7f5ba186d74e902cc6310e36711508cd17094746` and `VIX_PILOT_START_HERE.md` 5,611 / `408962f8fe86553404c5f57675765c9911fc7e6a709fea54ab8809acfe793942`. The brief's registered identity is recorded too (`usd-brief-f1-vix-level` version 2 at `808dc01ada48798e…` / 14,724 bytes, version 1 kept immutable at `25f6207967d3c088…` / 12,974 bytes) with the registration rule that follows: the return uploads against `USD-BASELINE-AUDIT-01` for `live.f1-vix-level`, registers against package `1.0.0` and these hashes, a card written against other bytes registers against the version it actually read, and a later package is versioned rather than substituted.

### Notes

- The record is hand-written precisely so the dispatch stays frozen: it is not generated, not a member of the archive and not a library document, so no dispatched byte moved - `node scripts/build_research_handoff.js check` still reads `36 files under docs/research/handoff/usd/v1: all current` and the archive still hashes to `1a4dfbea…` on disk and over both live routes. `HANDOFF_MANIFEST.json` already carries the same values in its `pilot` block and in the `pilot/usd-vix-pilot-v1.zip` row of `files`, so a later edit makes the manifest disagree with the record instead of silently re-pointing the pilot. The bundle the pilot was cut from is recorded with it: `usd-research-handoff-v1.zip` 596,029 / `22a0bb45…`, `HANDOFF_MANIFEST.json` 11,721 / `b4bc3412…`, `USD_SYSTEM_CONTEXT.md` 30,426 / `37b510e6…`, `START_HERE.md` 9,535 / `2136378f…`.
- Two owner decisions are recorded with the dispatch: the proposed missing-quote policy stays **explicitly proposed** until the methodology reviewer assesses it, and is frozen together with the flat band and the study's own tie policy before any candidate is scored, the VIX card being one input to that assessment rather than the decision; and the pilot package stays a **bundle-only download**, with no per-factor action, no new library document and no interface work.
- Not claimed: nothing was deployed, no workflow, feed, dashboard, dispatcher, database or interface was touched, no factor's status moved (22 ready, 3 blocked, before and after), the pilot has not been run and no result exists for it, and an upload is evidence rather than an approval. Guards unchanged: handoff 14 of 14, library 19 of 19, usd-session 33 of 33.


## 2026-10-15

### Added

- Delivered twenty-five self-contained USD research briefs, one per catalogue factor, under `docs/research/handoff/usd/v1/`: 25 briefs in `packs/` (10 baseline audits of the deployed factors, 15 newly authored session-research briefs), `BRIEF_INDEX.json`, `tracker_tasks.json` with 25 rows, `START_HERE.md` with the numbered list of all twenty-five briefs and a link to each pack, and `usd-research-handoff-v1.zip`, a stored archive the builder writes itself and which verifies byte for byte. `scripts/build_research_handoff.js` refuses to write unless the authored briefs cover the catalogue's non-live factors exactly, and every brief states one session - 05:00 `Europe/London` to 05:00 `Europe/London` on the next local date - so none can carry the withdrawn 17:00 New York window.
- Registered the same twenty-five pack files as repo-backed `brief` documents in the Research Library, so each factor page carries a Brief block with Copy prompt and Download and the panel states a coverage line of 25 of 25; the copied prompt and the downloaded file are the same bytes the registry hashed.
- Packaged the first pilot: `docs/research/handoff/usd/v1/pilot/usd-vix-pilot-v1.zip` holds the VIX brief `f1-vix-level.md`, `RESEARCH_OUTPUT_TEMPLATE.md` and `research_card.schema.json` (`usd-session-research-card-v3`) flat in one archive, with `pilot/VIX_PILOT_START_HERE.md` explaining the package. The brief's section 7 lists the card's field names and only points at the schema, which is what carries the required blocks, their required keys, the closed enums and the minimum lengths, so the pilot is not runnable from the field list alone. `HANDOFF_MANIFEST.json` gained a `pilot` block and `counts.pilot_packages`, `START_HERE.md` links the archive, and the bundle archive carries both new files. The pilot has not been run.
- Added `.gitattributes` with `docs/research/handoff/** -text`: the bundle's `HANDOFF_MANIFEST.json` hashes the brief files and the library registry hashes the same bytes, so a checkout must not renormalise that one folder. Scoped to the folder this commit introduces; nothing that already ships is affected.

### Changed

- Tasks `USD-SESSION-A3`, `A4` and `A5` now cover all twenty-five factor ids instead of the fifteen session cards, and their prompts and the three assignment packages tell both reviewers and the synthesis to work the overlaps across the whole set - inside the deployed half (F2/F3, F3/F4, F4/F6, F1/F9/F10, F7/F8) and between the halves - and to say how many independent comparisons the design actually buys. `node scripts/build_research_library.js verify` reports zero factors covered by no task.
- Guards: `npm run test:research-handoff` 12 of 12, including a completeness check that walks every catalogue factor id to a real pack on disk and an archive check that parses the zip's central directory and rebuilds it byte for byte; `tests/research_library.test.js` 18 of 18, including a 25 of 25 registry coverage check; `tests/research_library.browser.test.js` 1 of 1, opening all twenty-five factor pages and failing if any one lacks a brief, a Copy prompt or a Download, then copying one brief and downloading it and checking both.
- Corrected the shared context every brief carries, at the generator (`scripts/build_research_handoff.js`), in `docs/research/handoff/usd/v1/USD_SYSTEM_CONTEXT.md` and in the library's published implementation excerpt (`scripts/build_research_library.js`, reaching `data/research-library/catalog.json`): (1) the deployed engine's `NO_CLEAR_BIAS` is reachable arithmetic (F2 + F3 + F4 + F6 + F8 = 50 against F1 + F5 + F7 + F9 + F10 = 50) and is no longer described as unreachable; (2) the workflow identity separates the executing version v155 (published 2026-10-12T19:52:13.451Z by the supervised live apply of the null-versus-unavailable guard; version id `0fb553c2-b1f1-4afa-bfdc-1166b60a6a79`, `versionCounter` 155, `nodes_sha256` `b2583215…`) from the audited baseline `exports/usd_layer1_agent.json`, measured against v154 on 2026-10-11, whose `Calculate USD Conviction` jsCode `580f0aa3…` is the same bytes v155 executes, and F1's missing-input note now carries both dates (repository repair 2026-10-11, live apply 2026-10-12); (3) the missing-quote policy is one proposed policy instead of a specified drop plus an "undecided" note - a session whose start or endpoint print is missing is a data exclusion that leaves the scored sample and is counted as coverage, never filled, forward-carried or interpolated - and data exclusions are kept apart from model abstentions, which stay in the sample and are scored as no-calls. The flat band and the study's own tie policy remain unfrozen, and all three freeze together before any candidate is scored. `docs/research/handoff/usd/v1/` regenerates to 36 files (up from 34) and `data/research-library/documents.json` registers an immutable version 2 beside v1 for each of the 25 briefs.
- Guards on the corrected bytes: `npm run test:research-handoff` 14 of 14, with two new cases - one walking the pilot archive's members and comparing each with the bundle's own file byte for byte, one asserting on all twenty-five briefs that the tie reads `reachable arithmetic` and never "unreachable", that the missing-quote text is the one proposed exclusion policy and no longer "still undecided", that `data exclusion` and `model abstention` are both named, and that the executing version and the audited baseline are both stated. `tests/research_library.test.js` 19 of 19: the branch's registry entry for `docs/research-library/README.md` was behind the version this line had already registered when the previous publish rewrote that file, and aligning it is what the two earlier failures were, not a new guard being loosened. `npm run test:usd-session` 33 of 33 and the browser panel test (1 of 1) pass.
- No research status moved: 25 factors still read 22 ready and 3 blocked, nothing was uploaded, reviewed, accepted, scored or deployed, and the v155 record is quoted from the 2026-10-12 apply rather than re-measured here.

### Verified

- Published the correction to `main` as commit `6eab14a4`: `git hash-object` on the working copies equals `git rev-parse origin/main:<path>` for `packs/f1-vix-level.md` (`3a5a90c7`), `pilot/usd-vix-pilot-v1.zip` (`4052699a`), `pilot/VIX_PILOT_START_HERE.md` (`ee4340b0`), `START_HERE.md` (`a996d4f6`), `HANDOFF_MANIFEST.json` (`714270fc`) and `data/research-library/documents.json` (`22603472`), so the published bytes are the corrected bytes.
- Read back live over HTTPS on both delivery routes, every file answers HTTP 200 with the delivered bytes: the corrected VIX brief 14,724 bytes / sha256 `808dc01ada48798e…`, the pilot archive 46,619 bytes / `1a4dfbeaa0a98987…`, the bundle archive 596,029 bytes / `22a0bb454ec2592c…`, `START_HERE.md` 9,535 bytes / `2136378f61071a18…`, `USD_SYSTEM_CONTEXT.md` 30,426 bytes and `data/research-library/documents.json` 49,476 bytes / `fa23a266ff059799…`.
- The Research Library's brief actions were verified on the live dashboard itself, headless: the correct URL `https://kevincreedycars-debug.github.io/trading-agent-dashboard/` answers HTTP 200 (28,856 bytes) - the 404 recorded in the previous entry does not reproduce today and no Pages setting was touched - the live registry serves 25 briefs, the panel reads `25 of 25`, all twenty-five factor pages offer Copy prompt and Download for their own registered brief, and on the VIX factor the copied text is 14,724 characters and the downloaded file's sha256 equals both the live registry's hash and the live file, so the two actions deliver one artefact.
- `node scripts/build_research_handoff.js check` reads `36 files under docs/research/handoff/usd/v1: all current, one brief per factor for 25 factors, and the briefs agree with data/research-library/catalog.json`, and `node scripts/build_research_library.js verify` reads catalogue ok, registry ok, repo hashes ok with 41 repo-backed documents (16 artefacts plus 25 briefs).
- Published the delivery to `main` as commit `f7fc4690`, rebased onto the live-feed snapshot `c3589304`: `git hash-object` on the working copies equals `git rev-parse origin/main:<path>` for `START_HERE.md` (`29417229`), `BRIEF_INDEX.json` (`5f38a3c8`), `usd-research-handoff-v1.zip` (`d900d8b1`), `HANDOFF_MANIFEST.json` (`31de2a44`) and `packs/f1-vix-level.md` (`970beee4`), so the published bytes are the delivered bytes.
- A fresh checkout of `main` reports `checked 34 files under docs/research/handoff/usd/v1: all current, one brief per factor for 25 factors, and the briefs agree with data/research-library/catalog.json`, lands that folder as `w/lf` under the new `.gitattributes` rule instead of renormalising it, and passes `tests/research_handoff.test.js` 12 of 12. In the same checkout `tests/research_library.browser.test.js` is 1 of 1 and `tests/research_library.test.js` is 16 of 18, the two failures being the pre-existing `data/usd-24h-experiment-registry.json` and `data/usd-24h-selection.json` registry hash mismatches that fail identically on untouched `main` (15 of 17), which is why the guard line above reads 18 of 18 on the research branch.
- The download links were fetched over HTTPS during this cycle and returned HTTP 200 with the byte lengths of the published blobs: `START_HERE.md` 8,928, `BRIEF_INDEX.json` 18,138, `usd-research-handoff-v1.zip` 502,477, under `https://raw.githubusercontent.com/kevincreedycars-debug/trading-agent-dashboard/main/docs/research/handoff/usd/v1/`, with every pack at `.../v1/packs/<pack>.md`.
- Reported for the owner, not caused by this delivery: `https://kevincreedycars-debug.github.io/trading-agent-dashboard/` answered HTTP 404 for every path tried on 2026-10-15, `/index.html` and the pre-existing `gold-factor-wip.html` included, so the Pages route is not serving while the raw-content and file-page routes are. Superseded on the same day: the host was re-read during the correction cycle and answers HTTP 200 with `index.html` at 28,856 bytes, without any Pages setting being changed.


## 2026-10-09

### Added

- Published `usd-layer1-logic.html`, the reading copy of `docs/analysis-engine/USD_LAYER1_LOGIC.md` - all 11 sections from its 713 source lines, tables and code blocks included, rendered by `backtester/scripts/build_usd_layer1_logic_page.js` through `backtester/lib/markdown_document.js` - with the plain-text download `docs/analysis-engine/USD_LAYER1_LOGIC.md.txt` (48,307 bytes) and the guard that travels with them, `tests/usd_layer1_logic_page.browser.test.js` (6/6), alongside the renderer's unit tests `backtester/tests/markdown_document.test.js` (6/6). The dossier settles the 85-versus-87 question from the code; a published page is a description of the call, not evidence about it.
- Added an eighth bar entry, `USD Logic Dossier`, and a third outbound rail entry of the same label to both variants in `backtester/partials/shared_nav.html`, so the dossier is one click from every published page; the rail keeps its seventeen `data-tab` entries, because these three outbound entries leave the dashboard set for pages of their own.
- Registered the dossier as the thirteenth page in `backtester/scripts/build_shared_nav.js` and wrote the block into it with `--write`: the new page placed, the other twelve refreshed, and `--check` reading `13 pages, 17 rail entries, 3 outbound, 0 change(s)`.

### Changed

- Taught `backtester/scripts/build_usd_layer1_logic_page.js` to keep the shared navigation block through a rebuild: it reads any `SHARED-NAV:START` .. `SHARED-NAV:END` region from the page it is about to replace, holds it byte for byte and splices it back in on the line after the body tag, so regenerating the dossier cannot take the page back off the navigation; a tree whose page carries no block is written exactly as before, and `--check` still compares whole bytes.
- Gave `backtester/templates/usd-layer1-logic.html` what a page carrying the block has to say for itself in print: the bar and the rail are named with both of their classes and taken off the sheet, and the content margin the rail asked for is given back, so the printed dossier still starts at the left edge.
- Extended `backtester/tests/site_nav_consistency.browser.test.js` with the eighth bar label and its href, the third outbound label pair, the updated `--check` report pin, and a third hop made from inside `gold.html`'s gold-direction frame onto the dossier's own heading; the guard is 5/5.
- Added one footer link on `usd-layer1-call-flow.html`, `usd-layer1-logic.html · the full logic dossier`; its guard already checks that every footer link resolves to a file which ships with the page, and `tests/usd_layer1_call_flow.browser.test.js` is 6/6.
- Added `docs/USD_LOGIC_DOSSIER_PUBLICATION_20261009.md` as the handoff note for this release.
- Published the release and read it back live: `66e0b0b` fast-forwarded `origin/main` from `c441ba4`, so GitHub Pages serves the tree; `usd-layer1-logic.html` returns HTTP 200 with 86,940 bytes and sha256 `a983730e...` byte-identical to the committed blob on both delivery paths, the live `index.html` (28,217 bytes, `8c1655f6...`) carries the new bar and rail entry beside its unchanged seventeen `data-tab` views, `usd-layer1-call-flow.html` (34,345 bytes, `2721fdec...`) and the plain-text download (48,307 bytes, `f2b2fd24...`) return their own bytes, and a headless reader on the live dashboard makes the bar hop, the rail hop and the call map's footer hop onto the dossier's own heading with 11 chapters, 15 tables and no script error.


## 2026-10-08

### Added

- Added `usd-layer1-call-flow.html`, the printable one-page map of how the USD Layer 1 call is made - eight workflow steps, the ten weighted factors with their fifty per-horizon weights, the deterministic score behind the worked 2024-01-09 call, and four honesty limits - together with the five-test guard that travels with it (`tests/usd_layer1_call_flow.browser.test.js`).
- Added `docs/USD_CALL_FLOW_PUBLICATION_20261008.md` as the handoff note for this release.

### Changed

- Added a seventh bar entry, `USD Call Map`, and a second outbound rail entry of the same label to both variants in `backtester/partials/shared_nav.html`, so the USD sheet is one click from the bar and from the rail on all twelve published pages; the rail keeps its seventeen `data-tab` entries, because the rail drives dashboard views and these two entries leave the dashboard set.
- Registered the sheet as the twelfth page in `backtester/scripts/build_shared_nav.js` and wrote the block into it with `--write`: the new page placed, the other eleven refreshed, `--check` reading `12 pages, 17 rail entries, 2 outbound, 0 change(s)`.
- Left the USD sheet's own print block to take the bar and the rail off the sheet and to return `main` to the sheet's left edge, so what a reader prints is still the map alone on one A4 landscape page; its guard holds that alongside the sheet's one-page fit, which is unchanged.
- Extended `backtester/tests/site_nav_consistency.browser.test.js` with the seventh bar label, its href and `target`, the two outbound label pairs, the updated `--check` report pin, a USD hop from inside `gold.html`'s gold-direction frame, and whole-label filters in the two places that read `Call Map` - which `USD Call Map` now contains as a substring; the guard is 5/5.
- Extended `tests/usd_layer1_call_flow.browser.test.js` with two tests - the hop from the bar and from the rail into the sheet, and the block on screen with the fixed rail beside the map and the bar and rail `display:none` in print - so the sheet has the same navigation guard the call map has; the guard is 5/5.
- Published the release and read it back live: `usd-layer1-call-flow.html` returns HTTP 200 with 29,932 bytes and sha256 `7478e426...`, byte-identical to the committed blob, and the live `index.html` (27,380 bytes, `b5e70387...`) carries both new entries; a headless reader on the live dashboard makes the bar hop and the rail hop into the sheet.
- Re-ran the neighbouring guards on the same tree with no npm runner - the call map 5/5, live-trading dashboard 2/2, levels visibility 2/2, readback 2/2, rule panel 2/2, refresh progress 26/26, backtesting development release 1/1, gold view tidy 7/7, architecture-map validation 7/7, dashboard writer selection 8/8 - all green; `tests/live_trading_chart_pan.browser.test.js` and `tests/live_trading_chart_zoom.browser.test.js` fail identically on this change and on production `0539f1d` (`expected: 120, actual: 576`), so they are pre-existing and untouched here.

- Given the white printable version the call map has carried since 2026-10-04: `usd-layer1-call-flow.html` now has a `Paper sheet · print preview` switcher (`#sheetToggle`, `aria-pressed`, hidden until its own script runs) that writes `data-theme="paper"` on `<html>` and swaps the dark palette for the same ink-on-paper palette the printed sheet uses, remembers the choice under the page's own `usd-call-map-sheet` key, forces the paper view for the length of a print job with `beforeprint` / `afterprint`, and is `display:none` on the sheet - so a reader who never touches the switcher still prints ink on white rather than the dark palette's pale blue step numbers, mint and amber pills and grey notes on white paper.
- Held the printed sheet to the paper palette itself: the print block now asks for `color-scheme:light` and re-points `--text`, `--muted`, `--dim`, `--amber`, `--blue`, `--teal`, `--good` and `--bad` at the call map's own paper inks, so the two sheets read alike, and only its two card washes and its two pill borders still needed overriding.
- Extended `tests/usd_layer1_call_flow.browser.test.js` with the white-printable-version guard: the switcher and its two states, every colour the reader reads words in above 4.5:1 on the paper palette with the heading above 7:1, no card outgrowing its box at 1440px or 390px, and the printed sheet read from the dark view landing on `rgb(15, 23, 32)` ink over `rgb(255, 255, 255)` paper with the switcher gone and every printed line above 4.5:1 against whatever it sits on - so the sheet's guard is 6/6.

- Published the white printable version and read it back live: `e2df9f6` on `origin/main` fast-forwarded over `0c9ccd9`, `usd-layer1-call-flow.html` returns HTTP 200 with 34,068 bytes and sha256 `97c9233f...` byte-identical to the committed blob on both delivery paths, the live `index.html` and the call map return their own unchanged bytes, both navigation hops still land on the sheet, and the live switcher turns the live page white (`rgb(255, 255, 255)` under `rgb(15, 23, 32)` ink) and back to the dark sheet with no script error.

## 2026-10-04

### Added

- Added the rail's first outbound entry, `Layer 1 Calls`, to both rail variants in `backtester/partials/shared_nav.html` - an anchor with no `data-tab`, directly under `Architecture` in the `System` group, keeping a tab's shape with a blue marker bar and a `&#8599;` arrow - and wrote it into all ten published pages (`index.html` +12, the other nine +10), so the printable call map is one click from the rail as well as from the bar.
- Added `docs/LAYER1_CALL_FLOW_RAIL_ENTRY_20261004.md` as the handoff note for this change.
- Framed the published `what-moves-gold.html` as the gold page's first tab: `gold.html` gained `#tab-whatmoves` / `#panel-whatmoves` (labelled `What moves gold`, `aria-selected="true"`) and the lazy frame `#frame-whatmoves`, the strip's order became the six views, and a reader arriving with no hash or a stale one now lands on that tab rather than on Start here (`#start` still opens Start here); +1,887 bytes.
- Added `docs/GOLD_WHATMOVES_TAB_20261004.md` as the handoff note for this change.
- Added the call map to the shared navigation's own pages: `layer1-call-flow.html` now carries the block itself - the bar, the rail and their CSS - so a reader navigates from it like any other page, and its own print block takes the bar, the rail and the sheet switcher off the printed sheet, leaving the map alone on one page; the block's render is unchanged, so no other page's bytes moved and `--check` reads `11 pages, 17 rail entries, 1 outbound, 0 change(s)`.
- Added a screen paper theme to `layer1-call-flow.html`: a `Paper sheet · print preview` button (`#sheetToggle`, `aria-pressed`, hidden until its own script runs) writes `data-theme="paper"` on `<html>` and swaps the dark palette for the ink-on-paper palette the print block already used, so the white sheet a printer lays down can be read on screen and printed from the view being read; `beforeprint` forces the paper attribute for the length of a print job and `afterprint` puts the reader's own choice back.
- Added `docs/CALL_MAP_NAV_AND_SHEET_20261004.md` as the handoff note for this change.

### Changed

- Taught `backtester/scripts/build_shared_nav.js` the word *outbound*: an `OUTBOUND` regex over the rail parts, `outboundOf` / `withoutOutbound` helpers, an assertion that both rail variants carry the same outbound lines and an assertion that they carry one at all; the summary now reads `10 pages, 17 rail entries, 1 outbound, 0 change(s)`.
- Extended `backtester/tests/site_nav_consistency.browser.test.js` with `RAIL_OUTBOUND_HREFS` / `RAIL_OUTBOUND_LABELS`, the updated `--check` report line, outbound assertions in the static and live-DOM blocks, the entry's file-existence check and a click-through from `index.html` and from inside `gold.html`'s gold-direction frame; the guard is 5/5.
- Re-pointed the fourth test of `tests/layer1_call_flow.browser.test.js` from the hand-written rail the page never published to the shared rail's outbound link - label, `target="_top"`, no `data-tab`, and a click that lands on the map; the guard is 4/4.
- Recorded in `docs/LAYER1_CALL_FLOW_PUBLICATION_20261003.md` that its note about the rail entry being written against a hand-written rail is now superseded by this change.
- Re-cut this change on `ae9a1f0` after another lane published the tenth page, `what-moves-gold.html`, mid-branch: the bar and rail hunks merged as they were, the only conflict was the navigation guard's `--check` report line, `--write` refreshed `what-moves-gold.html`, and the three navigation comments that still said nine pages were brought up to ten.

- Re-pointed the two guards that pin `gold.html`'s strip at its six views and at the view a reader now lands on: `backtester/tests/gold_view_tidy.browser.test.js` (six views and labels, the five framed pages in document order, `what-moves-gold.html`'s three declared lines, the landing view beside `#start`'s own check, and a load check for the frame a reader now lands on; +1,334 bytes, 7/7) and `backtester/tests/site_nav_consistency.browser.test.js` (the strip's six ids, the five framed pages, and the bar's no-hash gold entry waiting on `#tab-whatmoves` rather than on Start here; +141 bytes, 5/5).
- Moved the gold page's default view onto its first tab, What moves gold, and made the strip's fallback for a hash it does not name read `order[0]` rather than the literal `start`; `#start`, `#direction` and the two census aliases keep meaning exactly what they meant, and the page's own head comment states the new landing view so nothing is implicit.
- Re-ran the neighbouring guards on the same tree with no npm runner - live trading dashboard, backtesting development release, architecture-map validation, dashboard writer selection and refresh progress - all green.

- Registered the printable call map as the eleventh page in `backtester/scripts/build_shared_nav.js` (under `<body>`, like the other standalone pages) and brought its comments and the `--check`/`--write` summary up to eleven; the partial's own header comment now records that the map carries the block and that a page meant to print must take the block off its sheet itself.
- Extended `tests/layer1_call_flow.browser.test.js` with a fifth test - the bar, the rail and the switcher on screen, the 232px the fixed rail holds, the paper palette's six colours held to a measured contrast floor (heading above 7:1, the other five above 4.5:1), no card starved in the paper view at 1440px or 390px, and in print the bar, the rail and the switcher gone, `main` at the sheet's own left edge and paper ink from either view - and re-pointed the wide-screen chain assertions at the map's own column, because the rail now takes a fixed 232px off it; the guard is 5/5.
- Re-pointed `backtester/tests/site_nav_consistency.browser.test.js` at eleven served pages - the report pin, the test name and the two comments that still called the map a page carrying no navigation of its own; the guard is 5/5 and now loads the map in its per-page fingerprint and layout pass at six widths.
- Changed the call map's chain from a window-wide breakpoint to a container query on the map's own column (`main{container-type:inline-size}`, 1216px), so the seven cards stack where the rail has taken their room rather than breaking a word, while the print block keeps the run on one line.
- Recorded in `docs/CALL_MAP_LAYER2_20261004.md` that its note about the page carrying no bar and no rail of its own is superseded by this change.
- Re-cut this change on `6f4e91b` after another lane published two live-trading snapshots (`data/live-trading.json` only) mid-branch: no file here overlapped them and the rebase was clean.

## 2026-10-03

### Added

- Added `backtester/partials/shared_nav.html`, the one canonical source for the dashboard's top bar and side rail, with the rail in two named variants and the nav's CSS subset inside `<style id="shared-nav-css">`, so no page needs a new stylesheet link.
- Added `backtester/scripts/build_shared_nav.js` (`--write`, `--check`, `--print`) to render that partial into all nine published pages between the `SHARED-NAV` markers, in each page's own line endings.
- Added `backtester/tests/site_nav_consistency.browser.test.js`, a five-test guard over byte equality with the partial, the bar and rail fingerprint, every link's landing place (including from inside `gold.html`'s frames and from a stale hash), the draft page's one-request budget, and the block's layout cost at six widths.
- Added `docs/SITE_NAV_CONSISTENCY_20261003.md` as the handoff note for this change.
- Added `layer1-call-flow.html`, the printable one-page map of how the eight Layer 1 calls are made, with the four-test guard that holds it (`tests/layer1_call_flow.browser.test.js`) and the incident note its footer cites as a source (`docs/LAYER1_OPENAI_CREDITS_INCIDENT_20261001.md`).
- Added `docs/LAYER1_CALL_FLOW_PUBLICATION_20261003.md` as the handoff note for this release.
- Added `lib/l2l_ladder.js` and `lib/l2l_levels_store.js`, loaded by `index.html` ahead of `script.js`, so the Live Trading section draws the 1h and 4h views, the L2L ladder and the levels marking the user asked for.
- Added `docs/LIVE_TRADING_PORT_20261003.md` as the handoff note for that publish.
- Added `backtester/tests/gold_view_tidy.browser.test.js`, a seven-test guard for the tidied gold page: the five views and their order, the four pages still framed with their own honesty lines, every printed rate carrying its sample count and plain words, the direction-and-two-ranges block on each view written into the page, the landing view's dates and disclaimers, the hash and keyboard behaviour including the old census hashes, and the layout at six widths.
- Added `docs/GOLD_VIEW_TIDY_20261003.md` as the handoff note for the gold view tidy.

### Changed

- Gave `index.html`, `gold.html`, `dashboard-northstar.html`, `standing-dashboard.html`, `backtest-flow.html`, `gold-direction-scorecard.html`, `gold-backtest-outcomes.html`, `gold-backtesting.html` and `gold-factor-wip.html` the same bar - four entries, one `Gold` entry into `gold.html` - and the same seventeen-entry, four-group rail with the `ADM` / `Control Room` head and the `Published dashboard` foot.
- Replaced the hand-written bar and rail on `index.html` and the one-line related-pages headers on the three gold research pages with that block, keeping each page's own content and tabs.
- Added `tabFromHash` / `setupHashTabs` to `script.js` so a rail entry that names a dashboard view (`index.html#<view>`) opens that view on load and on `hashchange`, with an unknown hash falling back to the dashboard's default view.
- Recorded that the three gold hop guards pass only because the checkout on `orchestration/control-plane-20260920` mirrors a six-entry bar (`Gold Backtest`, `Gold Direction`, `Gold Factor (draft)`) that production no longer serves: `origin/main` already carries the published four-entry bar, and re-pointing those three assertions at the published route belongs in the checkout that holds them, per `codex-045` section 4.

- Added a fifth bar entry, `Layer 1 Calls`, to both bar variants in `backtester/partials/shared_nav.html` and wrote it into the nine published pages, so every page reaches the printable Layer 1 call map; the rail is unchanged at seventeen entries, because the rail drives dashboard views by `data-tab` and the map is a page a reader prints.
- Extended `backtester/tests/site_nav_consistency.browser.test.js` to pin the fifth bar label, its href, its `target="_top"` and its landing place, and re-pointed the fourth test of `tests/layer1_call_flow.browser.test.js` at the shared bar rather than at the hand-written entry it was written against.
- Recorded in `docs/LAYER1_CALL_FLOW_PUBLICATION_20261003.md` that the checkout on `workers/analysis-engine-20261003` carries a rail entry of its own against the hand-written rail `a94fb55` replaced, and that a rail entry for a printable page is a change to the navigation contract rather than a port of that work.
- Published the port candidate the `live-trading` worker filed as `20261003-live-trading-live-port-candidate-r1` - eight files, +2,892/-324, cut from `a94fb550` by the already-ruled hunk recipe with no merge commit, and re-cut on this tip by the same recipe once another lane had published `3350a89` - so the Live Trading section carries the M5, 1h and 4h views, the L2L ladder and the levels marking, with `data/l2l-levels.json` and `liveTradingUrl` left exactly as `main` carried them.
- Widened `tests/live_trading_dashboard.browser.test.js` from "the read-only section must carry no form control" to "every control must be one the section binds with its own live data attribute": the ruled marking panel's six fields are allowed, a form, dropdown or free-text area is not, the token field must stay a password field, the panel must say the token is only ever sent to `api.github.com`, and no control may read like an order path. The guard is 1 of 2 on the candidate before the widening and 2 of 2 after it.
- Bumped the `script.js` cache-buster token in `index.html` to `20261003-live-trading-port`, so a returning reader is not served the pre-port `script.js` from cache under the old token; the two new library tags keep the lane's own tokens.
- Tidied `gold.html` into five views - Start here, Direction, Movement - L2L and half L2L, Factor tables (draft) and Archive census - so the direction read, the full-L2L share and the half-L2L share are printed together wherever a rate appears, each with its own sample count and plain-words line, and the two archive censuses moved from the front of the strip to the last view, where they are labelled as being about the archive.
- Wrote the caller's own record, the per-side split and the scorecard's per-year up-day baseline into the gold page's Direction view, and the movement base rates into its Movement view, every figure quoted from what the site or the accepted read already publishes, with the 2026-09-28 figures marked as that measurement and the two honest omissions stated rather than filled in.
- Kept every old address working: the four framed pages are unchanged and still framed, and a link that named one of the two censuses (`gold.html#backtesting`, `gold.html#outcomes`) opens the Archive census view and scrolls to the page it names.
- Re-pointed the navigation guard's gold assertions at the tidied page (+28 / -8) - five views rather than four, the same four frames, the rail's gold entry naming a view that exists, the bar's gold entry landing on the page's first view, and the frame hop opening the Direction view before it reads the frame - and left the shared navigation block untouched (`9 pages, 17 rail entries, 0 change(s)`).
- Published the gold view tidy on the user's word: the branch `gold/view-tidy-20261003` fast-forwarded onto `main` over the live-trading port that preceded it, with the live `gold.html` re-read afterwards and every old gold address still landing.

## 2026-07-21

### Added

- Added the read-only `Architecture` dashboard tab driven by checked-in `data/architecture-map.json`.
- Added `data/architecture-map.schema.json`, `scripts/validate_architecture_map.js`, and `tests/validate_architecture_map.test.js` for schema validation, deterministic validation, and rule-level rejection coverage.

### Changed

- Added Architecture smoke coverage for lazy loading, failure isolation, selection, filtering, and responsive overflow.
- Deployed the Architecture Mirror to GitHub Pages and validated the live manifest, script, and stylesheet assets.
- Preserved the six explicitly uncertain architecture relationships as unverified rather than inferring unsupported production or research dependencies.
- Reworked the Architecture renderer so Overview now uses the exact 8-stage top-to-bottom order, focused views use deterministic vertical waterfalls, parallel nodes stay in contained responsive grids, the detail panel sits below the canvas, and geometry checks cover all 13 views.
- Removed the active horizontal graph path by using no absolute placement, no SVG bus routing, and no horizontal scrolling in the deployed Architecture renderer.
- Verified the live GitHub Pages waterfall deployment across all 13 views at `1440x900`, `1920x1080`, `1024x768`, and `390x844`.

## 2026-07-20

### Added

- Added a CLIXML-based local credential continuity system under `%USERPROFILE%\.trading-agent-dashboard\` with local templates for setting, validating, loading, running with, backing up, and restoring encrypted credentials.
- Added repository-safe bootstrap and validation wrappers for the local credential system in `scripts/bootstrap-local-secrets.ps1` and `scripts/check-required-secrets.ps1`.
- Added `config/credential-manifest.json` and `config/credential-manifest.schema.json` to define the supported credential inventory, scopes, and availability policy.
- Added `docs/CREDENTIAL_CONTINUITY.md` to document the supported local continuity workflow for future Codex sessions.
- Added `backtester/tests/credential_redaction.test.js` for importer URL-redaction behavior.
- Added `backtester/tests/secret_scanner.test.js` and repository-local `.githooks/pre-commit` secret-scanner enforcement.
- Added UK-time hover/focus tooltips to every available Layer 1 `24H` expiry section while preserving the visible ET expiry value on the Overview cards.

### Changed

- Updated `scripts/create-local-secret-home.ps1` so local bootstrap preserves an existing credential home by default and only force-syncs templates when explicitly requested.
- Validated local credential continuity with successful read-only probes for `n8n`, Supabase, FRED, OANDA, and Alpha Vantage, while recording RapidAPI endpoint verification as inconclusive due to timeout.
- Corrected project-memory runtime references so the latest successful workflow evidence now reflects the 2026-07-20 `data/workflow-status.json` artifact.
- Kept the expiry source contract unchanged by continuing to use `forecast_window_end` with `expires_at` as fallback only, then converting that same timestamp to `Europe/London` in the tooltip with automatic GMT/BST handling.
- Extended `playwright-dashboard-smoke.js` to verify the Layer 1 expiry tooltip contract, hover/focus accessibility, ET display preservation, and no-overflow behavior.
- Updated startup and active-state project memory so routine summaries ignore unrelated `.claude/launch.json` local state and the active task now points to the upcoming Architecture Mirror phase.

## 2026-07-07

### Added

- Added `backtester/lib/phase2_shadow_backtest.js` for conservative research-only shadow reweighting, shadow decision gating, and original-vs-shadow comparison helpers.
- Added `backtester/scripts/build_phase2_shadow_backtest.js` to build the checked-in `data/phase-2-shadow-backtest.json` artifact from the existing checker artifacts plus checked-in Factor Edge evidence.
- Added `backtester/tests/phase2_shadow_backtest.test.js` covering increase/reduce decisions, low-sample no-change handling, conservative no-call gating, and summary reconciliation.
- Added a new top-level `Shadow Logic Backtest` dashboard tab that reads only from `data/phase-2-shadow-backtest.json`.

### Changed

- Built and checked in the first `data/phase-2-shadow-backtest.json` artifact for `USD`, `EUR`, `Gold`, `NQ`, and `BTC` at `24H`.
- Kept the Phase 2 shadow path fully downstream-only by reusing stored checker factor signals and stored evaluation inputs instead of touching live Layer 1 logic, live Layer 2 logic, replay source-of-truth files, checker outputs, or existing Factor Edge evidence calculations.
- Extended `playwright-dashboard-smoke.js` so the browser smoke now verifies the `Shadow Logic Backtest` tab and confirms the new research tables keep horizontal overflow contained locally.

## 2026-07-06

### Added

- Added `backtester/lib/factor_edge_lab.js` for research-only factor reliability, alignment, and weight-mismatch helpers driven from checked-in checker artifacts.
- Added `backtester/scripts/build_factor_edge_lab.js` to build the checked-in `data/factor-edge-lab.json` artifact for Layer 1 and Layer 2 factor evidence review.
- Added `backtester/tests/factor_edge_lab.test.js` covering ex-flat directional scoring, alignment splits, and Layer 2 USD-side inversion semantics.
- Added a new top-level `Factor Edge Lab` dashboard tab that reads only from `data/factor-edge-lab.json`.

### Changed

- Built and committed the first Factor Edge Lab artifact in `data/factor-edge-lab.json` with Layer 1 coverage for `USD`, `EUR`, `Gold`, `NQ`, and `BTC`, plus Layer 2 coverage for `EUR/USD`, `XAU/USD`, `NQ/USD`, and `BTC/USD`.
- Kept factor-level ADR/L2L opportunity metrics explicitly unavailable in the artifact and dashboard because no full per-prediction factor-joinable export is staged locally.
- Extended `playwright-dashboard-smoke.js` so the browser smoke now verifies the `Factor Edge Lab` tab and its research-only ADR/L2L unavailable contract.

## 2026-07-05

### Added

- Added `backtester/lib/adr_reach_research.js` for shared daily-ADR + `1H` sequence research helpers.
- Added `backtester/tests/adr_reach_research.test.js` with synthetic `1H` sequence cases covering bullish/bearish order dependence and missing-candle handling.
- Added `backtester/importers/oanda/download_oanda_candles.js` for reproducible OANDA daily + `1H` candle downloads.
- Added `backtester/importers/binance/download_binance_candles.js` for reproducible Binance daily + `1H` candle downloads.

### Changed

- Replaced the old daily OHLC range-availability path with `L2L 1H Sequence Research`.
- Rebuilt `data/adr-reach-research.json` so required move is `50% ADR20` from daily candles while win/miss evaluation is sequence-aware using `1H` candles.
- Added supportable downstream research coverage for `Gold` and `XAU/USD` using OANDA `XAU_USD`, and switched `NQ` research onto OANDA `NAS100_USD`.
- Updated the dashboard wording, summaries, diagnostics tables, and smoke coverage to use the new `L2L 1H Sequence Research` terminology consistently.

## 2026-07-03

### Added

- Added a new `ADR Reach Research` Backtest / Accuracy sub-tab driven by a checked-in downstream artifact in `data/adr-reach-research.json`.
- Added `backtester/scripts/validate_adr_reach_research.js` to audit supportable OHLC coverage, build the ADR reach artifact, and validate ADR20 windowing, no-lookahead behavior, threshold calculation, weekday reconciliation, and checker invariants.
- Added `backtester/importers/eurusd/download_eurusd_daily_ohlc_alpha_vantage.js` to download deterministic repo-local `EUR/USD` daily OHLC coverage from Alpha Vantage `FX_DAILY`.
- Added `backtester/importers/btc/download_btcusd_daily_ohlc_coinbase.js` to download deterministic repo-local `BTC/USD` daily OHLC coverage from Coinbase Exchange candles.

### Changed

- Kept the new ADR module fully downstream of replay, checker, confidence, and Pair Trade Research logic.
- Implemented ADR reach using the existing repo-local `QQQ` OHLC proxy file for `NQ`, with evaluation-day `Open` as the reference price and previous-close fallback logic preserved for future supportable OHLC feeds.
- Expanded ADR reach support onto `EUR`, `BTC`, `EUR/USD`, and `BTC/USD` using the new repo-local OHLC sources, while keeping `Gold`, `XAU/USD`, and `USD` unavailable until supportable true `XAU/USD` and `DXY` OHLC sources exist.
- Tightened ADR validation so non-BTC assets cannot silently pick up weekend OHLC rows and BTC must preserve weekend calendar handling.
- Expanded the local dashboard smoke script so the new ADR Reach Research tab verifies summary tables, confidence tables, day totals, weekday tables, and console-clean rendering.

## 2026-07-02

### Added

- Added a `Weekday Breakdown` Backtest / Accuracy tab that shows day-of-week performance by displayed headline confidence bucket for USD, EUR, Gold, NQ, and BTC without changing the existing matrices or checker views.
- Added `backtester/scripts/validate_weekday_breakdown.js` to reconcile weekday totals and confidence-bucket totals back to each canonical checker artifact, while enforcing weekday coverage rules for BTC vs non-BTC assets.
- Added flat-aware weekday cells that show ex-flat directional win rate plus `W / L / F / T` counts, including `Flat only` handling when a bucket or weekday has no directional rows.
- Added a `Day Totals` row/table above each asset's confidence-bucket weekday table so users can scan weekday performance before drilling into confidence buckets.
- Added a new `Pair Trade Research` Backtest / Accuracy sub-tab for EUR/USD, XAU/USD, NQ/USD, and BTC/USD using same-date target + USD checker rows.
- Added `backtester/scripts/validate_layer2_pairing_analysis.js` to validate pair-trade coverage, accuracy, combined-confidence buckets, day totals, weekday breakdowns, and conflict/no-trade summaries.

### Changed

- Derived the weekday breakdown directly from the existing deterministic checker artifacts so the dashboard uses stored displayed headline confidence and stored evaluation outcomes instead of recalculating confidence or altering replay/checker semantics.
- Expanded the local Playwright dashboard smoke script to cover the new weekday breakdown tab, verify weekday columns by asset, and keep the Backtest / Accuracy panel free of console errors during the smoke path.
- Updated the weekday breakdown so flats are separated from directional wins and losses the same way the main accuracy matrices treat flat outcomes.
- Extended the weekday validator to verify bucket-to-weekday reconciliation, flat-rate calculations, ex-flat win-rate calculations, and the new day-level totals.
- Added pair-trade research coverage, accuracy, confidence-bucket, day-total, weekday, and conflict/no-trade views without changing Layer 1 replay outputs, checker semantics, flat bands, or headline confidence logic.
- Used combined pair confidence as `min(target headline confidence, USD headline confidence)` and treated same-direction or missing-USD setups as non-trade research outcomes rather than live Layer 2 logic.
- Refined the Pair Trade Research UI so the per-pair KPI cards use the same responsive dashboard grid language as the rest of the dashboard and the confidence-bucket table spacing no longer crushes right-hand percentage columns.
- Replaced the original wide Layer 2 top-summary table with a compact comparison layout, then clarified its terminology so `Trade Days %` and `Strong+ Trade Days %` are defined against matched historical days instead of the broader paired-row count.
- Re-ran lightweight syntax checks, the pair-trade validator, and browser smoke at session close to confirm the current research platform remains stable after the Pair Trade Research UI refinements.

## 2026-06-29

### Added

- Added EUR replay core, historical snapshot builder, historical replay runner, parity fixture, parity script, EURUSD importer, EUR evaluation script, EUR checker builder, and EUR checker artifact.
- Added dashboard support for the EUR 24H matrix and EUR checker alongside the existing USD research views.
- Added linked-warehouse test locking so the Node smoke tests no longer race each other against shared Supabase-backed tables.

### Changed

- Reproduced the live EUR 24H deterministic workflow exactly in replay using the current `exports/eur_layer1_agent.json` node semantics rather than the generic markdown weight table where they differ.
- Generated EUR historical replay coverage for `2024-01-02` through `2026-04-30` where warehouse data allows.
- Unblocked EUR outcome evaluation by importing historical EURUSD series and evaluating EUR primarily against direct EUR/USD movement instead of any USD-style DXY benchmark.
- Set the provisional EUR-only 24H flat band to `0.15` for EUR evaluation and checker generation without changing shared USD evaluation defaults.
- Generated a passing EUR checker artifact with result `602 / 0 / 0 / 0`.
- Updated the linked-warehouse tests to validate stable research invariants instead of brittle global row-count assumptions.

## 2026-06-22

### Added

- Added `docs/CORE_RESEARCH_PHILOSOPHY.md` as the authoritative guiding document for research/backtesting principles.
- Added `docs/PHASE3_HISTORICAL_EXPANSION_REPORT.md` to record the first USD historical expansion attempt and its evidence summary.
- Added `docs/PHASE3_HISTORICAL_WEAKNESSES.md` to capture warehouse and evaluator issues discovered during Phase 3 evidence collection.
- Added `docs/HISTORICAL_DATA_INVENTORY.md` as the warehouse-completeness source of truth for USD replay inputs through end-2024.

### Changed

- Updated backtester and project-memory documentation to reference the new core research philosophy and reinforce that measurement comes before optimization.
- Corrected stale hosting references where documentation still conflicted with the current GitHub Pages deployment model.
- Corrected the historical evaluator so missing or zero close prices are now treated as `NOT_EVALUABLE` instead of false `-100%` benchmark wins.
- Attempted expansion of the USD replay window to `2024-05-31`, confirmed the frozen research framework still runs end-to-end, and documented that the warehouse currently only supports the continuous January 2024 USD window.
- Shifted Phase 3A focus onto historical warehouse completion planning instead of replay or metric changes.

## 2026-06-21

### Changed

- Updated the live `Eco Events Collector` workflow to remove the duplicate-insert failure against `economic_events`.
- Replaced the previous direct Supabase write with idempotent routing: dedupe incoming events, look up existing rows for the run date, update matching rows, and create only unmatched rows.
- Validated the live collector with two immediate reruns; executions `1081` and `1082` both succeeded with no `economic_events_event_date_currency_event_name_event_time_t_key` error.
- Re-exported the updated live workflow into `exports/eco_events_collector.json`.

## 2026-06-19

### Added

- Confirmed GitHub repository access for `kevincreedycars-debug/trading-agent-dashboard`.
- Added project memory documentation scaffold.
- Added `docs/CURRENT_STATE.md`.
- Added `docs/CURRENT_TASK.md`.
- Added `docs/NEXT_STEPS.md`.
- Added `docs/ARCHITECTURE.md`.
- Added `docs/N8N_INTEGRATION.md`.
- Added `CODEX.md`.
- Added read-only n8n MCP server scaffold in `mcp-n8n/`.
- Added MCP tools for listing workflows, fetching workflows, listing executions, and fetching executions.

### Current Focus

- Build AI-assisted development environment.
- Connect ChatGPT/Codex to GitHub and n8n.
- Reduce manual copy/paste of workflow JSON and node code.
- Keep first n8n MCP version read-only until exports exist.

### Known Issues

- Eco Events Collector duplicate insert failure.
- EUR Agent parser must support OpenAI JSON Object output.
- Master Orchestrator needs final execution summary.

## 2026-06-20

### Added

- Exported live n8n workflow JSON snapshots into `exports/`.
- Added dashboard Master Orchestrator control panel.
- Added `data/workflow-control.json` for non-secret dashboard trigger configuration.
- Added `data/workflow-status.json` for published run status and error reporting.
- Added dashboard rendering for workflow status, step reports, and error reports.
- Added `CODEX_STARTUP.md` as the permanent Codex working-memory startup guide.
- Added `docs/SESSION_NOTES.md` for latest-session handoff notes.
- Added `docs/PROJECT_HISTORY.md` for concise high-level project milestones.

### Pending

- Verify an end-to-end dashboard-triggered run.
- Refine status reporting if n8n child workflow error payloads need richer parsing.

### Changed

- Added a production Webhook Trigger to the live Master Orchestrator.
- Published the Master Orchestrator and referenced child workflows.
- Configured `data/workflow-control.json` with the production webhook URL.
- Added Master Orchestrator status publishing to `data/workflow-status.json`.
- Added visual-only Backtest / Accuracy dashboard tab using placeholder mock data.
- Added static `data/backtest.json` placeholder for agent accuracy and variable correlation UI scaffolding.
- Updated `CODEX.md` and project memory docs to require Codex to read memory first, summarise state, and update only changed memory documents at session end.
- Expanded the permanent memory process with startup summaries, milestone updates, session close notes, commit/push expectations, and canonical memory file locations.
- Updated `CODEX_STARTUP.md` to require continuous documentation updates, logical milestone commits, and startup recovery from repository memory.
- Added `docs/ACTIVE_MILESTONE.md` as the live checkpoint for the current feature and updated startup rules to read it after `docs/CURRENT_TASK.md`.
- Refined `CODEX_STARTUP.md` to use smart staged startup, concise startup summaries, runtime validation against repository evidence, documentation-drift handling, and stricter session close rules.
- Updated supporting documentation to point startup behavior at `CODEX_STARTUP.md` and use `docs/SESSION_NOTES.md` for current session memory.
- Reworked the dashboard to display a derived confidence score as the headline call metric while preserving Bull Case, Bear Case, Net Edge, and Participation as separate diagnostics.
- Added a compact Overview definitions legend beneath the Layer 1 calls.
- Replaced the shared dashboard card top strip gradient with a single navy strip.
- Added shared Layer 1 dashboard normalization so confidence and a 7-day direction outlook are derived reliably from the latest loaded timeframe calls.
- Added an Overview 7-day direction outlook section and updated the current `data/layer1.json` snapshot to carry `confidence` and `seven_day_outlook`.
- Confirmed the public static host is GitHub Pages and that the earlier local confidence commit had not yet been pushed when deployment was checked.
