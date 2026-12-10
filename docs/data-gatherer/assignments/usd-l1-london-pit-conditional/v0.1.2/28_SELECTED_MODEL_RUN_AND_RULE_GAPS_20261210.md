# 28. The selected model runs on 521 sessions, and the five rule gaps resolve into two kinds

**Date:** 2026-12-10. **Scope:** USD Layer 1, assignment `usd-l1-london-pit-conditional` v0.1.2.
**Model:** `USD-L1-25F-H1-v0.1.0`, registered as `usd_l1_25f_h1`.
**Period:** 2024-12-02 → 2026-11-30, 521 sessions.

This note does three things. It corrects the register entry that said the selected model had never
consumed its inputs. It separates the five rule gaps into "the definition exists and is not wired" and "the
definition does not exist", with the file and the field for each. And it puts the first real run of the
selected model on the record, with its denominators.

---

## 1. The model ran, and the earlier "zero scored outcomes" is superseded

`node backtester/scripts/run_usd_25f_h1_521.js` writes
`data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json`. It reads the registered window, the imported
evidence bundles and the dated hourly tapes, calls the package's own `models.js`, and refuses to fill
anything. Thirteen reconciliation checks run before the file is published; all thirteen pass, and
`node backtester/scripts/run_usd_25f_h1_521.js --check` reproduces the committed bytes.

| Quantity | Value |
| --- | --- |
| Sessions in the registered window | 521 |
| Sessions with all eight scoring inputs | **455** |
| Sessions with some inputs missing | 66 |
| Sessions with no inputs at all | 0 |
| Declared-model calls (complete calendar required) | **0** — 521 refused, every one on the calendar |
| Directional-layer calls | **229** |
| Valid abstentions | 226 |
| Scored market-mornings | **607** (hit 310, miss 297) |
| Flat, therefore unscored | 144 |
| Called but no outcome price | 165 |
| Pooled accuracy / Wilson lower 95% | 0.5107 / 0.4710 |

Per market, same 521 mornings:

| Market | Frozen flat band | Calls scored | Accuracy | Wilson lower 95% |
| --- | --- | --- | --- | --- |
| DXY (DXY.cash) | 0.086% | 147 | 0.4422 | 0.3644 |
| EUR/USD | 0.100% | 148 | 0.4662 | 0.3877 |
| XAU/USD | 0.152% | 161 | 0.5839 | 0.5066 |
| NAS100 | 0.210% | 151 | 0.5430 | 0.4635 |

Three things this table is not. It is not an edge: only XAU/USD has a lower bound above one half, and one
market out of four at a 5% threshold is what four tests produce by chance about one time in five. It is not
a trade result: the calendar gate is unsatisfied, so no morning carries trade authority and every row says
`trade: false`. And it is not the nine-input benchmark: the arithmetic, the input set and the period all
differ, so the two sets of figures cannot be subtracted from one another.

The 66 partial mornings are one story and three lists: `ice` missing on 66, `gold` on 7, and all six
remaining macro inputs on 35 — the 35 weekday sessions after 2026-10-12, where run-v1's frame stops. The
F8 archive is not among them: it resolves on all 521 mornings (§3.4).

---

## 2. The model identity now binds to this model, not to the nine-input book

`input-status-v1.json` already named `usd_l1_25f_h1` / `USD-L1-25F-H1-v0.1.0` and the 521-day window, but
two of its nine inputs were empty and nothing tied execution to the model. Both are fixed:

- **The shared registration.** `backtester/lib/usd_layer1_backtester/model_registry.js` now carries
  `usd_l1_25f_h1`, pointing at `backtester/packages/USD-L1-25F-H1-v0.1.0/models.js`, with the package's
  nine declared keys and a `cloud: false` note saying why it is not bundled. It is deliberately **not** in
  `DEFAULT_SELECTION` or `CLOUD_SELECTION`, so adding it changed no existing run; the aggregate comparison
  lists it with 0 scored and 5,075 no-calls on the old 725-morning panel, which is the honest demonstration
  that the old panel does not carry this model's inputs.
- **The presence gate.** `backtester/lib/usd_layer1_backtester/twenty_five_factor_h1.js` refuses a morning
  whose declared input is absent *before* calling the model. Without it, `decide` would compare `undefined`
  with a threshold, take the neutral branch and issue a directional call built from absent data.
- **Readiness moved with the gold binding** (§5): 3,245 → **3,759** of 4,689 input-mornings now carry
  verified original evidence, and all nine `build_input_status.js` checks pass.

---

## 3. The five rule gaps, separated

The register carried F11, F12, F13, F8 and F7/F25 as unresolved. They are not one kind of problem.

### 3.1 F11 `fx.usd-session-momentum` — K is genuinely missing; the definition exists only as a draft

- The frozen row (`config/usd_l1_factor_rulebook_v1.json`, id `fx.usd-session-momentum`) names two inputs,
  `fx_eurusd_momentum_1s_pct` and `fx_eurusd_momentum_5s_pct`, and says the decision file "averages the
  EURUSD and USDJPY mirrors into a single vote". It fixes **no lookback** and names **no mirror set** that any
  file defines.
- `config/usd_l1_factor_rulebook_v2_draft.json` *does* state K: one-session and five-session percentage
  change of the cached EUR/USD H1 close, two and six boundary bars respectively. That file is
  `DRAFT_UNAPPROVED_NOT_FROZEN`, `engine_consumable: false`.
- Neither probe has ever been present in a staged panel: they are two of the eleven never-present inputs.

**Handoff:** ratify K ∈ {1 session, 5 sessions} on the EUR/USD H1 boundary close, or state that the signal is
withdrawn; and define the USD/JPY mirror and the averaging rule, or drop the mirror sentence. Until one of
those happens the `usd` family carries only `broad_dollar`.


### 3.2 F12 `fx.usd-overnight-range-position` — definition exists in the draft, thresholds in the ledger, nothing wired

- Formula, anchor and coverage *are* written down in the v2 draft: `(C[t] − min(low)) / (max(high) − min(low))`
  over every H1 bar timestamped in the session's own `[start boundary, end boundary)`, the close of the bar
  closing into the boundary as `C[t]`, and "the count is the bars the session actually printed (14 to 24) …
  a window with a non-positive span is undefined rather than neutral".
- The thresholds are frozen by judgement in `backtester/lib/usd_layer1_backtester/rule_wiring.js` (RG-3):
  position ≥ 0.70 votes +1 USD, ≤ 0.30 votes −1, otherwise 0; a range under 10 pips is undefined. The v2
  draft records both as `TH-2` and `TH-5`, `inherited_openly`.

**Handoff:** ratify the v2 draft's window (session hours, starting at the previous session boundary) and
RG-3's 0.70/0.30 and 10-pip values, or replace them. This is a ratification, not a design question. The row's
own frozen text — "no band, no threshold and no size weighting" — still contradicts RG-3, and that
contradiction has to be resolved on the record before any morning uses the factor.

### 3.3 F13 `fx.usd-session-volatility-regime` — no model decision needed: the row is inactive

- The frozen row's `role` is `inactive` and its `signals` list is empty; IR-9 says an inactive row "cannot be
  switched on by a good morning". So F13 imposes **no requirement** on this model.
- The window and grid are nonetheless specified in the v2 draft: `fx_eurusd_volatility_120h_pct` is 120 hourly
  log returns, unannualised sample standard deviation over 121 consecutive printed bars;
  `fx_eurusd_volatility_ratio_60s` is σ60/σ120 with the short window nested inside the long one.
- The 1.0 floor does reach the decision through RG-4's gate, and its input has never been present, which is
  why every morning's `decide` would refuse even with a calendar.

**Handoff:** confirm the row stays inactive and ratify or withdraw the 1.0 gate floor. Nothing else about F13
blocks a call today.

### 3.4 F8 `live.f8-fed-bias` — the calculation exists; "no staged input" was wrong

The archive is staged, validates, and reads:

- `data/usd-layer1-backtester/f8-fomc-statements-v1.json` — 23 statements, 2024-01-31 to 2026-10-28, each with
  its full text (1,103–1,885 characters), its release instant in UTC, its bias, its score and its vote.
- Its own labelling rule is recorded in the archive: policy action ±3, frozen phrase weights, bias at |2|,
  shift at 2 points, and "a hawkish shift votes +1 for USD, a dovish shift −1, no change 0" — status
  `development_assumption_not_validated`.
- `backtester/lib/usd_layer1_backtester/f8_fed_bias.js` applies it with an as-of cutoff, so a 14:00 New York
  statement can never reach a 05:00 London morning of the same date.

The run above reads it on **all 521 mornings**: neutral 78, hawkish 348, dovish 95 by label; 105 hawkish votes,
65 dovish, 351 no change. It is reported per morning with `counts_in_score: false`, because the selected
package's factor table excludes the event channel from the score and from every gate. Nothing is imputed and
nothing is added.

**Handoff:** ratify the labelling assumption or replace it. The wiring question is closed — the factor may be
reported and must not be scored until it is ratified.

### 3.5 F7 / `macro.release-surprise-at-first-print` — genuinely missing, and not recoverable from this checkout

Both rows are `event_missing` with no inputs and `open_judgement: OJ-3`: a surprise needs a consensus and a
first print for the same release, and only FOMC statement timing is archived. There is no consensus archive,
no first-print archive, and the forward feed the calendar names is `SOURCE_UNAVAILABLE`. Nothing here can be
recovered by re-reading: it needs a new source.


---

## 4. The dataset question, answered from the seal rather than from a summary

The instruction was to prove which dataset holds each series instead of carrying forward a mixed count. It
does not hold a mixed count. It holds **one component**:

- `datasets/front.v6.seal.json` — `seal_id: front-v6`, `input: "front"`, `component_id: "us_2y_yield"`,
  `run_key: dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2024-12-01..2026-11-30|…`, 521 session packages, 521 digests
  reproduced, 0 failed, `clock_verified: 0`.
- So **v6 is the DGS2 session-package set for the full window. It contains no other series.** The seal is also
  the only file in `datasets/`.
- The 13 series and 13,567 imported rows went to `historical_macro_series` in storage. They are **not in any
  dataset version**: v6 predates them and is a different component.
- The gold factor bundle is committed at `data/usd-layer1-backtester/h1-v1/gold.json` (514 records) and is
  likewise in no dataset version.
- `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` binds `backtest.model: "usd-layer1-challenger-v1"`,
  which is not the selected model. That field is wrong and should read `usd_l1_25f_h1` /
  `USD-L1-25F-H1-v0.1.0`. It was left unchanged rather than regenerated, because the feed is a 125 KB
  artefact whose generator reads committed evidence with its own denominators, and a partial regeneration
  would be worse than the recorded defect.

**A v7 is not available from here.** The sealer that produced v6 (`scripts/seal_dataset_version.js`) is not in
this checkout, and no storage credential is present in this shell. Cutting v7 across the macro rows and the
gold bundle is a data-gatherer task with storage access; the prerequisite is named, not worked around.

---

## 5. What the gold binding actually bought

`H1-A03` (contract v0.1.3, decided 2026-12-10) is the owner's approval of the OANDA XAU/USD proxy, written the
same way the ICE → DXY.cash decision was written:

- `gold` now declares source `OANDA Corporation`, instrument `XAU/USD (OANDA v20 one-hour candle)`, transform
  "5 completed intervals, simple return in percent", 96 hours, `identity_state: amended_source`.
- The bundle builder refuses to run unless `backtester/tmp/oanda_xau_usd_h1.csv` hashes to
  `1625e62a…017160`, the value in the 2026-12-05 fetch receipt.
- **Factor coverage 514 of 521.** The 7 missing mornings are venue closures with no 05:00 bar:
  2024-12-25, 2025-01-01, 2025-04-18, 2025-06-23, 2025-12-25, 2026-01-01, 2026-04-03. No bar is borrowed.
- **That number is factor coverage, not outcome coverage.** The same tape prices a session outcome from two
  boundaries; the factor needs six. Keeping the two denominators apart is the point of §1's table.

`qqq` remains the one unapproved substitution in the score: NAS100 is not the QQQ close the package names. It
is declared as a proxy with `approved: false` on every input row and in the artefact, and it is one of the
reasons the declared arm cannot run.

---

## 6. Blockers, in the order they bite

1. **The release calendar (this model).** No archived BLS/BEA/Federal Reserve schedule exists, so the declared
   model refuses all 521 mornings. This is the single blocker between the run above and a declared-model
   result, and it is a collection task with a named shape: `event-calendar-v1.json` stages one event type and
   says so.
2. **Ratification of F11, F12, F13 and F8** (§3). Four decisions from the coordinator, not four data requests.
3. **F7 / release surprise** — a new source, not a re-read.
4. **The 35 tail sessions** (2026-10-13 → 2026-11-30) cannot carry macro inputs: `MACRO_WINDOW.end` is
   2026-10-12 and the FRED cache stops there with it. Extending it needs `FRED_API_KEY`, which is not present
   in this shell; the store already holds rows to 2026-12-10, so this is a frame rebuild, not a fetch.
5. **A v7 seal** — storage credentials (§4).
6. **`qqq`** — an approved QQQ source, or a decision to keep NAS100 and say so in the package.

## 7. Checks run in this window

- `node backtester/scripts/run_usd_25f_h1_521.js` — 13/13 internal checks, artefact written.
- `node backtester/scripts/run_usd_25f_h1_521.js --check` — reproduces byte for byte.
- `node --test tests/usd_25f_h1_521_run.test.js tests/model_registry_twenty_five_factor.test.js tests/model_comparison.test.js` — 16/16.
- `node --test tests/usd_l1_n8n_cloud_workflows.test.js` — 11/11; the Cloud bundle stays free of the package.
- `node scripts/build_input_status.js` — 9/9 checks; gold 0 → 514 of 521.
- `node scripts/import_h1_evidence.js --check` — 8 bundles valid, `calendar` absent by design.
- `node backtester/packages/USD-L1-25F-H1-v0.1.0/verify.js` — the package's own fixture still reproduces
  `expected.json` after the arithmetic was split into `score` + `decide`, so the split changed no behaviour.
- `node scripts/build_h1_gold_evidence.js --print-summary` — 514 records, 7 excluded, six operands on every
  record, `observed == published` on every record.

## 8. One correction to the previous note

Note 27 §12 measured the gold candidate and left the decision open. It is now decided and implemented: the
gold **factor** input is bound to the approved OANDA proxy, and its provenance is `H1-A03`. The old tape-gap
diagnosis stands unchanged — this note adds a binding, it does not revise a measurement.

