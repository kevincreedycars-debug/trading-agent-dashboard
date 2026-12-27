# The Phase 22 outcome and execution results: BTC/USD scored, and the two L2L reclaims on 41 sessions

window 2024-12-02 to 2026-11-30 (521 sessions) · research only · `FOR_REVIEW` · written 2026-12-27

The Data Gatherer's Phase 22 package arrived on 2026-12-27 and is accepted here on the intake contract
`docs/research/usd-session/v12/L2L_EXECUTION_REQUIREMENTS_20261227.md` states and no other terms. Nothing was
fetched, re-collected or substituted. The results live in
`data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json`, built by
`scripts/build_usd_25f_v12_phase22_results.js`, and the Required inputs card prints them in their own section
beside the four-condition report. The sealed version 12 record, its seal, the four-condition report and the live
trading systems are byte-identical.

## 1. What arrived, and what was checked

The package is a private local research copy of 2,102 files (177,429,919 bytes) under the gatherer's `.local`
store. Its tapes are not committed, not redistributed and not published: the artefact carries digests, counts and
aggregate results only.

| Item | Arrived | Check |
| --- | --- | --- |
| Five-minute bid/ask tapes, four lanes | 2,081 of 2,084 lane-sessions (99.86 %) | every window equals the resolved 05:00 London session; every bar on the grid inside it; bid and ask separate and ordered; no bar at or after the endpoint |
| Market closures inside the window | 3 lane-sessions (XAU/USD 2025-04-18, 2026-04-03; NAS100 2025-04-18) | recorded as empty tapes with no tick; nothing was filled or stretched (BLK-22-5) |
| BTC/USD hourly mid outcome series | 17,133 bars, 510 of 521 sessions (97.89 %) | re-read with the sealed record's own `inputs.priceAtHour`; agrees with the package's per-session read on all 521; the 11 absent Friday endpoints stay no outcome (BLK-22-6) |
| BTC/USD hourly mid, second source (OANDA) | 12,702 bars, 409 of 521 sessions | filed apart; never blended |
| Archived L2L level snapshots | one snapshot, stamped 2026-10-04T16:14:19Z, 22 rungs per instrument | verified against the index sha256; prices 41 of 521 sessions from 2026-10-05 (BLK-22-1) |

All 2,102 files were re-read and their bytes and sha256 recomputed against `p22-manifest.json`: 0 missing, 0
mismatched, 0 unlisted. The package's own `verification.json` passed 9 of 9 checks. Absorbing the package changes
no sealed number: the three benchmarks the sealed record already scored were re-derived here from the record's
own per-session results and match exactly (EUR/USD 69 scored at 46.38 %, XAU/USD 85 at 58.82 %, NAS100 89 at
51.69 %).

## 2. The owner's decisions, as answered on 2026-12-27

| # | Question | Answer | How it is applied |
| --- | --- | --- | --- |
| D1 | Which lines may arm | **`first_per_pair`**, matching the documented live approach | `l2l_reclaim` arming mode `first_per_pair`: one setup per market-session, the earliest armed reclaim |
| D2 | What ladder the 480 sessions before 2026-10-05 get | **the 41 historically evidenced sessions only; no levels invented for the remaining 480** | `snapshotInForce` against each session's 05:00 London start |
| D3 | Fill basis | **genuine bid/ask, primary**; instrument identity and source-use restrictions preserved; alternatives kept separate | `lib/layer1_backtesting/l2l_reclaim_bid_ask.js`: legs on bid closes, long fills on the ask and exits on the bid, short fills on the bid and exits on the ask; FTMO tick tapes primary, OANDA price=BA apart |
| D4 | BTC/USD outcome tape | **the collected hourly data, FTMO BTCUSD labelled the broker CFD**, 510/521 | `outcome/ftmo_btcusd_h1_mid.csv` scored with the sealed contract; OANDA BTC_USD beside it |
| D5 | Which rule defines a setup | **`l2l_reclaim.js`, the documented three-leg reclaim, for both the full 5R and the half 3R** | `documented_reclaim_5r` (original ladder, reward/5) and `documented_reclaim_3r` (original ladder plus midpoints, reward/3) |

## 3. Condition 2: BTC/USD, and the four-market comparison

**BTC/USD directional accuracy** on the FTMO BTCUSD broker crypto CFD hourly mid, against the frozen BTC/USD
flat band run-v1 already froze (0.553 %, the 20th percentile of the development window, sample 325) and the
sealed run's 109 calls:

| calls | scored | hit | miss | flat | no outcome | accuracy | Wilson 95 % lower |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 109 | 79 | 39 | 40 | 28 | 2 | **49.37 %** | 38.63 % |

The OANDA BTC_USD series, filed apart, scores 65 of its own 109 calls at 47.69 % (Wilson lower 36.02 %) over
409 sessions. The 11 sessions with no Saturday endpoint are named and carried nowhere.

**The four markets**, each on its own denominator, frozen band and lower bound, with no blended figure:

| market | instrument | band | calls | scored | hit | miss | flat | no outcome | accuracy | Wilson lower |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| XAU/USD | OANDA broker spot quote (sealed) | 0.152 % | 109 | 85 | 50 | 35 | 21 | 3 | 58.82 % | 48.20 % |
| NAS100 | OANDA broker CFD quote (sealed) | 0.210 % | 109 | 89 | 46 | 43 | 14 | 6 | 51.69 % | 41.45 % |
| BTC/USD | FTMO BTCUSD broker crypto CFD (new) | 0.553 % | 109 | 79 | 39 | 40 | 28 | 2 | 49.37 % | 38.63 % |
| EUR/USD | OANDA one-hour tape (sealed) | 0.100 % | 109 | 69 | 32 | 37 | 20 | 20 | 46.38 % | 35.11 % |

The spread between the highest and the lowest is 12.44 percentage points. Every market is below the 60 % target
the frozen scoring contract names, and no market's Wilson lower bound reaches 50 %.

## 4. Conditions 3 and 4: the two L2L reclaims on the 41 ladder-eligible sessions

Both rules are `l2l_reclaim.js` (`l2l-reclaim-backtest-v1`): a line held, left and reclaimed on closed M5
candles; a limit at the reclaimed line placed after the arming close; the next ladder line as the target; the
stop at that distance divided by the multiple. Arming is `first_per_pair`, direction `both`, the ladder is the
one archived snapshot (22 rungs per lane; 43 for the half grid), and only the 41 sessions from 2026-10-05 to
2026-11-30 are simulated. Execution is on the genuine sides of the FTMO tick-rebuilt tapes: a long fills when
`ask.low` reaches the line and exits on the bid; a short fills when `bid.high` reaches the line and exits on the
ask; the stop is taken first on a candle touching both; a gap through the stop exits at the open; a position
still open at 05:00 London is marked inside the session and is never a win or a loss.

**Full L2L 5R** (original ladder, stop at reward/5), 41 sessions per lane:

| market | orders | trades | target | stop | open | no fill | win rate | R total | max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EUR/USD | 38 | 35 | 4 | 30 | 1 | 3 | 11.76 % | −6.0689 | 21.00 R |
| XAU/USD | 35 | 32 | 3 | 19 | 10 | 3 | 13.64 % | +4.2939 | 7.00 R |
| NAS100 | 27 | 27 | 3 | 22 | 2 | 0 | 12.00 % | −2.9692 | 5.00 R |
| BTC/USD | 29 | 28 | 1 | 24 | 3 | 1 | 4.00 % | −15.2987 | 21.088 R |
| **pooled** | **129** | **122** | **11** | **95** | **16** | **7** | **10.38 %** | **−20.043** | **34.3244 R (32.27 %)** |

**Half L2L 3R** (original ladder plus every midpoint, stop at reward/3), 41 sessions per lane:

| market | orders | trades | target | stop | open | no fill | win rate | R total | max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EUR/USD | 41 | 39 | 11 | 28 | 0 | 2 | 28.21 % | +4.7536 | 13.2464 R |
| XAU/USD | 41 | 38 | 9 | 25 | 4 | 3 | 26.47 % | +5.3962 | 8.00 R |
| NAS100 | 28 | 27 | 5 | 22 | 0 | 1 | 18.52 % | −7.0000 | 10.00 R |
| BTC/USD | 29 | 28 | 7 | 21 | 0 | 1 | 25.00 % | 0.0000 | 13.00 R |
| **pooled** | **139** | **132** | **32** | **96** | **4** | **7** | **25.00 %** | **+3.1498** | **13.9138 R (12.09 %)** |

Definitions: a trade is a filled order (target, stop and open together); the win rate is
`target / (target + stop)` over resolved paths; R is the sum of each filled path's R with the spread already
inside the two sides, so gross and net are the same number and no commission or slippage is assumed; the equity
curve is the cumulative R started at 100 units, in date order, pooled in the lane order above, and the drawdown
is its largest peak-to-trough fall, in R and as a percentage of the peak.

**The second source, reported apart.** On the OANDA price=BA sides (same rule, same ladder, same 41 sessions) the
full grid gives 121 trades at 10.58 %, R −13.3075, drawdown 23.6046 R; the half grid gives 133 trades at
21.71 %, R −13.5308, drawdown 27.9189 R. The two venues disagree on the sign of the half-grid total, which is
what eleven sessions of one ladder can do: the figures are a mechanics measurement, not a strategy result.

## 5. What is not claimed

No edge, no approval, no PA-1, no position, no order. BTC/USD is scored on a broker crypto CFD labelled as such,
not on Binance spot. The 480 sessions before 2026-10-05 have no pre-session ladder and carry no L2L figure. The
OANDA series is a second venue and never blended. A bar carrying both sides is a record of the quotes a venue
published, not proof that a stop would have been filled there. The sealed version 12 record, its seal, the
four-condition report and the live trading systems are unchanged.

