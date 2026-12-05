# Trade model SOP: the three live models, the copier, and what each step is proved by

This is the central reference for what the live trading models do, in the order a trade meets them. It exists
because the rules were spread across `STRATEGY_LIVE.md` (§1-§60, the dated record), `LIVE_L2L_BLIND_RULESET.md`
(the blind lane), `SECOND_LANE_HALF_L2L.md` (lane 2) and the published **Live Trade Logic** page, and none of those
is the place to see three models side by side.

**Rule of change: a strategy change updates this file in the same commit.** A model is not changed by editing a
document that disagrees with the code: the code, the tests and this page move together, and the dated record in
`STRATEGY_LIVE.md` keeps the history.

## 1. The models at a glance

| | **FTMO 1: directional L2L** | **FTMO 2: half L2L** | **FTMO 3: blind L2L** | **cTrader copier** (not a model) |
| --- | --- | --- | --- | --- |
| what it is | the L2L ladder traded *with* the Layer 1 call | the same rule on a half grid, at 3:1 | the L2L ladder with **no Layer 1 call** | a downstream copy of FTMO 1 onto a demo cTrader account |
| account | `***614` `FTMO-Server` | `***841` `FTMO-Server3` | `***584` `FTMO-Server3` | login 7348195 -> 42585819, demo |
| checkout / task | `C:\live-trading\runtime`, `LiveTradingTraderTick019` | `C:\ftmo2`, `LiveTradingTraderTick-ftmo2` | `C:\ftmo3`, `LiveTradingTraderTick-ftmo3` | `ctrader-copier-poll`, `ctrader-copier-dashboard` |
| magic | 20261004 | 20261005 | 20261006 | none (client order id `lim-<ticket>`) |
| grid / R | full, 5 | half (a midpoint between every pair of marks), 3 | full, 5 | inherits FTMO 1 |
| direction from | the Layer 1 call, live only inside its window | the Layer 1 call, live only inside its window | none: long at the lower line, short at the upper line | none of its own |
| entry gate | three-leg M5 deviation, session window (`--reentry-sequence`) | three-leg M5 deviation, window = later of the exit and the call's seal (`--reentry-crossing`) | three-leg M5 deviation, window = the exit, session expiry on (`--blind`) | none: copies what FTMO 1 does |
| sizing | the instrument's own minimum (0.01) | the instrument's own minimum (0.01) | the instrument's own minimum (0.01) | source lots x source contract / destination units per lot, floored to its step |
| caps | `--max-per-day unlimited`, one trade per pair | same | same | one copy per source position; duplicates refused |
| deployed trader | `63aac364…` (2026-12-05) | `63aac364…` | `63aac364…` | relay/harness, not a trader |

Instruments on every lane: `EURUSD`, `XAUUSD`, `US100.cash`, `BTCUSD` (`config/live-trading-lanes.json`). No session
hours beyond the M5 session the deviation reads and the terminal being logged in: nothing in the models refuses a
pair for the time of day, and no bar can close at the weekend, so nothing trades then.


## 2. Lifecycle, step by step

Every step names the three models side by side, then the code that does it and where the evidence is.

### 2.1 Direction and signal validity

| model | where the direction comes from | when it stops being a direction |
| --- | --- | --- |
| 1, 2 | the published Layer 1 call for the pair's dashboard asset (`EUR`, `GOLD`, `NQ`, `BTC`) | a call carries `sealed_at` and `expires_at`; outside that window it is not a direction and the pair places nothing |
| 3 | nowhere: the pair's two lines decide | never: there is no call to expire |

A call that reads no direction (`NEUTRAL`, or an asset with no call) is not a live call, so the pair places nothing,
and a working limit whose call has ended is taken back out (§2.9).

### 2.2 Instruments, ladder and level selection

| model | grid | lines each side | selection |
| --- | --- | --- | --- |
| 1 | the marked ladder | ten full lines (the coverage row the page prints) | the line the newest completed M5 candle deviated past, in the call's direction |
| 2 | the marked ladder **plus one midpoint between each adjacent pair** | ten full lines, counted on the marked ladder only | the same, on the half grid: a midpoint can be crossed, entered at and aimed at |
| 3 | the marked ladder | the nearest original full L2L above price and the nearest below, **fixed while it waits** | long at the lower line, short at the upper; the pair is re-selected only on the events in §2.10 |

### 2.3 The deviation sequence (the entry gate, unchanged since 2026-11-24)

On completed M5 candles only, inside one session:

- **bullish (long):** the level was held from below, a close went below it, and a later close came back above it;
- **bearish (short):** the level was held from above, a close went above it, and a later close came back below it.

Wicks do not qualify, and a close exactly on the line is not beyond it: the reclaiming close must clear the level by
at least one point of the instrument's own grid. A still-forming candle is never read. The default is
`requireDeviation: true` (`lib/l2l_strategy.js`, `reclaimSequence`).

### 2.4 The ticket

| | model 1 | model 2 | model 3 |
| --- | --- | --- | --- |
| order | limit at the crossed line | limit at the crossed line | limit at the crossed line |
| target | the next marked line in the trade's direction | the next line on the half grid | the next line on the ladder |
| stop | one fifth of entry-to-target (5:1) | one third of entry-to-target (3:1) | one fifth (5:1) |
| original R | the stop distance | the stop distance | the stop distance |
| expiry | none: `expire_minutes` null unless `--expire-minutes` is passed | none | none (`--blind` refuses an expiry) |
| size | the instrument's minimum | the same | the same |

The limit is the trigger: nothing is sent at market. A limit the tool refuses (wrong side of the market) spends the
signal bar and places nothing; a send that does not land fails the run rather than passing quietly.


### 2.5 Breakeven at 2R: the +0.25 net-after-costs floor

Lanes 1 and 3 move the stop here at **2R**, and trail from 3R (§2.6). Lane 2 is **intended** to move it at **1R** and
trail from **1.5R** in its own R by the owner's 2026-12-05 review (§4.5, R2), but that is not in the code: the lane
still runs the values on this page.

At **2 x the original risk** the stop moves to the breakeven floor:

- **level** = the trade's own **fill** moved in its favour by the distance whose money value, at the snapshot's
  `contract_size` x the position's volume, leaves **+0.25 in the account currency after the round-trip commission
  the account's own closed trades state for that pair** (the entry deal's fee and the exit's, which the snapshot
  books as one row per position) and **any swap the position has already paid**. There is **no fixed execution
  allowance**: the 20-point allowance of 2026-12-03 was removed on 2026-12-05.
- rounded **away from the entry** on the symbol's own point grid and re-checked after the rounding, so the level can
  only leave more than the floor and never less. A fee the account's records do not state, a pair priced in a
  currency the account does not hold, or a missing side / fill / volume / contract size / point is **refused in
  words** and the stop stays where it was.
- the floor also **raises** a stop that already stands behind it (a stop an older run left at the entry) once
  (`topped_up`), and it is the **lowest** level the trail may write. A stop already ahead of the floor is never
  walked back (`ahead`).
- one amendment per position per run.

### 2.6 The trail from 3R

Lane 2's trailing distance is intended to be 1.5R in its own R (§4.5, R2c); it is 3R today, as described here.

From **3 x the original risk** the stop follows the market: it stands **3 x the original risk behind the furthest
price the trade has reached** since the ticket was placed, floored by the breakeven level from §2.5. It moves only
forward, carries the target through unchanged, and is again one amendment per position per run.

### 2.7 What ends a trade

| ending | models 1 and 2 | model 3 |
| --- | --- | --- |
| the call ends or turns | **ends**: a turned call exits the position, an ended call withdraws the working limit | n/a |
| the target is taken (the broker's record closes at the take-profit) | **ends**: the level's turn is over, no put-back | **ends**: the pair is re-selected |
| the target is reached while the entry is still a limit | **ends**: the limit comes out | **ends**: the limit comes out, pair re-selected |
| the stop is filled | **does not end it**: the level stays the trade's own and the ticket goes back at that level once a limit can rest there | **ends**: the pair is re-selected |
| a hand close (a person, or the dashboard's Close button) | **ends** | **ends** |
| a limit withdrawn because its call ended | **ends the level's turn**: the next ticket at that level needs a crossing under the call published after it | n/a |


### 2.8 Re-entry after an exit, and the state it resets

| | models 1 and 2 | model 3 |
| --- | --- | --- |
| after a **stop** (initial, breakeven or trail: all three are the same position stop being filled) | the trade is **still the pair's own** (`ended=false`) and the ticket is put back at the trigger level with the plan's prices as soon as the market is on the side of that level where a limit can rest. **No new directional signal is required**, and lane 1 carries no "the dip must start after the exit" gate. Lane 2's *fresh* path (not the put-back) does require a crossing after the later of the exit and the call's seal | the trade **ends** at the stop. The pair is re-selected, and the next ticket is a **fresh three-leg deviation** on the new two lines (`event: fresh-entry`) |
| after a **take-profit** | the level's turn ends and the pair carries no trade; the next ticket is a **fresh crossing** under the live call (`fresh-entry`), normally the next session's | the pair is re-selected; the next ticket is a fresh three-leg deviation |
| after a **call change or a hand close** | the trade ends and the level is not put back; a new call in either direction needs its own crossing | n/a |
| a **consumed signal bar** | a bar is spent by one placement, keyed `symbol|signal_time_utc`; a second ticket from that bar is refused whatever became of the first | not used on this path |
| a **withdrawn unfilled limit** | the set-up ends with it, and a ticket at the same level under a later call is logged `replacement-of-unfilled-limit` | n/a |

### 2.9 New, expired and invalidated signals

- A **new** signal is a completed M5 bar carrying the three legs, closing after the lane's window opens (§2.3).
  Lane 1's window opens at the session's first candle (owner, 2026-12-01: no "leave after the exit" gate); lane 2's
  opens at the later of the previous exit and the call's seal.
- An **expired** signal is a call outside its `sealed_at`/`expires_at` window: nothing is placed, and a limit left
  for it comes out when the call ends.
- An **invalidated** entry is one whose target the market reached while the limit was still working: the limit comes
  out and the level's turn ends.

### 2.10 Caps, concurrency, cooldowns

| item | value | where |
| --- | --- | --- |
| per-pair concurrency | one trade at a time on a pair; one ticket per confirming bar | `decide`, `oursBySymbol` |
| lane concurrency | up to four pairs, one per instrument, no cross-lane sharing | four instruments per lane |
| daily cap | **none** (`--max-per-day unlimited`), removed 2026-11-14. The counter that remains counts **placements, not attempts**, excludes re-entries, and rolls on a `Europe/Prague` day | `placementsToday`, `tradeDayKey` |
| hand cap | `--max-open` is set on no lane | the three task wrappers |
| cooldown | none: the only timing rules are the 90 s settle after a bar close and the 5-minute tick | cadence |
| lane risk | every ticket is the instrument's minimum, so four pairs cannot exceed four minimum positions | sizing |

### 2.11 Restart, recovery and isolation

- The **state file** is the memory: `placements`, `cancellations`, `closes`, `moves`, and on the blind lane the
  selected `pairs`. A restart reads it back rather than re-deriving it, so a working limit is still the ticket the
  account holds and a blind pair stays selected until one of §2.8's endings.
- A **lock file** and the scheduler's `MultipleInstances=IgnoreNew` keep one tick at a time; a stale lock is stolen
  and the record says so (`stole_stale_lock`).
- **Lane isolation** is by checkout, magic, terminal path, feed file and identity file (`--expect-identity`); a
  command line that would trade another account's magic is refused before anything is sent.
- A **restart is not a reset**: nothing is re-placed because a process started, and nothing is cancelled because a

## 3. The cTrader copier: a downstream relay, not a fourth model

The copier is not an entry strategy and must never be read as one. It has no direction, no levels, no deviation,
no stop logic and no sizing of its own; it reads FTMO 1 and repeats what it finds on a demo cTrader account
(`login 7348195 -> account 42585819`, `FTMO Platform`).

| responsibility | behaviour |
| --- | --- |
| source | FTMO 1 only (`***614`, `FTMO-Server`), read-only; the terminal is not touched |
| positions | a source position is copied once; size = source lots x source contract / destination units per lot, floored to the destination's step; a source volume that grows is refused (`source_volume_increased`) |
| protection | the source stop and target are compared with the destination's on every poll, and only a difference is amended, as absolute prices |
| partial closes | only the difference between the destination's volume and the source's remaining share is closed, and the position is held `close_unknown` for 20 s so one difference cannot be closed twice |
| resting orders | a source order is copied at its own entry with its protection and expiry under `lim-<ticket>`; an amendment is amended in place; a cancellation cancels the copy; a copy the destination drops is re-placed once (`lim-<ticket>-a1`) |
| unknown answers | a send the broker does not answer is a claim resolved by client order id on the next poll, never resent; the claim survives a restart because it lives in the mapping store |
| what it does **not** do | decide anything. It cannot open a trade FTMO 1 has not opened, and it cannot keep one FTMO 1 has closed |

State of the relay, stated rather than implied: the installed relay on the host is a one-shot harness (consent, one
protected send, one close, journal) with **no continuous reader loop**, so at the 2026-11-19 reading nothing was
being copied and no copy had been made since the 18 November test. The lifecycle code and its 125 tests are the
future path (`CTRADER_COPIER_LIFECYCLE_20261120.md`); none of those paths has run against the live account.

## 4. Intended, implemented, deployed, and where they disagree

The four questions asked of every rule, kept apart on purpose.

### 4.1 Intended (the user's own instructions, dated)

| # | instruction | date |
| --- | --- | --- |
| I1 | a confirmed 5m deviation at a marked L2L line is the trigger; the entry is a limit at that line | 2026-09-30, 2026-10-05 |
| I2 | the target is the next marked line; the stop is a fifth of that distance (a third on lane 2's half grid) | 2026-10-05 |
| I3 | the level is the entry: a stop-out is answered at the level it was triggered on, until the direction changes or the take-profit is hit | 2026-10-05 |
| I4 | the levels are permanent; only a take-profit or a change of direction ends a level's turn | 2026-10-05 |
| I5 | a reached target invalidates a working entry; a turned call exits the position; the hold is per pair | 2026-10-06 |
| I6 | one rung at 2R to breakeven, and from 3R the stop follows the market keeping the trade's own risk behind the furthest price | 2026-10-16, 2026-11-04 |
| I7 | breakeven is a **profit, not the entry**: at least +0.25 in the account currency after the trade's own costs, with **no fixed point allowance** | 2026-12-03, tightened 2026-12-05 |
| I8 | the three-leg leave-and-reclaim sequence is the entry rule, and lane 1 must **not** require the dip to start after the previous exit | 2026-11-24, 2026-12-01 |
| I9 | a stop-out does **not** end the model's eligibility: while the setup stands, later valid deviations stay eligible, and a stopped-out trade must not by itself require a new directional signal | 2026-12-05 |
| I10 | the daily cap is gone, and the blind lane trades the same ladder with no Layer 1 call | 2026-11-14 |

### 4.2 Implemented (the code, today)

`scripts/run-live-trading-trader.js` (one file, all three lanes) with `lib/l2l_strategy.js`:

| rule | function |
| --- | --- |
| the ladder, the half grid, the three legs, the plan and the put-back plan | `lib/l2l_strategy.js`: `reclaimSequence`, `crossedSince`, `buildPlan`, `reentryPlan`, `watchPair`, `pairStanding` |
| the trade each pair already has, and what ends it | `tradeCycles` / `tradeCycle` (`endedBy`: `call`, `hand-close`, `target-fill`, `stop-fill`, `entry-gone`, `target-touched`) |
| the decision to place | `decide` (the put-back branch, then the fresh branch, then the caps) |
| the breakeven floor | `breakevenFloor`, with `roundTripCommission` for the fee |
| the two amendments | `stopReview` |
| the review of what is working | `reviewPendings`, `reviewPositions` |
| the blind pair | `blindWatchPairs` |
| the day and the caps | `placementsToday`, `tradeDayKey`, `takenSignals` |

### 4.3 Deployed and verified (the host, read back)

| lane | checkout | trader file | verified by |
| --- | --- | --- | --- |
| ftmo-1 | `C:\live-trading\runtime`, HEAD `411d141a` (detached) | `63aac364…`, 251,259 B | file hash, `node --check` exit 0, and the next tick's heartbeat `code.sha256 = 63aac364…` at 15:16:30Z |
| ftmo-2 | `C:\ftmo2`, HEAD `e3406286` (detached) | `63aac364…`, 251,259 B | the same, 15:16:31Z |
| ftmo-3 | `C:\ftmo3`, HEAD `e3406286` (detached) | `63aac364…`, 251,259 B | the same, plus one open position's floor re-derived live at 15:16:30Z |

Deployment record: `BREAKEVEN_FLOOR_DEPLOY_20261205.md`. What "verified" means there and what it does not: the file
and the running code are the same bytes and the ticks read it. **No stop has yet been amended by this build on a
live position** - the one open position (lane 3, XAUUSD) has not reached 2R - so broker acceptance of a new floor
level is still open, and realised net profit is a later, separate check.

### 4.4 Discrepancies and unresolved questions

| # | item | state |
| --- | --- | --- |
| D1 | Lane 2 keeps a crossing-since-the-exit window on its fresh path (`--reentry-crossing`) while lane 1 reads the whole session (owner, 2026-12-01). **Superseded as intent by R1 below** (owner, 2026-12-05: one rule, lane 1's, on both lanes); the code still runs the two gates, so this is a named change waiting for reconciliation and deployment | intended difference removed, implementation still to follow |
| D2 | `tests/live_trading_lane2.test.js` (10), `tests/l2l_strategy.test.js` (15), `tests/l2l_half_grid.test.js` (7) and `tests/live_trading_blind_lane.test.js` (1) assert two-candle and other pre-2026-11-24 readings. They fail identically on the commit **before** the breakeven change (`993fa5aa`), so they are stale fixtures rather than regressions | open: the fixtures need restating in the three-leg language |
| D3 | The trader log's per-pair rows carry no symbol field (they carry `trigger_level`, `market`, `order_ticket`), so a reader or a report has to match a row to a pair by its level | open: a symbol field would remove the guesswork; the report agent reads these rows |
| D4 | Whether the called lanes should ever end a level on a stop, as the blind lane does, is the I3-versus-I9 boundary. Implemented as "the level stays the trade's own until the call changes or the target is taken" | no change proposed: I3 is explicit and I9 does not contradict it |


  process stopped.

### 4.5 Review decisions of 2026-12-05 (illustrated SOP v1.1): intended, not implemented, not deployed

The owner reviewed the illustrated draft (`docs/live-trading/sop/`, version 1.0) on 2026-12-05 and issued the
instructions below. They are recorded here as **intent**, dated, and are deliberately kept apart from §4.1 (earlier
intent), §4.2 (the code as it stands) and §4.3 (what runs on the host). **Nothing in this section is in the code or on
an account**; each row becomes a named change with its own tests, review and deployment after the revised draft is
approved.

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| R1 | **FTMO 1 is the reference model.** FTMO 2 uses the same entry and re-entry logic on its half grid: the same three-leg requirement, the same confirmation/placement/fill sequence, the same sequence consumption and re-arming, the same re-entry eligibility after a stop, the same signal validity and reset. There must be no separate crossing-after-exit restriction and no different sequence window on lane 2. Blind lane 3 keeps its own direction and level selection and follows FTMO 1's stop management | `--reentry-crossing` on lane 2 is withdrawn; lane 2 reads the session-wide window lane 1 reads (§2.9) | intended only; code unchanged (D1) |
| R2 | **FTMO 2 stop management:** the floor at **1R** (was 2R) and the trail from **1.5R** (was 3R), each in the model's own R, with the trailing distance halved consistently to **1.5R** behind the best price. R is the order price minus the initial stop and is never redefined by a later stop move | `BREAKEVEN_R_MULTIPLE`, `TRAIL_FROM_R_MULTIPLE`, `TRAIL_BEHIND_R` become per-lane on lane 2 (1, 1.5, 1.5); lanes 1 and 3 keep 2, 3, 3 | intended only; constants are global today (`scripts/run-live-trading-trader.js`) |
| R2a | The monetary floor is **not** halved and no fixed allowance is added: at least **+0.25 in account currency after applicable costs** on every lane | none: I7 stands as written | unchanged |
| R2b | "Half of FTMO 1" is about the grid, not the volume or the money: size stays the instrument's minimum (0.01 lot), the +0.25 floor stays, and only the two thresholds expressed in the model's own R are halved | none | unchanged |
| R2c | The trailing *distance* is an explicit question rather than an inferred answer: 1.5R in FTMO 2's own R (0.00063 on the worked example) versus half of lane 1's 0.00150 in price (0.00075, which would put the trail's first move at the target). **Decision A of the revised draft** | `TRAIL_BEHIND_R` on lane 2, once answered | open: needs the owner's word |
| R3 | Presentation only: the white numerals inside the numbered chart markers are set lighter so they read at normal PDF viewing size. No rule, threshold or example changes with it | `candleChart()` numerals and `.events .n`, in the SOP source | done in the draft's source; nothing live |

Still open from the same review, and deliberately not answered here: decision B (does a stop-out end a level on the
called lanes), decision C (the trigger measured from the order price while the floor is measured from the fill),
decision D (no timed expiry), decision E (no daily cap).

### 4.6 Instruction of 2026-12-05: a stop's tracking starts at the actual fill (intended, not deployed)

Raised from the daily reports: stops that appeared to move before price had travelled the required distance after
entry. The audit is `docs/live-trading/POST_FILL_AND_SESSION_TARGET_AUDIT_20261205.md`; the illustrated rule is page 9
of SOP v1.2.

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| P1 | Tracking starts when **that position actually fills**, not when the signal forms or the order is placed. Favourable movement is measured from the actual fill | the window `stopReview` reads; `fillReading` in `scripts/run-live-trading-trader.js` | **prepared on `live-trading/post-fill-stop-and-session-retirement-20261205`, not deployed** |
| P2 | **R** is the distance between the actual fill and the original initial stop, fixed for that position. Moving a stop never redefines it | `fillRisk`; the rung triggers are priced from the fill, not from the order's level | same branch |
| P3 | FTMO 1 and blind L2L: breakeven at 2R, trail at 3R. FTMO 2's 1R and 1.5R (R2) stay pending approval | unchanged constants for lanes 1 and 3 | unchanged |
| P4 | Only favourable prices observed **after that position filled** count. Every position, including a re-entry, starts its own tracking; a restart restores that position's own history, never another trade's | per-ticket `state.fills`, read back after a restart | same branch |
| P5 | The candle a fill landed in cannot be ordered against the fill, so it is **excluded and labelled uncertain** rather than read as post-entry evidence. Where the fill instant cannot be established at all, the run records the sighting and moves nothing | `barsSince` takes only bars that start at or after the window; a bar with no readable time is not evidence | same branch |
| P6 | The cost-adjusted floor stays at least **+0.25 net after applicable costs**, with no fixed point allowance; eligibility does not mean a stop may be placed before broker constraints allow it; a stop is never loosened | unchanged (I7, §2.5) | unchanged |
| P7 | Quote basis, stated once: a long exits at the **bid**, a short at the **ask**; bars are read at the high for a long and the low for a short | documented in §4.8 and SOP page 9 | documentation only |

### 4.7 Instruction of 2026-12-05: a target already reached in the session retires the set-up (intended, not deployed)

Raised from the same reports: an FTMO 1 BTCUSD long apparently entered after its target had been reached earlier in the
session. The evidence timeline is in the audit above; the illustrated rule is page 23 of SOP v1.2.

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| S1 | If the session has already reached the set-up's target, no subsequent **entry or re-entry** is allowed for that same level, direction and target in that session, even if no trade was taken earlier | `decide` refuses with `retired: true` and records a row in `state.retired` | **prepared on the same branch, not deployed** |
| S2 | The session is **session history**, not the position's own: the day is Europe/Prague, the clock the daily limits roll on, never an assumed midnight | `strategy.sessionStartMs` | same branch |
| S3 | Check target history before placing; if the target is reached while an order is pending, cancel it and retire the set-up | `reviewPendings` now judges the target over the session rather than from the ticket's own placement | same branch |
| S4 | Retirement survives a restart, and refreshing the same signal does not revive it | `state.retired`, keyed `symbol|side|level|target` + session | same branch |
| S5 | A stop-out alone does not retire the set-up; unrelated levels, targets and the opposite direction are not retired | the identity above; no stop-driven retirement | same branch |
| S6 | For blind L2L, level re-selection must not recreate the retired set-up: a line with both sides retired is not selected, and a pair whose both sides are retired is re-selected | `blindWatchPairs` | same branch |
| S7 | The five-minute check means an order **can** fill between a target touch and its cancellation. That is stated, not denied; whether to close such a position at market is **decision D** of SOP v1.2 | none yet | open: needs the owner's word |

### 4.8 Quote and time basis for both readings (documentation)

- **Which price a side sees.** A position of a side closes at one side of the spread: a **long at the bid**, a **short
  at the ask** (`exitPriceFor`). That price decides a target touch and a stop's rung. Bars are read at the extreme of
  the side being measured: a long at the bar's high, a short at its low.
- **Which bars are evidence.** Only bars the snapshot dates at or after the window's own instant. A bar whose time
  cannot be read is not evidence, and an undated window is not a window: it contributes no bars rather than every bar.
- **Where the fill instant comes from.** The snapshot's own UTC instant if it states one; else the feed's position row
  (`opened.time_utc`, the terminal's `position.time` written twice); else the broker's clock converted with the feed's
  `server_offset_seconds` (never this host's zone); else the loop's own first sighting of that ticket, recorded in
  `state.fills`. That last one is at or after the fill, so it can only delay a move, never advance one.
- **The session that retires a set-up.** `strategy.sessionStartMs` — Europe/Prague midnight, the clock the account's
  own daily limits roll on (23:00 UTC in winter, 22:00 UTC in summer), never an assumed UTC midnight.

## 5. Evidence: tests, records, and how to read them

- **Trader suite** (`node --test tests/live_trading_trader.test.js`): 84 tests, 84 passing, including "a trade the
  market stopped out is still the level's own, and it is put back", "a spent signal bar is not a second trade",
  "the level a trade was triggered at stays the entry", the target / hand-close / call-changed endings, the far-side
  skip, and the breakeven and trail amendments.
- **Lane isolation** (`tests/live_trading_lane_isolation.test.js`): 13 passing, including the foreign-currency
  refusal on GBPUSD.
- **Live Trade Logic page** (`tests/live_trade_logic_tab.browser.test.js`): 5 passing; it asserts the walkthrough's
  own numbers, that the words "20-point" are gone from it, and that the loop no longer names
  `BREAKEVEN_SLIPPAGE_POINTS`.
- **The full local suite** reads 1,649 tests: **1,602 pass, 42 fail, 5 skipped, 0 cancelled, 0 todo** (1,602 + 42 + 5
  = 1,649). The five skips are the four confidence-calibration checker tests (corpora frozen off the tree) and one
  saved-feed test (evidence absent on a bare checkout). The 42 failures are the 34 in D2 plus eight page and data
  tests (globe geometry, chart zoom, research library, H1 candidate, readiness artefact, build tree), and **all 42
  fail identically on `993fa5aa`**, the commit before the breakeven change, re-run in a separate worktree for exactly
  this attribution.
- **Host records are the authority for what ran**: `tmp/live-trading-trader.log` (one JSON record per tick, carrying
  `code.sha256`), `tmp/live-trading-trader-state.json` (placements, cancellations, closes, moves, blind pairs) and
  the heartbeat's `stops.rows`. The published page is a **copy**, and is never the evidence for a broker fact.

## 6. Reconciling the other documents

| document | what it is now |
| --- | --- |
| this file | the normative, model-by-model reference |
| `STRATEGY_LIVE.md` | the dated build record; §60 states the current breakeven rule, and earlier sections are history kept as written |
| `LIVE_L2L_BLIND_RULESET.md` | the blind lane's long form (worked examples, approvals); §6 and the examples were recomputed for the net floor on 2026-12-05 |
| `SECOND_LANE_HALF_L2L.md` | lane 2's long form: the half grid, the 3:1 stop, its own identity |
| `BREAKEVEN_FLOOR_NET_20261205.md` | the floor's own arithmetic and worked example |
| `BREAKEVEN_FLOOR_DEPLOY_20261205.md` | the deployment of that floor to all three lanes |
| `REENTRY_AFTER_STOP_AUDIT_20261205.md` | the audit behind §2.8, with the seven cases that looked like missed entries |
| the published **Live Trade Logic** page (`script.js`, `LIVE_TRADE_LOGIC`) | the operator-facing summary. It must agree with this file; where it does not, this file and the code are right and the page is the defect |

