# USD Layer 1: the four-engine comparison, the Coordinator transfer and the expanded L2L pass

**Built:** 2026-12-28 | **research only** | no rule approved, no PA-1 signed, no trade placed, no edge claimed

**Status in one line.** The frozen version 12 engine (baseline A), the research-led challenger
(`USD-L1-RESEARCH-LED-V021-V12`, candidate B), the live USD Layer 1 24H call and Astra's directional calls
(run 8310, 88 mornings; run 8308, 64 mornings kept apart) are compared on the sealed 521-session window, on
the 88-morning union of the ten balanced 32/32 cohorts and on the cohorts themselves, with their extended L2L
5R / 3R results, net R, drawdown and equity curves; the research-led artefacts are handed to the Coordinator
in its published artefact contracts.

## 0. Artefacts

| artefact | bytes | sha256 |
| --- | ---: | --- |
| `.local/comparative-20261228/usd-l1-four-engine-comparison-v1.json` | 5677539 | `fb91657fff061eac1892912bb6a840dead65fe2f5c722aba517ce4516f87f5a3` |
| `.local/comparative-20261228/usd-25f-v12-direction-filtered-l2l-v1.json` | 5603633 | `6b77ea6bcc2f6c7e47a4e590494ae7b542107d662e30d01fd458f5f17362c766` |
| `.local/comparative-20261228/usd-l1-research-led-coordinator-transfer-v1.json` | 20515 | `a1452524381273c6b7abcde5af530bc0b6a3ca71fc79ce58c543e59e69069cff` |
| `.local/comparative-20261228/comparative-build-outputs-v1.json` | after this report is sealed | - |

Builders and verifier, all under `.local/comparative-20261228/`:

- `stage_sources.js` - stages the 8310 cohort export and the Backtest Results contract byte for byte from
  their branches (`research/usd-llm-challenger-v1-20261227`, `dashboard/backtest-results-evidence-20261227`);
  every staged blob is checked against the digest its own published note records.
- `build_comparison.js` - 17 of 17 checks; writes the four-engine comparison.
- `build_contract_l2l.js` - 13 of 13 checks; writes the direction-filtered L2L contract file.
- `build_transfer.js` - 6 of 6 checks; writes the Coordinator transfer manifest and adapted blocks.
- `verify_comparative_v1.js` - 35 of 35 checks; shares no code with the builders, re-executes the exported
  live Code node afresh, re-derives every tally with its own result function, recomputes every contracted
  L2L pool from the paths in the file, re-hashes every frozen original and scans every output for provider
  data.
- modules: `live_inputs.js`, `live_node.js`, `live_engine.js`, `astra.js`, `arms.js`.

Nothing in `.local/research-led-v021/` or `.local/research-led-v021-ext/` was written: the six frozen v0.2.1
artefacts and the four extended artefacts re-hash to their `build-outputs-v1.json` / `ext-build-outputs-v1.json`
digests (checked by the transfer build and by the verifier).

## 1. The live Layer 1 algorithm, identified and reproduced

**What the live trading agents read.** `scripts/run-live-trading-trader.js` (`layer1Call`) reads
`data/layer1.json` and takes the **priority call's direction** (USD: `priority_timeframe` is `24h`), falling
back to the `24h` call; a call whose window has closed is no direction. `lib/l2l_strategy.js`
(`sideForDirection`) turns any string starting `BULLISH` into long and any starting `BEARISH` into short - a
`*_LEAN` is a directional call. The live USD 24H call is published by the n8n USD Layer 1 agent.

**The exact algorithm.** In `exports/usd_layer1_agent.json` (64,519 bytes, sha256 `719ff071...`) the Code node
`Calculate USD Conviction` (12,153 bytes, sha256 `5564f2f1...`) is deterministic and discards the language
model's own direction and conviction. It re-derives ten factors from the snapshot's `available_inputs`
(built by `Build USD Input Pack`, 14 required fields), weights them per horizon and emits a direction and a
winning-side argument percentage. The 24H weights sum to 100:

| factor | 24H weight | input read | rule |
| --- | ---: | --- | --- |
| F1 VIX | 10 | `vix_level` | >25 BULLISH, <16 BEARISH, else NEUTRAL |
| F2 US 2Y delta | 14 | `us_2y_d5_bps` (20d for month/next-week horizons) | >=+5bps BULLISH, <=-5 BEARISH |
| F3 US-DE 2Y spread delta | 10 | `us_de_2y_spread_d5_bps` | >=+5 BULLISH, <=-5 BEARISH |
| F4 US 10Y real yield delta | 10 | `us_10y_real_yield_d5_bps` | >=+5 BULLISH, <=-5 BEARISH |
| F5 DXY delta | 14 | `dxy_d1` (fallback `dxy_d5`) | >=+0.15% BULLISH, <=-0.15 BEARISH |
| F6 Gold delta | 4 | `gold_d5_pct` | <-0.1 BULLISH, >+0.1 BEARISH |
| F7 US economic surprise | 24 | `latest_us_event.usd_signal` | BULLISH / BEARISH / neutral |
| F8 Fed bias | 12 | `fed_bias` | hawkish BULLISH, dovish BEARISH |
| F9 Dollar smile | 1 | `vix_level`, `fed_bias` | >25 BULLISH, <16 & not hawkish BEARISH |
| F10 Equity regime | 1 | `nq_d1_pct` (fallback `nq_d5_pct`), `vix_level` | risk-on / risk-off pairings |

Direction is the heavier side; `|bullish% - bearish%| < 20` makes it a `_LEAN`; `NO_CLEAR_BIAS` when no
factor votes. Missing inputs score NEUTRAL and never block a call.

**Reproduction.** `live_node.js` compiles that exported Code node as-is and runs it; `live_engine.js` feeds
it the sealed version 12 fields at each session's cutoff (nothing later, nothing filled). The repo's own
replay core (`backtester/replay/usd/usd_replay_core.js`) runs beside it: its `direction_24h` agrees on
**521 of 521** sessions.

| live direction (521 sessions) | BEARISH | BULLISH | BULLISH_LEAN | BEARISH_LEAN | NO_CLEAR_BIAS |
| --- | ---: | ---: | ---: | ---: | ---: |
| calls | 264 | 191 | 29 | 23 | 14 |

507 of 521 mornings carry a directional call; sessions where every sealed scoring input is present: **455**.

## 2. Compatibility gaps (reported, never papered over)

| id | what the sealed inputs cannot serve | effect |
| --- | --- | --- |
| `live_f7_latest_us_event_absent_from_the_sealed_dataset` | `latest_us_event` is not in version 12 | F7 (weight 24 of 100) NEUTRAL on all 521 |
| `live_f8_fed_bias_absent_from_the_sealed_dataset` | `fed_bias` is not in version 12 | F8 (weight 12) NEUTRAL on all 521; F9 reads VIX alone |
| `live_dxy_d1_absent_before_2024_12_12` | the `ice` DXY.cash return starts 2024-12-12 | 44 sessions have no `dxy_d1`; the node's own `dxy_d5` fallback (a five-session ice derivation, labelled derived) covers most; 49 sessions have neither |
| `live_gold_d5_absent_on_seven_sessions` | gold bundle carries 514 of 521 | F6 NEUTRAL on 7 |
| `live_nq_d5_absent_from_2026_10_13` | the QQQ bundle ends 2026-10-12 | F10 NEUTRAL on 35 |
| `live_nq_d1_not_a_sealed_field` | live snapshot carries `nq_d1_pct`; sealed has the 5-day return | F10 reads the 5-day return through the node's own fallback (weight 1) |
| `live_de_2y_yield_and_the_usable_snapshot_test` | `de_2y_yield` (and fed_bias, event, nq_d1) are required for snapshot usability | the selection step is not reproduced; the scoring node is replayed directly |
| `live_conviction_scales_differ_between_node_and_replay_core` | node `conviction_24h` = winning-side argument %, replay core = dashboard headline confidence; on the frozen parity fixture 85 vs 87 | both are carried (`conviction_node`, `conviction_headline`) and never mixed; the live `layer1.json` USD row of 2026-12-11 carries 86, which is the node's number |
| `astra_v1_carries_no_per_session_answers_here` | V1 names 20 exposed dates, not its own answers | no V1 arm scored |
| `astra_run_8308_and_cohort_8310_answer_different_payloads` | 8308 answered 64, 8310 answered 88 on the rebuilt payload | two arms, never merged |
| `trade_gates_are_not_the_same_thing_across_engines` | allowed / safety gate / lane direction gate / assessment flag | trade-approved arms are not like-for-like |

## 3. Directional results on the 521-session window

Calls, then hit/scored (accuracy %, Wilson 95 % lower) on each market; a `NO_CALL`, a `NO_CLEAR_BIAS` or a
blocked morning leaves the denominator. Flat bands are the frozen ones (DXY 0.086 %, EURUSD 0.100 %, XAUUSD
0.152 %, NAS100 0.210 %, BTCUSD 0.553 %).

| engine | calls | trade approved | DXY | EURUSD | XAUUSD | NAS100 | BTCUSD |
| --- | ---: | ---: | --- | --- | --- | --- | --- |
| baseline A | 109 | 17 | 37/84 44.05 (33.92) | 32/69 46.38 (35.11) | 50/85 58.82 (48.20) | 46/89 51.69 (41.45) | 39/79 49.37 (38.63) |
| candidate B (registered) | 196 | 189 | 70/140 50.00 (41.83) | 57/115 49.57 (40.59) | 79/156 50.64 (42.87) | 85/167 50.90 (43.38) | 71/145 48.97 (40.96) |
| live Layer 1 24H | 507 | 507 | 184/364 50.55 (45.43) | 165/315 52.38 (46.87) | 223/429 51.98 (47.26) | 207/404 51.24 (46.37) | 175/369 47.43 (42.38) |
| Astra 8310 (88 mornings only) | 69 | 26 | 27/64 42.19 (30.87) | 22/48 45.83 (32.58) | 33/56 58.93 (45.88) | 21/59 35.59 (24.60) | 23/54 42.59 (30.33) |
| Astra 8308 (64 mornings only) | 47 | 13 | 16/47 34.04 (22.17) | 13/37 35.14 (21.83) | 18/37 48.65 (33.45) | 16/39 41.03 (27.08) | 13/36 36.11 (22.48) |

Conviction, on each engine's own scale and never averaged: baseline A band 1-5 (15 / 65 / 25 / 4 on bands
1-4); candidate B none (`NOT_CALIBRATED`); live 0-100 node conviction mean **83.75** (distribution 50s 52,
60s 82, 70s 73, 80s 55, 90s 38, 100 207) with the replay core's headline confidence mean 51.91 beside it;
Astra 8310 conviction 1-5 (14 / 25 / 23 / 7) mean 2.33; Astra 8308 band mean 2.30.

On the 455 sessions where every sealed live input is present the live engine's DXY read is 175/349
(50.14 %, Wilson 44.92) and baseline A 37/82 (45.12 %), candidate B 70/136 (51.47 %).

## 4. The matched 88-morning frame and the ten balanced 32/32 cohorts

The 88-morning union is the frame every one of the four engines answers. `matched_all_four_88`:

| engine | calls | trade approved | DXY | EURUSD | XAUUSD | NAS100 | BTCUSD |
| --- | ---: | ---: | --- | --- | --- | --- | --- |
| baseline A | 88 | 14 | 35/80 43.75 (33.41) | 32/64 50.00 (38.10) | 40/72 55.56 (44.09) | 40/75 53.33 (42.16) | 32/64 50.00 (38.10) |
| candidate B | 82 | 77 | 34/74 45.95 (35.07) | 30/61 49.18 (37.06) | 37/66 56.06 (44.08) | 38/70 54.29 (42.70) | 27/58 46.55 (34.33) |
| live Layer 1 24H | 85 | 85 | 38/77 49.35 (38.48) | 34/62 54.84 (42.53) | 40/69 57.97 (46.21) | 32/72 44.44 (33.54) | 30/63 47.62 (35.78) |
| Astra 8310 | 69 | 26 | 27/64 42.19 (30.87) | 22/48 45.83 (32.58) | 33/56 58.93 (45.88) | 21/59 35.59 (24.60) | 23/54 42.59 (30.33) |

Direction agreement on the 88: A vs B same 78 / opposite 4 / one no-call 6; A vs live 68 / 17 / 3; A vs
Astra 55 / 14 / 19; B vs live 70 / 10 / 7 (plus 1 both); B vs Astra 57 / 8 / 21 (2 both); live vs Astra
66 / 3 / 16 (3 both).

The ten balanced cohorts (each engine scored on the cohort's own market, over its own 32 dates; the
engine's 32/32 on the `hit` cohorts and 0/32 on the `miss` cohorts is the design):

| cohort | baseline A | candidate B | live 24H | Astra 8310 | Astra 8308 |
| --- | --- | --- | --- | --- | --- |
| DXY hit | 32/32 | 30/32 | 25/31 | 18/24 | 12/15 |
| DXY miss | 0/32 | 1/27 | 5/30 | 4/27 | 4/29 |
| EURUSD hit | 32/32 | 30/32 | 27/32 | 17/22 | 10/13 |
| EURUSD miss | 0/32 | 0/29 | 7/30 | 5/26 | 3/24 |
| XAUUSD hit | 32/32 | 27/28 | 24/30 | 19/24 | 15/18 |
| XAUUSD miss | 0/32 | 2/30 | 8/31 | 7/25 | 3/19 |
| NAS100 hit | 32/32 | 29/30 | 20/30 | 15/24 | 14/18 |
| NAS100 miss | 0/32 | 2/30 | 5/31 | 3/28 | 2/21 |
| BTCUSD hit | 32/32 | 26/29 | 24/31 | 19/26 | 11/15 |
| BTCUSD miss | 0/32 | 1/29 | 6/32 | 4/28 | 2/21 |

The Astra 8310 column reproduces the published 88-morning report exactly (DXY hit 75.00 %, DXY miss 14.81 %,
EURUSD hit 77.27 %, EURUSD miss 19.23 %, XAUUSD hit 79.17 %, XAUUSD miss 28.00 %, NAS100 hit 62.50 %,
NAS100 miss 10.71 %, BTCUSD hit 73.08 %, BTCUSD miss 14.29 %), which is the verifier's cross-check on the arm.

## 5. Extended L2L 5R and half 3R, conditioned on each engine

A path counts for an engine when that engine's USD direction on the date implies the path's side on its
market (BULLISH USD = long DXY, short EUR/USD, XAU/USD, NAS100, BTC/USD); `trade approved` adds the engine's
own gate. The live lanes gate on direction alone, so their trade-approved arm equals their direction-matched
arm. Win rate is `target / (target + stop)`; R is the sum of filled paths' R with the spread inside the two
sides; drawdown is the largest peak-to-trough fall of the equity curve. Equity curves for every pool are in
the comparison artefact (`l2l.window_521.*.*.direction_matched.pooled.equity_curve`).

### 5.1 The 521-session ledger, FTMO tick-rebuilt tapes (primary venue)

**Direction-matched:**

| engine | rule | orders | filled | target | stop | open | no fill | win rate % | R net | max DD R (%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline A | 5R | 185 | 170 | 26 | 119 | 25 | 15 | 17.93 | +37.6378 | 19.4783 (14.37) |
| baseline A | 3R | 209 | 181 | 40 | 134 | 7 | 28 | 22.99 | -8.9635 | 33.9687 (32.98) |
| candidate B | 5R | 346 | 321 | 42 | 238 | 41 | 25 | 15.00 | +15.6932 | 25.9654 (24.85) |
| candidate B | 3R | 389 | 344 | 76 | 252 | 16 | 45 | 23.17 | -15.1780 | 44.4770 (41.35) |
| live Layer 1 | 5R | 863 | 818 | 77 | 619 | 122 | 45 | 11.06 | -109.0835 | 109.0835 (109.08) |
| live Layer 1 | 3R | 993 | 893 | 185 | 657 | 51 | 100 | 21.97 | -70.8146 | 98.1275 (96.62) |
| Astra 8310 (88 dates) | 5R | 132 | 121 | 6 | 93 | 22 | 11 | 6.06 | -47.1961 | 50.0813 (49.10) |
| Astra 8310 (88 dates) | 3R | 142 | 126 | 21 | 101 | 4 | 16 | 17.21 | -35.6270 | 38.8578 (37.73) |
| Astra 8308 (64 dates) | 5R | 88 | 80 | 5 | 61 | 14 | 8 | 7.58 | -25.6443 | 31.5205 (30.89) |
| Astra 8308 (64 dates) | 3R | 101 | 85 | 13 | 69 | 3 | 16 | 15.85 | -29.1690 | 32.1690 (31.23) |

**Trade approved and direction-matched:**

| engine | rule | orders | win rate % | R net | max DD R |
| --- | --- | ---: | ---: | ---: | ---: |
| baseline A | 5R | 27 | 23.81 | +9.1112 | 10.0000 |
| baseline A | 3R | 33 | 20.69 | -5.7692 | 9.7692 |
| candidate B | 5R | 337 | 15.02 | +15.8657 | 29.9654 |
| candidate B | 3R | 380 | 22.43 | -24.1780 | 52.0329 |
| live Layer 1 | 5R | 863 | 11.06 | -109.0835 | 109.0835 |
| live Layer 1 | 3R | 993 | 21.97 | -70.8146 | 98.1275 |
| Astra 8310 | 5R | 47 | 9.09 | -8.8640 | 13.6915 |
| Astra 8310 | 3R | 52 | 23.91 | -1.1690 | 8.7692 |
| Astra 8308 | 5R | 22 | 11.76 | -2.1426 | 9.9701 |
| Astra 8308 | 3R | 26 | 8.70 | -14.9031 | 14.9031 |

Per-market blocks (orders / target / stop / R net) are in the artefact; the baseline A and candidate B
numbers are identical to the extended artefact's own conditioned aggregates (checked) and the frozen
41-session Phase 22 record is untouched and separate.

### 5.2 The 88-morning matched frame, FTMO (direction-matched, primary venue)

| engine | rule | orders | target | stop | open | no fill | win rate % | R net | max DD R (%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline A | 5R | 149 | 15 | 96 | 24 | 14 | 13.51 | +4.3927 | 22.5627 (18.81) |
| baseline A | 3R | 169 | 33 | 106 | 5 | 25 | 23.74 | -4.2320 | 25.4628 (24.72) |
| candidate B | 5R | 141 | 13 | 95 | 22 | 11 | 12.04 | -9.2310 | 31.3104 (27.20) |
| candidate B | 3R | 159 | 32 | 102 | 5 | 20 | 23.88 | -3.7856 | 24.0164 (23.32) |
| live Layer 1 | 5R | 152 | 12 | 104 | 24 | 12 | 10.34 | -19.9022 | 26.7306 (26.21) |
| live Layer 1 | 3R | 167 | 25 | 116 | 4 | 22 | 17.73 | -38.6270 | 46.8578 (45.49) |
| Astra 8310 | 5R | 132 | 6 | 93 | 22 | 11 | 6.06 | -47.1961 | 50.0813 (49.10) |
| Astra 8310 | 3R | 142 | 21 | 101 | 4 | 16 | 17.21 | -35.6270 | 38.8578 (37.73) |

### 5.3 The alternative venue (OANDA price=BA), reported apart and never blended

Direction-matched pooled R net, 5R / 3R: baseline A +1.3613 / -18.6316; candidate B -2.6780 / -15.1478; live
-139.5998 / -135.0514; Astra 8310 -42.5826 / -21.7375; Astra 8308 -21.8535 / -19.5698. Trade-approved 5R / 3R:
baseline A -7.9257 / -13.8974; candidate B -0.6780 / -23.1478; live unchanged; Astra 8310 -0.5280 / -4.2644;
Astra 8308 +4.0055 / -13.1665. The two venues disagree on the sign for baseline A 5R and candidate B 5R, which
is what a directional filter over a mechanics ledger can do: none of these is a strategy result.

## 6. The Coordinator transfer

The Coordinator's published artefact contract (`docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`,
branch `dashboard/backtest-results-evidence-20261227`, commit `7028626c7`, 8,867 bytes, sha256 `c39fb8cd...`)
fixes two page files: the direction-filtered L2L pass (§1) and Astra V2's results (§2).

**`usd-25f-v12-direction-filtered-l2l-v1.json`** (schema `usd-25f-v12-direction-filtered-l2l-v1`) is built in
that shape: `direction_filter` (the frozen engine's own direction filter), `sources[]` for the primary FTMO
tapes and the alternative OANDA tapes, each `rules.documented_reclaim_5r` and `rules.documented_reclaim_3r`
carrying `rule`, `pooled` and the four `markets` - the Phase 22 `l2l_simulation` shape the page's own readers
take, with `equity_curve` and `paths` - plus `trade_approved_direction_matched`. The other three engines'
filters are carried beside it under `additional_filters` (`candidate_B_registered`, `live_layer1_usd_24h`,
`astra_cohort_8310`, `astra_run_8308`) in the same `rules` shape, without market-block path arrays.
`grid` and `frozen_41_sessions` keep the expanded retrospective grid and the frozen Phase 22 record visibly apart.

**`usd-l1-research-led-coordinator-transfer-v1.json`** is the hand-off manifest: every source artefact with its
digest, the contract target and the adapter used for each, the field crosswalk, the eight schema differences
and how each was resolved, the adapted `astra_8310_results_contract` block in the §2 shape (88 mornings,
Astra answers 35 / 34 / 19, 26 trade, DXY 27/64 = 42.19 %, Wilson 30.87, cost $1.298594 recomputed from the run
usage block), and the private-data scan (no `.csv`, no tape-store path, no credential folder, no absolute drive
path in any transfer file).

The transfer does **not** write into `data/usd-layer1-inputs/`. Two Coordinator decisions remain:

1. **Where the tracked copies live.** Everything is under the git-ignored `.local/comparative-20261228/`
   (and the extended run's own decision about promoting its builder/verifier is still open). No branch was
   created and no tracked file was touched.
2. **The 88-morning Astra results file name.** Section 2 fixes one path
   (`usd-llm-challenger-v2-results-v1.json`) already published for the 64-morning run 8308; one path cannot
   carry two arms, so the 88-morning arm is handed as an adapted block and the Coordinator picks the name.

The 8310 export and the contract document were read from their branches with `git show` into
`.local/comparative-20261228/sources/` (byte-identical, each digest checked against the published note:
answers 98,999 B `32955829...`, record 2,058 B `7759bc04...`, report 394,751 B `54c9bd39...`, selection
204,367 B `69e07bff...`, assessment export 73,578 B `4fe3a7c8...`, l2l results 109,151 B `fbe61cd3...`).
No branch was checked out; the working tree was not modified.

## 7. What this does not claim

- no edge, no approval, no PA-1, no position, no order; no claim that any engine beats another - the Wilson
  intervals on these frames overlap;
- the 521-session window and the 88-morning union are exposed and published; there is no holdout;
- the live engine's replay is on the sealed version 12 fields, not on live `market_snapshots` rows: F7 and F8
  never vote and F5 / F6 / F10 are absent on the sessions named in §2;
- the L2L ledger is the extended retrospective grid; the frozen 41-session archived-ladder record stays
  separate and is never pooled;
- Astra's run 8310 has 64 mornings already exercised by run 8308; only 8 mornings were unseen by any Astra
  challenger, so this is not a fresh blind test;
- trade approval means a different gate per engine; the direction-matched arms are the comparable ones;
- no fitted coefficient, threshold or calibration was introduced.

## 8. Verification

```
node .local/comparative-20261228/stage_sources.js          # stages and digest-checks the branch blobs
node .local/comparative-20261228/build_comparison.js        # 17/17 checks
node .local/comparative-20261228/build_contract_l2l.js      # 13/13 checks
node .local/comparative-20261228/build_transfer.js          # 6/6 checks
node .local/comparative-20261228/verify_comparative_v1.js   # 35/35 checks, shares no code with the builders
node .local/comparative-20261228/seal_outputs.js            # writes comparative-build-outputs-v1.json
node .local/comparative-20261228/check_manifest.js          # every sealed digest re-hashed
```

The verifier re-executes the exported live Code node on all 521 sessions and re-derives every live direction,
re-derives the baseline A and candidate B tallies and checks them against the frozen four-condition report and
the Phase 22 BTC/USD benchmark, checks the Astra 8310 union tallies against the published 88-morning report,
recomputes every contracted L2L pool from the `paths` inside the contract file, re-hashes the six frozen
v0.2.1 originals and the four extended artefacts, and scans every output for provider data. Build logs:
`comparison-run.log`, `contract-run.log`, `transfer-run.log`, `verify-run.log`.
