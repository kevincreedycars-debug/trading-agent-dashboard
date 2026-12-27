# Backtest Results - the page that prints the backtest artefacts

Written 2026-12-27, branch `dashboard/backtest-results-20261227`. Research only.

`backtest-results.html` is a page of its own. It prints the USD 25-factor engine's sealed results and the Astra V1
challenger diagnostic beside them, each in its own experiment and its own dataset version, and it keeps the standalone
L2L results, the equity curves and the trade replay gallery in sections of their own rather than folding them into one
table. Every figure is read from a committed artefact when the page opens; nothing is typed into the page and nothing is
fetched from a vendor, a broker or a model.

## How it is reached

- **The control room.** `backtest-engine-v2.html` carries a **View Backtest Results** button in its header, above the
  asset and backtest selectors, in gold rather than the panel blue so a reader looking for the numbers finds it before
  the workflow diagram. Its stylesheet is `backtester/assets/backtest-engine-v2.css` (`.cr-results-cta`).
- **The navigation.** The shared rail carries the same link as an outbound entry, in both variants, on every page:
  `View Backtest Results` sits in the Evidence group between `Backtest Engine v2` and `Task Board`. The rail is written
  from `backtester/partials/shared_nav.html` by `backtester/scripts/build_shared_nav.js`, which now knows seventeen
  published pages and eleven outbound entries.

## The six sections

| # | Section | What it prints |
| --- | --- | --- |
| 01 | Performance overview | Directional accuracy, trades, win rate, net R and drawdown, each card naming the experiment its figure comes from: the four-market range over the sealed window, the DXY benchmark, the Astra V1 diagnostic, the two L2L simulations and their drawdowns |
| 02 | Analysis engine comparison | The programmatic 25-factor engine, Astra V1 and the Astra V2 proposal side by side on the one experiment that put them on the same mornings: DXY scored, accuracy, Wilson lower bound, NO_CALL, cost; what Astra V1 did with the engine's misses and hits; the conviction bands; the three other benchmarks; the token and rate table of the one request |
| 03 | Market performance | DXY, EUR/USD, gold, Nasdaq and BTC/USD, each on its own denominator, frozen flat band and Wilson lower bound, with the engine's window accuracy beside the diagnostic's twenty-morning accuracy and the two L2L results per traded lane |
| 04 | Strategy performance | Standalone Full L2L 5R and Half L2L 3R, pooled and per market, with orders, trades, win rate, net R and drawdown; the direction-filtered variants named and shown as not run; the second source (OANDA price=BA) filed apart and never blended; the counts defined in the artefact's own words |
| 05 | Equity curves | Cumulative R from 100 units in date order: the pooled curve and one per market, both rules on each chart, drawn straight from the Phase 22 artefact with nothing smoothed and nothing rescaled to money |
| 06 | Trade replay gallery | Every filled L2L path, one card each: the reclaim line, entry, stop, target and exit drawn to scale from the published prices with the armed, fill and exit marks, filterable by outcome and paged in batches of eighteen |

## The filters

| Filter | Options | What it does |
| --- | --- | --- |
| Dataset version | `12 · seal h1-v12` only | One option, and the page says so: no other version has published results on it and nothing is shown under another version's name |
| Analysis engine | All three, 25-factor engine, Astra V1, Astra V2 | A challenger selection drops the engine's own L2L, curve and gallery figures and states why; Astra V2 shows only its proposal row |
| Market | All five, DXY, EUR/USD, gold, Nasdaq, BTC/USD | Narrows the markets table, the strategy rows, the charts and the gallery together; DXY has an accuracy and no L2L row, and every L2L surface says so rather than borrowing a figure |
| Strategy | All four, standalone Full 5R, standalone Half 3R, direction-filtered Full 5R, direction-filtered Half 3R | Narrows the strategy rows, the charts and the gallery; a direction-filtered selection shows the reason it has no result |

A market or strategy change resets the gallery's outcome chip, so a reader is never left on a stale slice.

## Where every figure comes from

| Artefact | What the page reads from it |
| --- | --- |
| `data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json` | The four-market directional comparison including BTC/USD, the two L2L simulations over the 41 ladder-eligible sessions (pooled and per market), every path and every equity curve, the second source, the definitions, the limits and what is not claimed |
| `data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json` | Condition 1's DXY benchmark over the sealed window (109 calls, 84 scored, 44.05 %, Wilson lower 33.92 %) |
| `data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json` | The Astra V1 twenty-session diagnostic and the Astra V2 proposal's state |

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
blob and sha256. Astra V2 is carried as a proposal only: proposed, not approved, not built, not registered, no call made.

## What is deliberately absent

- **A direction-filtered L2L pass.** The Phase 22 simulation armed direction `both` on the one archival ladder and the
  private five-minute tapes a direction-filtered pass needs are not in this repository. The two direction-filtered
  strategies are in the filter, and each surface that would print them says they are not run instead of showing a number.
- **An L2L trade, equity curve or R multiple for either challenger.** Astra V1 answered a direction, a band and a trade
  yes or no on twenty mornings; it carries no entry, stop, target or R, and V2 is a proposal.
- **The private tapes.** The page draws each trade's schematic from the prices the artefact publishes and says that the
  shape between the marks is not drawn because the intraday tape is not in the repository.

## Guards

| File | What it holds |
| --- | --- |
| `tests/usd_llm_challenger_v1_diagnostic.test.js` | 7 tests: the artefact's identity and provenance, the one paid request, the sample, the DXY figures and every re-derivation, the bands and the cost, the absence of any challenger L2L claim, and the builder's `--check` and its refusals |
| `tests/backtest_results.test.js` | 8 tests: the six sections in order with their own hosts, the three artefact URLs and no other, the four filters, the direction-filtered and diagnostic wording, the shared navigation and the rail entry, the control-room button and its stylesheet, and the nav builder's `--check` |
| `tests/backtest_results.browser.test.js` | 4 tests: the page over the repository's own server - requests, bar and rail, six sections, caveat, comparison, markets, strategies, curves and gallery figures; the filters on every section; the gallery's outcome chips and paging |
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
- section 02 adds a **side-by-side comparison**, one column for the 25-factor engine, Astra V1 and Astra V2, with V2's
  column awaiting its results artefact;
- the two optional artefacts (`usd-25f-v12-direction-filtered-l2l-v1.json`, `usd-llm-challenger-v2-results-v1.json`)
  are read when published, so the direction-filtered Full L2L 5R and Half L2L 3R comparisons and Astra V2's results
  land without a structural change; a browser test serves a fixture at each URL today;
- section 06 adds **five wins and five losses per market, rule and pass, selected by digest**
  (`backtest-results-selection.js`), the reclaim formation on every card, and a pointer to the **authorised private
  candle preview** (`npm run preview:private-replay`), which draws the actual M5 candles, the committed ladder levels
  and the path's marks on loopback only;
- the Required inputs card reads the accepted sealed dataset version 12's own seal record for coverage and quotes the
  phase 12 ledger's version 10 count as the ledger's own.
