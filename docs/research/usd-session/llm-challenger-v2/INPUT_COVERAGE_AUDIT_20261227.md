# USD LLM Analysis Challenger V2 - input coverage audit, 2026-12-27

Status: DIAGNOSTIC_ONLY, research only. No paid request was made, no model was called, no rule, weight,
threshold or engine was touched, and no measured figure in the report, the results file or the dashboard was
changed.

Branch `research/usd-llm-challenger-v1-20261227`, worktree
`D:/trading-agent-dashboard-codex/.local/worktrees/usd-llm-challenger-v1`.

This note answers the request that followed the independent finding that only 29 of the 64 purchased mornings
carried all 24 numerical fields: audit the actual payload for every newly selected test day against the original
25-factor adjudication, reconcile it with the Data Gatherer, report complete and incomplete coverage separately,
continue the conviction-band and factor-utilisation work on the assessments already purchased, and return the
matrix, the remaining data requirements and a proposed expanded scope for approval.

- **Audit file** (machine-readable, every day and every factor):
  `data/usd-layer1-inputs/usd-llm-challenger-v2-input-coverage-v1.json`, schema
  `usd-l1-llm-challenger-v2-input-coverage-v1`, 176,027 bytes, sha256
  `b9613ae1a50462473a1483412cd1223c785d5bdc23efae87831d06cb9442a372`.
- **Builder**: `scripts/audit_usd_llm_challenger_v2_inputs.js`; `--check` rebuilds the file byte for byte;
  `--gatherer-pack <fields-24-candidate.json>` is a read-only diagnostic against the Data Gatherer's private
  phase 20 field pack and writes nothing.
- **Tests**: `tests/usd_llm_challenger_v2_input_coverage.test.js`, 14 tests.
- Everything committed is rebuilt from committed files alone: the two packs, the two selections, the
  implementation requirements, the rulebook, the factor collection table, the compare record, the report, the
  dataset v12 seal record and the Phase 22 results. No network, no credential and no private tape is read.

## 1. What the payload held

| pack | mornings | cells (24 x mornings) | supplied | missing | density | complete 24/24 | with a gap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V2, purchased (execution 8308) | 64 | 1,536 | 1,400 | 136 | 91.15% | 29 | 35 |
| ladder, proposed and paused (NOT_RUN) | 41 | 984 | 899 | 85 | 91.36% | 20 | 21 |

The independent finding is confirmed exactly: **29 of 64 complete, 136 cells absent**. The ladder pack, which is
the already-built payload of the paused further request, is no better: **20 of 41 complete, 85 cells absent**.

**Missing is not stale.** Every supplied reading sits inside its own declared age bound in both packs (0 over
bound). The oldest supplied ages are four business days for the broad-dollar and USD-cross fields (bound 4) and
for the two-year legs (bound 5 for the derived spread). The shortfall is absent evidence, never an old number.

### The gaps by source family

| group | fields | V2 missing cells | ladder missing cells |
| --- | --- | --- | --- |
| broad dollar and the USD crosses | `broad_dollar_d5_pct`, `broad_dollar_d1_pct`, `usdjpy_d1_pct`, `usdchf_d1_pct` | 116 | 72 |
| VIX five-session change | `vix_d5_chg` | 5 | 5 |
| session momentum | `fx_eurusd_momentum_1s_pct`, `fx_eurusd_momentum_5s_pct`, `fx_usdjpy_momentum_1s_pct` | 7 | 7 |
| equity proxy | `nasdaq100_price`, `nasdaq100_d5_pct` | 8 | 1 |

### What the payload carries instead of a number

- `release_calendar_staged`: one boolean per morning, true on 60 of 64 (false on S17, S32, S45, S59) and on all
  41 ladder mornings. No release identity, time, window or day count travels.
- `fed_bias_at_cutoff`: a labelled object on all 64 and all 41 mornings (available, shift, bias, score,
  age_calendar_days). On the 64: shifts no_change 42, hawkish_shift 12, dovish_shift 10; biases hawkish 36,
  neutral 13, dovish 15; score range -4 to 6; age 0 to 47 calendar days. On the 41: every morning is
  `no_change` and `hawkish`, score 5 (23) or 6 (18), age 0 to 41 calendar days. It is not one of the 24 fields.

### Per field

"obs" is the `observations_required` of the declared implementation requirements; the age bound is the declared
profile and its maximum age in business days (`config/usd_l1_factor_rulebook_v1.json#age_profiles`).

| field | obs | age bound | V2 64 supplied | V2 64 missing | ladder 41 supplied | ladder 41 missing | read by |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `vix_level` | 1 | fred_daily, 4 bd | 64/64 | 0 | 41/41 | 0 | live.f1-vix-level, risk.vix-level-and-change-at-cutoff, live.f9-dollar-smile, risk.risk-on-off-cross-asset-state |
| `us_2y_d5_bps` | 6 | fred_daily, 4 bd | 64/64 | 0 | 41/41 | 0 | live.f2-us-2y-delta, rates.us-front-end-delta |
| `us_de_2y_spread_d5_bps` | 6 | derived_spread, 5 bd | 64/64 | 0 | 41/41 | 0 | live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta |
| `us_10y_real_d5_bps` | 6 | fred_daily, 4 bd | 64/64 | 0 | 41/41 | 0 | live.f4-real-yield-delta, rates.real-yield-delta |
| `broad_dollar_d5_pct` | 6 | fred_daily, 4 bd | 35/64 | 29 | 23/41 | 18 | live.f5-dxy-delta |
| `us_2y_yield` | 1 | fred_daily, 4 bd | 64/64 | 0 | 41/41 | 0 | live.f2-us-2y-delta, live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta |
| `us_10y_real_yield` | 1 | fred_daily, 4 bd | 64/64 | 0 | 41/41 | 0 | live.f4-real-yield-delta |
| `de_2y_yield` | 1 | bundesbank_daily, 5 bd | 64/64 | 0 | 41/41 | 0 | live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta |
| `broad_dollar_d1_pct` | 2 | fred_daily, 4 bd | 35/64 | 29 | 23/41 | 18 | live.f5-dxy-delta |
| `vix_d5_chg` | 6 | fred_daily, 4 bd | 59/64 | 5 | 36/41 | 5 | live.f1-vix-level, risk.vix-level-and-change-at-cutoff, live.f9-dollar-smile |
| `fx_eurusd_momentum_1s_pct` | 2 | intraday_bar, 1 bd | 63/64 | 1 | 40/41 | 1 | fx.usd-session-momentum |
| `fx_eurusd_momentum_5s_pct` | 6 | intraday_bar, 1 bd | 59/64 | 5 | 36/41 | 5 | fx.usd-session-momentum |
| `fx_eurusd_volatility_120h_pct` | 120 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | fx.usd-session-volatility-regime |
| `fx_eurusd_volatility_ratio_60s` | 120 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | fx.usd-session-volatility-regime, data.quality-gate-for-abstention |
| `fx_overnight_range_pips` | 1 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | fx.usd-overnight-range-position |
| `fx_overnight_range_position` | 1 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | fx.usd-overnight-range-position |
| `fx_usdjpy_momentum_1s_pct` | 2 | intraday_bar, 1 bd | 63/64 | 1 | 40/41 | 1 | fx.usd-session-momentum |
| `gold_price` | 1 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | live.f6-gold-delta |
| `gold_d1_pct` | 2 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | risk.usd-safe-haven-demand |
| `gold_d5_pct` | 6 | intraday_bar, 1 bd | 64/64 | 0 | 41/41 | 0 | live.f6-gold-delta, risk.risk-on-off-cross-asset-state |
| `nasdaq100_price` | 1 | intraday_bar, 1 bd | 62/64 | 2 | 41/41 | 0 | live.f10-equity-versus-usd |
| `nasdaq100_d5_pct` | 6 | intraday_bar, 1 bd | 58/64 | 6 | 40/41 | 1 | live.f10-equity-versus-usd, risk.risk-on-off-cross-asset-state |
| `usdjpy_d1_pct` | 2 | fred_daily, 4 bd | 35/64 | 29 | 23/41 | 18 | risk.usd-safe-haven-demand |
| `usdchf_d1_pct` | 2 | fred_daily, 4 bd | 35/64 | 29 | 23/41 | 18 | risk.usd-safe-haven-demand |

## 2. Day by day

The full 64-row and 41-row matrices, with the supplied count and the missing field names on every row, are
`packs.v2_purchased.session_matrix` and `packs.ladder_proposed.session_matrix` in the audit file. The mornings
with a gap, and nothing else, are listed here.

### V2 purchased: the 35 mornings with a gap (the other 29 are complete)

| session | date | missing | fields absent |
| --- | --- | --- | --- |
| S01 | 2025-11-03 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S05 | 2025-08-25 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S06 | 2024-12-19 | 4 | vix_d5_chg, fx_eurusd_momentum_1s_pct, fx_eurusd_momentum_5s_pct, fx_usdjpy_momentum_1s_pct |
| S10 | 2025-07-10 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S11 | 2025-10-08 | 1 | nasdaq100_d5_pct |
| S13 | 2026-08-03 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S14 | 2025-02-21 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S15 | 2026-03-23 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S19 | 2025-01-07 | 2 | vix_d5_chg, fx_eurusd_momentum_5s_pct |
| S20 | 2026-03-09 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S23 | 2025-12-15 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S24 | 2026-10-05 | 5 | broad_dollar_d5_pct, broad_dollar_d1_pct, nasdaq100_d5_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S25 | 2025-11-28 | 6 | broad_dollar_d5_pct, broad_dollar_d1_pct, nasdaq100_price, nasdaq100_d5_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S27 | 2025-02-28 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S28 | 2026-01-05 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S30 | 2025-04-04 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S31 | 2025-03-31 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S34 | 2024-12-20 | 6 | broad_dollar_d5_pct, broad_dollar_d1_pct, vix_d5_chg, fx_eurusd_momentum_5s_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S38 | 2026-08-31 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S39 | 2025-03-03 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S40 | 2025-01-21 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S42 | 2026-04-01 | 2 | nasdaq100_price, nasdaq100_d5_pct |
| S44 | 2026-03-20 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S47 | 2024-12-23 | 6 | broad_dollar_d5_pct, broad_dollar_d1_pct, vix_d5_chg, fx_eurusd_momentum_5s_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S49 | 2026-11-06 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S51 | 2026-04-20 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S54 | 2025-09-22 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S55 | 2025-05-26 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S56 | 2025-10-03 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S58 | 2025-03-24 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S59 | 2025-01-02 | 2 | vix_d5_chg, fx_eurusd_momentum_5s_pct |
| S60 | 2025-02-17 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S61 | 2026-04-08 | 1 | nasdaq100_d5_pct |
| S62 | 2025-04-25 | 5 | broad_dollar_d5_pct, broad_dollar_d1_pct, nasdaq100_d5_pct, usdjpy_d1_pct, usdchf_d1_pct |
| S64 | 2025-09-19 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |

Complete 29: S02, S03, S04, S07, S08, S09, S12, S16, S17, S18, S21, S22, S26, S29, S32, S33, S35, S36, S37, S41,
S43, S45, S46, S48, S50, S52, S53, S57, S63.

### Ladder proposed (NOT_RUN): the 21 mornings with a gap (the other 20 are complete)

| session | date | missing | fields absent |
| --- | --- | --- | --- |
| L04 | 2026-11-13 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L05 | 2026-10-05 | 9 | broad_dollar_d5_pct, broad_dollar_d1_pct, vix_d5_chg, fx_eurusd_momentum_1s_pct, fx_eurusd_momentum_5s_pct, fx_usdjpy_momentum_1s_pct, nasdaq100_d5_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L07 | 2026-10-09 | 6 | broad_dollar_d5_pct, broad_dollar_d1_pct, vix_d5_chg, fx_eurusd_momentum_5s_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L09 | 2026-11-27 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L11 | 2026-10-07 | 2 | vix_d5_chg, fx_eurusd_momentum_5s_pct |
| L12 | 2026-11-09 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L14 | 2026-11-06 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L17 | 2026-10-12 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L18 | 2026-10-30 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L19 | 2026-11-23 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L20 | 2026-10-16 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L21 | 2026-10-26 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L26 | 2026-10-08 | 2 | vix_d5_chg, fx_eurusd_momentum_5s_pct |
| L31 | 2026-10-13 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L32 | 2026-10-23 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L34 | 2026-11-02 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L35 | 2026-10-06 | 2 | vix_d5_chg, fx_eurusd_momentum_5s_pct |
| L36 | 2026-10-19 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L37 | 2026-11-30 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L40 | 2026-11-16 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |
| L41 | 2026-11-20 | 4 | broad_dollar_d5_pct, broad_dollar_d1_pct, usdjpy_d1_pct, usdchf_d1_pct |

Complete 20: L01, L02, L03, L06, L08, L10, L13, L15, L16, L22, L23, L24, L25, L27, L28, L29, L30, L33, L38, L39.

## 3. Factor by factor

The 25 factor sections of the research adjudication, against the rulebook
(`config/usd_l1_factor_rulebook_v1.json`) and the committed implementation requirements, fall into five states:

| state | factors | what it means |
| --- | --- | --- |
| numeric_complete | 7 | every numeric field the factor reads is supplied on every morning of both packs |
| numeric_partial | 5 | the factor reads numeric fields and at least one cell is missing |
| consolidated_into_another_factor | 6 | legitimately consolidated: the rulebook marks the row `counted_elsewhere`, so it carries no vote or reading of its own and names data another factor already owns |
| context_flag_only | 3 | represented only by a contextual flag or labelled object, not by one of the 24 fields |
| no_operational_representation | 4 | no numeric field and no contextual flag: excluded by the rulebook or event-missing |

In short: **16 factor rows carry numeric fields** (7 complete on both packs, 5 with at least one missing cell), **6
are consolidated duplicates** of another factor and are not missing evidence, **3 travel only as a context flag**,
and **4 have no operational representation at all**. One mapping difference is recorded rather than hidden: the
payload lists `fx_usdjpy_momentum_1s_pct` under `fx.usd-session-momentum` and the rulebook lists only the two
EUR/USD fields there; the factor's coverage above includes all three payload fields.

| factor | rulebook role | state | fields | V2 cells | ladder cells | class |
| --- | --- | --- | --- | --- | --- | --- |
| `live.f1-vix-level` | direction | REQUIRED | `vix_level`, `vix_d5_chg` | 123/128 (5 gap mornings) | 77/82 (5 gap mornings) | numeric_partial |
| `risk.vix-level-and-change-at-cutoff` | counted_elsewhere | NO_SEPARATE_OBSERVATION | `vix_level`, `vix_d5_chg` | 123/128 (5 gap mornings) | 77/82 (5 gap mornings) | consolidated_into_another_factor |
| `live.f2-us-2y-delta` | direction | REQUIRED | `us_2y_d5_bps`, `us_2y_yield` | 128/128 (0 gap mornings) | 82/82 (0 gap mornings) | numeric_complete |
| `live.f3-us-de-2y-spread-delta` | counted_elsewhere | REQUIRED | `us_de_2y_spread_d5_bps`, `us_2y_yield`, `de_2y_yield` | 192/192 (0 gap mornings) | 123/123 (0 gap mornings) | consolidated_into_another_factor |
| `live.f4-real-yield-delta` | direction | REQUIRED | `us_10y_real_d5_bps`, `us_10y_real_yield` | 128/128 (0 gap mornings) | 82/82 (0 gap mornings) | numeric_complete |
| `rates.us-front-end-delta` | counted_elsewhere | NO_SEPARATE_OBSERVATION | `us_2y_d5_bps` | 64/64 (0 gap mornings) | 41/41 (0 gap mornings) | consolidated_into_another_factor |
| `rates.relative-front-end-delta` | direction | REQUIRED | `us_de_2y_spread_d5_bps`, `us_2y_yield`, `de_2y_yield` | 192/192 (0 gap mornings) | 123/123 (0 gap mornings) | numeric_complete |
| `rates.real-yield-delta` | counted_elsewhere | NO_SEPARATE_OBSERVATION | `us_10y_real_d5_bps` | 64/64 (0 gap mornings) | 41/41 (0 gap mornings) | consolidated_into_another_factor |
| `rates.term-premium-and-curve` | excluded | EXCLUDED | — | — | — | no_operational_representation |
| `rates.credit-spread-delta` | excluded | EXCLUDED | — | — | — | no_operational_representation |
| `live.f5-dxy-delta` | direction | REQUIRED | `broad_dollar_d5_pct`, `broad_dollar_d1_pct` | 70/128 (29 gap mornings) | 46/82 (18 gap mornings) | numeric_partial |
| `live.f6-gold-delta` | direction | REQUIRED | `gold_d5_pct`, `gold_price` | 128/128 (0 gap mornings) | 82/82 (0 gap mornings) | numeric_complete |
| `live.f9-dollar-smile` | counted_elsewhere | NO_SEPARATE_OBSERVATION | `vix_level`, `vix_d5_chg` | 123/128 (5 gap mornings) | 77/82 (5 gap mornings) | consolidated_into_another_factor |
| `live.f10-equity-versus-usd` | direction | REQUIRED_SOURCE_OWNER_DECISION | `nasdaq100_d5_pct`, `nasdaq100_price` | 120/128 (6 gap mornings) | 81/82 (1 gap mornings) | numeric_partial |
| `live.f7-economic-surprise` | event_missing | REQUIRED_SOURCE_OWNER_DECISION | — | — | — | no_operational_representation |
| `live.f8-fed-bias` | direction | REQUIRED_SOURCE_OWNER_DECISION | — | — | — | context_flag_only |
| `macro.release-surprise-at-first-print` | event_missing | REQUIRED_SOURCE_OWNER_DECISION | — | — | — | no_operational_representation |
| `fx.usd-session-momentum` | direction | REQUIRED_SOURCE_OWNER_DECISION | `fx_eurusd_momentum_1s_pct`, `fx_eurusd_momentum_5s_pct`, `fx_usdjpy_momentum_1s_pct` | 185/192 (5 gap mornings) | 116/123 (5 gap mornings) | numeric_partial |
| `fx.usd-overnight-range-position` | direction | REQUIRED_SOURCE_OWNER_DECISION | `fx_overnight_range_position`, `fx_overnight_range_pips` | 128/128 (0 gap mornings) | 82/82 (0 gap mornings) | numeric_complete |
| `fx.usd-session-volatility-regime` | inactive | INACTIVE | `fx_eurusd_volatility_ratio_60s`, `fx_eurusd_volatility_120h_pct` | 128/128 (0 gap mornings) | 82/82 (0 gap mornings) | numeric_complete |
| `risk.usd-safe-haven-demand` | direction | REQUIRED_SOURCE_OWNER_DECISION | `gold_d1_pct`, `usdjpy_d1_pct`, `usdchf_d1_pct` | 134/192 (29 gap mornings) | 87/123 (18 gap mornings) | numeric_partial |
| `risk.risk-on-off-cross-asset-state` | counted_elsewhere | NO_SEPARATE_OBSERVATION | `vix_level`, `nasdaq100_d5_pct`, `gold_d5_pct` | 186/192 (6 gap mornings) | 122/123 (1 gap mornings) | consolidated_into_another_factor |
| `calendar.known-releases-between-cutoff-and-endpoint` | calendar_window | REQUIRED_CONTEXT | — | — | — | context_flag_only |
| `calendar.days-since-and-until-high-impact-events` | calendar_window | REQUIRED_CONTEXT | — | — | — | context_flag_only |
| `data.quality-gate-for-abstention` | gate | NO_FEED_MODEL_RULE | `fx_eurusd_volatility_ratio_60s` | 64/64 (0 gap mornings) | 41/41 (0 gap mornings) | numeric_complete |

## 4. Reconciled with the Data Gatherer

### The dataset the packs name

Both packs declare the sealed dataset the report names: series `usd-l1-london-pit-conditional`, version 12, seal
`h1-v12`, set sha256 `e457c60e2a79e60af92cdc4e4503573bacfd2367e19f74d45f435ed69fdfa0af`, sealed 2026-12-27, 521
sessions 2024-12-02 to 2026-11-30 (`usd-25f-dataset-v12-seal-record-v1.json`). The same digest is in the
selection, the ladder selection and the report. Nothing here says the payload carried the wrong dataset: it
carried the version 12 inputs it named, and the audit states what those inputs held for these mornings.

### The newest field pack the Gatherer declares

The Data Gatherer's phase 20 filing of 2026-12-27 is the 24-field candidate pack
`.local/usd25f/dataset/usd-25f-final-candidate-20261227/fields-24-candidate.json` (private, not committed):
**484,051 bytes, sha256 `e169e0f83153783cdf4b2e9c3f11766d91e839a90ab2962c9f7e7d3081c9a800`**, schema
`usd-25f-fields-24-candidate-v2`, 521 sessions. By its own completion table it holds 494 of 521 sessions complete
(94.82%) and 12,407 of 12,504 cells (99.22%), 12 fields full and 12 with a gap: broad dollar, the USD crosses,
VIX and the front-end and real-yield fields are 521/521; the tape-derived fields are 509-517 of 521; the two
Nasdaq fields are 510/521 and 501/521.

`node scripts/audit_usd_llm_challenger_v2_inputs.js --gatherer-pack <that file>` reads it without writing and
reports what it would change on the two challenger samples:

| sample | cells | supplied | missing | complete | with a gap |
| --- | --- | --- | --- | --- | --- |
| V2 purchased 64 | 1,536 | 1,524 | 12 | 57 | 7 |
| ladder proposed 41 | 984 | 983 | 1 | 40 | 1 |

So rebuilding both packs from that candidate would close **124 of the 136** missing cells on the 64 and **84 of
the 85** on the 41. The 12 cells it still cannot fill on the 64 are `nasdaq100_d5_pct` (6: S11, S24, S25, S42,
S61, S62), `nasdaq100_price` (2: S25, S42), `fx_eurusd_momentum_1s_pct` (1: S59), `fx_usdjpy_momentum_1s_pct`
(1: S59), `gold_d1_pct` (1: S59) and `gold_d5_pct` (1: S62); on the 41 the single remaining gap is
`nasdaq100_d5_pct` on L05 (2026-10-05). That rebuild changes the payload bytes and so would need a new pack
digest and a new registration; it is item A4 of the proposed scope, not something done here.

### The five balanced 32-correct/32-incorrect market samples

**Not found.** No file, sample list or rule for "the Data Gatherer's five balanced 32-correct/32-incorrect market
samples" exists in this checkout, in the Data Gatherer checkout or in its private `usd25f` store: the names,
counts and the word "balanced" were searched in `data/usd-layer1-inputs`, `docs/research/usd-session`,
`docs/dashboard-design`, `docs/orchestration`, the 25-factor owner-decision and requirements files and the
Gatherer's `.local/usd25f` tree. Nothing can be reconciled against a record that cannot be named, so it is
recorded as an open reference rather than guessed at.

What the repositories do hold for the five markets:

| market | record | hit | miss | flat | no outcome | scored | calls |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DXY | the 84-morning sealed v12 frame | 37 | 47 | 0 | 0 | 84 | 84 |
| EURUSD | sealed v12 / Phase 22 | 32 | 37 | 20 | 20 | 69 | 109 |
| XAUUSD | sealed v12 / Phase 22 | 50 | 35 | 21 | 3 | 85 | 109 |
| NAS100 | sealed v12 / Phase 22 | 46 | 43 | 14 | 6 | 89 | 109 |
| BTCUSD | Phase 22 FTMO BTCUSD broker CFD | 39 | 40 | 28 | 2 | 79 | 109 |

None of those is balanced 32/32. On the 64 purchased mornings the samples that exist are the V2 balanced primary
(27 engine hit, 27 engine miss) and the extended (27 hit, 37 miss); the challenger's own outcomes on those 64 are
DXY 16 hit / 31 miss, EURUSD 13 / 24, XAUUSD 18 / 19, NAS100 16 / 23, BTCUSD 13 / 23 (with 17 NO_CALL on each).
The one coincidence worth naming so it is not mistaken for the record: EURUSD's sealed hit count is 32, and its
miss count is 37, not 32.

## 5. Conviction bands and factor utilisation (the assessments already purchased)

Everything in this section is read from the compare record of execution 8308. No model was called and no new
answer was bought.

### Conviction bands across the five benchmarks

"scored / acc% / wilson%" is the scored mornings, the accuracy on them and the Wilson 95% lower bound. Band 5 was
never used; the 17 NO_CALL answers carry no conviction.

| band | mornings | trades | DXY scored / acc% / wilson% | EURUSD scored / acc% / wilson% | XAUUSD scored / acc% / wilson% | NAS100 scored / acc% / wilson% | BTCUSD scored / acc% / wilson% |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 | 0 | 4 / 25 / 4.56 | 3 / 33.33 / 6.15 | 4 / 25 / 4.56 | 4 / 50 / 15 | 3 / 33.33 / 6.15 |
| 2 | 28 | 0 | 28 / 28.57 / 15.25 | 23 / 30.43 / 15.6 | 21 / 47.62 / 28.34 | 21 / 47.62 / 28.34 | 22 / 36.36 / 19.73 |
| 3 | 12 | 10 | 12 / 50 / 25.38 | 10 / 50 / 23.66 | 9 / 55.56 / 26.66 | 11 / 36.36 / 15.17 | 10 / 40 / 16.82 |
| 4 | 3 | 3 | 3 / 33.33 / 6.15 | 1 / 0 / 0 | 3 / 66.67 / 20.77 | 3 / 0 / 0 | 1 / 0 / 0 |
| 5 | 0 | 0 | — | — | — | — | — |
| none (NO_CALL) | 17 | 0 | — | — | — | — | — |

The reading, and it is only a reading: **conviction 1 and 2 never carry a trade answer; every trade answer sits
in band 3 (10 of 12) or band 4 (3 of 3); band 5 was never used.** The DXY accuracy rises from 25% in band 1 to
28.57% in band 2 to 50% in band 3 and falls back to 33.33% in band 4; with 4, 28, 12 and 3 mornings those
differences are well inside noise. Across benchmarks the band-3 answers score 50% on DXY and EUR/USD, 55.56% on
XAU/USD, 36.36% on NAS100 and 40% on BTC/USD.

### Factor utilisation: the fields the model named

`key_factors` is the model's own list, at most three field names per answer; 192 citations across the 64 answers,
three in every answer and no answer without one. A citation counts answers that named a field, not a weight and
not a rule.

| field | cited | share of 64 answers | trade yes | DXY scored | DXY accuracy % |
| --- | --- | --- | --- | --- | --- |
| `fx_usdjpy_momentum_1s_pct` | 41 | 64.06 | 10 | 32 | 28.13 |
| `fx_eurusd_momentum_1s_pct` | 39 | 60.94 | 9 | 28 | 35.71 |
| `us_de_2y_spread_d5_bps` | 33 | 51.56 | 11 | 24 | 50 |
| `us_10y_real_d5_bps` | 17 | 26.56 | 4 | 13 | 46.15 |
| `us_2y_d5_bps` | 16 | 25 | 1 | 12 | 33.33 |
| `fx_eurusd_momentum_5s_pct` | 15 | 23.44 | 1 | 9 | 11.11 |
| `gold_d1_pct` | 9 | 14.06 | 0 | 6 | 0 |
| `vix_d5_chg` | 7 | 10.94 | 1 | 6 | 33.33 |
| `fx_overnight_range_position` | 6 | 9.38 | 1 | 4 | 0 |
| `broad_dollar_d5_pct` | 4 | 6.25 | 1 | 3 | 33.33 |
| `gold_d5_pct` | 4 | 6.25 | 0 | 4 | 75 |
| `nasdaq100_d5_pct` | 1 | 1.56 | 0 | 0 | — |

**12 of the 24 supplied fields were never named**: `vix_level`, `us_2y_yield`, `us_10y_real_yield`,
`de_2y_yield`, `broad_dollar_d1_pct`, `fx_eurusd_volatility_120h_pct`, `fx_eurusd_volatility_ratio_60s`,
`fx_overnight_range_pips`, `gold_price`, `nasdaq100_price`, `usdjpy_d1_pct`, `usdchf_d1_pct`. Three fields carry
113 of the 192 citations (58.9%). **No answer cited a field that was null that morning**: the citations are
inside the supplied evidence. The top fields by band: band 1 `fx_overnight_range_position` 3, `fx_usdjpy_momentum_1s_pct`
3; band 2 `fx_usdjpy_momentum_1s_pct` 18, `fx_eurusd_momentum_1s_pct` 16, `us_de_2y_spread_d5_bps` 11; band 3
`us_de_2y_spread_d5_bps` 9, `fx_eurusd_momentum_1s_pct` 9, `fx_usdjpy_momentum_1s_pct` 8; band 4 `us_de_2y_spread_d5_bps`
3, `fx_usdjpy_momentum_1s_pct` 3; NO_CALL `fx_eurusd_momentum_1s_pct` 11, `us_de_2y_spread_d5_bps` 9,
`fx_usdjpy_momentum_1s_pct` 9.

### Coverage-gated sensitivity on the same answers

Splitting the 64 purchased mornings by whether the payload carried all 24 fields: DXY, the challenger scored 8 of
22 (36.36%) on the 29 complete mornings and 8 of 25 (32%) on the 35 with a gap; the engine scored 15 of 29
(51.72%) and 12 of 35 (34.29%). The missing cells fall on mornings where the engine happened to fare worse, not
where the challenger did. A split this small is a sensitivity check, not a finding, and it changes neither the
report's figures nor the order of the comparison.

## 6. Remaining data requirements

Ordered by what would close the gaps, and kept apart from the factors that cannot be represented at all:

1. **Broad dollar and the USD crosses** (`broad_dollar_d5_pct`, `broad_dollar_d1_pct`, `usdjpy_d1_pct`,
   `usdchf_d1_pct`; 6, 2, 2, 2 observations required; FRED daily, 4 business-day bound). 116 cells absent on the 64
   and 72 on the 41; each field is 35/64 and 23/41. The Gatherer's phase 20 candidate holds all four at 521/521,
   so a pack rebuild closes every one of them.
2. **VIX five-session change** (`vix_d5_chg`; 6 observations). 5 cells absent on each pack; 521/521 in the
   candidate. Rebuild only.
3. **Session momentum** (`fx_eurusd_momentum_1s_pct` 2, `fx_eurusd_momentum_5s_pct` 6,
   `fx_usdjpy_momentum_1s_pct` 2; intraday bar, 1 business-day bound). 7 cells absent on each pack; the candidate
   closes all but `fx_eurusd_momentum_1s_pct` and `fx_usdjpy_momentum_1s_pct` on S59 (2025-01-02).
4. **Equity proxy** (`nasdaq100_d5_pct` 6, `nasdaq100_price` 1; intraday bar, 1 business-day bound). 8 cells
   absent on the 64 and 1 on the 41, and the candidate still leaves `nasdaq100_d5_pct` on S11, S24, S25, S42, S61,
   S62 and L05 and `nasdaq100_price` on S25 and S42. This is the one group a rebuild does not close.
5. **Gold daily changes** (`gold_d1_pct`, `gold_d5_pct`; 2 and 6 observations, OANDA XAU/USD spot tape). One cell
   each remains in the candidate (S59 and S62).
6. **Four factors with no operational representation**: `rates.term-premium-and-curve` (asks for `req:dgs10`,
   `req:dgs2` and an optional term-premium model output and parameters; EXCLUDED), `rates.credit-spread-delta`
   (`req:named-hy-oas-series`, index composition version, release age; EXCLUDED), `live.f7-economic-surprise` and
   `macro.release-surprise-at-first-print` (first actual, pre-release consensus and its as-of time, prior value,
   event component/unit/period, release timestamps; event-missing). None of these is a pack defect: the rulebook
   excludes two and marks two event-missing.
7. **Three factors that travel as a context flag only**: `live.f8-fed-bias` (official statements, projections,
   minutes and speeches with release timestamps, a prior comparator, extractor id and version, expectation
   reference) and the two calendar rows (release identity, time, window and the day counts). The payload carries a
   bias object and a staged boolean, not the evidence behind them.
8. **The five balanced 32/32 market samples**: the file, sample ids or rule that defines them. Not in either
   checkout; asked in the reply to the owner.
9. **Not a requirement**: staleness. No supplied reading is older than its declared bound on either pack.

## 7. Proposed expanded assessment scope, for approval

Nothing in this list is built, run, registered or paid for.

- **A1. Conviction bands across the five benchmarks.** The band table the report prints for DXY, extended to
  EUR/USD, XAU/USD, NAS100 and BTC/USD, with the trade answers per band. Computed in the audit file from the 64
  bought assessments; publishing it needs no paid request.
- **A2. Factor utilisation from the model's own `key_factors`.** Which of the 24 fields the model named, how
  often, with what DXY result and by band. Computed in the audit file; no paid request. 192 citations, 12 fields
  cited, 12 never cited, none of a null field.
- **A3. Coverage-gated sensitivity reading.** The same answers split 29 complete mornings against 35 with a gap.
  Computed in the audit file as a sensitivity check only; it does not replace the report figure.
- **A4. Rebuild both payload packs from the Gatherer's phase 20 24-field candidate before any further paid
  request.** Closes 124 of 136 missing cells on the 64 and 84 of 85 on the 41. Needs approval: it changes the
  payload bytes, so a new pack digest, a new manifest and a new registration would come with it.
- **A5. Name the five balanced 32/32 market samples.** Blocked on the reference; nothing can be reconciled against
  it until it is named.
- **A6. Sources for the factors the payload cannot represent.** 5 factors read numeric fields that are partly
  missing, 4 have no operational representation and 3 travel as a context flag only. A collection question for the
  Data Gatherer and the owner; no paid model request depends on it now.

Not proposed: any further paid model request (the 41-session ladder stays prepared, packed, unrun and
owner-paused); any change to the programmatic engine, its weights, rule or thresholds; any change to a measured
figure in the report, the results file or the dashboard page; any execution on the 41 ladder mornings.

## 8. Limits and what is not claimed

- This is an audit of what the payload supplied, not of what the sources hold: a cell counted missing here is
  missing from the pack that was sent, and the Gatherer may hold the reading (and does, for most of them).
- The ladder pack was never sent to a model; its coverage is reported because it is already built and would be
  the payload of any further request.
- A gap is a count of absent observations, not of wrong ones.
- Conviction is the analyst's own 1 to 5 answer and not the engine's rulebook band; `key_factors` are the fields
  the model named and carry no weight.
- The coverage-gated split is a sensitivity reading on the same answers and is not a second verdict.
- Not claimed: a verdict, an edge, an approval, a validated factor, a position; a paid request; any change to the
  report, the results file, the ladder selection, the packs, the rulebook, the engine or the dashboard; that the
  payload carried the wrong dataset - it carried the version 12 inputs it named.

## 9. Verification

- `node scripts/audit_usd_llm_challenger_v2_inputs.js` wrote the audit file, 176,027 bytes, sha256
  `b9613ae1a50462473a1483412cd1223c785d5bdc23efae87831d06cb9442a372`; `--check` reproduces it byte for byte.
- `node --test tests/usd_llm_challenger_v2_input_coverage.test.js` 14 of 14; with the results-v1, ladder, V2, V1
  and both L2L suites: 63 of 63 green.
- `node scripts/audit_usd_llm_challenger_v2_inputs.js --gatherer-pack <private candidate>` verifies the recorded
  digest `e169e0f8...` and reports 12 of 1,536 cells missing over the 64 and 1 of 984 over the 41, read-only.
- No model, network, credential or private tape was read by the build, the check or the tests; the one optional
  gatherer read writes nothing and is not part of `--check`.
