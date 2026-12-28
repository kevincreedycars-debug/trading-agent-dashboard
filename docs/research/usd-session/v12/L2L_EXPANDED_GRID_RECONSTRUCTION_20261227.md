# The expanded L2L grid and the four runs over the 521-session window

Written 2026-12-27. Research only. Owner's instruction of 2026-12-27, quoted in both artefacts.

The L2L block of the USD 25-factor backtest was blocked because the archived ladder prices 41 of the 521 sessions
(`docs/research/usd-session/v12/L2L_EXECUTION_REQUIREMENTS_20261227.md`, decision D2). The owner has answered D2 by
making the grid an expandable mathematical grid: the 22 archived rungs are not the limits of the trading range.

## 1. The grid, and how far it was extended

`data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json` (schema `usd-l1-usd-25f-l2l-expanded-grid-v1`), built
by `scripts/build_usd_25f_v12_l2l_expanded_grid.js --package <dir>`.

- **Anchors and spacing.** The two hand-marked seed levels and the `spacing_price` each generated rung already carries,
  read from the archived snapshot in force for the 41 sessions and checked to agree with the live marking file. No
  spacing was changed and no anchor moved.
- **Arithmetic.** `price(step) = anchor_low + step * spacing`, rounded to the instrument's own digits: step 0 is the
  lower seed and step 1 the upper one, so the extension is the same duplication the marking tool performs.
- **Range.** From one rung below the lowest of (the recorded low, the rung at the window's lowest bid low) to one rung
  above the highest of (the recorded high, the rung at the window's highest ask high). The recorded grid is the union
  of the archived snapshot and the live marking file; the price envelope is measured on the private two-sided M5 tapes
  of all 521 sessions. A full rung of headroom beyond price exists on both sides for an entry and its next-line target.
- **Half grid.** The midpoint of every adjacent pair of the full grid, by `l2l_reclaim.ladderFor`, cross-checked
  against `l2l_simulation.midpointLadder`.
- **Origins.** Every rung records where it came from: `seed`, `snapshot_rung`, `live_file_rung`, `gap_filled` or
  `extended`. No generated rung is presented as a historically archived mark.
- **Gaps kept apart.** A session whose tape is a recorded closure (or absent) is a market-data gap and is named; a step
  neither file produced between two it did is a missing rung of the grid and is generated at the established spacing.

| Lane | Anchors | Spacing | Steps | Full rungs | Half rungs | Envelope (bid low - ask high) | Gap steps filled | Extended |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EUR/USD | 1.12308 / 1.12729 | 0.00421 | -30 to 22 | 53 | 105 | 1.01775 (2025-01-13) - 1.20833 (2026-01-27) | 7 | 12 |
| XAU/USD | 4140.51 / 4211.99 | 71.48 | -23 to 22 | 46 | 91 | 2586.40 (2024-12-18) - 5600.15 (2026-01-28) | 2 | 13 |
| NAS100 | 30499.79 / 30774.61 | 274.82 | -53 to 12 | 66 | 131 | 16341.15 (2025-04-07) - 31367.48 (2026-10-06) | 1 | 25 |
| BTC/USD | 83113.66 / 84568.53 | 1454.87 | -48 to 31 | 80 | 159 | 57261.81 (2026-11-25) - 126196.36 (2025-10-06) | 12 | 21 |

Three recorded closures are named, not filled: gold 2025-04-18 and 2026-04-03, Nasdaq 2025-04-18. Every session of
the window has a tape file.

## 2. The four runs

`data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json` (schema `usd-25f-v12-direction-filtered-l2l-v1`),
built by `scripts/build_usd_25f_v12_l2l_expanded_results.js --package <dir>`. Mechanics are the documented reclaim on
genuine bid/ask sides (`l2l_reclaim.js` + `l2l_reclaim_bid_ask.js`), arming `first_per_pair` (decision D1), as Phase 22
ran them; only the grid and the window change.

| Run | Sessions | Rule | Orders | Filled | Target / stop / open / never filled | Win rate | Net R | Max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Standalone Full L2L 5R | 521 | `documented_reclaim_5r` | 1826 | 1712 | 171 / 1303 / 238 / 114 | 11.60 % | -180.8295 | 182.6675 R (179.37 %) |
| Standalone Half L2L 3R | 521 | `documented_reclaim_3r` | 2022 | 1830 | 399 / 1340 / 91 / 192 | 22.94 % | -86.8830 | 123.0305 R (122.67 %) |
| Direction-filtered Full L2L 5R | 109 called | `documented_reclaim_5r` | 375 | 345 | 46 / 248 / 51 / 30 | 15.65 % | +29.3742 | 31.2836 R (23.57 %) |
| Direction-filtered Half L2L 3R | 109 called | `documented_reclaim_3r` | 420 | 364 | 87 / 262 / 15 / 56 | 24.93 % | +10.7604 | 38.8977 R (33.93 %) |

The direction filter is the engine's own call: a BULLISH dollar call arms the short side of every USD-quoted lane, a
BEARISH call the long side, and a morning with no call arms nothing. 109 of the 521 sessions are calls; one further
morning carries a direction with its gate closed and is not a call. The side rule is the one the Astra V2 lane had
already fixed (`usd-llm-challenger-v2-assessment-export.json#l2l.side_of_direction`).

## 3. The matched-session comparison

The same artefact carries `matched_sessions`: Astra V2's 64 committed assessments and the engine's own call on the same
64 sessions, on the same expanded grid, with the same rule module and the same bid/ask execution, each under its own
directional and trade gate.

| Arm | Rule | Orders | Filled | Net R |
| --- | --- | --- | --- | --- |
| 25-factor engine, directional gate | Full 5R | 225 | 204 | -14.2719 |
| 25-factor engine, directional gate | Half 3R | 244 | 207 | +2.1922 |
| 25-factor engine, trade gate | Full 5R | 34 | 32 | -4.9052 |
| 25-factor engine, trade gate | Half 3R | 39 | 35 | -7.6422 |
| Astra V2, directional gate | Full 5R | 162 | 146 | -55.9645 |
| Astra V2, directional gate | Half 3R | 179 | 152 | -37.4889 |
| Astra V2, trade gate | Full 5R | 45 | 40 | -11.2076 |
| Astra V2, trade gate | Half 3R | 51 | 43 | -21.5805 |

A NO_CALL arms nothing: Astra V2 abstained on 17 of the 64 and would trade 13, against the engine's 10.

## 4. What is preserved, and how the reconstruction is labelled

The Phase 22 artefact's 41-session results on the archived 22-rung snapshot are unchanged and remain the only
as-of-ladder historical result; the results artefact quotes them under `reconstruction.preserved_historical_results`
and the page keeps printing them in their own rows. The 521-session figures are a **retrospective fixed-grid
reconstruction** for the 480 sessions that opened before 2026-10-05: the grid did not exist as a marking then, and the
artefact says so in `reconstruction`, on every expanded row and in the page's caveat. The 41 sessions inside the
521-session run are not the archived result either - the grid is wider, so a different line can arm first - and the two
sets of figures are filed apart and never added together.

## 5. Astra V2's intake

`data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json` (schema `usd-llm-challenger-v2-results-v1`) is built by
`scripts/build_usd_llm_challenger_v2_results.js` from the challenger lane's own Coordinator report (execution 8308 of
workflow `V43a5gWNOy585o74`) and its run record, both taken byte-for-byte from
`research/usd-llm-challenger-v1-20261227`. `intake.naming` reconciles the lane's filename with the one the dashboard
was built to read; `intake.provenance` recomputes every digest the report pins.

| Measure | Astra V2 | 25-factor engine, same 64 mornings |
| --- | --- | --- |
| DXY scored | 47 of 64 | 64 of 64 |
| DXY accuracy | 34.04 % | 42.19 % |
| Wilson 95 % lower bound | 22.17 % | 30.87 % |
| NO_CALL | 17 | 0 |
| Would trade | 13 | 10 |
| Cost | $1.059764 for one request | no API cost |

The balanced primary sample is 54 mornings (27 engine hits, 27 engine misses): engine 50.00 %, Astra 35.90 %.
`ladder_comparison.status` is `PREPARED_NOT_EXECUTED`: the second blinded request over the 41 ladder-eligible mornings
has not been run and no figure from it is published.

## 6. Guards and what this does not claim

`tests/usd_25f_v12_l2l_expanded_grid.test.js` (7 tests), `tests/usd_25f_v12_l2l_expanded_results.test.js` (6 tests) and
`tests/usd_llm_challenger_v2_results.test.js` (4 tests) hold the three artefacts to their anchors, their arithmetic,
their pinned digests and each other; `tests/backtest_results.browser.test.js` re-states the page's new figures.

No edge, no rule approval, no model change, no position; a wider grid is arithmetic on two hand-marked anchors, not an
optimisation; a generated rung is not a historical mark; and nothing here touches the sealed version 12 record, its
seal, the four-condition report, the archived snapshot or any live trading system.

