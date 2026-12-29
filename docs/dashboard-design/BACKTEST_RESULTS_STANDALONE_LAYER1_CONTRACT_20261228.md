# Standalone Layer 1 baseline: section 09 of Backtest Results (2026-12-28)

**Status: the package has arrived and section 09 reads it.** This document is the contract for **09 Standalone Layer 1
baseline**, the section `backtest-results.html` now carries for the four standalone Layer 1 models of the assignment
(EUR, Gold, Nasdaq, Bitcoin) and for nothing else. Section 09 is additions-only: it adds one section, one script, three
artefact URLs under a new directory, one design document and its own tests, and it edits no figure of the USD, Astra or
four-engine lanes. The section reads `data/standalone-layer1-inputs/*`; no file under `data/usd-layer1-inputs/` is read
by its module, and no count, denominator, band or R on the page is recomputed from a USD artefact to fill a standalone
cell.

The three artefacts this contract named are no longer awaited: the Data Gatherer's sealed 2026-12-29 four-asset
521-session package was taken in on the intake path `node scripts/build_standalone_layer1_inputs.js --package
.local/comparative-4asset-20261229 --check` — the results package and the same-date USD arm in `b49d10208`, the
Full 5R and Half 3R ladder package in `0abe94834` — each with `built_on: 2026-12-29` and `research_only: true`,
the ladder package carrying its own `review_status`: `pending-audits`, not validated and not final, with the two items
still open named there. Section 09 fills from them without a structural change, and the awaiting state described below
is now what a partial or absent package gets: the pill reads `Awaiting`, it names the paths still missing, and it prints
no figure, no zero and no placeholder table. The Phase 3 handover list is the last section of this document, kept as
written: it is what the delivered package is held to on intake.

## 1. What the section is, and the three things it is not

| | |
| --- | --- |
| Section | `#section-standalone-layer1`, `data-br-section="standalone-layer1-baseline"`, host `#brStandaloneLayer1Body` |
| Module | `backtester/assets/backtest-results-standalone-layer1.js`, loaded after `backtest-results.js`; it mounts itself and reads its own artefacts |
| Navigation | header link `#section-standalone-layer1`; the four existing section links keep their place |
| Labels | EUR Layer 1 (EUR/USD), Gold Layer 1 (XAU/USD), Nasdaq Layer 1 (NAS100), Bitcoin Layer 1 (BTC/USD); the artefact's `models[].label` where it states one |

It is **not** a USD section: the standalone models take no USD input, vote across no market and are not the
Equal-Weighted Programmatic Baseline, the research-led candidate or either Astra run. It is **not** a re-derivation of the
four-engine comparison: it never reads `usd-l1-four-engine-comparison-v1.json`, and the USD-only directional model
appears in section 09 only as the named comparison arm the package declares in its own third artefact, with the artefact's
own counts. And it is **not** a claim: every artefact carries `research_only: true`, and the section repeats the standing
words: research only, no rule approved, no trade placed, no edge claimed.

## 2. The artefacts: own directory, three files, published together

The four standalone models are not USD Layer 1 inputs, so their results live in their own directory. Nothing that exists
today moves.

| Role | Path | Schema version |
| --- | --- | --- |
| Results package: models, frames, directional counts, native conviction bands, per-session rows, provenance, limits | `data/standalone-layer1-inputs/standalone-l1-results-v1.json` | `standalone-l1-results-v1` |
| Ladder package: Full L2L 5R and Half L2L 3R per model, venue and trade gate, with the artefact's own per-trade rows | `data/standalone-layer1-inputs/standalone-l1-l2l-v1.json` | `standalone-l1-l2l-v1` |
| Same-date comparison against the USD-only directional model, both gates apart | `data/standalone-layer1-inputs/standalone-l1-vs-usd-l1-v1.json` | `standalone-l1-vs-usd-l1-v1` |

The three files are one package and are delivered in one commit. A partial delivery is not drawn in part: the section
names every missing path and stays `Awaiting`, because a denominator from one file and a numerator from another cannot be
reconciled.

### 2.1 `standalone-l1-results-v1.json`

```json
{
  "schema_version": "standalone-l1-results-v1",
  "research_only": true,
  "built_on": "2026-12-28",
  "models": [
    {
      "id": "eur", "asset": "EUR", "market": "EURUSD", "label": "EUR Layer 1",
      "side_of": { "BULLISH": "long", "BEARISH": "short" },
      "conviction": { "scale": "the model's own 0-100 conviction", "calibrated": false,
        "bands": [ { "id": "1", "label": "0-39" }, { "id": "2", "label": "40-59" } ] },
      "sources": [ { "role": "model", "path": "exports/eur_layer1_agent.json", "sha256": "..." } ]
    }
  ],
  "frames": {
    "full": { "label": "Every sealed morning", "sessions": 0, "first": "YYYY-MM-DD", "last": "YYYY-MM-DD", "dates": [] },
    "matched_four": { "label": "Identical dates, four models", "sessions": 0, "first": "", "last": "", "dates": [] }
  },
  "outcome_rules": {
    "flat_bands_pct": { "EURUSD": 0, "XAUUSD": 0, "NAS100": 0, "BTCUSD": 0 },
    "rule": "hit when the move in the called direction exceeds the market's flat band; miss when it exceeds it against the call; flat otherwise"
  },
  "directional": {
    "full": { "sessions": 0, "by_model": { "eur": { "mornings_in_frame": 0, "records": 0, "calls": 0, "bullish": 0,
      "bearish": 0, "hit": 0, "miss": 0, "flat": 0, "no_outcome": 0, "no_call": 0, "scored": 0,
      "accuracy_pct": 0, "wilson_lower_95_pct": 0, "trade_approved": 0 } } },
    "matched_four": { "sessions": 0, "by_model": { "eur": { "same fields as above": 0 } } }
  },
  "conviction": {
    "eur": { "scale": "...", "calibrated": false,
      "bands": [ { "band": "1", "label": "0-39", "calls": 0, "scored": 0, "hit": 0, "miss": 0, "flat": 0,
        "no_outcome": 0, "accuracy_pct": 0, "wilson_lower_95_pct": 0 } ] }
  },
  "per_session": [
    { "date": "YYYY-MM-DD", "model": "eur", "market": "EURUSD", "direction": "BULLISH", "conviction": 0,
      "band": "1", "trade_approved": false, "move_pct": 0, "outcome": "hit" }
  ],
  "provenance": { "package": { "path": "...", "sha256": "..." }, "sealed_dataset": { "version": "...", "sha256": "..." } },
  "limits": [ "..." ],
  "not_claimed": [ "..." ]
}
```

- `per_session` carries **one row per model per morning in `frames.full`**, abstentions included, with
  `direction: "NO_CALL"`. It is the only source the module recounts from; nothing is counted from a summary that cannot
  be recounted.
- `side_of` is the model's own mapping from its call to the side of `market` it takes. It is required for both
  directions and is never assumed: BULLISH is long EUR/USD for the EUR model and would not be for a USD model.
- `conviction.bands` is the model's **native** band scale, as the model publishes it. A model that publishes no band
  states `"bands": []`, and the section then says in words that the model has no native band scale. No bucket is
  invented here, and no band is read as a probability while `calibrated` is false.
- `directional.<frame>.by_model.<id>` is the model's own published count on that frame. `scored` is `hit + miss`: the
  flat band inside the outcome rule is a call with no resolved outcome and is excluded from the denominator, as in
  section 08. `accuracy_pct` is `hit / scored * 100` to two decimals and `wilson_lower_95_pct` is the Wilson score 95 %
  lower bound on `hit` of `scored`.

### 2.2 `standalone-l1-l2l-v1.json`

```json
{
  "schema_version": "standalone-l1-l2l-v1",
  "research_only": true,
  "built_on": "2026-12-28",
  "venues": [ { "id": "vendor_tape", "label": "the vendor's own tape" } ],
  "rules": [ { "id": "documented_reclaim_5r", "label": "Full L2L 5R" },
             { "id": "documented_reclaim_3r", "label": "Half L2L 3R" } ],
  "execution": { "ladder": "...", "costs": "...", "description": "..." },
  "blocks": {
    "documented_reclaim_5r": {
      "<venue id>": {
        "<model id>": {
          "direction_matched": {
            "pooled": { "orders": 0, "filled": 0, "target": 0, "stop": 0, "open": 0, "no_fill": 0, "resolved": 0,
              "win_rate_pct": 0, "net_r": 0, "max_drawdown_r": 0, "max_drawdown_pct": 0,
              "equity_curve": [ { "date": "YYYY-MM-DD", "market": "EURUSD", "direction": "long", "outcome": "target",
                "r_net": 0, "entry": 0, "stop": 0, "target": 0, "exit_price": 0 } ] },
            "by_market": { "EURUSD": { "orders": 0, "filled": 0, "target": 0, "stop": 0, "open": 0, "no_fill": 0 } }
          },
          "trade_approved_and_direction_matched": { "pooled": {}, "by_market": {} }
        }
      }
    }
  }
}
```

- Venue ids are the package's own and are labelled from `venues`; the module never assumes a venue exists.
- `equity_curve` holds the artefact's **per-trade rows** in date order, as section 08 reads them: the module aggregates
  them (filled, target, stop, open, resolved, execution win rate, net R, max drawdown in R and per cent) and compares
  every aggregate with the figure `pooled` publishes for the same block. `orders` is the artefact's own count and is
  never derived from the rows.
- `entry`, `stop`, `target`, `exit_price` are the marks the trade replay examples draw. A row without them is listed by
  its date, outcome and R only; no mark is interpolated.
- The two rules are the same two ladders section 08 names, with the same ids, so the page keeps one vocabulary.

### 2.3 `standalone-l1-vs-usd-l1-v1.json`

```json
{
  "schema_version": "standalone-l1-vs-usd-l1-v1",
  "research_only": true,
  "built_on": "2026-12-28",
  "usd_arm": { "id": "live_layer1_usd_24h", "label": "Live USD Layer 1 24H",
               "source": { "path": "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json", "sha256": "..." } },
  "frame": { "id": "same_date", "label": "The mornings both models carry", "sessions": 0, "dates": [] },
  "by_gate": {
    "direction_matched": {
      "sessions": 0,
      "arms": {
        "eur": { "label": "EUR Layer 1", "kind": "standalone", "markets": { "EURUSD": { "": "counts" } } },
        "usd": { "label": "Live USD Layer 1 24H", "kind": "usd_only",
                 "markets": { "EURUSD": { "": "counts" }, "XAUUSD": {}, "NAS100": {}, "BTCUSD": {} } }
      }
    },
    "trade_approved_and_direction_matched": { "sessions": 0, "arms": {} }
  },
  "notes": "..."
}
```

- `usd_arm` names **which** USD-only directional model was compared, with the path and SHA-256 of the artefact it was
  read from. The assignment says "the existing USD-only directional model"; the contract does not assume which engine
  that is. The package declares it and section 09 prints the declaration.
- The two gates are separate tables with separate denominators and are never added together: `direction_matched` is the
  maximum eligible opportunity (every morning the arm carried a direction), `trade_approved_and_direction_matched` is
  the model's native trade approval.
- Each `markets.<MARKET>` object is the count shape of §2.1: `mornings_in_frame`, `records`, `calls`, `hit`, `miss`,
  `flat`, `no_outcome`, `no_call`, `scored`, `accuracy_pct`, `wilson_lower_95_pct`, `trade_approved`.
- `frame.dates` must be a subset of `frames.full.dates` in the results package: the comparison is on the same dates or
  it is not the comparison this section prints.

## 3. What section 09 draws

Seven blocks, in this order. Each block is its own heading inside the section's one host, so a reader can see which
experiment a row belongs to.

1. **Directional performance.** One row per model and frame: market, frame, mornings in frame, mornings with a record,
   directional calls, scored (denominator), hit, miss, flat (inside the band), no outcome, directional accuracy, Wilson
   lower 95 %, trade-approved mornings. Every cell is the artefact's own.
2. **Native conviction-band breakdown.** Per model, the model's own band scale in its own words, then one row per native
   band: calls, scored, hit, miss, flat, no outcome, accuracy, Wilson lower 95 %. A model with no band scale says so.
3. **Full L2L 5R.** Per model, pooled and its own market, for the selected venue and gate: orders (denominator), filled,
   winning (target), losing (stop), open, unfilled (no fill), resolved, execution win rate, net R, max drawdown R, max
   drawdown %.
4. **Half L2L 3R.** The same table for the other ladder.
5. **Same-date comparison against the USD-only directional model.** The arm declaration, then one table per gate, never
   one table with both gates mixed. Rows: each standalone model on its own market and the USD-only arm on each market.
6. **Visual evidence.** The pooled cumulative-R chart per ladder for the models in view (equity units started at 100, in
   date order, the construction section 05 uses), the per-session rows behind the directional table (pages of 24, newest
   first), the trade replay examples from the artefact's own marks, and the pointer to the private M5 replay preview.
7. **Data coverage and limiting statements.** The three paths and schema versions, the package's `built_on`, the frames
   and their session counts, the rules and venues, the execution description, and the artefacts' own `limits` and
   `not_claimed` lists, quoted rather than paraphrased.

Filters owned by the section (its own controls, its own state; the page's four filters do not touch it): **model** (all
four or one), **execution venue**, **trade gate**, **ladder** and **trade outcome** — the last two choose only which
trades the replay examples in block 6 show, since blocks 3 and 4 always draw both ladders — and the session pager.

## 4. The checks the section runs before it draws a figure

`build()` runs in Node as well as in the browser, so the same reconciliation can be run over a delivered package without
opening a page. An artefact that fails any check is `Rejected` in full: the problems are listed and no figure is drawn.

| # | Check id | What it holds |
| --- | --- | --- |
| 1 | `results_schema_version` | `schema_version` is `standalone-l1-results-v1` |
| 2 | `l2l_schema_version` | `schema_version` is `standalone-l1-l2l-v1` |
| 3 | `same_date_schema_version` | `schema_version` is `standalone-l1-vs-usd-l1-v1` |
| 4 | `results_is_research_only` | `research_only === true` |
| 5 | `l2l_is_research_only` | `research_only === true` |
| 6 | `same_date_is_research_only` | `research_only === true` |
| 7 | `four_models_published` | all four models carry a market, a `side_of` for bullish and bearish, and a conviction declaration |
| 8 | `flat_bands_published_for_every_model_market` | a flat band for every model's own market |
| 9 | `per_session_outcome_cells_rederive_from_move_and_flat_band` | every per-session outcome cell re-derives from the published move, the model's own side and the market's flat band |
| 10 | `per_session_rows_match_published_directional_totals` | recounting `per_session` gives the published full-frame counts, per model |
| 11 | `directional_arithmetic_holds` | `calls + no_call = records`, `calls = hit + miss + flat + no_outcome`, `scored = hit + miss`, accuracy and Wilson re-derive |
| 12 | `matched_frame_arithmetic_holds` | the identical-date frame's published counts are arithmetically closed and its accuracy and Wilson re-derive |
| 13 | `conviction_distribution_recounts` | per-band calls recount from `per_session`, the bands sum to the model's calls, and each band's accuracy and Wilson re-derive |
| 14 | `conviction_scale_declared` | every model states its scale and whether it is calibrated; no band is drawn for a model that declares none |
| 15 | `l2l_aggregates_rederive_from_trade_rows` | filled, target, stop, open, resolved, win rate, net R, max drawdown R and % aggregate from the artefact's own trade rows to the figures `pooled` publishes |
| 16 | `l2l_by_market_sums_to_pooled` | the by-market blocks sum to the pooled block |
| 17 | `l2l_blocks_complete_for_every_rule` | both ladders, every declared venue, every model and both gates are present |
| 18 | `same_date_dates_are_the_full_frame_subset` | the comparison's dates are the results package's own mornings |
| 19 | `same_date_arm_counts_rederive` | every arm and market count closes arithmetically and its accuracy and Wilson re-derive |
| 20 | `same_date_gate_subset_relation` | native trade approval never exceeds the maximum eligible opportunity for the same arm and market |
| 21 | `limits_stated` | `limits` and `not_claimed` are published and non-empty in the results package |

## 5. Awaiting, rejected and what the section refuses to do

- **Awaiting, in words.** With no package the pill reads `Awaiting`, names the three paths and draws no table. The three
  404s in the browser are the awaiting state, not a script error.
- **Rejected, in full.** A package that is published but fails a check prints `Rejected`, lists every failed check and
  draws nothing else.
- **No invented figure.** The section never counts an outcome, never assigns a band, never extends a ladder, never
  converts R to money and never puts a zero where nothing is published.
- **The private preview is linked, not widened.** `backtester/private/replay-preview.html` (served by
  `npm run preview:private-replay` on 127.0.0.1:4175 only) draws a tape only where the committed authorisation record
  permits it. That record names the USD lane's tapes and sessions; it does not cover the standalone Layer 1 trades. The
  section links the preview and states that limit in words rather than implying a candle exists for a standalone trade.
- **No hand-picked example.** The replay examples are the first filled trades of the selected ladder, venue and gate in
  the artefact's own date order. Nothing is chosen by hand.
- **Isolation.** Section 09's module does not import or read any `data/usd-layer1-inputs/` file. The USD-only model's
  counts in block 5 are the comparison package's own figures for the USD arm, quoted with the arm's declared source.

## 6. Guards

- `tests/backtest_results_standalone_layer1.test.js`: the module's paths, its schema constants, its exports, the awaiting
  branch with no artefacts, the rejected branch with a wrong schema, and a synthetic package that satisfies all
  twenty-one checks, including the failure of each count relation when one cell is perturbed. The painting of all three
  states is exercised over a stub of the handful of node methods the renderer uses: Awaiting prints the pill, the three
  paths and no table; a rejected package prints its failed check; a published one draws every block's table, the two
  pooled charts, its own five controls and the pointer to the private preview.
- `tests/backtest_results.test.js`: section 09 in order, its host, its script tag, its own heading and its navigation
  entry, with the sixteen USD artefact URLs untouched.
- `tests/backtest_results.browser.test.js`: the page opens without a script error, section 09's host is drawn in its
  awaiting state naming the three paths, and the three URLs are requested once.

## 7. Phase 3 handover: what the delivered package must satisfy

1. **Paths and schemas** exactly as §2, delivered in one commit, `research_only: true` in all three.
2. **Source hashes.** Every model carries its `sources[]` with the path and SHA-256 of the model artefact, and the
   results package carries `provenance.sealed_dataset`; the package's own `provenance.package.sha256` is compared with the
   committed file.
3. **Model identity.** Each model's identity is reconciled with the Designer's model audit (the same asset, horizon and
   sealed call set the live Layer 1 agent publishes) before the section is called published; a disagreement is printed,
   not smoothed.
4. **Denominators.** `records`, `calls`, `scored`, `no_call`, `no_outcome` and `trade_approved` are the artefact's own on
   both frames, and `scored = hit + miss` on every count object.
5. **Trade accounting.** Every L2L aggregate re-derives from the artefact's own trade rows, `orders` is the published
   count, and the by-market blocks sum to the pooled block.
6. **Comparison arm.** `usd_arm` names the USD-only directional model and the artefact (path and SHA-256) its counts came
   from, with both gates apart.
7. **Browser verification.** Section 09 reads `Published`, twenty-one checks pass, every block draws, and the awaiting
   state still holds on a checkout without the package.
