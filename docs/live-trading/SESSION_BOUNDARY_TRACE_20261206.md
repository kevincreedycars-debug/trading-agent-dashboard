# Where the trading day comes from, and what approved FTMO 2's trailing distance

Verified 2026-12-06 against the running lanes (FTMO 1 `C:\live-trading\runtime`, FTMO 2 `C:\ftmo2`, FTMO 3 `C:\ftmo3`),
not against a branch. Nothing in this document changes a live behaviour: it records what the code and the ticks say,
and names the places where a written word and the code disagree.

## 1. The session boundary, traced

**The plain answer.** Our trading day starts at **23:00 UK time** and ends at **23:00 UK time**, because the FTMO
account's own day and loss limits roll on the broker server's calendar day, which is `Europe/Prague` — one or two hours
ahead of UTC, and therefore always the same instant as midnight in London. Winter: opens 23:00Z. Summer: opens 22:00Z.
Either way it is 23:00 in the UK, including the two weekends when the clocks change, because Prague and London move on
the same instant.

**The only definition.** `lib/l2l_strategy.js:311` `SESSION_TIMEZONE = "Europe/Prague"`, used by
`tradingSessionKey()` (line 319) and `sessionStartMs()` (line 338). The loop's own day counter is the same zone,
stated independently at `scripts/run-live-trading-trader.js:3157` `TRADE_DAY_TIMEZONE = "Europe/Prague"` and read back
in every tick as `caps.trade_day_timezone`. There is no other session constant in the live path: `--align` and
`--settle-seconds` move a tick within its five-minute slot, and the feed's `server_offset_seconds` dates bars only.

`sessionStartMs` walks back from the caller's own instant in five-minute steps to the first instant whose Prague date
differs, and returns that instant — the boundary **at the caller's own phase**, not on the bar grid:

| run instant (UTC) | Prague date | session window opens | UK time at that instant |
| --- | --- | --- | --- |
| 2026-12-06T17:51:30.003Z | 2026-12-06 | 2026-12-05T23:01:30.003Z | 23:01 |
| 2026-12-06T17:51:31.400Z | 2026-12-06 | 2026-12-05T23:01:31.400Z | 23:01 |
| 2026-12-06T23:00:00.000Z | 2026-12-07 | 2026-12-06T23:00:00.000Z | 23:00 |
| 2026-07-15T12:00:00.000Z | 2026-07-15 | 2026-07-14T22:00:00.000Z | 23:00 |
| 2026-03-29T22:30:00.000Z | 2026-03-30 | 2026-03-29T22:00:00.000Z | 23:00 |

**Daylight saving** needs no special case: the formatter resolves the zone per instant, so the walk lands on 23:00Z in
winter and 22:00Z in summer, and the two changeover weekends are ordinary because Prague and London shift together.

**The same session everywhere.** One key decides the daily counters, the deviation/put-back windows and the retirement
check. The live read-back states it three ways on every lane: `caps.trade_day: "2026-12-06"`,
`caps.trade_day_timezone: "Europe/Prague"`, and each row's own `crossing.since_utc: "2026-12-05T23:01:31.400Z"` with
`since_basis: "session"`. The retirement check uses `sessionStartMs` + `barsSince` (`TRADE_MODEL_SOP.md` 4.8), so it
is the same boundary the counters use — not midnight, and not 05:00, which nothing in the live path uses.

## 2. The BTC target-before-entry example, on the confirmed boundary

Session 2026-12-04 opened at 2026-12-03T23:01Z (Prague midnight 23:00Z, the run's phase 23:01). Target 52561.39 was
first touched on the bar opening 23:05Z — the session's second bar — and last touched 2026-12-04T13:40Z; the order was
placed 14:56:33Z and filled 15:10:13Z. Both touches fall inside the session the counters call 2026-12-04, which is why
the set-up was retired and the fill was closed. Nothing in that example sits in the first five minutes of the day.

**One narrow hole, stated rather than smoothed over.** Because the window opens at 23:01:31Z rather than 23:00Z, the
bar that opens at 23:00Z — the trading day's first five minutes — is never read by the retirement check (a bar must
start at or after the window). A target touched only inside that first bar cannot retire a set-up until a later bar
shows the touch. It is permissive, not conservative, and it is the only place where "the whole session" means "the
session from its second bar". The remedy is to floor the walk to the five-minute grid; it is not applied here because

## 3. FTMO 2's 1.5R trailing distance: no approving instruction was found

- The only dated instruction on the distance is the review of 2026-12-05, whose words are "the trailing distance
  halved consistently to **1.5R**" (`TRADE_MODEL_SOP.md` 4.5 R2, commit `32930a43`, 2026-12-05). Its own R2c states
  that the distance stayed an **open question** (decision A) with two readings: 1.5R of FTMO 2's own R (`0.00063`) or
  half of FTMO 1's price distance (`0.00075`). No later message, note or decision record chooses between them.
- What is live: `strategy.rungs: {"breakeven_r":1,"trail_from_r":1.5,"trail_behind_r":1.5}` on lane 2's row,
  `config/live-trading-lanes.json` written to `C:\ftmo2` at **2026-12-06T15:53:06Z**, first read back at 16:29:30Z and
  again at 17:51:31.400Z (the tick's `rungs`, `source: 3 number(s) from ftmo-2's strategy.rungs`).
- Why it was treated as approved: R2's sentence reads "halved consistently to 1.5R", and halving the trail's 3R was
  read as applying the same 1.5R to the distance, so no second decision seemed owed. The first v1.4 build then
  recorded that reading as *"Settled 5 December 2026"* — which this investigation does not support, and which the
  re-issued v1.4 now states as *in force, not yet your instruction*.
- The choice, in one number: lane 2's trail first overtakes the floor at `1.25113` (2.7R). With `0.00063` the stop can
  still move inside the last `0.00012` before the `1.25125` target; with `0.00075` it cannot — the trail's first move
  would land exactly on the target, which is the situation the review asked to end.
- Nothing was loosened or changed while resolving this: the 1R floor, the +0.25 money floor and every lane-1 and
  lane-3 rung are as they were, and the trailing distance stays at whatever the running row says until the owner's
  word is recorded in `TRADE_MODEL_SOP.md` 4.5 R2c.

it would change what the running retirement check reads.
