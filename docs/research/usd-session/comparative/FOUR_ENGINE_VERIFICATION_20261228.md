# Four-engine comparative package - verification and the four models

**Verified 2026-12-28** · research only · no rule approved, no PA-1 signed, no trade placed, no edge claimed.

This note records the checks run on the Data Gatherer's four-engine comparative package once it was promoted into
this repository, and the comparison the dashboard's section 08 and the comparative evidence PDF both draw. The
written report it sits beside is `USD_L1_FOUR_ENGINE_COMPARISON_20261228.md`; the figures below are the ones the
dashboard's shared summary holds (`data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json`).

## What was verified

`node scripts/verify_usd_l1_four_engine_comparison.js` re-derives what it can without the page's module, the Data
Gatherer's verifier or any builder. It passes **18/18**.

| # | Question | What the check does | Result |
| --- | --- | --- | --- |
| 1 | Matching session dates and outcome definitions | The replay's 521 dates are the sealed record's 521; both flat-band rules (DXY direct, the other four inverted) re-derive all 5,210 published replay cells and the 1,760 identical-date cells with no mismatch | PASS |
| 2 | Trade count reconciliation | Filled = equity-curve rows; target + stop + open = filled; resolved = target + stop; win rate = target / resolved; mean R = net R / filled; the by-market blocks sum to the pooled block on orders, fills, outcomes and net R (80 blocks, 15,217 rows) | PASS |
| 3 | Identical execution mechanics | One rule object per venue and rule across all five arms and both frames; every trade sits on a morning the engine made that call and on the side the call implies; the trade-approved arm is a subset of the direction-matched arm | PASS |
| 4 | Correct equity curves | Cumulative R, equity units from 100 and drawdown from the running peak re-computed row by row; maximum drawdown in R and in per cent re-computed per block | PASS |
| 5 | Consistent dashboard/PDF figures | The shared summary pins the digests of the comparison, the replay and the module, records 18/18 checks, and its 1,883 rows equal the published aggregates; the Astra 8310 results file equals the comparison's identical-date frame; the written report quotes the same headline figures | PASS |
| 6 | Native versus uncalibrated conviction | The candidate states NOT_CALIBRATED on every morning and publishes no band in any frame or cohort cell; the live node's 0-100 conviction re-buckets into the six published ten-point buckets exactly; the four other scales are reported as they stand | PASS |
| 7 | Missing historical inputs and limitations | F7 (weight 24) and F8 (weight 12) score NEUTRAL on all 521 mornings and are named unavailable; dxy_d1 absent 44 sessions, gold 7, NQ 35 - each equal to the stated gap; the artefact's limits and not-claimed lists are published with it | PASS |
| 8 | No private tapes or credentials | A token scan of the ten committed files: no tape row, no CSV row, no provider export, no drive path, no key or credential; the four `.csv` mentions are `.local/` provenance paths beside their digests, as the Phase 22 artefact already carries | PASS |

The same reconciliation runs in the browser on every open (`backtester/assets/backtest-results-comparison.js`, 18
checks); an artefact that fails any of them reads `Rejected` and draws no figure.

## Promoted files and their digests

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json` | 5,677,539 | `fb91657fff061eac1892912bb6a840dead65fe2f5c722aba517ce4516f87f5a3` |
| `data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json` | 755,878 | `9280ac79e7d6068f5d10c619cfcb04589f7861fed7e00ba4ae1bd2b0c381023a` |
| `data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json` | 10,571,952 | `c134040a1c9398654c0aac840530d1a0c1c6eccbab964509fb1166796e4adf9b` |
| `data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json` | 20,515 | `a1452524381273c6b7abcde5af530bc0b6a3ca71fc79ce58c543e59e69069cff` |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json` | 98,999 | `32955829057fd1ffe32ad68c52813fbd9c3cd25e06b81d1c789cbca13e914f11` |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json` | 2,058 | `7759bc04833693301c4c9feff74206a002641efe3ff60072514526756649f465` |
| `docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.md` | 21,379 | `29b611b65221d7a88a9fef7cb78380a46a742984f82e0428142a87d9e3275717` |

Filed beside them: `usd-llm-challenger-v2-cohort-results-v1.json` (the transfer manifest's adapted 88-morning block,
verbatim, rebuilt byte for byte by `scripts/build_usd_llm_challenger_v2_cohort_results.js --check`) and
`usd-l1-four-engine-comparison-summary-v1.json` (872,218 bytes, rebuilt by
`scripts/build_usd_l1_comparison_summary.js --check`).

## The four models, on the same outcomes

Directional accuracy against the frozen DXY outcome (condition 1). Every engine keeps its own denominator.

| Engine | Full period, 521 mornings | Identical dates, 88 mornings | Wilson lower (521 / 88) | Trade-approved mornings |
| --- | --- | --- | --- | --- |
| Equal-Weighted Programmatic Baseline | 109 calls, 84 scored, 44.05 % | 88 calls, 80 scored, 43.75 % | 33.92 % / 33.41 % | 17 / 14 |
| Research-led candidate v0.2.1 | 196 calls, 140 scored, 50.00 % | 82 calls, 74 scored, 45.95 % | 41.83 % / 35.07 % | 189 / 77 |
| Live USD Layer 1 24H (replayed) | 507 calls, 364 scored, 50.55 % | 85 calls, 77 scored, 49.35 % | 45.43 % / 38.48 % | 507 / 85 |
| Astra run 8310 (88 mornings) | 69 calls, 64 scored, 42.19 % | 69 calls, 64 scored, 42.19 % | 30.87 % / 30.87 % | 26 / 26 |
| Astra run 8308 (64 mornings, separate arm) | 47 calls, 47 scored, 34.04 % | 47 calls, 47 scored, 34.04 % | 22.17 % / 22.17 % | 13 / 13 |

No engine's Wilson lower bound reaches 50 % on either frame: on this window the intervals all cover chance.

Reclaim execution on the expanded ladder, FTMO ticks, pooled over the four ladder markets. **Direction-matched** is
the maximum-opportunity arm; **trade-approved** adds each engine's own gate (the live lane's gate is the direction,
so its two arms are identical).

| Engine | Rule | Gate | Orders | Filled | Target / stop / open | Unfilled | Win rate | Net R | Max drawdown R (%) |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| Baseline | Full 5R | direction-matched | 185 | 170 | 26 / 119 / 25 | 15 | 17.93 % | +37.6378 | 19.4783 (14.37) |
| Baseline | Full 5R | trade-approved | 27 | 24 | 5 / 16 / 3 | 3 | 23.81 % | +9.1112 | 10.0000 (8.55) |
| Baseline | Half 3R | direction-matched | 209 | 181 | 40 / 134 / 7 | 28 | 22.99 % | -8.9635 | 33.9687 (32.98) |
| Candidate | Full 5R | direction-matched | 346 | 321 | 42 / 238 / 41 | 25 | 15.00 % | +15.6932 | 25.9654 (24.85) |
| Candidate | Full 5R | trade-approved | 337 | 313 | 41 / 232 / 40 | 24 | 15.02 % | +15.8657 | 29.9654 (28.68) |
| Candidate | Half 3R | direction-matched | 389 | 344 | 76 / 252 / 16 | 45 | 23.17 % | -15.1780 | 44.4770 (41.35) |
| Live Layer 1 | Full 5R | direction-matched | 863 | 818 | 77 / 619 / 122 | 45 | 11.06 % | -109.0835 | 109.0835 (109.08) |
| Live Layer 1 | Half 3R | direction-matched | 993 | 893 | 185 / 657 / 51 | 100 | 21.97 % | -70.8146 | 98.1275 (96.62) |
| Astra 8310 | Full 5R | direction-matched | 132 | 121 | 6 / 93 / 22 | 11 | 6.06 % | -47.1961 | 50.0813 (49.10) |
| Astra 8310 | Full 5R | trade-approved | 47 | 43 | 3 / 30 / 10 | 4 | 9.09 % | -8.8640 | 13.6915 (13.42) |
| Astra 8310 | Half 3R | direction-matched | 142 | 126 | 21 / 101 / 4 | 16 | 17.21 % | -35.6270 | 38.8578 (37.73) |
| Astra 8310 | Half 3R | trade-approved | 52 | 49 | 11 / 35 / 3 | 3 | 23.91 % | -1.1690 | 8.7692 (8.15) |
| Astra 8308 | Full 5R | direction-matched | 88 | 80 | 5 / 61 / 14 | 8 | 7.58 % | -25.6443 | 31.5205 (30.89) |
| Astra 8308 | Half 3R | direction-matched | 101 | 85 | 13 / 69 / 3 | 16 | 15.85 % | -29.1690 | 32.1690 (31.23) |

On the identical 88 mornings the same blocks read: baseline 5R direction-matched 149 orders, +4.3927 R, drawdown
22.5627 R; candidate 5R -9.2310 R; live 5R -19.9022 R and 3R -38.6270 R; Astra 8310 5R -47.1961 R and 3R -35.6270 R;
Astra 8308 5R -25.6443 R and 3R -29.1690 R.

What the figures say, and what they do not:

- The **Full L2L 5R direction-matched** arm is the only positive one for the two programmatic engines (+37.6378 R
  baseline, +15.6932 R candidate) and it is negative for the live lane (-109.0835 R) and for both Astra runs
  (-47.1961 R and -25.6443 R). The **Half L2L 3R** arm is negative for every engine on this ladder.
- The **live lane** calls 507 of 521 mornings and trades the ladder on every one of them: its accuracy sits at chance
  and its execution pays the ladder's cost, with a 109.08 R drawdown that is the whole of its loss.
- **Astra** abstains often (19 NO_CALL of 88; 17 of 64 on its own arm) and its trade answers cut its exposure to 47
  and 52 orders, which shrinks its loss without turning it positive.
- The live engine is a replay on the **sealed** fields: F7 (weight 24) and F8 (weight 12) are absent from the dataset
  on all 521 mornings, dxy_d1 on 44, gold on 7 and NQ on 35, and they are stated rather than proxied.
- Everything here is a retrospective measurement on an exposed window, on a retrospective expanded ladder that prices
  480 of the 521 sessions before its anchors. Nothing is out-of-sample, nothing is a strategy result and no engine
  beats another: the intervals overlap.

## What is not yet done

The Designer's reviewed comparative evidence PDF is not in this repository. The dashboard (section 08) links
`docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf` prominently the moment it is
published and names the path until then; it reads the same shared summary these figures come from, so the two cannot
disagree once the PDF lands.

