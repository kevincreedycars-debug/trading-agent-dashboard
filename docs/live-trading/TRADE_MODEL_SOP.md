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
| direction from | the Layer 1 call, live only inside its window | the Layer 1 call, live only inside its window | none: the side of the three-leg pattern that completes at either watched line | none of its own |
| entry gate | three-leg M5 deviation, session window (`--reentry-sequence`) | the same gate as FTMO 1 - three-leg M5 deviation, session window (`--reentry-sequence`); its 2026-11-11 `--reentry-crossing` is refused by the registration (§4.9) | three-leg M5 deviation, window = the exit, session expiry on (`--blind`) | none: copies what FTMO 1 does |
| sizing | the instrument's own minimum (0.01) | the instrument's own minimum (0.01) | the instrument's own minimum (0.01) | source lots x source contract / destination units per lot, floored to its step |
| caps | `--max-per-day unlimited`, one trade per pair (no cap on any lane: the four-a-day count for FTMO 2 was removed 2026-11-14 and re-confirmed 2026-12-07) | same | same | one copy per source position; duplicates refused |
| deployed trader | `c7c62987…` (blob `0515ad9f…`, heads `411d141a` / `e3406286`) | `c7c62987…` | `c7c62987…` | relay/harness, not a trader |

Instruments on every lane: `EURUSD`, `XAUUSD`, `US100.cash`, `BTCUSD` (`config/live-trading-lanes.json`). No session
hours beyond the M5 session the deviation reads and the terminal being logged in: nothing in the models refuses a
pair for the time of day, and no bar can close at the weekend, so nothing trades then.


## 2. Lifecycle, step by step

Every step names the three models side by side, then the code that does it and where the evidence is.

### 2.1 Direction and signal validity

| model | where the direction comes from | when it stops being a direction |
| --- | --- | --- |
| 1, 2 | the published Layer 1 call for the pair's dashboard asset (`EUR`, `GOLD`, `NQ`, `BTC`) | a call carries `sealed_at` and `expires_at`; outside that window it is not a direction and the pair places nothing |
| 3 | nowhere: whichever of the pair's two lines completes its three legs sets the side | never: there is no call to expire |

A call that reads no direction (`NEUTRAL`, or an asset with no call) is not a live call, so the pair places nothing,
and a working limit whose call has ended is taken back out (§2.9).

### 2.2 Instruments, ladder and level selection

| model | grid | lines each side | selection |
| --- | --- | --- | --- |
| 1 | the marked ladder | ten full lines (the coverage row the page prints) | the line the newest completed M5 candle deviated past, in the call's direction |
| 2 | the marked ladder **plus one midpoint between each adjacent pair** | ten full lines, counted on the marked ladder only | the same, on the half grid: a midpoint can be crossed, entered at and aimed at |
| 3 | the marked ladder | the nearest original full L2L above price and the nearest below, **fixed while it waits** | either of the two watched lines, either side: the pattern that completes first sets it; the pair is re-selected only on the events in §2.10 |

### 2.3 The deviation sequence (the entry gate, unchanged since 2026-11-24)

On completed M5 candles only, inside one session:

- **bullish (long):** the level was held above (a close finished at least one point above it), a close went below it,
  and a later close came back above it;
- **bearish (short):** the level was held below (a close finished at least one point below it), a close went above it,
  and a later close came back below it.

Wicks do not qualify, and a close exactly on the line is not beyond it: the reclaiming close must clear the level by
at least one point of the instrument's own grid. A still-forming candle is never read. The default is
`requireDeviation: true` (`lib/l2l_strategy.js`, `reclaimSequence`).

### 2.4 The ticket

| | model 1 | model 2 | model 3 |
| --- | --- | --- | --- |
| order | limit at the crossed line | limit at the crossed line | limit at the crossed line |
| target | the next marked line past the one entered, in the trade's direction | the next line past the one entered on the half grid: a marked level or the midpoint between two marks, whichever comes first | the next marked line past the one entered, in the trade's direction |
| stop | one fifth of entry-to-target (5:1) | one third of entry-to-target (3:1) | one fifth (5:1) |
| original R | the stop distance | the stop distance | the stop distance |
| expiry | none: `expire_minutes` null unless `--expire-minutes` is passed, and no lane passes it | none | none (`--blind` refuses an expiry) |
| size | the instrument's minimum | the same | the same |

The limit is the trigger: nothing is sent at market. A limit the tool refuses (wrong side of the market) spends the
signal bar and places nothing; a send that does not land fails the run rather than passing quietly.


### 2.5 Breakeven at the lane's own rung: the +0.25 net-after-costs floor

The rung is the **lane's own**, stated in `config/live-trading-lanes.json` under `strategy.rungs`, as a multiple of the
trade's own risk (R is the risk the ticket was placed with: its entry to its stop, never redefined by a later move):

| lane | `breakeven_r` | `trail_from_r` | `trail_behind_r` |
| --- | --- | --- | --- |
| FTMO 1 (the reference model) | 2 | 3 | 3 |
| FTMO 2 (half grid, its own R) | 1 | 1.5 | 1.5 |
| FTMO 3 (blind) | — | — | — |

Lane 1 and lane 2 state their numbers in the file (§4.9). Lane 3's row states none, so `scripts/run-live-trading-trader.js`
applies its own defaults, which are lane 1's 2, 3 and 3 — the blind lane follows lane 1's stop management. A key a row
**omits** takes the default; a key a row **states** and is not a positive number, or a trail that starts before the
breakeven move, is a **refusal with nothing sent**. Half a risk multiple is a real rung on the half lattice, so these are
read as numbers rather than as whole ones.

At the lane's **breakeven rung** the stop moves to the breakeven floor:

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

### 2.6 The trail from the lane's `trail_from_r`

From the lane's **`trail_from_r`** (§2.5's table) the stop follows the market: it stands the lane's **`trail_behind_r`**
times the original risk behind the **furthest price the trade has reached since it filled**, floored by the breakeven level
from §2.5. It moves only forward — a stop the terminal already holds at or past the level this run would write is left
where it stands, and no run walks one back whatever price it reads — it carries the target through unchanged, and it is
again one amendment per position per run.

### 2.7 What ends a trade

| ending | models 1 and 2 | model 3 |
| --- | --- | --- |
| the call ends or turns | **ends**: a turned call exits the position, an ended call withdraws the working limit | n/a |
| the target is taken (the broker's record closes at the take-profit) | **ends**: the level's turn is over, no put-back | **ends**: the pair is re-selected |
| the target is reached while the entry is still a limit | **ends**: the limit comes out | **ends**: the limit comes out, pair re-selected |
| the order fills **after** its set-up ended (a target the session reached before the fill, or a call that turned) | **ends, and the position is closed at the market**: the cancellation is reconciled against the account and a confirmed invalid late fill is exited rather than left to its own stop (§4.10). An ordering the snapshot cannot establish closes nothing and the position keeps its stop and target | the same reading: the limit comes out and the position is closed |
| the stop is filled | **does not end it**: the level stays the trade's own and the ticket goes back at that level once a limit can rest there. **FTMO 2, since 2026-12-08**: the reservation is not indefinite - once the market has left the level and nothing of the trade is on the account, a fully qualifying set-up inside the session's morning range takes the pair (§4.13) | **ends**: the pair is re-selected |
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

**Instruction of 2026-12-08: what a retained level holds, on each of the three models (settled, implemented, deployed).** The "after a stop" row above states one half of what a stop-out does. The other half, which that row did not say and which the code has always done, is that a stop does not release the pair from the level it was stopped on. The owner ruled on 8 December 2026 that this is his intention, and drew the three models apart rather than leaving one rule to cover them:

- **FTMO 1, the reference model, keeps the level.** After a stop-out the lane retains the previous set-up's level, and while that set-up remains active a qualifying set-up at another level cannot replace it, **even when no position is open**. Nothing was loosened on lane 1 by the instruction: an unrestricted replacement is explicitly not what lane 1 trades.
- **The session's own stop is the target, not the stop-out.** A target the session has reached retires that level, direction and target for the rest of the session, whether or not a ticket was ever taken on it (§4.7); a stop-out retires nothing. The 05:00 London boundary releases nothing either - it is the window the retirement and the entry crossing are measured in, not an ending. On FTMO 1 the boundary now also ends an earlier session's *ownership* of the pair, and a reached target locks the instrument for the rest of the session rather than one set-up: both are the owner's correction of 2026-12-09 and are stated in full in §4.14.
- **FTMO 2 must not reserve a pair indefinitely.** On the same file and the same `decide()`, a pair whose level the market has left, with nothing of that trade on the account, is released to a fully qualifying set-up the candles have just confirmed - but only inside the range the owner fixed on 8 December 2026: one full main-line spacing either side of the main L2L line nearest the 05:00 London opening price, **both boundary levels included**, that line and its spacing frozen for the session and across restarts. The reference is never shifted towards price, a set-up outside the range closes nothing, and it locks nothing out for the day (§4.13).
- **The blind lane re-selects its own pair** and does none of this: it holds no retained level, its two watched lines are re-selected on its own endings (`stopExit`, `entryGone`, the account's own target), and an invalidated set-up stays dead (§2.7, §2.9).

The working that led to the ruling is [`LANE2_MISSED_ENTRIES_AUDIT_20261208.md`](LANE2_MISSED_ENTRIES_AUDIT_20261208.md) §17; the audit's BTCUSD case of 6 December - one candle, two answers, and the midpoint holding the pair all day while the main line above it was eligible on the same candle - is the case the ruling answers.

### 2.9 New, expired and invalidated signals

- A **new** signal is a completed M5 bar carrying the three legs, closing after the lane's window opens (§2.3).
  Lane 1's window opens at the session's first candle (owner, 2026-12-01: no "leave after the exit" gate); lane 2's
  opens at the later of the previous exit and the call's seal.
- An **expired** signal is a call outside its `sealed_at`/`expires_at` window: nothing is placed, and a limit left
  for it comes out when the call ends.
- An **invalidated** entry is one whose target the market reached while the limit was still working: the limit comes
  out and the level's turn ends. If that cancellation loses the race to a fill, the resulting position is **closed at
  the market** - but only when the run can show the target was reached *before* the fill (§4.10). A target reached
  after a valid fill is an ordinary win and is never closed on this reading, and an ordering the snapshot cannot
  establish closes nothing.

### 2.10 Caps, concurrency, cooldowns

| item | value | where |
| --- | --- | --- |
| per-pair concurrency | one trade at a time on a pair; one ticket per confirming bar | `decide`, `oursBySymbol` |
| lane concurrency | up to four pairs, one per instrument, no cross-lane sharing | four instruments per lane |
| daily cap | **none** (`--max-per-day unlimited`), removed 2026-11-14 and re-confirmed by the owner on 2026-12-07. The counter that remains counts **placements, not attempts**, excludes re-entries, and rolls on the lane's session day, `Europe/London` 05:00 to 05:00 | `placementsToday`, `tradeDayKey` |
| hand cap | `--max-open` is set on no lane | the three task wrappers |
| cooldown | none: the only timing rules are the 90 s settle after a bar close and the 5-minute tick | cadence |
| lane risk | every ticket is the instrument's minimum, so four pairs cannot exceed four minimum positions | sizing |

### 2.11 Restart, recovery and isolation

- The **state file** is the memory: `placements`, `cancellations`, `closes`, `moves`, `fills`, `retired`, the
  `invalidation` rows still owed an answer, the `blind` pairs on the blind lane and the `boundaries` a lane that
  prices inside a morning range has fixed for the sessions it traded. A restart reads it back rather than
  re-deriving it, so a working limit is still the ticket the account holds, a blind pair stays selected until one
  of §2.8's endings, a morning reference stays the line the morning fixed (§4.13), and a closure the reconciliation
  still owes is followed up rather than forgotten (§4.10).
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
| I11 | **FTMO 1 keeps the level**: after a stop-out the retained set-up's level holds the pair, and a qualifying set-up at another level cannot replace it even when no position is open. The session's own stop is the **target**, not the stop-out | 2026-12-08 |
| I12 | **FTMO 2's reservation is not indefinite**: a pair whose level the market has left, with nothing of that trade on the account, is released to a fully qualifying set-up the candles confirm at another line - only inside one full main-line spacing either side of the main L2L line nearest the 05:00 London opening price, **both boundary levels included**, with that line and its spacing frozen for the session across restarts and never shifted to follow price. The range closes nothing and locks nothing out for the day | 2026-12-08 |
| I13 | **the blind lane re-selects its own levels**: it retains nothing, its pair is re-selected on its own endings, and an invalidated set-up stays dead | 2026-12-08 |
| I14 | **FTMO 1's morning selection is the session's** (correction of a mismatch, not a new decision): an earlier session's placement does not own the instrument in the new one - the pair's set-up is established at the 05:00 London boundary by the lane's existing three-leg method, frozen for the session including across restarts, and not moved as price moves. The same numeric level may be selected again only when this session's own evidence selects it | 2026-12-09 (§4.14) |
| I15 | **a reached target locks the instrument on FTMO 1**, not one set-up identity: before or after the entry filled, and whatever line, side, set-up identifier, refreshed call or restart follows. Scoped lane + instrument + London session; the other pairs stay eligible, nothing open is closed and no stop, target or rung is loosened | 2026-12-09 (§4.14) |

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
| the reconciliation of an invalidated set-up that filled: cancel, read the account, close the exact ticket, verify | `reconcileInvalidations`, `targetOrdering`, `invalidationRow`, `applyInvalidationRows` |
| the blind pair | `blindWatchPairs` |
| the level rule of 2026-12-08: what a level holds on each lane, the morning range and the replacement | `standingReplacement`, `morningBoundary`, `frozenBoundaries`, `sessionOpeningBar`, and the swap in `decide` (asked only where `--standing bounded`) |
| the correction of 2026-12-09 on FTMO 1: the session's own selection, and the instrument a reached target locks | `placedInSession`, `sessionSetupFor`, `frozenSelection`, `instrumentLock`, `instrumentLockRow`, and the two readings in `decide` (asked only where `strategy.session_selection` / `strategy.instrument_lock` state them) |
| the day and the caps | `placementsToday`, `tradeDayKey`, `takenSignals` |

The lane's choice is stated twice on purpose: `strategy.standing` in `config/live-trading-lanes.json` (`held` on
`ftmo-1`, `bounded` on `ftmo-2`, nothing on `ftmo-3`) and `--standing` on the lane's own task, with the loop and the
registration both refusing a command line that disagrees with the row. A lane that names nothing trades `held`.

### 4.3 Deployed and verified (the host, read back)

Two builds have been read back on the host. The first deployed the invalid-fill close and the per-lane rungs (2026-12-06,
morning); the second deployed the 05:00-to-05:00 London session (same day, evening). Each lane's row states both.

| lane | checkout | trader file | verified by |
| --- | --- | --- | --- |
| ftmo-1 | `C:\live-trading\runtime`, HEAD `411d141a` | `c7c62987…`, 337,315 B (was `50b4ee61…`, 328,565 B) | `node --check` exit 0 on both deployed files, and the 19:11:30Z tick's heartbeat `code.sha256 = c7c62987…` with `status: nothing_to_place`, `caps.trade_day_timezone: "Europe/London"`, `trade_day_start_hour: 5`, `trade_day_basis: "london-05:00"`, `trade_day_window 05:00Z..05:00Z`, and `session: "2026-12-06"`. Earlier the same day: `rungs 2/3/3` from its own row and `reentry: sequence` |
| ftmo-2 | `C:\ftmo2`, HEAD `e3406286` | `c7c62987…`, 337,315 B | the same, at 19:11:31Z, plus `rungs 1/1.5/1.5` from its own row and `reentry: sequence` on the re-registered wrapper |
| ftmo-3 | `C:\ftmo3`, HEAD `e3406286` | `c7c62987…`, 337,315 B | the same, at 19:16:30Z, plus its two open positions read `keep` with `fill_at_utc` unchanged (XAUUSD `206998898` 2026-12-04T19:44:37Z, BTCUSD `207120766` 2026-12-06T13:05:34Z), `rule.retired: 0`, `rule.target_coverage: 0`, `invalidations.reviewed: 0`, `closes: []`, `outcomes: {}` |
| all three, 2026-12-09 | same roots and HEADs | `ECB789EB…`, 361,757 B, and `config/live-trading-lanes.json` `5D80D46D…`, 6,544 B, identical on all three | `git diff --quiet origin/main` empty on all eleven runtime paths on every lane, `node --check` exit 0, rollback copies under `tmp\rollback\`, an unarmed probe on each lane reading `standing` **held / bounded / held** and its own rungs, lane 2's wrapper re-registered with `--standing bounded`, and the first armed ticks reading `rule.standing` **held / bounded / held**, lane 2's four `boundaries.events` all `kept`, and lane 3's own stop still being managed (`stop_moved`) with its two positions untouched (§4.13, `LEVEL_RULES_DEPLOY_20261208.md`) |

Deployment records: `INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md` (both builds, lane by lane) and
`LEVEL_RULES_DEPLOY_20261208.md` (the 2026-12-08 level rules, lane by lane). Each lane keeps the
file it replaced in `tmp\pre-london-session-20261206\` and, for the later build, in `tmp\rollback\`. Inside a lane the trader and strategy files are written directly
rather than through `git pull`, so `git status` there shows them as modified against the lane's own HEAD - the hash is
the record, not the checkout. What "verified" means, and what it does not: the bytes on disk and the bytes the running
code reports are the same, and the ticks read them. **No invalid late fill has yet been closed on an account and no stop
has yet been amended by either build on a live position** (lane 3's two open positions have not reached their rungs since
the builds landed), so broker acceptance of a closure and of a new floor level are still open, and realised net profit is
a later, separate check.

### 4.4 Discrepancies and unresolved questions

| # | item | state |
| --- | --- | --- |
| D1 | Lane 2 keeps a crossing-since-the-exit window on its fresh path (`--reentry-crossing`) while lane 1 reads the whole session (owner, 2026-12-01). **Superseded as intent by R1 below** (owner, 2026-12-05: one rule, lane 1's, on both lanes); the code still runs the two gates, so this is a named change waiting for reconciliation and deployment | intended difference removed, implementation still to follow |
| D2 | `tests/live_trading_lane2.test.js` (10), `tests/l2l_strategy.test.js` (15), `tests/l2l_half_grid.test.js` (7) and `tests/live_trading_blind_lane.test.js` (1) assert two-candle and other pre-2026-11-24 readings. They fail identically on the commit **before** the breakeven change (`993fa5aa`), so they are stale fixtures rather than regressions | open: the fixtures need restating in the three-leg language |
| D3 | The trader log's per-pair rows carry no symbol field (they carry `trigger_level`, `market`, `order_ticket`), so a reader or a report has to match a row to a pair by its level | open: a symbol field would remove the guesswork; the report agent reads these rows |
| D4 | Whether the called lanes should ever end a level on a stop, as the blind lane does, is the I3-versus-I9 boundary. Implemented as "the level stays the trade's own until the call changes or the target is taken" | no change proposed: I3 is explicit and I9 does not contradict it |
| D5 | The **duration** of that retention, not whether a stop ends a level: a level the market has left behind keeps the pair, and refuses a fully qualifying set-up at another level, with nothing on the account. Documented as current behaviour in §2.8 and worked in §4.12, audited in [`LANE2_MISSED_ENTRIES_AUDIT_20261208.md`](LANE2_MISSED_ENTRIES_AUDIT_20261208.md) §17 | **settled 2026-12-08** (§4.13): FTMO 1 keeps the retention as written, FTMO 2 is released inside the frozen morning range, and the blind lane was never held. Implemented and deployed on all three lanes |


  process stopped.

### 4.5 Review decisions of 2026-12-05 (illustrated SOP v1.1): all settled, and deployed on 2026-12-06 (R2c answered 2026-12-07 with nothing to deploy)

The owner reviewed the illustrated draft (`docs/live-trading/sop/`, version 1.0) on 2026-12-05 and issued the
instructions below. They are recorded here as **intent**, dated, and are deliberately kept apart from §4.1 (earlier
intent), §4.2 (the code as it stands) and §4.3 (what runs on the host). The parts of R1 and R2 that a lane's own numbers
answer are recorded separately in **§4.9** and reached all three lanes in the deployment of 2026-12-06.

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| R1 | **FTMO 1 is the reference model.** FTMO 2 uses the same entry and re-entry logic on its half grid: the same three-leg requirement, the same confirmation/placement/fill sequence, the same sequence consumption and re-arming, the same re-entry eligibility after a stop, the same signal validity and reset. There must be no separate crossing-after-exit restriction and no different sequence window on lane 2. Blind lane 3 keeps its own direction and level selection and follows FTMO 1's stop management | `--reentry-crossing` on lane 2 is withdrawn; lane 2 reads the session-wide window lane 1 reads (§2.9) | **deployed 2026-12-06**: `strategy.reentry: "sequence"` on both called rows, a registration that refuses any other gate (§4.9, L4), and lane 2's task re-registered to carry `--reentry-sequence` |
| R2 | **FTMO 2 stop management:** the floor at **1R** (was 2R) and the trail from **1.5R** (was 3R), each in the model's own R, with the trailing distance halved consistently to **1.5R** behind the best price. R is the order price minus the initial stop and is never redefined by a later stop move | `BREAKEVEN_R_MULTIPLE`, `TRAIL_FROM_R_MULTIPLE`, `TRAIL_BEHIND_R` become per-lane on lane 2 (1, 1.5, 1.5); lanes 1 and 3 keep 2, 3, 3 | **deployed 2026-12-06**: `strategy.rungs` per lane, read by `laneRungs`, and lane 2's own tick reads `rungs 1/1.5/1.5` from its row |
| R2a | The monetary floor is **not** halved and no fixed allowance is added: at least **+0.25 in account currency after applicable costs** on every lane | none: I7 stands as written | unchanged |
| R2b | "Half of FTMO 1" is about the grid, not the volume or the money: size stays the instrument's minimum (0.01 lot), the +0.25 floor stays, and only the two thresholds expressed in the model's own R are halved | none | unchanged |
| R2c | The trailing *distance* is an explicit question rather than an inferred answer: 1.5R in FTMO 2's own R (0.00063 on the worked example) versus half of lane 1's 0.00150 in price (0.00075, which would put the trail's first move at the target). **Decision A of the revised draft** | `TRAIL_BEHIND_R` on lane 2, once answered | **answered 2026-12-07: 1.5R in the lane's own R, 0.00063.** The owner's instruction of 2026-12-07 chose the halving of the 3R trail over the halving of lane 1's price distance, so the reading the lane had carried since 2026-12-06 (`trail_behind_r: 1.5`, written to `C:\ftmo2` at 2026-12-06T15:53:06Z) is confirmed and no code or config change followed: the trail can act inside the last 0.00012 before the target. Evidence that the approval matches what ships: the same morning's live FTMO 2 stop row named a move at 1x the fill-based risk, not 2x (`LIVE_LANES_AND_RELAY_VERIFY_20261207.md` §2). Still owed, and now an observation rather than a decision: a live FTMO 2 fill whose trail actually moves its stop |
| R3 | Presentation only: the white numerals inside the numbered chart markers are set lighter so they read at normal PDF viewing size. No rule, threshold or example changes with it | `candleChart()` numerals and `.events .n`, in the SOP source | done in the draft's source; nothing live |

Answered since that review, and no longer open: **decision D** (a set-up whose target the session reached, and a fill that
got in before the cancellation) by the instruction of 2026-12-06 (§4.7 S7, §4.10), **decision A** (FTMO 2's trailing
distance, R2c) by the instruction of 2026-12-07 - at 1.5R of the lane's own R, which is what it already ran - and
**decisions B and C** by the same instruction of 2026-12-07: **no order carries a timed expiry on any lane**, and **no
lane caps its entries in a day** (FTMO 2's four-placed-trades count, removed 2026-11-14, is confirmed as gone; the old
30-minute lifetime in the 2026-10-05 setup record is confirmed as superseded). None of the four changed a line of code:
each confirmed what the lanes already run, which is why page 33 of the illustrated draft (v1.9) now records them and
asks for nothing.

### 4.6 Instruction of 2026-12-05: a stop's tracking starts at the actual fill (implemented and deployed)

Raised from the daily reports: stops that appeared to move before price had travelled the required distance after
entry. The audit is `docs/live-trading/POST_FILL_AND_SESSION_TARGET_AUDIT_20261205.md`; the illustrated rule is page 9
of the illustrated SOP (page numbers set in v1.4 and unchanged through v1.8).

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| P1 | Tracking starts when **that position actually fills**, not when the signal forms or the order is placed. Favourable movement is measured from the actual fill | the window `stopReview` reads; `fillReading` in `scripts/run-live-trading-trader.js` | deployed 2026-12-06 |
| P2 | **R** is the distance between the actual fill and the original initial stop, fixed for that position. Moving a stop never redefines it | `fillRisk`; the rung triggers are priced from the fill, not from the order's level | deployed 2026-12-06 |
| P3 | FTMO 1 and blind L2L: breakeven at 2R, trail at 3R. FTMO 2's 1R and 1.5R are R2 (§4.9), its own row | unchanged constants for lanes 1 and 3 | lane 2 deployed 2026-12-06; lanes 1 and 3 unchanged |
| P4 | Only favourable prices observed **after that position filled** count. Every position, including a re-entry, starts its own tracking; a restart restores that position's own history, never another trade's | per-ticket `state.fills`, read back after a restart | deployed 2026-12-06 |
| P5 | The candle a fill landed in cannot be ordered against the fill, so it is **excluded and labelled uncertain** rather than read as post-entry evidence. Where the fill instant cannot be established at all, the run records the sighting and moves nothing | `barsSince` takes only bars that start at or after the window; a bar with no readable time is not evidence | deployed 2026-12-06 |
| P6 | The cost-adjusted floor stays at least **+0.25 net after applicable costs**, with no fixed point allowance; eligibility does not mean a stop may be placed before broker constraints allow it; a stop is never loosened | unchanged (I7, §2.5) | unchanged |
| P7 | Quote basis, stated once: a long exits at the **bid**, a short at the **ask**; bars are read at the high for a long and the low for a short | documented in §4.8 and SOP page 9 | documentation only |

### 4.7 Instruction of 2026-12-05: a target already reached in the session retires the set-up (implemented and deployed)

Raised from the same reports: an FTMO 1 BTCUSD long apparently entered after its target had been reached earlier in the
session. The evidence timeline is in the audit above; the illustrated rule is page 23 of the illustrated SOP (page
numbers set in v1.4 and unchanged through v1.8).

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| S1 | If the session has already reached the set-up's target, no subsequent **entry or re-entry** is allowed for that same level, direction and target in that session, even if no trade was taken earlier | `decide` refuses with `retired: true` and records a row in `state.retired` | deployed 2026-12-06 |
| S2 | The session is **session history**, not the position's own, and it is **05:00 to 05:00 in London** on the next local date (owner, 2026-12-06). It used to be `Europe/Prague` - the broker server's calendar day - which was a reading of that clock in the first session code of 2026-11-13, never an instruction; the trace is `SESSION_BOUNDARY_TRACE_20261206.md` §1 | `strategy.sessionWindow` / `sessionStartMs` | deployed 2026-12-06 |
| S3 | Check target history before placing; if the target is reached while an order is pending, cancel it and retire the set-up | `reviewPendings` now judges the target over the session rather than from the ticket's own placement | deployed 2026-12-06 |
| S4 | Retirement survives a restart, and refreshing the same signal does not revive it | `state.retired`, keyed `symbol|side|level|target` + session | deployed 2026-12-06 |
| S5 | A stop-out alone does not retire the set-up; unrelated levels, targets and the opposite direction are not retired | the identity above; no stop-driven retirement | deployed 2026-12-06 |
| S6 | For blind L2L, level re-selection must not recreate the retired set-up: a line with both sides retired is not selected, and a pair whose both sides are retired is re-selected | `blindWatchPairs` | deployed 2026-12-06 |
| S7 | The five-minute check means an order **can** fill between a target touch and its cancellation. **Settled by the owner on 2026-12-06**: such a position is cancelled first and then **closed at the market**, because its set-up was answered before it existed. It is not left reported-only. Two distinctions travel with the ruling: an ordering the snapshot cannot establish is **not** an invalidation (the position keeps its own stop and target and the row names the hole), and a target the market reached **after** a valid fill is the ordinary way a trade wins and is never closed as an invalid one | `reconcileInvalidations`, `targetOrdering`, `state.invalidation`; a close verified against the account | **deployed 2026-12-06 to all three lanes** (§4.10, `INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md`) |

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
- **The session that retires a set-up, in plain words.** Our session opens at **05:00 London** and closes at **05:00
  London** on the next local date - the owner's answer of 2026-12-06. In winter that is 05:00Z to 05:00Z, in summer
  04:00Z to 04:00Z, and the two changeover sessions are 23 hours (28 March 2026) and 25 (24 October 2026). Nothing is
  hardcoded to one UTC instant and nothing converts a broker timestamp: the zone is named (`Europe/London`), and the
  same one window governs the closes a crossing is judged on, the put-back gate and the retirement check. Every lane
  states it in each tick as `caps.trade_day`, `caps.trade_day_basis: "london-05:00"` and
  `caps.trade_day_window.start_utc`/`.end_utc`. The trace is `docs/live-trading/SESSION_BOUNDARY_TRACE_20261206.md`,
  including why earlier pages said `Europe/Prague` (§1) and the question that settled it (§2).
- **How the window is resolved, and the opening bar.** `sessionStartMs` computes 05:00 London on the key's own date
  from the calendar and verifies it back through the same formatter, so a run that starts a minute, half an hour or
  three hours late is given the same window and the session's **first five minutes are inside it**. It used to walk
  back in five-minute steps from the caller's own instant, which opened the window at the run's phase (`23:01:31.400Z`
  for a session that began at `23:00Z`) and left the opening bar unread. 05:00 London is already on the five-minute
  grid, so the flooring in the code is a guard rather than a correction.
- **A retirement row says which definition wrote it.** Each row carries `session_basis` and `session_end_utc` beside the
  key. A row written before this change is migrated **by the instant it carries**, not by its key - 23:30Z on
  6 December was session `2026-12-07` under the broker-midnight reading and is `2026-12-06` now - so a retirement
  already in force keeps its force for the rest of its session and lapses at the new boundary; a row carrying no
  instant at all falls back to the old key comparison rather than being dropped. All three lanes read back empty
  `state.retired` and `state.invalidation` before the change, so nothing live hung on the old boundary.
- **Silence is not "untouched".** A session window with no bars is read from the snapshot: a bar printed on another
  pair in the same stretch means the market was open and this pair's history is the hole (`state: pair-missing`); no
  bar anywhere means the market itself was shut (`market-shut`, a closure rather than a hole); a snapshot beginning
  after the session opened, with no other pair printing, is `unexplained` rather than either. A hole's reason says in
  words that it is not a statement that the target was untouched. Post-fill stop history is untouched by any of this:
  it still starts at the position's own fill and still excludes the candle the fill landed in.

### 4.9 Instruction of 2026-12-05: each lane states its own rungs, and lane 2 re-enters on lane 1's gate (implemented and deployed)

The parts of R1 and R2 (§4.5) that are a lane's own numbers rather than a shared rule. **All three lanes run these rows
since the deployment of 2026-12-06**: each lane's own tick reads its rung set from the row and states which one it used
(`INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md`).

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| L1 | A stop rung belongs to the **lane**, not to the trader file: `strategy.rungs` states `breakeven_r`, `trail_from_r` and `trail_behind_r` as multiples of that lane's own risk | `laneRungs` in `scripts/run-live-trading-trader.js`; the run's own record carries the three numbers and a `source` line saying which came from the row | implemented, tested and deployed 2026-12-06 |
| L2 | **Lane 1 states 2 / 3 / 3** (the reference model) and **lane 2 states 1 / 1.5 / 1.5**, each in its own R, with the money floor shared; **lane 3 states none** and takes the defaults, which are lane 1's | the two rows in `config/live-trading-lanes.json` | rows stated and registered from, lane by lane |
| L3 | **Absent is not invalid.** A key a row omits takes the trader's default; a key it *states* that is not a positive number, or a trail that starts before the breakeven move, is a refusal with nothing sent | `laneRungs` | deployed 2026-12-06 |
| L4 | **Lane 2 enters and re-enters on lane 1's session-wide gate**: `strategy.reentry: "sequence"` on both called rows, and a registration that would write any other gate — `-ReentryCrossing`, or none at all — is refused **before the task is written**, naming the flag to pass | the put-back guard in `scripts/register-live-trading-trader-task.ps1`; the two rows | deployed 2026-12-06 |
| L5 | The read-back **states both**, so a disagreement is visible rather than inferred: `entry_deviation`, `entry_reentry_crossing`, `entry_reentry_sequence`, `entry_blind`, the derived `put_back_gate`, the row's own `lanes_reentry`, and `rungs_breakeven_r` / `rungs_trail_from_r` / `rungs_trail_behind_r` (`null` where the row states none, never this file's defaults) | the `behaviour` block of `scripts/export-live-trading-effective-config.ps1` | deployed 2026-12-06 |

What each lane's task will carry once it is registered from these rows:

| lane | rungs in force | put-back gate | entry flags |
| --- | --- | --- | --- |
| FTMO 1 | 2 / 3 / 3, from its own row | `sequence`, from its own row | `--require-deviation --reentry-sequence` |
| FTMO 2 | 1 / 1.5 / 1.5, from its own row | `sequence`, from its own row; its 2026-11-11 `--reentry-crossing` is refused | `--require-deviation --reentry-sequence` |
| FTMO 3 (blind) | none stated: the trader's 2 / 3 / 3 | none: the blind rule re-arms its own levels | `--blind`, no deviation flag |

Open decisions are untouched by any of this. **D** was settled on 2026-12-06 (§4.7 S7, §4.10) and is **deployed** to all
three lanes from the merged commit, so every lane now closes a confirmed invalid late fill instead of only reporting it;
**A** was settled on 2026-12-07 at the 1.5R lane 2 already ran (§4.5 R2c). **B** and **C** are still the owner's to answer.

### 4.10 Instruction of 2026-12-06: an invalidated set-up that fills is closed at the market (implemented and deployed)

The ruling in §4.7 S7, carried out as one act in three parts rather than as a new strategy. Nothing here decides a
trade: the reasons are `reviewPendings`'s own, the prices are `fillReading`'s and `targetTouchedInSession`'s, and the
ownership is the magic every other send in the file already uses.

| # | instruction | what it changes | state |
| --- | --- | --- | --- |
| D1 | **Cancel** the pending order whose set-up has ended, on the same three readings as before: a target the session reached, a call that ended or turned, a line that left the marked set | `reviewPendings`, unchanged in its reasons; each row now states `basis`, `target` and `reached_at_utc` beside them | implemented, tested and deployed 2026-12-06 |
| D2 | **Reconcile the cancellation against the broker's own account**, not against the tool's answer: the ticket is read again and is either a working order, a position, or neither | `reconcileInvalidations`: one read per run over every row still owed an answer | deployed 2026-12-06 |
| D3 | If the cancellation **lost the race to a fill**, close **that exact ticket** at the market - and only that one: the position must carry this lane's magic, the row's symbol and the row's side, or nothing is sent | `reconcileInvalidations`' `foreign()` gate, then the tool's `close` with `--magic` and `--expect-identity` | deployed 2026-12-06 |
| D4 | The close is **verified through broker state**: a second read must no longer show the ticket. A close the account still shows is not a close, and the run fails loudly rather than reporting one | the confirming read; `record.invalidations.verify`; the run's `send_failed` status | deployed 2026-12-06 |
| D5 | **Retry safely.** One attempt per ticket per run; a rejection, an unverified close or an unreadable terminal leaves the row `waiting` and the next tick asks again. A row that is `done` is history and is never re-sent | `state.invalidation`, `attempts`, `last_attempt_at_utc`; `openInvalidations` | deployed 2026-12-06 |
| D6 | **Preserve existing protection while the closure is outstanding.** A position on its way out is not amended (it is in `stopReview`'s `closing` list) and is not judged for a second exit by `reviewPositions` | `alreadyExiting` in `runOnce` | deployed 2026-12-06 |
| D7 | **Never an unrelated ticket, lane or account.** A ticket on another magic, another symbol or the other side is reported `not-ours` and the row waits | the `foreign()` gate; the tool's own `--magic` and identity guards behind it | deployed 2026-12-06 |
| D8 | **The row is persisted before the cancellation is sent**, so a run that dies between the send and the reconciliation leaves something for the next tick to pick up; a restart reads the row back instead of starting the race again | `state.invalidation`, written before the send | deployed 2026-12-06 |
| D9 | **Event ordering is a fact, not an inference.** For a target-based ending the run establishes whether the target was reached **before** the fill: before, and the fill is invalid and closed; after, and the fill is valid and left to its own stop and target | `targetOrdering` over the session window (§4.8) | deployed 2026-12-06 |
| D10 | **An ordering nobody can read is not an invalidation.** A history that begins after the session opened, a fill instant the snapshot cannot date and a window with no bars all leave the position untouched, with `outcome: ordering-unknown` and the hole named in words | `targetOrdering`'s `null`; the row's `reason`; the heartbeat's `invalidations.outcomes` | deployed 2026-12-06 |

What each lane runs: nothing about this is per lane. The three lanes' rows state no invalidation
option, because the ruling is the model's rather than a lane's choice - only the rungs and the put-back gate are per
lane (§4.9). The illustrated **approved** rulebook carries the same ruling on its pages 23, 33 and 34 of
`docs/live-trading/sop/Trading_Model_SOP_Approved_v1.9_20261207.pdf` (34 pages, see `sop/README.md` for the
committed file's own byte count and sha256; the draft of the same version is kept beside it unchanged). The page
numbers are the ones the 2026-12-06 build introduced
(`…_v1.4_20261206.pdf`, 4,051,155 bytes, sha256 `0ac9a045…f98fa100`, re-issued that evening with page 29's Decision A
wording corrected to *in force, not yet your instruction*; the day's earlier build was 4,050,815 bytes, sha256
`919e1705…56c6e247`) and they have not moved since - 1.8 and 1.9 change what those pages say about decisions A, B and
C, not which page says it. The evidence is `tests/live_trading_invalidation_race.test.js` (15): the race closed and
verified, the after-fill target left alone, the hole in the history, a foreign magic, a foreign symbol, the other side,
a cancellation that did not land, a close the account did not confirm and the retry after it, a row that is already
done, an unarmed run, an unreadable account, the restart that picks the row back up, and the direction change that
closes a directional position while the blind lane inherits no call requirement.

### 4.11 Approval of 2026-12-07: the illustrated v1.9 is the approved rulebook (approved, nothing deployed)

The owner approved the illustrated rulebook on **7 December 2026**. The signed copy is
`docs/live-trading/sop/Trading_Model_SOP_Approved_v1.9_20261207.pdf`: the same 34 pages, the same 33 charts and the
same rules as the draft that was reviewed, with only the approval and status wording changed - the cover's badge,
`Status` and `This version` lines, every page footer, page 26's deployment sentence, page 29's column header, page
33's lead, table header and closing line, and page 34's lead, `Document`, `Version`, `Approved by`, `Date approved`,
list lead-in and closing note. Nothing else on any page moved, and the reviewed draft
(`…_Draft_for_Approval_v1.9_20261207.pdf`) is preserved byte for byte as the record of what was approved.

**One wording correction, named rather than silent.** Page 26 still said, from the v1.0 build, that FTMO 2's
session-wide re-entry window was *not yet deployed*. It has been since 2026-12-06 (§4.9, `--reentry-sequence` on
lane 2's re-registered task, its ticks reading `reentry: sequence`), so the approved copy states the deployment
instead of the intent. No rule changed: the page was the defect, and it is the second of the two stale decision
pointers 1.9 set out to repair on pages 15 and 32.

**The comparison the approval asked for** - the approved rules read against the deployed code, the effective
configuration and the scheduled runtime, lane by lane and for the copier - is
[`LIVE_LANES_AND_RELAY_VERIFY_20261207.md`](LIVE_LANES_AND_RELAY_VERIFY_20261207.md) §8, taken at 20:10Z the same
day. It found **no rule running differently**: `grid`/`r_multiple` and the three rungs per lane are the approved
figures, `reentry` is `sequence` on both called lanes and `level` on the blind one, `session_expiry` is on only where
the approved document puts it, no cap and no expiry exist anywhere (`expire_minutes`, `max_open` and `max_per_day`
all `null`, `capped: false`), the far side of the London window is the same three times, and every lane runs the same
trader blob that `origin/main` holds (`0515ad9f…`). The copier reports `0` differences over its 30-day window. The
one mismatch the comparison found was **copy, not code**: the dashboard's "out of step" card still claimed lane 1's
task carried `--max-open 1`, which the 2026-11-22 re-registration removed, so the card was corrected to state the
record (§4.3, [TRADER_COVERAGE_NO_DAILY_CAP_20261122.md](TRADER_COVERAGE_NO_DAILY_CAP_20261122.md) §6). Nothing was
deployed: the deployed trader already was the committed one, so a redeploy would have been an unchanged file.

**What the approval does not settle**, kept as operational evidence rather than as open questions (§8.4): a live stop
moved by a trail on FTMO 1 or FTMO 2, a live exit at the small-profit floor, an exit deal's own `reason` published by
the bridge, and a relay stop amendment caused by a lane-1 trail step (the copier's own stop/target amendment is now
`broker_observed`; a trail-driven one is not).

### 4.12 The working behind the ruling of 2026-12-08: what a retained level holds, and the one change it takes to loosen it (settled in §4.13)

**The instruction this records.** The owner asked, on 8 December 2026, for the behaviour beside §2.8's "after a stop" rule to be written down as current behaviour and as a proposed wording for review, and for four things to be explained: what releases a retained level (and whether the 05:00 London boundary does), whether FTMO 1 behaves the same, the smallest change that would let a fresh, fully qualifying set-up at another level be taken while the pair is flat, and how a pending order would be handled without duplicate exposure. He ruled out a replacement rule for now, ruled out a "one spacing away" expiry rule, and required production and the startup task to stay as they are. The full working is [`LANE2_MISSED_ENTRIES_AUDIT_20261208.md`](LANE2_MISSED_ENTRIES_AUDIT_20261208.md) §17; this subsection states the finding in the rulebook's own terms.

**The proposed wording** is quoted verbatim in §2.8. It says what the code does: after a stop-out the called lanes keep the previous set-up's level, and while that set-up stands no qualifying set-up at another level can take the pair, **even with no position open**. It is marked proposed because the retention itself is the code's reading of the owner's 2026-10-05 correction (re-enter at the trigger level until the price crosses the next level), and that correction says nothing about holding a pair against a later, fully qualifying set-up at a different level. That both kinds of line are eligible, and that both have been entered live, is not evidence about how long an old level should hold the slot.

**What releases it** - the endings in §2.7 and nothing else: the call ends, expires or turns (`endedBy: "call"`, and a limit withdrawn because its call ended); the account's own record shows the target taken (`"target-fill"`); the market reaches the target while the entry is still only a working limit (`"target-touched"`); or a hand closes it, by the account's record or by this lane's own close and cancellation rows (`"hand-close"`). A stop is not one of them on a called lane, and the blind lane's two extra endings are blind-only. **The 05:00 London boundary releases nothing**: nothing in the ending table reads the session, and the pair's trade is read from the state file's placements with no date or session comparison at all. The window appears in three other places only - the fresh crossing window, the target-already-hit retirement, and the daily placement counter - none of which frees a pair. **Superseded on FTMO 1 on 2026-12-09** (§4.14): the boundary no longer releases a *level*, it now ends an earlier session's *ownership* of the instrument - the pair's set-up is selected for the session the run is in and frozen for it - and a reached target locks the instrument rather than one set-up. The two lanes that hold their levels otherwise read exactly as this paragraph states.

**FTMO 1 behaves identically.** It is the same file, the same `decide()`, and the same endings; the two lanes differ only in grid, multiple and rungs (`config/live-trading-lanes.json`: `ftmo-1` full/5, `ftmo-2` half/3, both `reentry: sequence`). The blind-only endings are excluded on both, so a stop leaves the level standing on either account.

**The smallest change, made - on FTMO 2 only.** One condition in `decide()`: when the pair's standing trade is not on the account at all (no position and no working order from this loop) **and** the standing level cannot rest where the market is, **and** the reading the candles just confirmed belongs to a different level **inside that session's frozen morning range**, continue into the fresh path instead of writing the put-back row. Everything the fresh path already checks - the call's seal, one ticket per confirming bar, one ticket per pair, the hand cap, the daily cap, the session retirement - then applies unchanged, and the new placement becomes the pair's trade on the next tick because the pair's trade is its newest placement. Re-entry at the old level is preserved when nothing qualifies, because the fall-through needs a confirmed reading at another line; while a position is open the reading is blocked before this point; while a ticket is working the pair is refused. The trade-off it carries is that the older level stops being the pair's standing level once a newer placement exists, so if that newer attempt is withdrawn unfilled the older level needs its own fresh crossing. A version that keeps both levels live at once was **not** built: the owner asked for one range and one reference, not for two live levels.

**Pending orders.** A working order blocks the reading by construction - the loop's one-ticket-per-pair check counts the account's own working orders as well as its positions - so no second level is priced while the first limit rests, nothing has to be cancelled, and duplicate exposure cannot arise. That is why the swap is asked only where `trade.resting === false`: a level whose limit can still rest is a level still waiting, and the instruction of 2026-12-08 is about a reservation that has gone stale, not about preferring a newer line to a live one.

**Status.** Settled, implemented and deployed: the owner's answer of 8 December 2026 fixed the reference (the main line nearest the 05:00 London price, the spacing around it frozen, the boundary levels included, no forced close and no daily lockout), lane 1's retention was confirmed rather than loosened, and the code, the two lane rows, lane 2's task, the tests and this document carry it (§4.13). No stop, rung, cap, sizing rule or relay behaviour changed with it.

### 4.13 Instruction of 2026-12-08: the three level rules, what each lane actually runs, and what the host reads back

**The instruction.** The owner answered the §4.12 question on 8 December 2026 in three parts - one per model - and the
answer is recorded here as intent, dated:

- **FTMO 1 keeps the level.** The reference model's retention stands as written in §2.8, and it is the session's own
  **target** that ends a set-up's turn, not a stop-out. Nothing about lane 1 was loosened.
- **FTMO 2 is not held indefinitely, and does not chase.** In the owner's own words: *"Use the main L2L line nearest
  the 05:00 London price as the fixed morning reference. Freeze that line and the morning full-level spacing for the
  entire session, including across restarts. Permit entry levels within one full spacing either side, including the
  boundary levels themselves. FTMO 2 may reset within those boundaries, but must not shift the reference to follow
  price. This defines the permitted entry levels. It does not introduce a forced close of an existing position or a
  permanent daily lockout merely because market price moves outside the boundary."*
- **The blind lane re-selects its own levels**, retains nothing, and keeps an invalidated set-up dead.

**The reference, worked on the example the question was asked with.** XAUUSD on 2026-12-08: the 05:00 London bar opened
at **3775.23**; the main ladder was 3568.67, 3640.15, 3711.63, 3783.11, 3854.59, 3926.07 - one full spacing of
**71.48**; the main line nearest the opening price is **3783.11**; so the session's range is **3711.63 to 3854.59**,
both ends included, and a set-up at 3854.59 is inside it while one at 3855.60 is not. From the *price* the range would
have been 3703.75 to 3846.71; the owner chose the *line*, and the code, the tests and the lane's record all state the
line. BTCUSD the same morning: ladder 43832.17, 45287.04, 46741.91, 48196.78, 49651.65, 51106.52 - spacing 1454.87,
opening price 47291.59, reference **46741.91**, range **45287.04 to 48196.78**.

**Intended, implemented, deployed.**

| item | intended (2026-12-08) | implemented | deployed and read back |
| --- | --- | --- | --- |
| FTMO 1, a stop-out | the level holds the pair; nothing replaces it | `--standing held` (the default); `standingReplacement` returns no note, so the put-back row reads as before | lane 1's task is unchanged - no flag, nothing to re-register |
| FTMO 1, what ends a set-up | the session's target | `targetTouchedInSession` / `retirementFor` (unchanged since 2026-12-05, §4.7) | unchanged |
| FTMO 2, the reservation | not indefinite | the swap in `decide`, asked only where `--standing bounded` and only where the standing level can no longer rest | lane 2's wrapper carries `--standing bounded`, re-registered from this checkout |
| FTMO 2, the reference | the main line nearest the 05:00 London price | `morningBoundary` (`sessionOpeningBar` + the nearest main line + the spacing around it) | written to lane 2's state file on its first tick of each session, `state.boundaries` |
| FTMO 2, frozen across restarts | stated | `frozenBoundaries` reads this session's row back before it reads anything, and never rewrites it | the row carries the bar, the reference, the spacing and both ends |
| FTMO 2, the boundary levels | included | `level < lower || level > upper` refuses, so `== lower` and `== upper` pass | asserted in `tests/live_trading_trader.test.js` |
| FTMO 2, no forced close, no lockout | stated | no close path added; a set-up outside the range is a `skip` that names the range, and the standing level keeps the pair | nothing was added to `reviewPositions`, `reconcileInvalidations` or the relay |
| FTMO 3, the blind lane | re-selects its own levels, keeps invalidated set-ups dead | `blindWatchPairs`, `stopExit`, `entryGone`, the retirement rows (all unchanged) | unchanged |
| rungs | 1: 2R/3R/3R, 2: 1R/1.5R/1.5R, 3: 2R/3R/3R | `laneRungs` from each row (§4.9) | unchanged by this instruction |

**What it does not settle, kept as an observation rather than an open question.** No live FTMO 2 tick has yet
*replaced* a stale level, because that needs a session whose candles confirm a set-up inside the range at a line other
than the one the pair is standing on: the arithmetic, the refusal outside the range, the freeze across a restart and
the duplicate-order guard are all proven by tests and by the lane's own state file, but a broker event of this shape is
still owed. The same is true of the pair of words this instruction did **not** touch: the retention on FTMO 1 is
unchanged, and lane 1's rows must keep reading exactly as they read before it. **The owed event arrived on 2026-12-10 at
07:56:35Z** - EURUSD on FTMO 2, a short limit at 1.087295 replacing the standing level 1.08098 inside the frozen range
1.08519-1.09361, order `208606573`, `TRADE_RETCODE_DONE` - and it ended at `08:16:34.978Z` when that same limit was taken
back out under the existing target-reached rule (the ask reached 1.08517 past the 1.08519 the row named, and the order had
not filled), so the shape is now observed at both of its ends; the record of it is
[`STANDING_REPLACEMENT_FIX_20261210.md`](STANDING_REPLACEMENT_FIX_20261210.md) §8 and §9.

### 4.14 Correction of 2026-12-09: FTMO 1's morning selection is the session's, and a reached target locks the instrument

**The instruction.** The owner reviewed the deployed 2026-12-08 rules and named two mismatches in his own instructions,
not two new decisions: *"An earlier session's placement must not automatically own the instrument in the new session. At
the 05:00 Europe/London boundary, establish the new session's morning setup using FTMO 1's existing approved
level-selection method. Freeze that selection for the session. Do not switch ranges as price moves. The same numeric
level may be selected again legitimately, but it must qualify as the new session's selection rather than being inherited
solely from an old placement."* And: *"When the morning setup's target is reached, lock that instrument on FTMO 1 against
all further entries for the remainder of the session. This applies even if the target was reached before an entry
filled. A different level, changed setup identifier, refreshed call or restart must not bypass the lock. Scope the lock
to lane + instrument + London session."*

**What was wrong, stated as the two findings.** The deployed code read a pair's trade from the state file's newest
placement with no session comparison at all (§4.12 says so in as many words: *"the 05:00 London boundary releases
nothing"*), so a level selected on 3, 4 or 6 December still owned its pair on the 9th and was what the put-back priced.
Live examples read from `C:\live-trading\runtime` on 2026-12-09: EURUSD at 1.08098 from 3 December, XAUUSD at 3640.15
from the 4th, BTCUSD at 43832.17 from the 6th and US100.cash at 26377.49 from that same morning. Second, the session's
own stop retired one *set-up identity* (`symbol|side|level|target`), so a target reached at 3783.11 retired
`XAUUSD|long|3783.11|3711.63` while the pair stayed eligible for a set-up at 3711.63 aiming at 3640.15.

**What the correction is, in the rulebook's own terms.**

| item | before | after (2026-12-09) |
| --- | --- | --- |
| which level owns the pair | the level of the newest placement, whatever session it was written in | this London session's own selection, established by the lane's existing method: a placement made inside the session, or the three-leg M5 deviation this session's candles confirm |
| what selects the set-up | a fresh crossing, or the put-back at the standing trade's level | the same, but the state file's `state.selection` row is the session's answer and is frozen once written |
| price moving away | nothing changed; the level held | nothing changes the selection either: a line crossed later in the session does not replace it |
| a call that turns | the trade ends and a fresh crossing selects a new line | unchanged - a turned call is one of §2.7's endings, so the new side selects its own line and the row names the selection it replaced |
| the same numeric level in a new session | inherited | selected again, only if this session's own evidence selects it |
| a reached target | retired that one set-up identity | locks the instrument for the rest of the session: a `state.locks` row, keyed lane + instrument + session |
| a target reached before the entry filled | the set-up was retired and the pair stayed eligible at another line | the lock applies exactly the same way |
| open positions and working limits | read from the account | unchanged: no forced close, no reset R, no loosened stop, and the one-trade-per-instrument rule answers before any new order |
| FTMO 2, FTMO 3 | their own rules | unchanged; both rows state neither switch, and a blind run refuses both flags by name |

**Where the reading lives.** `sessionSetupFor` builds the session's selection from the three sources in the order the
rule answers them (the row this session already wrote; the pair's own placement when this session made it; the set-up
this run's candles confirm), `frozenSelection` reads it back, `placedInSession` is the boundary test, `instrumentLock` and
`instrumentLockRow` are the lock, and `decide()` asks both before it prices anything on a pair. The two switches are
`strategy.session_selection` and `strategy.instrument_lock` on `ftmo-1`'s row - no task re-registration, because the
wrapper already names the lane and the row is what the run is checked against. Both blocks are written to the lane's own
state file (`state.selection`, `state.locks`), so a restart reads the same selection and the same lock back, and a
plan-only run writes neither.

**What it deliberately does not do.** It does not close a position, reset its R, loosen its protection, move a stop, a
target or a rung, or touch the relay. It does not add a session-expiry gate to lane 1's readings: whether a *reading*
expires with its session is the separate decision §4.3 records as still open for the called lanes, and this correction
does not settle it. It does not cancel a working limit merely because the session rolled: the account's own ticket holds
the instrument's one-trade slot, `reviewPendings` removes it on its own three readings, and this run prices nothing on
the pair until it is gone - which is the reconciliation the owner asked for, stated rather than implied. And it leaves
`retiredSetup` exactly as it was, for the lanes whose session stop is still per set-up.

**Still owed, found while writing the tests for this correction.** `standingReplacement` asks the *plan* for its stage
(`plan.stage !== "confirmed"`), and a plan built by `lib/l2l_strategy.js` carries no `stage` field - its readings carry
one, its plans do not. The FTMO 2 replacement therefore passes its tests, which hand it a plan carrying `stage`, and
cannot fire from a reading a live run builds. That is FTMO 2's approved 2026-12-08 rule not being reachable in
production, and it is recorded here rather than changed silently: the correction above is lane 1's, and fixing lane 2's
guard is a separate change for the owner to approve. `tests/live_trading_lane1_session.test.js` states the gap as an
assertion so it cannot drift unnoticed. **Fixed on 2026-12-10** - §4.15 - and the paragraph above is kept as the record
of what was found on the 9th.

**Status: implemented, tested and deployed to all three lanes on 2026-12-09.** Both rules are read from `ftmo-1`'s row,
so no task was re-registered and lane 1's command line is unchanged; the eleven-file runtime closure was written into each
lane's checkout from `origin/main` (`F970C99B…` trader, 387,289 B, `CE48AF79…` config, 7,382 B, `diff --quiet` empty and
`node --check` 0 on all three), and an unarmed probe then an armed tick on each lane read the rules back: lane 1 records
`selection_asked`/`lock_asked` true, its session's selection at US100.cash, the three stale placements of 3, 4 and 6
December carried forward rather than owning their pairs, and a lock on BTCUSD whose target the opening bar had already
reached; lanes 2 and 3 record both switches false and their own rules unchanged. The deployment, the hashes, the probe and
tick records, and the two things still owed are in
[`SESSION_SELECTION_DEPLOY_20261209.md`](SESSION_SELECTION_DEPLOY_20261209.md).

### 4.15 The replacement FTMO 2 was approved to make is reachable from a live reading (2026-12-10)

**What was wrong.** §4.14 found that `standingReplacement` asked the *plan* for its stage (`plan.stage !==
"confirmed"`), while `buildPlan()` in `lib/l2l_strategy.js` returns one *reading* - `{stage, level, confirmation,
deviation, plan, reason}` - and puts the stage and the evidence that earned it **beside** the ticket. A confirmed
reading's `plan` is `{side, entry, stop, target, target_level, risk, reward, r_multiple, ...}` with no stage on it, so
`plan.stage` was `undefined` on every live reading and lane 2's approved 2026-12-08 rule could not fire. The tests could
not see it because they hand-built the plan they then asserted on.

**What reads it now.** `confirmedSetUp(reading, plan = null)` in `scripts/run-live-trading-trader.js` requires the
reading's own `stage === "confirmed"`, a ticket from `reading.plan || plan`, ticket-stage agreement where a ticket
states a stage, and all three legs the owner's rule is judged on - `deviation.left === true`, `deviation.bar.time_utc`,
`deviation.excursion.time_utc` and `confirmation.time_utc`. `standingReplacement` passes the reading and nothing else,
takes the level from `reading.level.price` (falling back to `confirmed.entry`), and answers `{ok: false, note: null}` for
anything unconfirmed, so an unconfirmed reading leaves every lane's rows reading as they did and a note about the
morning range is written only where a confirmed set-up was offered and the range refused it. `confirmedSetUp` is
exported so the shape is asserted rather than inferred.

**What it is not.** Not a loosening: nothing refused before is placed now, and the three legs are required
individually, so a `confirmed` reading that arrives without them still prices nothing. Not a change to the range rule
(§4.13) - the line, the freeze across restarts, the inclusion of both boundary levels and the refusals outside it are
untouched. Not a lane-1 change: `--standing held` is the default and its rows are unchanged, and the blind lane's own
readings never reach this path.

**Status: implemented, tested and deployed on 2026-12-10, and it has fired once on a live account.** The trader file
(blob `409592f2…`, sha256 `980d3081…`, 390,260 bytes) was copied into `C:\live-trading\runtime`, `C:\ftmo2` and
`C:\ftmo3` at `07:29:33Z` behind a blob-identity gate, each lane's previous file kept at
`tmp\rollback-20261210-072933\`, and every later tick reads that digest back. `tests/live_trading_trader.test.js` builds
its readings with `buildPlan()` over the loop's own ladder and bars and asserts four end-to-end cases through `decide()` -
a confirmed set-up replacing the pair, an unconfirmed one pricing nothing, a short at the range's own upper end, and a pair
already carrying exposure - and reads 106 of 106, with three further half-grid cases that cross FTMO 2's ladder both ways
through `strategyReadings()`; `tests/live_trading_lane1_session.test.js` asserts the fix where it used to assert the gap.
**The first live event** is FTMO 2's `07:56:35Z` tick: EURUSD short limit at 1.087295, stop 1.087997, target 1.08519, risk
0.000702, `event` `replacement-of-standing-level`, `replaced_standing.level` 1.08098 (ticket 206654059, 4 December), the
frozen range 1.08519-1.09361 read back into the row, order `208606573`, `TRADE_RETCODE_DONE`, with the pair's one working
slot then holding and no second order priced. **And it ended there too:** that limit never filled, the ask reached 1.08517
past the row's own target on the `08:15` bar, and the `08:16:32Z` tick took the order back out under the target-reached rule
already in force (`action` 8, `TRADE_RETCODE_DONE`, `cancelled_at_utc` `08:16:34.978Z`), which confirms the placement's
prices were the market's and says nothing about whether a replacement fills - that is still unobserved. The written record,
what remains unproven and the deployment step are
[`STANDING_REPLACEMENT_FIX_20261210.md`](STANDING_REPLACEMENT_FIX_20261210.md) §7, §8 and §9; the observation is
illustrated for the owner on **page 28** of the draft SOP v1.11 of 10 December 2026
(`sop/Trading_Model_SOP_Draft_for_Approval_v1.11_20261210.pdf`), which states the four recorded instants apart from the
permitted entry boundaries and marks nothing approved (`sop/README.md`, `STANDING_REPLACEMENT_FIX_20261210.md` §10).

## 5. Evidence: tests, records, and how to read them

- **Trader suite** (`node --test tests/live_trading_trader.test.js`): 106 tests, 106 passing, including "a trade the
  market stopped out is still the level's own, and it is put back", "a spent signal bar is not a second trade",
  "the level a trade was triggered at stays the entry", the target / hand-close / call-changed endings, the far-side
  skip, the breakeven and trail amendments, and - added for §4.13 - "the morning boundary is the main line nearest the
  05:00 price, one full spacing either side of it", "a session whose opening candle is not in the snapshot states why,
  rather than inventing a reference", "the morning reference is frozen for the session and read back after a restart",
  "a replacement is judged against the morning range, and the reference model asks no question", "FTMO 2 prices a
  confirmed set-up inside the morning range in place of a level the market has left", "FTMO 2 keeps its standing level
  for a set-up outside the morning range, and closes nothing", "the reference model keeps the level a stop-out left
  standing, whatever the candles confirm elsewhere", "a pair that still carries this loop's own ticket is never priced
  twice over", "with no morning range read, FTMO 2 keeps its standing level and says the range could not be read",
  "a target the session has already reached still retires the set-up a replacement would have priced", "--standing names
  the two level rules, and a lane is held to its own row", and "a bounded lane freezes the morning range in its state
  file, and the reference model grows no such block" - and, added for §4.15, the four end-to-end cases whose reading is
  built by `buildPlan()` itself: "the set-up the live planner confirms takes the pair the market has left, end to end",
  "a live reading the candles have not confirmed prices no replacement, end to end", "a short set-up at the upper end of
  the morning range replaces the level the market has walked away from", and "a pair that already carries exposure
  prices no replacement, however confirmed the reading is" - and, added on 2026-12-10 beside the deployed file, three
  cases that cross FTMO 2's own half grid through `strategyReadings()` rather than a hand-built reading: "on the half grid
  a midpoint takes the pair from a main line, and a main line takes it back from a midpoint", "a main line takes the pair
  back from a midpoint the market has left, and the ticket aims at that midpoint", and "a sequence the candles never
  completed prices no replacement, and a target retired in an earlier session retires nothing today".
- **Post-fill and session retirement** (`tests/live_trading_post_fill.test.js`): 20 passing, including "a stop the
  terminal already holds past the trail's level is left where it stands" and "the trail never walks a stop back,
  whatever price this run reads" (long and short, held stops and prices crossed).
- **FTMO 1's session selection and instrument lock** (`tests/live_trading_lane1_session.test.js`): 12 passing, added for
  §4.14 - "A previous session's placement does not own the instrument, and this session's own set-up does" (with the
  pre-correction row asserted beside it), "the same pair is priced at the line this session's candles select, not at the
  one it inherited", "the session's selection holds for the session: a later line does not take the pair", "the same
  numeric level may be selected again, when this session's own candles select it", "a target reached before the entry
  filled locks the instrument for the session", "a target taken after the entry filled locks the instrument just the
  same" (including the restart that reads the lock and the selection back instead of rewriting them), "another line,
  another side and a refreshed call all meet the same instrument lock", "the boundary is read from the calendar, so a
  late run and a summer morning both land in one session" (winter 05:00Z against summer 04:00Z, one second either side of
  the open, and an instant nobody can read), "an open position and a working limit from another session are reconciled,
  not closed or doubled", "the two lanes that state neither rule are untouched by it" (which also states the FTMO 2
  `plan.stage` gap as an assertion - now the fix, on a reading `buildPlan()` built), "the lane's own row states the two rules, and a command line that disagrees is
  refused", and "the state file reads the session's selection and its locks back".
- **Lane rungs** (`tests/live_trading_lane_rungs.test.js`): 7 passing — the row's own numbers, absent keys taking the
  default, and a stated value that is not a rung being refused.
- **Lane parity at registration** (`tests/live_trading_task_registration.test.js`): 7 passing, including lane 2 writing
  `--reentry-sequence` and a registration carrying `-ReentryCrossing`, no gate, or a row with an unknown gate being
  refused.
- **Effective-config read-back** (`tests/live_trading_effective_config.test.js`): 6 passing — the entry gates and the
  rungs stated in the `behaviour` block, a gate difference read as a `behaviour_differences` result, and a row that
  states no rungs reading `null` rather than this file's defaults.
- **Lane isolation** (`tests/live_trading_lane_isolation.test.js`): 13 passing, including the foreign-currency
  refusal on GBPUSD and lane 1's wrapper carrying `--reentry-sequence` and no `--reentry-crossing`.
- **The invalid late fill** (`tests/live_trading_invalidation_race.test.js`): 15 passing — the cancellation that lost
  the race and the close the account confirmed, the target reached after a valid fill left alone, the history hole that
  closes nothing, a foreign magic / symbol / side never touched, a cancellation that did not land, a close the account
  did not confirm and the retry after it, a row already answered, an unarmed run, an unreadable account, a restart that
  picks the row back up, and a turned call closing a directional position while the blind lane inherits no call
  requirement. The run-level tests also assert the call sequence `status, cancel, status, close, status` and that the
  row is in the state file *before* the removal is sent.
- **Live Trade Logic page** (`tests/live_trade_logic_tab.browser.test.js`): 5 passing; it asserts the walkthrough's
  own numbers, that the words "20-point" are gone from it, and that the loop no longer names
  `BREAKEVEN_SLIPPAGE_POINTS`.
- **The full local suite** (`npm test`, taken twice on 2026-12-10) reads 1,822 tests (**1,781 pass, 37 fail, 4 skipped, 0
  cancelled, 0 todo**) and 1,826 tests (**1,785 pass, 37 fail, 4 skipped**); the total drifts by a few because some files
  generate their cases from data, and the set of failures does not drift at all. 36 of the 37 are the known pre-existing
  failures, and **none is attributable to this change**: each was re-run on the commit before it, checked out into a
  separate worktree, at the same counts - `l2l_strategy` 23 pass / 15 fail, `l2l_half_grid` 5 / 7, `live_trading_lane2`
  9 / 10, `live_trading_deviation_sequence` 74 / 1, `input_reconciliation` 7 / 1 and `data_gatherer_n8n_workflow` 12 / 2.
  They are the stale two-candle fixtures and the stale-artefact checks recorded on 2026-12-05, not regressions. The 37th
  is "the command line analyses and compares saved runs, and never exits zero on a refusal" in
  `backtester/tests/layer1_engine_analysis.test.js`, an untracked, uncommitted file from the layer 1 engine work in
  progress that passes 4 of 4 on its own. Nothing fails in the trader, post-fill, lane-rungs, invalidation-race,
  effective-config, registration, lane-isolation or Live Trade Logic suites.
- **The deployment of 2026-12-06** (`INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md`): the merged commit's eleven runtime
  files copied into each lane from that checkout's own object store, `git diff --quiet origin/main` empty on every path on
  every lane, and each lane's next scheduled tick carrying `code.sha256 = 50b4ee61…` with its own rung set in the log.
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
| `POST_FILL_AND_SESSION_TARGET_AUDIT_20261205.md` | the audit behind §4.6 and §4.7: the BTCUSD case, the session boundary and what was wrong on all three lanes |
| `INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md` | the deployment of §4.6, §4.7, §4.9 and §4.10 to all three lanes: per-lane hashes, lane 2's re-registered task, the fault in the first copy, and what the ticks read afterwards |
| `LEVEL_RULES_DEPLOY_20261208.md` | the deployment of §4.13 to all three lanes on 2026-12-09: the eleven-file closure and its hashes, lane 2's task re-registered with `--standing bounded`, the unarmed probe on each lane (including the four morning ranges lane 2 read), the first armed ticks, and what is still unproved |
| `SESSION_SELECTION_DEPLOY_20261209.md` | the deployment of §4.14 to all three lanes on 2026-12-09: the two commits and the closure's hashes (`F970C99B…` trader, `CE48AF79…` config), no task re-registered, the unarmed probes and the armed ticks that carried the three stale placements forward and locked BTCUSD, the write-once fix of `33ae8c612`, the FTMO 2 `plan.stage` gap found while testing, and what is still unproved |
| `STANDING_REPLACEMENT_FIX_20261210.md` | §4.15: why FTMO 2's approved replacement could not fire from a live reading (`plan.stage` on a plan that never carries one), what `confirmedSetUp` reads instead, the four end-to-end cases the planner builds, and the deployment step and rollback that are still owed |
| `sop/Trading_Model_SOP_Draft_for_Approval_v1.10_20261209.pdf` | **the 9 December draft** (36 pages, 33 charts, sha256 `2835009a…`): the 8 December draft plus page 22 (*An earlier session's level is not today's*), the two corrected rows on page 35 and decision E extended - the correction of §4.14, on FTMO 1 alone. Kept beside the approved copy; nothing in it is approved, and FTMO 1 already runs what it describes |
| `sop/Trading_Model_SOP_Draft_for_Approval_v1.10_20261208.pdf` | **the 8 December draft** (35 pages, 33 charts, sha256 `5ff63085…`): v1.9 plus decision E, the new page 21 and the restated checklist row. Kept unchanged as the record of what was shown before the two corrections |
| `sop/Trading_Model_SOP_Approved_v1.9_20261207.pdf` | **the approved rulebook**, approved by the owner on 2026-12-07 (34 pages, `sop/README.md` has the committed file's own record). The same document as the reviewed draft, with only approval and status wording changed (§4.11); page 33 records decisions A-D as answered and page 34 carries the approval |
| `sop/Trading_Model_SOP_Draft_for_Approval_v1.9_20261207.pdf` | the draft that was reviewed and approved, kept unchanged as the record of what was shown; v1.8 and earlier are kept the same way |
| `LIVE_LANES_AND_RELAY_VERIFY_20261207.md` | the read-only conformance check behind R2c's "what ships is what was approved": the three lanes' rungs, session window, code identity and held positions, the copier's own eight verification rows, the ticket that closed lane 3's BTCUSD short, and §7's four-trader table |
| `sop/Trading_Model_SOP_Draft_for_Approval_v1.4_20261206.pdf` | the build that brought the illustrated copy to the same tense on 2026-12-06: pages 1, 23, 29, 33 and 34, and every page footer, say what the lanes read back instead of what was prepared. v1.0-v1.3 and v1.5-v1.7 are kept unchanged as the record of what was shown before each step |
| the published **Live Trade Logic** page (`script.js`, `LIVE_TRADE_LOGIC`) | the operator-facing summary. It must agree with this file; where it does not, this file and the code are right and the page is the defect |

