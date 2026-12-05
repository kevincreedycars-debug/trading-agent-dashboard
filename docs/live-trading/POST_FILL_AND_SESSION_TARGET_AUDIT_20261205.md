# Post-fill stop tracking and session target retirement — audit of 5 December 2026

The owner's two instructions of 2026-12-05, and what the records actually show. Nothing here is deployed: the fixes
are prepared on `live-trading/post-fill-stop-and-session-retirement-20261205` for review.

## 1. What was asked

1. A stop's rungs must be measured only from the prices a position printed **after it filled**, with R fixed as the
   distance between the actual fill and the original initial stop.
2. A set-up whose **target the trading session has already reached** is retired for the rest of that session, even if
   no trade was taken at the time.

## 2. Evidence base

| Source | What it is |
| --- | --- |
| `reports/trade-review/2026-12-04/inputs/state/ftmo-{1,2,3}/live-trading-trader-state.json` | the three lanes' trader state: 200/200/200 placements, `moves` rows with `moved_at_utc`, `best_price`, `at_r`, `held_stop`, `fill` |
| the same manifests' `data/live-trading*.json`, and the newer published copies in `data/` | each lane's own feed: M5 bars (576 per pair), `closed_trades` with `opened.time_utc`, quotes, the stated `server_offset_seconds` |
| `docs/live-trading/sop/trade-model-sop.html` (v1.2) | the rules as written |

The scan is reproducible: `stop-audit.js`, `entry-audit.js`, `show-rows.js` and `suspects.js` were run against those
files from a scratch folder (`.local/tmp-sop`, ignored). Every amendment was rebuilt as: placement instant and price,
actual fill instant and price from the account's closed record, the bar window from the placement, the bar window from
the fill, and the first bar after the fill whose extreme reached the trigger the code used.

## 3. Were stops moving too early? Yes — and why

**Cause, in code.** `stopReview` in `scripts/run-live-trading-trader.js` read its market window from
`placement.placed_at_utc` — the instant the **order was sent** — and priced the rungs from `placement.entry`, the
**level the order asked for**. `marketExtreme` and `marketHasReached` then counted every M5 bar dated at or after that
instant. A limit that waited hours under the market therefore arrived at its fill with the high it printed *before*
the fill already counted as a run in the trade's favour. A bar whose time could not be read was included as well, and
a window that could not be dated at all fell back to **every bar in the snapshot**.

**Counts.** Of the amendments the state files remember and the feeds can date: FTMO 1 12 of 89, FTMO 2 1 of 26,
FTMO 3 12 of 166 are **confirmed early** — the trigger the code used was already printed before the fill, and no bar
wholly after the fill reached it before the amendment landed. 22 more are *uncertain* (the only crossing is inside the
candle the fill happened in, which bar data cannot order); the rest are consistent.

**Three timelines, FTMO 1** (all breakeven rungs; the trigger is `entry + 2R` on the code's own numbers):

| | ticket 313565343 | ticket 313642570 | ticket 312967673 |
| --- | --- | --- | --- |
| order placed | 12-04 06:06:34Z at 26927.13 | 12-04 10:26:35Z at 51106.52 | 12-03 00:21:32Z at 27201.95 |
| original stop / R | 26872.166 / 54.964 | 50815.546 / 290.974 | 27092.022 / 109.928 |
| **actual fill** | 12-04 08:00:30Z at 26924.68 | 12-04 11:05:29Z at 51100.27 | 12-03 09:57:26Z at 27201.68 |
| trigger used (2R) | 27037.058 | 51688.468 | 27421.806 |
| highest price **before** the fill | 27051.53 | 51873.54 | 27566.83 |
| highest bar **wholly after** the fill, before the amendment | 26971.93 | 51384.82 | 27221.53 |
| amendment landed | 08:11:34Z (**11 min after the fill**) | 11:16:34Z (11 min) | 10:06:34Z (9 min) |
| verdict | confirmed early | confirmed early | confirmed early |

Ticket 313764839 (BTCUSD long) is the same shape: filled 15:10:13Z at 51049.3, breakeven landed 15:21:35Z, and the
pre-fill high of 51706.22 is what met the 51688.468 trigger — 18 points over it, with nothing after the fill near it.

**Not the cause:** the fill-versus-order basis on its own. On these three the fill was within 20 points of the order
level, and the fill-based trigger (2R from the fill) was *also* unreached after the fill. The defect is the **window**;
the basis is a second, smaller defect that only bites when a limit fills away from its level.

**Classification:** confirmed trader defect (the trader loop, all three lanes, every lane through the same
`stopReview`). Not a reporting defect: the report draws an amendment at `moved_at_utc`, which is when it landed, and
draws only rows the terminal accepted.

## 4. Was the BTC trade entered after its target had been reached? Yes

**Cause, in code.** `reviewPendings` cancels a *standing* limit when the market reaches its target — but its window
started at the instant the ticket was left, so a target touched earlier in the session was invisible. `decide` had no
target check at all: a fresh crossing, and a re-entry, were placed whatever the session had already done.

**The case the owner described** (FTMO 1, BTCUSD long, session 2026-12-04 — the session opened 2026-12-03T23:01Z):

| step | instant |
| --- | --- |
| session opens (Europe/Prague midnight) | 2026-12-03 23:01Z |
| target 52561.39 first touched in the session | 2026-12-03 23:05Z |
| **last** touch of the target before the entry | 2026-12-04 13:40Z |
| order placed (fresh crossing, long at 51106.52) | 2026-12-04 14:56:33Z |
| position filled | 2026-12-04 15:10:13Z |
| next ticket at the same level placed (re-entry) | 2026-12-04 15:56:34Z, filled 16:00:01Z |

So the entry filled **90 minutes** after the last touch of its own target (the re-entry 140). Five more FTMO 1 longs
at 51106.52 on the same day sit in the same state: 08:36 (117 min after the last touch), 10:26 (227 min), 11:26
(287 min).

**Counts** (same-session target touched before the ticket was placed, and the ticket filled anyway): FTMO 1 6,
FTMO 2 13, FTMO 3 13, plus one FTMO 2 order that was touched while it was pending. Ticket 313565343 is the US100
case: target 27201.95 reached at 03:10Z, order placed 06:06Z, filled 08:00Z.

**Classification:** confirmed trader defect on all three lanes. The report states these as ordinary entries because
nothing upstream marks them; there is no "target-consumed" state in the trader today.

## 5. Quote basis used for a touch, stated once

A position of a side closes at one side of the spread: **a long exits at the bid, a short at the ask.** That is the
price the loop already used for its targets (`exitPriceFor`), and the same price is used for a stop's rung and for a
session target touch. Bars are read at their extreme for the side being measured — a long at the high, a short at the
low — and only from bars that start at or after the window's instant. A bar that overlaps the instant (the candle a
fill landed in) is excluded, and the row says so rather than claiming the rung was reached after entry.

## 6. What the fixes do (prepared, not deployed)

`scripts/run-live-trading-trader.js`:

- **Tracking starts at the fill.** `fillReading` resolves the instant: the snapshot's own UTC instant, else the feed's
  position row (`opened.time_utc`), else the broker's clock converted with the feed's `server_offset_seconds`, else
  the state's own first sighting of the ticket (`state.fills`). With none of those the run records the sighting and
  sends nothing: five minutes' delay at worst, and never a rung measured on pre-fill prices.
- **R is the fill against the original stop** (`fillRisk`), re-read from the placement's stop on every run, so a moved
  stop never redefines it. `marketExtreme` and `marketHasReached` take the fill instant, and an undated window now
  contributes no bars at all (previously: every bar).
- **Session retirement.** `targetTouchedInSession` reads the session's own bars from
  `lib/l2l_strategy.js sessionStartMs` (Europe/Prague, the clock the daily limits roll on). `decide` refuses a fresh
  entry **and** a re-entry when the set-up's target has been reached, records a row in `state.retired`
  (`symbol|side|level|target` plus the session) and reads it back after a restart. `reviewPendings` judges a standing
  limit's target over the session rather than from its own placement.
- **Blind lane.** `blindWatchPairs` drops a line whose both sides are retired when it selects the pair, and re-selects
  out when both sides of the standing pair are retired; one side retired is refused by `decide` and the other trades.
- **Tool.** `tools/mt5-bridge/live-trading-order.py status` now states `opened_server` (`position.time`), so the fill
  instant is exact on the first read after a fill rather than waiting for the next feed publish.

Polling honesty: the loop ticks every five minutes. An order **can** fill between the check that sees a target touch
and the cancel that follows it. The fix does not claim otherwise; such a fill must be reported as a late fill. Whether
it should then be closed at market is decision D in the SOP (v1.2, page 33).

## 7. Tests

`tests/live_trading_post_fill.test.js` (new, 13 tests) and two added tests in `tests/live_trading_trader.test.js`:
pre-fill extremes do not move a stop; a fill inside a candle excludes that candle; the fill price sets R and the rung;
a re-entry inherits nothing; a restart keeps the original risk and reads the sighting back; long and short rungs; the
broker's clock is converted or refused; a session target retires the set-up and survives a restart and a refresh; a
stop-out and other levels, directions and targets are not retired; a target touched before a limit went out still
cancels it; the blind pair re-selects away from retired lines; an undated fill is labelled rather than guessed.

Suite state: `tests/live_trading_trader.test.js` 86/86, `tests/live_trading_post_fill.test.js` 13/13,
`tests/live_trading_lane_isolation.test.js` 13/13. The failures in `live_trading_lane2`, `live_trading_blind_lane`,
`live_trading_deviation_sequence` and `l2l_strategy` are pre-existing and unchanged: 12 and 15 respectively, the same
names before and after this branch (checked against `main` at 32930a43 in a separate worktree).

## 8. Handover to the report agent (fields, not edits)

The report already does the right thing with what it has: it draws an amendment at `moved_at_utc`, counts refused and
planned rows without drawing them, and says when the stop history is incomplete. What it cannot state yet, because the
trader did not write it, is the basis:

- add `fill_at_utc`, `window_from_utc`, `fill_basis` and `risk_basis` to the stop timeline once `moves` rows carry
  them (they do on this branch), so a chart can shade the pre-fill stretch;
- the cases above are the ones to check the change against: 313565343, 313642570, 312967673 (early breakeven) and
  313764839, 313797774 (entry after the target).

## 9. Still open

- **Decision D (SOP v1.2, page 33):** whether a position filled between a target check and its cancellation is closed
  at market or left to its own stop and target.
- **The tool change** (`opened_server`) touches a deployed file: it goes with the reconciliation, not on its own.
- No live position has yet been stopped at the net floor, so broker acceptance and the realised net after costs remain
  unproved, as the SOP already records.
