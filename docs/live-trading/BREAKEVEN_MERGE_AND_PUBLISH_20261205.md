# The breakeven floor reaches `main`, and the page that states it is published (2026-12-05)

The lane `live-trading/breakeven-cost-20261203` (head `34a401b0`) is merged into `main` and pushed, and the
dashboard's own page serves the new wording. Nothing was sent to a broker and no live position has yet stood at
this level, so the account-side half of the change is still open - that is stated here rather than implied by a
green publication.

## 1. The merge

| | |
| --- | --- |
| branch merged | `live-trading/breakeven-cost-20261203`, head `34a401b05d6606f994f286b59011e0aa40204272` |
| merge base | `e34062868b62ad039497532c5dbfa4f0d63789dd` |
| merge commit | `342b4b50` - `--no-ff`, docs and one cache-buster resolved by hand |
| second merge | `6350a2e5` - `origin/main` brought in after the push was refused, two automated data publishes (`e49dd77a`, `ecc5c7df`, eight `data/*.json` files, 404 insertions and 404 deletions) |
| pushed | the record commit is `d85cf9e9` and it sits on top of `6350a2e5`; `origin/main` was read back with `git log origin/main` after each push |
| footprint vs the `main` it was merged onto | 22 files; the executable ones are `script.js`, `index.html` and the branch's own commit content |

Three conflicts, none of them code:

- `docs/CURRENT_STATE.md`, `docs/CURRENT_TASK.md` and `docs/CHANGELOG.md` were both edited at the top by the branch
  and by `main`. The resolution keeps `main`'s newest entry first, then the branch's 2026-12-03 breakeven entry, then
  the history below it, so nothing `main` published in the same days is dropped and the breakeven record is not
  buried under older work.
- `index.html` differed only in the `script.js` cache-buster. It takes
  `script.js?v=20261203-breakeven-floor`, because the served `script.js` is the one carrying the new copy.
- `script.js` had no conflict. Measured against `main` it differs by **2 insertions and 2 deletions** - the two Live
  Trade Logic strings the branch rewrote - so `main`'s own dashboard work in that file survives untouched.

`lib/l2l_strategy.js`, `scripts/run-live-trading-trader.js` and the rest of `scripts/` were not edited by `main`
between the merge base and the merge, so the branch's own commits are the only executable change in this merge and
no resolution happened inside code. Main's 60-file advance since the base is data, docs and unrelated library work
and is preserved as it stood.

## 2. Published, and what was read back from the published page

| check | result |
| --- | --- |
| `index.html` on `kevincreedycars-debug.github.io/trading-agent-dashboard` | `<script src="script.js?v=20261203-breakeven-floor"></script>` (the first poll of the URL still served `?v=20261123-ladder-coverage-row`; the second, ~30s later, served the new one) |
| published `script.js` | HTTP 200, 1,215,792 bytes |
| `still leaves 25 cents after the round-trip commission` | 1 occurrence in the published file |
| `never sits behind that breakeven level` | 1 occurrence |
| `a small profit rather than the entry` | 1 occurrence |

Both reads were cache-busted with a fresh query string, so the bytes checked are the bytes a visitor without a warm
cache receives. The GitHub Pages builds API answers 404 for this repository (`/pages` and `/pages/builds/latest`), so
publication is evidenced by the served assets rather than by a build record. That readback is of the merged file as it
stood on 2026-12-05 before the allowance was removed; the same day's correction replaced those three strings with the
costs-only wording and bumped the token to `script.js?v=20261205-breakeven-net`, and
`docs/live-trading/BREAKEVEN_FLOOR_NET_20261205.md` §4 is the readback of that publication.

## 3. The stop rules the page states, lane by lane

The page's `The stop is set once, then moves and follows the market` step read, in its own words at the time of this
merge: the 2R move goes to **breakeven, a step past the entry rather than the entry itself - the level that still
leaves 25 cents after the round-trip commission, any swap and a 20-point execution allowance** - and from 3R the stop
follows the market, **never sits behind that breakeven level whatever the trail says**. That allowance was removed
later the same day, and the step was rewritten to say what the owner asked for instead - *breakeven targets at least
+0.25 in the account currency after all applicable trade costs*, with slippage or a gap at the exit able to take the
realised result either side of it; `docs/live-trading/BREAKEVEN_FLOOR_NET_20261205.md` is that correction and the
published wording it left on the page.

| | lane 1 `ftmo-1` and the blind lane `ftmo-3` | lane 2 `ftmo-2` |
| --- | --- | --- |
| target | the next marked line past the entry | the next line past the entry, original or midpoint |
| stop at placement | one fifth of entry-to-target (`--r-multiple 5`) | one third of entry-to-target (`--r-multiple 3`) |
| first amendment | at 2R of **its own** risk: the stop goes to the cost-adjusted breakeven floor, not the entry | same rung, its own R - so its own activation price |
| second amendment | from 3R: keep 3R behind the most favourable price since the ticket's bar, floored by that breakeven level | same rung, its own R and its own trailing prices |
| one amendment per position per run | yes | yes |
| target ever moved | no | no |
| lane identity | magic `20261004` (lane 1), the blind lane's own magic | half grid, magic `20261005`, `--expect-identity`; unchanged by this merge |
| management difference | the blind lane has no call to turn, so a blind position leaves only on its own stop or its own target; lane 1 also exits when the day's call turns | none beyond its own grid |

The rungs `BREAKEVEN_R_MULTIPLE = 2` and `TRAIL_FROM_R_MULTIPLE = 3` are constants of
`scripts/run-live-trading-trader.js` shared by all three lanes, and `MIN_BREAKEVEN_NET = 0.25` sits beside them (and,
until 2026-12-05, `BREAKEVEN_SLIPPAGE_POINTS = 20`, which the owner removed - see
`docs/live-trading/BREAKEVEN_FLOOR_NET_20261205.md`); the lane is a filter on the position list and nothing else. What
differs per lane is the risk R the rungs are measured in - one fifth of the distance on lane 1, one third on lane 2 -
which is why lane 2's activation and trailing levels are its own numbers while the rule that produces them is the
same code. Documents: `docs/live-trading/STRATEGY_LIVE.md` section 60, and
`docs/live-trading/LIVE_L2L_BLIND_RULESET.md` section 6, whose opening line states the two amendments are inherited
from `origin/main` unchanged.

## 4. Why the blind lane diverged before, and what closed it

`docs/live-trading/BLIND_LANE_STOP_OUT_20261119.md` section 2, unchanged by this merge, is the diagnosis: the blind
lane's endings were the target filled, the target touched before a fill, and a hand close - a **stop was deliberately
not an ending**, on the ruleset's own reading that the level is re-armed by the next three-leg deviation. Two faults
followed, and both were in the loop rather than in the rule:

- the trade row was never ended, and `decide` reads the trade before it reads the deviation, so a finished trade went
  on supplying its own level and side and the pair's new line was never the subject;
- the re-arm the design assumed was unreachable in the case that actually happens: the put-back gate wants the newest
  completed candle to straddle the old level, and with the market 160 points below it no candle ever does, so a
  stopped trade whose pair had moved on cycled until the old target happened to print.

A stop is the market answering the level, so it now ends the trade (`stopExit` in `tradeCycle`, plus `entryGone` for
a placed ticket the account no longer shows), and the pair is free for the next three-leg deviation. Blind's stop
management is therefore lane 1's own: 2R to the floor, 3R trailing, floored by it, one move per run, target never
moved.

## 5. What this merge did not prove

- **No live broker observation.** No position has stood at this floor on any of the three accounts, so
  `stops.reviewed` is still 0 and no `modify` carrying the floor has been sent. A test trade was not opened and should
  not be: the capture is the next naturally eligible position.
- **Nothing was deployed by this merge.** The loop file already running in `C:\live-trading\runtime`, `C:\ftmo2` and
  `C:\ftmo3` was placed there on 2026-12-03 (sha256 `33966df9…58`), and those checkouts still read as one modified
  file each - the same one-file deploy drift as 2026-11-05.
- **No suite was rerun for the merge.** No executable line was resolved by hand, so the branch's own evidence stands:
  trader 84/84, lane isolation 13/13, Live Trade Logic tab 5/5, lane 2 9 pass with the same 10 clock-and-fixture
  failures it has at base `e0450dcd`, and the full suite failing the same 49 of 1,315 that base fails of its 1,313.
  What was checked here instead is that the published asset carries the copy those tests read. The one exception is
  the tab's own browser test, which was rerun on the merged tree and passes **5 of 5**
  (`node --test tests/live_trade_logic_tab.browser.test.js`), because the page's copy and the `index.html`
  cache-buster are the two things this merge touched.

## 6. The next step, written so it cannot be lost

Watch the next naturally eligible position on lane 1, lane 2 or the blind lane, whichever reaches 2R first, and read
the floor out of artefacts the loop already writes rather than from anything new:

- `tmp/live-trading-trader.log` on that host: one JSON record per run, and its `stops.rows` carry `fill`,
  `breakeven_stop`, `breakeven_net`, `net_at_held_stop`, `breakeven_costs` (commission, swap, slippage, total) and
  `topped_up`, with `stops.moves` carrying the tool's own answer beside the level asked for.
- `tmp/live-trading-trader-state.json` on the same host: `moves` accumulates the amendments that landed, with the
  reason sentence beside each, and `moves_held` counts them.
- The published `data/live-trading-trader.<lane>.json` is the lane's heartbeat - armed, code hash, last run, what it
  did - and carries no stop rows, so it is not where this is read.

The one thing to compare is the level actually sent against the level the arithmetic asked for, and the one thing
that would falsify the change is a stop that leaves less than 25 cents after the account's own commission and swap.
