# The trading session: 05:00 to 05:00 in London, and what approved FTMO 2's trailing distance

Verified 2026-12-06 against the running lanes (FTMO 1 `C:\live-trading\runtime`, FTMO 2 `C:\ftmo2`, FTMO 3 `C:\ftmo3`),
not against a branch. Sections 1 to 5 record the session definition the owner answered on 2026-12-06 and what moved
with it; section 6 records the one question still owed.

## 1. Why the pages said Prague

Nothing in the recorded requirements ever named Prague. It appeared on 2026-11-13, in the first commit that gave the
module a session at all (`97e37e70`, "a reclaim needs the level held and left, on one symbol, in one session"). The
owner's sentence was that the three closes have to be *one session's*; the code had to turn "one session" into a
boundary, and the writer took the calendar day the FTMO account's own daily limits roll on - the broker server's
`Europe/Prague` day - because the loop's placement counter had been counting in that day since 2026-11-14. Every later
page inherited it from the code rather than from an instruction.

Two different jobs were carried by that one constant, and they are worth separating:

- **Converting a broker timestamp** is arithmetic on a clock the broker owns. The feed's `server_offset_seconds` does
  it, and it dates bars. It says nothing about where the strategy's day begins.
- **Defining the strategy's trading session** is a rule about which price action counts as one set-up's evidence. That
  is the owner's to state, not the broker's.

The 05:00 London window used by the USD research (`docs/research/usd-session/v1/session_contract_v1.json`, and
`docs/live-trading/VPS_DEPLOYMENT_STATUS_20261024.md` §5) is a third thing again, and that page says so in terms: "The
05:00 Europe/London research session is deliberately **not** part of live execution and nothing on the host reads it."
So it was not evidence that the live session should be 05:00 either - which is why the boundary was asked about
rather than assumed.

## 2. The question, and the answer

Asked on 2026-12-06, in the owner's own words, because no recorded instruction settled it:

> Should the target-already-hit check use midnight to midnight London, or 05:00 to 05:00 London?

**Answer, same day: 05:00 to 05:00 London, for both the target-already-hit check and the session the levels are judged
in.** One window, not two. It supersedes `Europe/Prague`; it is not a second definition living beside it.

## 3. The definition now in force

**The plain answer.** Our session opens at **05:00 London** on a local date and closes at **05:00 London** on the next
one. Winter: 05:00Z to 05:00Z. Summer: 04:00Z to 04:00Z. The two changeover sessions are **23 hours** (28 March 2026,
05:00Z to 04:00Z) and **25 hours** (24 October 2026, 04:00Z to 05:00Z). Nothing is hardcoded to one UTC instant: the zone
is named, and the platform resolves each boundary for the date it falls on.

**The only definition.** In `lib/l2l_strategy.js`: `SESSION_TIMEZONE = "Europe/London"`, `SESSION_START_HOUR = 5`,
`SESSION_BASIS = "london-05:00"`; `tradingSessionKey()` names the local date the 05:00 boundary fell on;
`sessionStartMs()` and `sessionEndMs()` resolve the two ends from the calendar; `sessionWindow()` states the key, the
basis and both instants together. The live loop's own counter is the same function - `tradeDayKey` in
`scripts/run-live-trading-trader.js` now delegates to `tradingSessionKey` - so the daily count and the session a target
retires a set-up in cannot be two different days.

**The opening bar is inside the window, whatever time the run starts.** The old `sessionStartMs` walked back from the
caller's own instant in five-minute steps, so a run at `17:51:31.400Z` was given `23:01:31.400Z` for a session that
opened at `23:00Z`, and the session's first five minutes were never read. The boundary is now computed - 05:00 on the
key's own date - so a run that starts a minute, half an hour or three hours late is given the same window, and 05:00
London is already on the five-minute grid the candles are published on.

**Every lane states it in each tick:** `caps.trade_day` (the date the window opened on),
`caps.trade_day_timezone: "Europe/London"`, `caps.trade_day_start_hour: 5`, `caps.trade_day_basis: "london-05:00"`,
`caps.trade_day_window.start_utc` and `.end_utc`, and each pair's own `crossing.since_utc` with `since_basis: "session"`.

## 4. What moved with the boundary

- **Retirement rows now say which definition wrote them.** Each row carries `session_basis: "london-05:00"` and
  `session_end_utc` beside the key, so a row is a reading of one session of one definition.
- **A row from the old definition is migrated by its instant, not its key.** 23:30Z on 6 December was session
  `2026-12-07` under the broker-midnight reading and is `2026-12-06` now. `retiredSetup` therefore reads a row without a
  basis against the run's own window: inside it, the retirement keeps its force; outside it, the row lapses exactly as
  any earlier session's does. A row carrying no instant at all falls back to the old key comparison rather than being
  dropped, because dropping a retirement is the one outcome that revives a set-up the rule had answered.
- **There was nothing to migrate on the accounts.** All three lanes read back `state.retired` and `state.invalidation`
  empty at 18:52Z on 2026-12-06, before this deployment, so no live retirement hung on the old boundary.
- **Silence is not "untouched".** A session window with no bars is read from the snapshot: a bar printed on another pair
  in the same stretch means the market was open and this pair's own history is the hole (`state: pair-missing`); no bar
  anywhere means the market itself was shut (`market-shut`, a closure rather than a hole); and a snapshot that begins
  after the session opened, with no other pair printing either, is stated as `unexplained` rather than as either. A
  hole's reason now says in words that it is *not* a statement that the target was untouched.
- **Post-fill stop history did not move.** It still starts at the position's own fill and still excludes the candle the
  fill landed in. The session is what the target-already-hit check reads; the two windows are separate and stay so.

## 5. The BTC target-before-entry example on the new boundary

Session 2026-12-04 is now 05:00Z on the 4th to 05:00Z on the 5th. Target 52561.39 was first touched on the bar opening
2026-12-03T23:05Z - which the new definition places in the **previous** session (2026-12-03) - and touched last at
2026-12-04T13:40Z, inside the 2026-12-04 session. The order was placed 14:56:33Z and filled 15:10:13Z, both inside that
session. The retirement still fires, on the 13:40Z touch rather than the 23:05Z one: the same conclusion the old
boundary reached, for a different and more precise reason. No other case in the 2026-12-05 audit turned on a first touch
read across a boundary.

## 6. FTMO 2's 1.5R trailing distance: no approving instruction was found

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
