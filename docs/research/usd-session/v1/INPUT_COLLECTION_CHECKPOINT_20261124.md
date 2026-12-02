# USD 25-factor Layer 1 — input collection checkpoint (2026-11-24)

Research only. This document is the contract and architecture checkpoint for the separate n8n workflow that
collects and stores the inputs the selected USD 25-factor Layer 1 needs on each backtest morning. Nothing here is a
strategy result, a directional call or an edge claim, and no backtest has been launched.

State of the milestone, in the four classes that are kept apart on purpose:

| Class | State |
| --- | --- |
| Software built | the contract and window artefacts and their builder (`npm run input:contract`, `npm run input:contract:check`); the additive migration for provenance columns and the run/package tables |
| Workflow deployed | **not yet**: no n8n workflow has been created for this milestone, so there is no workflow ID or URL to give the designer |
| Data collected | **none**: no observation has been written to Supabase by this path, and the H1 acquisition of 2026-11-20 is a separate, earlier pass |
| Packages ready | **0 of 521**: no per-day package exists for the two-year window |

What this checkpoint adds:

| Artefact | What it holds | Command |
| --- | --- | --- |
| `data/usd-layer1-inputs/contract-v1.json` | 25 factor rows → 23 book fields / 9 H1 inputs → 17 underlying series, the age policy per field, and 12 named unresolved items | `npm run -s input:contract:check` |
| `data/usd-layer1-inputs/window-v1.json` | the explicit two-year window, all 521 eligible sessions with their 05:00 London cutoff and endpoint, and the pre-window collection start | same command |
| `supabase/migrations/20261124_usd_l1_input_observations.sql` | provenance columns on the existing warehouse, plus `usd_l1_input_runs` and `usd_l1_input_packages` | apply in the Supabase SQL editor |

## 1. The executable model and the contract it reads

Two contracts exist for the same 25 rows. Neither is the other, and this milestone does not silently pick one.

| Key | Contract | Where it lives | What the engine reads | Status |
| --- | --- | --- | --- | --- |
| `usd_candidate_25f_v1` | `usd-l1-factor-rulebook-v1.0.0` + `usd-l1-decision-rules-v1.0.0` | `config/usd_l1_factor_rulebook_v1.json`, `config/usd_l1_decision_rules_v1.json` | 23 prepared fields with an age profile per field, consumed by `backtester/lib/usd_layer1_backtester/engine_v1.js` via `factor_rulebook_v1.js`; snapshots built by `inputs.js` from a macro as-of frame plus hourly tapes | `FROZEN_EXPERIMENTAL`; `CONFIG_BLOCKED` as a scoring identity |
| `usd_l1_25f_h1` | `USD-L1-25F-H1-v0.1.0` | `backtester/packages/USD-L1-25F-H1-v0.1.0/{inputs,rows}.json` | 9 source series with units, operand depth, freshness and publication clocks, consumed by `lib/layer1_backtesting/h1_candidate.js#buildH1Model` | `FROZEN_H1_HYPOTHESIS`, `scored: false`; 0 of 725 mornings eligible |

Both declare the same 25 factor ids in the same order, which the builder asserts. They do **not** declare the same
inputs: the book has 23 prepared fields, H1 has 9 source series, and on individual rows they disagree (the book reads
`fx.usd-session-momentum` from the EUR/USD tape; the H1 package names the ICE fixing for the same row).

Consequence for collection: store the **underlying series once**, assemble prepared values per contract version, and
report readiness per contract. Never pool the two into one denominator (U1).

Both engines consume **prepared** values: the book reads `us_2y_d5_bps`, not raw DGS2 prints, and H1's evidence
bundle carries the transform in `value` plus the raw observations in `operands`. Collection therefore stores raw
observations with clocks and provenance, and one package per day carries the prepared value *and* the operand
history behind it.

## 2. The 25 factors, mapped

`state` is this artefact's verdict on whether the required series can be built today:
`collectable` (fetchable now), `blocked` (a named series is licensed, not implemented or only an ignored cache),
`excluded` (the book itself declines the factor), `unmeasurable` (the book declares no source).

| # | Factor | Role | Book fields | H1 input | Series | State |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `live.f1-vix-level` | direction | `vix_level`, `vix_d5_chg` | `vix` | `cboe_vix_close` | collectable |
| 2 | `risk.vix-level-and-change-at-cutoff` | counted_elsewhere | `vix_level`, `vix_d5_chg` | `vix` | `cboe_vix_close` | collectable |
| 3 | `live.f2-us-2y-delta` | direction | `us_2y_d5_bps`, `us_2y_yield` | `front` | `h15_dgs2` | collectable |
| 4 | `live.f3-us-de-2y-spread-delta` | counted_elsewhere | `us_de_2y_spread_d5_bps`, `us_2y_yield`, `de_2y_yield` | `spread` | `derived_us_de_2y_spread`, `h15_dgs2`, `bundesbank_bbsis_2y` | collectable |
| 5 | `live.f4-real-yield-delta` | direction | `us_10y_real_d5_bps`, `us_10y_real_yield` | `real` | `treasury_real_yield_10y` | collectable |
| 6 | `rates.us-front-end-delta` | counted_elsewhere | `us_2y_d5_bps` | `front` | `h15_dgs2` | collectable |
| 7 | `rates.relative-front-end-delta` | direction | `us_de_2y_spread_d5_bps`, `us_2y_yield`, `de_2y_yield` | `spread` | `derived_us_de_2y_spread`, `h15_dgs2`, `bundesbank_bbsis_2y` | collectable |
| 8 | `rates.real-yield-delta` | counted_elsewhere | `us_10y_real_d5_bps` | `real` | `treasury_real_yield_10y` | collectable |
| 9 | `rates.term-premium-and-curve` | excluded | none | - | - | excluded |
| 10 | `rates.credit-spread-delta` | excluded | none | - | - | excluded |
| 11 | `live.f5-dxy-delta` | direction | `broad_dollar_d5_pct`, `broad_dollar_d1_pct` | `broad` | `h10_broad_dollar` | collectable |
| 12 | `live.f6-gold-delta` | direction | `gold_d5_pct`, `gold_price` | `gold` | `xauusd_h1_tape` | blocked (U2, U5) |
| 13 | `live.f9-dollar-smile` | counted_elsewhere | `vix_level`, `vix_d5_chg` | - | `cboe_vix_close` | collectable |
| 14 | `live.f10-equity-versus-usd` | direction | `nasdaq100_d5_pct`, `nasdaq100_price` | `qqq` | `nasdaq100_h1_tape` | blocked (U4, U5) |
| 15 | `live.f7-economic-surprise` | event_missing | none | - | - | unmeasurable (U7) |
| 16 | `live.f8-fed-bias` | direction | none | - | `fomc_statement_archive` | collectable |
| 17 | `macro.release-surprise-at-first-print` | event_missing | none | - | - | unmeasurable (U7) |
| 18 | `fx.usd-session-momentum` | direction | `fx_eurusd_momentum_1s_pct`, `fx_eurusd_momentum_5s_pct` | `ice` | `eurusd_h1_tape` | blocked (U5) |
| 19 | `fx.usd-overnight-range-position` | direction | `fx_overnight_range_position`, `fx_overnight_range_pips` | - | `eurusd_h1_tape` | blocked (U5) |
| 20 | `fx.usd-session-volatility-regime` | inactive | `fx_eurusd_volatility_ratio_60s`, `fx_eurusd_volatility_120h_pct` | - | `eurusd_h1_tape` | blocked (U5) |
| 21 | `risk.usd-safe-haven-demand` | direction | `gold_d1_pct`, `usdjpy_d1_pct`, `usdchf_d1_pct` | - | `xauusd_h1_tape`, `h10_usdjpy`, `h10_usdchf` | blocked (U2, U5, U8) |
| 22 | `risk.risk-on-off-cross-asset-state` | counted_elsewhere | `vix_level`, `nasdaq100_d5_pct`, `gold_d5_pct` | `vix` | `cboe_vix_close`, `nasdaq100_h1_tape`, `xauusd_h1_tape` | blocked (U2, U4, U5) |
| 23 | `calendar.known-releases-between-cutoff-and-endpoint` | calendar_window | none | `calendar` | `us_release_schedule` | blocked (U6) |
| 24 | `calendar.days-since-and-until-high-impact-events` | calendar_window | none | `calendar` | `us_release_schedule` | blocked (U6) |
| 25 | `data.quality-gate-for-abstention` | gate | `fx_eurusd_volatility_ratio_60s` | - | `eurusd_h1_tape` | blocked (U5) |

Totals: 11 collectable, 10 blocked, 2 excluded, 2 unmeasurable. **Seventeen series are not a claim of seventeen
covered factors**, and nine H1 series are not a claim of nine covered factors: the artefact joins series to factor
rows explicitly, and 7 rows read no market field at all.

### The 17 underlying series

| Series | Source | Units | Frequency | Lookback | Reachability |
| --- | --- | --- | --- | --- | --- |
| `cboe_vix_close` | Cboe `VIX_History.csv` | index points | daily | 6 | fetchable |
| `h15_dgs2` | Fed H.15 data download, `RIFLGFCY02_N.B` | percent | daily | 6 | fetchable |
| `treasury_real_yield_10y` | US Treasury real yield curve, 10 Yr (publisher of record, H1-A02) | percent | daily | 6 | fetchable |
| `bundesbank_bbsis_2y` | Bundesbank BBSIS Svensson 2.0-year | percent | daily | 6 | fetchable |
| `derived_us_de_2y_spread` | derived from the two legs | bp over 5 common dates | daily | 6 | fetchable |
| `h10_broad_dollar` | Fed H.10 memo row 1) BROAD | index points | daily values, weekly release | 6 | fetchable |
| `h10_usdjpy` | Fed H.10 Japan row | JPY per USD | daily values, weekly release | 2 | not implemented (U8) |
| `h10_usdchf` | Fed H.10 Switzerland row | CHF per USD | daily values, weekly release | 2 | not implemented (U8) |
| `nasdaq_qqq_official_close` | Nasdaq quote API | USD per share | daily | 6 | fetchable |
| `nasdaq100_h1_tape` | ignored cache `backtester/tmp/oanda_nas100_usd_h1.csv` | index points | hourly | 6 | cached absent (U5) |
| `xauusd_h1_tape` | ignored cache `backtester/tmp/oanda_xau_usd_h1.csv` | USD per ounce | hourly | 6 | cached absent (U2, U5) |
| `lbma_gold_pm_usd` | LBMA / IBA | USD per ounce | daily | 6 | licensed (U2) |
| `ice_dxy_0500_fixing` | ICE | index points | daily 05:00 fixing | 2 | licensed (U3) |
| `eurusd_h1_tape` | ignored EUR/USD hourly cache | USD per EUR | hourly | 120 | cached absent (U5) |
| `us_release_schedule` | BLS + BEA + Fed | release count | event | 5 families | partial (U6) |
| `fomc_statement_archive` | Fed, 23 statements 2024-01-31..2026-10-28 | hawkish/dovish shift | event | 1 | archived |
| `us_economic_surprise` | none | undefined | event | - | absent (U7) |

## 3. What is unresolved, precisely

Twelve items, each with what is open, why it matters and the action that closes it. The full text is in
`contract-v1.json#unresolved`; this is the index.

| Id | Scope | In one line | Closes with |
| --- | --- | --- | --- |
| U1 | contract | the book's 23 fields and H1's 9 series are different vocabularies, and they disagree on individual rows | owner names the headline denominator; collection stores the union meanwhile |
| U2 | series | gold is two instruments: an XAU/USD hourly tape (book) and the LBMA PM auction (H1) | IBA licence + tape re-acquisition, stored under separate keys |
| U3 | series | the ICE DXY 05:00 fixing is licensed and absent | ICE sample and licence, or the input stays absent |
| U4 | series | Nasdaq-100 index (book) is not the QQQ official close (H1) | collect both, label each |
| U5 | collection | NAS100, XAU/USD and EUR/USD hourly tapes exist only in an ignored cache; the vol feature needs 120 bars | re-acquire the tapes into `historical_price_series` with retrieval clocks |
| U6 | rule | calendar freshness measured on the observation clock cannot pass for a schedule published weeks ahead; only FOMC is archived | a versioned rule decision plus the BLS/BEA schedules |
| U7 | source | economic surprise at first print has no source reaching 05:00 | a first-print archive with clocks, or the rows stay unmeasurable |
| U8 | code | the H.10 parser handles the BROAD row only | add USD/JPY and USD/CHF row parsers |
| U9 | calendar | the session contract excludes no holidays, so the window contains days with no prints | owner decision, before any package count is published |
| U10 | contract | the book declares no unit and no operand depth per field (H1 declares both) | add `unit` and `operand_depth` to the rulebook in a versioned change |
| U11 | window | the 30-day collection lead is derived, not declared | ratified here; revisit if a longer lookback is added |
| U12 | storage | the warehouse has no publication or retrieval clock on an observation | apply `20261124_usd_l1_input_observations.sql` before the first run |

## 4. The two-year window

The brief moved from three years to two, and on 2026-12-01 the owner fixed the bounds at 1 December 2024 to
30 November 2026 (data gatherer confirmed specification v0.1.2, `period.mode = FIXED_RANGE`). The default in
`input_preparation.sessionWindow` is still three, so the period is written out explicitly rather than left to a
default.

| Field | Value |
| --- | --- |
| Requested start | `2024-12-01` (a Sunday; the first eligible session is Monday `2024-12-02`) |
| Requested end | `2026-11-30` (a Monday session) |
| Calendar days | **730** |
| Eligible sessions | **521**, every Monday to Friday in the range |
| Cutoff | 05:00 `Europe/London`, recorded per session as UTC and solved per date, never a fixed offset |
| Endpoint | 05:00 London on the next local date; every session is exactly 24 hours |
| Holiday exclusions | **0**, matching the declared session contract; adding them is an owner decision (U9) |
| Collection start | `2024-11-04`, 30 calendar days before the first session, so day one has complete lookbacks |

The requested period is **not** the research panel, and it is **not** the dates whose outcomes exist. The panel
(`data/usd-layer1-backtester/run-v1.json`) holds 725 mornings from `2024-01-02` to `2026-10-12`; 486 requested
sessions appear in it and 35 requested sessions (`2026-10-13` to `2026-11-30`) have no committed outcome yet.
Those 35 stay in the period and are published as a named collection task. The 521 sessions whose outcomes are
committed are published separately as an `Available-data preview`, with its own label and never used as the
reporting period. Only the dates are shared with the panel; every package is assembled from stored observations,
and no panel value is reused as an input.

## 5. Components this can reuse

| Component | What it already gives | What is missing |
| --- | --- | --- |
| `lib/layer1_backtesting/h1_acquire.js` | fetch plans, parsers and clock policy for VIX, DGS2, DFREAL, H.10 BROAD, Bundesbank, Nasdaq QQQ, LBMA; `mergeObservations` keeps the first publication of a date; `fetchPlan(key, {from,to})` already takes a range | it writes JSON bundles to disk, not rows to Supabase; no H.10 USD/JPY or CHF parser (U8) |
| `lib/layer1_backtesting/input_preparation.js` | `normaliseContract`, `sessionFor`, `sessionWindow({start,end})`, `loadBundle`, `prepareInputs` | loads bundles from disk; the Supabase-backed assembler has to build the same `prepared` shape from rows |
| `lib/layer1_backtesting/input_validation.js` | `evaluateCell({contract, session, record})` and `validateInputs({prepared})`; seven rungs, named codes, no gap fill | nothing: this is the checker, reused unchanged |
| `lib/layer1_backtesting/h1_evidence.js` | `MIN_OPERANDS` per input and bundle validation | nothing |
| `lib/layer1_backtesting/h1_candidate.js` | `buildH1Model` proves the engine can consume a validated package for a day | it reads the committed package, not Supabase |
| `backtester/importers/fred`, `germany_2y`, `qqq`, `gold`, `usd_events` | working FRED/Bundesbank/QQQ/events importers that upsert into the generic warehouse with a source manifest and `revision_tag` | they target `historical_*` tables without publication/retrieval clocks (U12); the gold importer reads FRED `GOLDAMGBD228NLBM`, which is the LBMA PM series, not the tape |
| `backtester/sql/003_generic_historical_warehouse.sql` | `historical_source_manifests`, `historical_macro_series`, `historical_price_series`, `historical_economic_events` with stable unique keys | provenance columns, added by the new migration |
| `scripts/acquire_oanda_h1_series.js`, `lib/usd_layer1_backtester/recovered_inputs.js` | the acquisition route and feature definitions for the hourly tapes | the tapes themselves are ignored caches (U5) |

## 6. Supabase storage

Existing tables are extended, not replaced. The new migration adds five nullable columns to each observation table
(`published_at_utc`, `received_at_utc`, `publication_basis`, `source_reference`, `content_sha256`) and two tables:

| Table | Key | What it guarantees |
| --- | --- | --- |
| `historical_macro_series`, `historical_price_series`, `historical_economic_events` | existing `(series_key / instrument_key, observed_at, source_manifest_id, revision_tag)` | a rerun upserts rather than duplicating; a distinct vintage stays distinct |
| `usd_l1_input_runs` | `run_key` unique (contract + model + window + collection start) | rerunning a plan updates one run row; readiness and blocker counts live with the run |
| `usd_l1_input_packages` | `(contract_version, session_date, package_sha256)` unique, plus `package_key` for retrieval | a blocked package is stored, never dropped; a different payload for the same day is a new row, so history is not overwritten |
| `usd_l1_input_packages_current` | view, latest per contract and session | the engine reads the latest package without losing the earlier one |

`received_at_utc` stays null on every backfilled row: a historical download is **not** a receipt, and the migration
says so in the column comment. Eligibility does not require a receipt — `input_validation.js` deliberately does not
make `received_at_utc` a rung — but it does require that the reconstructed publication clock is at or before the
cutoff, which is what `publication_basis` records.

Nothing here is readable with the publishable key: `revoke all ... from public, anon, authenticated` is applied to
the run and package tables, so neither raw licensed data nor credentials can reach the public dashboard.

## 7. The n8n workflow

One new workflow, separate from the backtest controller and from every live workflow. It is not built yet; this is
the structure the slice will implement.

| Item | Value |
| --- | --- |
| Name | `USD Layer 1 - input collection` |
| Trigger | Execute Sub-workflow (called by the job that owns the run) plus manual, `active: false` until the slice is proven |
| Input | `{ contract_version, window_start, window_end, collection_start, run_key }`, all taken from `window-v1.json` |
| Nodes | plan range → fetch per series (HTTP Request, one pipeline per source) → normalise to observation rows → upsert observations (service role) → assemble per session → check with `evaluateCell` → persist packages → return the manifest |
| Output | the run manifest: run id and key, contract and model versions, window and calendar hash, per-day readiness and blocked reasons, package ids and hashes, totals (eligible / ready / blocked), and a documented pagination handle for package retrieval |
| Writes | `historical_*` rows, `usd_l1_input_runs`, `usd_l1_input_packages` only |
| Never writes | `market_snapshots`, any trading or dispatcher table, any outcome or score |
| Credentials | read from the existing local credential store; no key is placed in a workflow export or a dashboard file |

The backtest engine keeps its own "Required inputs" node. Its supplier is this workflow, not the reverse: the engine
asks for a package by `package_key`, and never collects anything itself.

## 8. The slice that comes next, and the proofs it must produce

Scope: one source-to-package path end to end — VIX (Cboe) → Supabase → one morning package → checker → workflow
output — before any expansion across 521 sessions.

| Proof | How it is shown |
| --- | --- |
| A complete package passes | only if a genuine complete day exists; if none does, this is said plainly and a labelled fixture exercises the passing software path without counting toward readiness |
| Missing or late data blocks a package | remove one operand and one publication clock; the package must be stored as `blocked` with the named code, never filled |
| A rerun does not duplicate | run the same batch twice: identical row counts and the same `package_sha256`, and no second package row |
| An interrupted collection resumes | stop after a partial fetch, rerun, and show the earlier rows are reused rather than re-fetched or duplicated |
| The engine can retrieve the package | `h1_candidate.buildH1Model` consumes the stored package for a day and returns its own decision, with the package hash it read |

Nothing in that list has been claimed yet. When the slice is built it is reported on its own, before the full
two-year collection starts.

## 9. The designer's side

Nothing to publish yet, and that is deliberate: there is no workflow ID, no endpoint and no status file until the
slice exists. When it does, the handover is the workflow ID and URL, the output/status schema, a status artefact
built from the run and package tables (counts, blockers, verification timestamps), and the refresh instructions —
with the service-role key never leaving the collection side and no raw licensed series in the published status.

The approved dashboard navigation and layout are untouched by this milestone: no HTML, CSS or panel code changed.

## 10. Verification run 2026-11-24

| Command | Exit | Result |
| --- | --- | --- |
| `npm run -s input:contract:check` | 0 | `contract-v1.json` and `window-v1.json` both match a rebuild (8 + 9 checks, 0 failed) |
| `node --test tests/usd_l1_input_contract.test.js` | 0 | 13 of 13 pass |
| `npm run -s test:usd-session` | 0 | 146 of 146 pass |
| `npm run -s input:status:check` | 0 | rebuilds because it fingerprints the screen payload; every figure is unchanged (blocked, 0 of 725 ready, six checks passed) |
| `npm run -s screen:backtesting:check` | 0 | rebuilt for this document's entry in the identity scan; digest recorded in the pull request, not here |

Research only. No live path, model rule, approved UI or trading table was touched.
