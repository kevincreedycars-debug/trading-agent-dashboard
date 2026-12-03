# The local suite's 50 failures on 2026-12-03, and why they are not this task's

Recorded, not fixed. The 2 December trade review was the task; this page exists so the next reader does not have to
rediscover that `npm test` is red, or guess whether the reporting change caused it.

## What was run, and what it showed

Both runs are the whole local suite, `npm test` (which is `node scripts/test-local.js`), in the same worktree, one after
the other, on 2026-12-03:

| run | tree | tests | pass | fail | skipped |
| --- | --- | --- | --- | --- | --- |
| baseline | the two reporting files as they were at `b1606dea` | 1315 | 1261 | **50** | 4 |
| with the change | `4c64758f` (the reporting commit) | 1320 | 1266 | **50** | 4 |

The failing *names* are identical between the two runs. The only difference `Compare-Object` finds is the numbering in
the TAP output (`not ok 1292` becomes `not ok 1297`), because the reporting commit adds five tests ahead of them. So the
50 failures are pre-existing, not caused by the review's changes: the review's own file,
`tests/trade_review_pdf.test.js`, passes 23 of 23 inside that same `npm test`.

## The commands that reproduce them

Each was run on 2026-12-03 after the change, and each ends `# fail` with the count shown.

| command | failing | what it is about |
| --- | --- | --- |
| `node --test tests/l2l_strategy.test.js tests/l2l_half_grid.test.js` | 22 (15 + 7) | the L2L strategy's confirmation, crossing and target arithmetic, and the half-grid readings |
| `node --test tests/live_trading_lane2.test.js tests/live_trading_blind_lane.test.js tests/live_trading_deviation_sequence.test.js` | 12 (10 + 1 + 1) | lane 2's ticket shape and re-entry sequence, the blind lane's expiry sentence, the deviation sequence |
| `node --test tests/layer1_backtest_report.test.js tests/h1_candidate_dxy_cash.test.js` | 2 | the committed backtest markdown against a fresh render, and the DXY cash candidate against its bundles |
| `node --test backtester/tests/site_nav_consistency.browser.test.js tests/backtesting_h1.browser.test.js tests/dashboard_globe_landmasses.browser.test.js tests/layer1_call_flow.browser.test.js tests/usd_layer1_call_flow.browser.test.js tests/usd_layer1_logic_page.browser.test.js tests/live_trading_chart_zoom.browser.test.js tests/research_library.browser.test.js` | 13 | the served site's shared top bar and rail, the H1 tab, the home globe's landmasses, the two call maps, both dashboards' pages, the M5 zoom, and `research_library.browser.test.js` failing as a file |
| `node --test tests/refresh_progress.browser.test.js` | 0 or 1 | two tabs coordinating through `localStorage`: it failed inside the full suite and passed alone, so it is a race rather than a standing failure |

49 fail deterministically; the 50th is that two-tab race. Nothing in that list is touched by
`scripts/build-trade-review-pdf.js` or `tests/trade_review_pdf.test.js`, and no other file imports either.


## The full list

Fifty `not ok` lines, with the file that owns each, read from the suite's own TAP output rather than by hand.

| file | failing tests |
| --- | --- |
| `backtester/tests/site_nav_consistency.browser.test.js` | 2 - "every page carries the partial's render byte for byte, in the page's own line endings"; "all fourteen served pages show one bar and one rail, and every link it offers goes somewhere" |
| `tests/backtesting_h1.browser.test.js` | 1 - "the H1 tab renders measured coverage and a clickable blocked morning without legacy counts" |
| `tests/dashboard_globe_landmasses.browser.test.js` | 2 - "the home page's globe is drawn as the Earth..."; "the globe's bitmap is sized for the reader's own screen..." |
| `tests/h1_candidate_dxy_cash.test.js` | 1 - "the committed candidate reproduces from run-v1, the tape and the evidence bundles" |
| `tests/l2l_half_grid.test.js` | 7 - the four half-grid entry/target/stop readings, the one-third stop check, lane 1's five-to-one on the same bars, and the half-grid reading stating its grid |
| `tests/l2l_strategy.test.js` | 15 - the confirmed long, the open bucket, the stale stop block, the two-lines-at-once entry, the refused crossings, one reading per instrument, the instant handed through, the two-newest-closes crossing, the point beyond the level, the short's crossing, the three prices, the buy stop, the generated line, and the line with no stamp |
| `tests/layer1_backtest_report.test.js` | 1 - "the committed markdown equals a fresh render of the stored artefacts" |
| `tests/layer1_call_flow.browser.test.js` | 2 - "the dashboard reaches the call map from the shared top bar and the rail"; "the map carries the shared navigation on screen, and prints as the map alone" |
| `tests/live_trading_blind_lane.test.js` | 1 - "the expiry is stated in the deviation's own legs, and a caller that states the instant gets it on both paths" |
| `tests/live_trading_chart_zoom.browser.test.js` | 1 - "the M5 pane zooms, and two marked levels each side survive every step" |
| `tests/live_trading_deviation_sequence.test.js` | 1 - "without --require-deviation the first approach from below still places, which is the deployed behaviour" |
| `tests/live_trading_lane2.test.js` | 10 - lane 2's ticket shape, lane 1 untouched on the same bars, pausing entries, the re-armed put-back, a put-back with no exit, the stated row, a withdrawn limit, a replacement, one placement per pair, and a fresh crossing after a take-profit |
| `tests/refresh_progress.browser.test.js` | 1 (flaky) - "two tabs coordinate through localStorage and block the second trigger" |
| `tests/research_library.browser.test.js` | the file itself fails |
| `tests/usd_layer1_call_flow.browser.test.js` | 2 - the same two navigation assertions on the USD call map |
| `tests/usd_layer1_logic_page.browser.test.js` | 2 - the dossier reached from the top bar, and the dossier rendering offline at two widths |

## What this page does not say

It does not say when each of these broke, or which commit did it: that needs a bisect per file, and none of it was
asked for here. It says only that they fail identically before and after the reporting change, so a red suite is not
evidence against the review, and that fixing them is a task of its own.
