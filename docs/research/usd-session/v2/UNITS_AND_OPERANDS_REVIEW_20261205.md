# The 23 inputs, with units and operand depths: the review copy of U10

2026-12-05 · research only · `FOR_REVIEW_NOT_RATIFIED` · generated from the proposal, rulebook v1 and the retrieval artefact

Version 1 of the rulebook declares twenty-five rows and names the inputs they read, but no unit and no operand
depth for any input (contract U10). This is the table that closes that gap for review. Every cell is derived,
not retyped: the unit, depth, source and declared lag come from the unratified proposal; the calculation is that
input's own transform; the required history joins the depth to the v1 age profile; the timing category is the
retrieval artefact's own availability strength; and the research reference is the v1 rows that ask for the input.

**Reading the timing column.** `verified` means the publication instant itself is verified for that source.
`declared_only` means only a declared lag places the value before the cutoff: it may be used for reconstruction,
and it may never be described as verified. `not_measured_in_retrieval` means the artefact measures the nine
declared H1 inputs only, so this input's clock has not been measured at all.

| # | Input | Unit | Operand depth | Calculation | Required history | Timing category | Research reference |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `vix_level` | index points | 1 observations | read directly, no transform | 1 observations; fred_daily, max 4 business days | declared_only (0 verified / 717 declared) | live.f1-vix-level, risk.vix-level-and-change-at-cutoff, live.f9-dollar-smile, risk.risk-on-off-cross-asset-state (adjudication registered) |
| 2 | `vix_d5_chg` | index points | 6 observations | last value minus the value five observations earlier | 6 observations; fred_daily, max 4 business days | declared_only (0 verified / 707 declared) | live.f1-vix-level, risk.vix-level-and-change-at-cutoff, live.f9-dollar-smile (adjudication registered) |
| 3 | `us_2y_yield` | percent | 1 observations | read directly, no transform | 1 observations; fred_daily, max 4 business days | declared_only (0 verified / 694 declared) | live.f2-us-2y-delta, live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta (adjudication registered) |
| 4 | `us_2y_d5_bps` | basis points | 6 observations | (last minus five back) times 100 | 6 observations; fred_daily, max 4 business days | declared_only (0 verified / 661 declared) | live.f2-us-2y-delta, rates.us-front-end-delta (adjudication registered) |
| 5 | `us_10y_real_yield` | percent | 1 observations | read directly, no transform | 1 observations; fred_daily, max 4 business days | declared_only (0 verified / 694 declared) | live.f4-real-yield-delta (adjudication registered) |
| 6 | `us_10y_real_d5_bps` | basis points | 6 observations | (last minus five back) times 100 | 6 observations; fred_daily, max 4 business days | declared_only (0 verified / 661 declared) | live.f4-real-yield-delta, rates.real-yield-delta (adjudication registered) |
| 7 | `broad_dollar_d1_pct` | percent | 2 observations | one-observation percentage change | 2 observations; fred_daily, max 4 business days | verified (706 verified / 0 declared) | live.f5-dxy-delta (adjudication registered) |
| 8 | `broad_dollar_d5_pct` | percent | 6 observations | five-observation percentage change | 6 observations; fred_daily, max 4 business days | verified (690 verified / 0 declared) | live.f5-dxy-delta (adjudication registered) |
| 9 | `de_2y_yield` | percent | 1 observations | read directly, no transform | 1 observations; bundesbank_daily, max 5 business days | declared_only (0 verified / 725 declared) | live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta (adjudication registered) |
| 10 | `us_de_2y_spread_d5_bps` | basis points | 6 observations | five-observation change of (DGS2 minus BBSIS 2Y), times 100 | 6 observations; derived_spread, max 5 business days | declared_only (0 verified / 661 declared) | live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta (adjudication registered) |
| 11 | `gold_price` | USD per ounce | 1 observations | read directly, no transform | 1 observations; intraday_bar, max 1 business days | declared_only (0 verified / 716 declared) | live.f6-gold-delta (adjudication registered) |
| 12 | `gold_d1_pct` | percent | 2 observations | one-observation percentage change of the cached close | 2 observations; intraday_bar, max 1 business days | declared_only (0 verified / 706 declared) | risk.usd-safe-haven-demand (adjudication registered) |
| 13 | `gold_d5_pct` | percent | 6 observations | five-observation percentage change of the cached close | 6 observations; intraday_bar, max 1 business days | declared_only (0 verified / 704 declared) | live.f6-gold-delta, risk.risk-on-off-cross-asset-state (adjudication registered) |
| 14 | `nasdaq100_price` | index points | 1 observations | read directly, no transform | 1 observations; intraday_bar, max 1 business days | declared_only (0 verified / 716 declared) | live.f10-equity-versus-usd (adjudication registered) |
| 15 | `nasdaq100_d5_pct` | percent | 6 observations | five-observation percentage change of the cached close | 6 observations; intraday_bar, max 1 business days | declared_only (0 verified / 704 declared) | live.f10-equity-versus-usd, risk.risk-on-off-cross-asset-state (adjudication registered) |
| 16 | `usdjpy_d1_pct` | percent | 2 observations | one-observation percentage change | 2 observations; fred_daily, max 4 business days | verified (706 verified / 0 declared) | risk.usd-safe-haven-demand (adjudication registered) |
| 17 | `usdchf_d1_pct` | percent | 2 observations | one-observation percentage change | 2 observations; fred_daily, max 4 business days | verified (706 verified / 0 declared) | risk.usd-safe-haven-demand (adjudication registered) |
| 18 | `fx_eurusd_momentum_1s_pct` | percent | 1 sessions | one-session percentage change of the EUR/USD H1 close | 1 sessions; intraday_bar, max 1 business days | not measured in retrieval | fx.usd-session-momentum (adjudication registered) |
| 19 | `fx_eurusd_momentum_5s_pct` | percent | 5 sessions | five-session percentage change of the EUR/USD H1 close | 5 sessions; intraday_bar, max 1 business days | not measured in retrieval | fx.usd-session-momentum (adjudication registered) |
| 20 | `fx_overnight_range_position` | dimensionless | 1 sessions | (close minus low) divided by (high minus low), requiring a positive span | 1 sessions; intraday_bar, max 1 business days | not measured in retrieval | fx.usd-overnight-range-position (adjudication registered) |
| 21 | `fx_overnight_range_pips` | pips | 1 sessions | high minus low of the same window | 1 sessions; intraday_bar, max 1 business days | not measured in retrieval | fx.usd-overnight-range-position (adjudication registered) |
| 22 | `fx_eurusd_volatility_120h_pct` | percent | 120 observations | realised volatility of hourly log returns over 120 observations, unannualised | 120 observations; intraday_bar, max 1 business days | not measured in retrieval | fx.usd-session-volatility-regime (adjudication registered) |
| 23 | `fx_eurusd_volatility_ratio_60s` | dimensionless ratio | 60 observations | short-window realised volatility divided by a longer window of the same returns | 60 observations; intraday_bar, max 1 business days | not measured in retrieval | fx.usd-session-volatility-regime, data.quality-gate-for-abstention (adjudication registered) |

**Counts.** 23 inputs, 25 factors, 7 distinct units.
Timing: declared_only 13, verified 4, not_measured_in_retrieval 6.

## What this table does not establish

- that any unit or operand depth is ratified: the table is the review copy of an unratified proposal
- that a value is verified merely because a declared lag places it before the cutoff: the timing column keeps the two apart per input
- that a factor's sign is validated at this horizon: every sign is a mechanism or a structural identity, never a measured edge

## Where each cell comes from

- proposal: `data/usd-layer1-inputs/model-candidate-v2-proposal.json`
- rulebook_v1: `config/usd_l1_factor_rulebook_v1.json`
- retrieval: `data/usd-layer1-backtester/input-retrieval-v1.json`
- adjudication: `data/research/usd-session/final-adjudication-manifest.json`

Rebuild and check: `node scripts/build_usd_l1_units_and_operands.js [--check]`. The draft rulebook that carries this
table is `config/usd_l1_factor_rulebook_v2_draft.json`; it is marked `DRAFT_UNAPPROVED_NOT_FROZEN` and
`engine_consumable: false`, and the engine keeps reading `config/usd_l1_factor_rulebook_v1.json`.
