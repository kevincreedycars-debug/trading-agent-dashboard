# The replacement FTMO 2 was approved to make is reachable from a live reading (2026-12-10)

FTMO 2's approved replacement rule of 2026-12-08 (§4.13) could not fire in production. The guard asked the *ticket* for
a stage, and `lib/l2l_strategy.js` never puts one there: `buildPlan()` returns one **reading**,
`{stage, level, confirmation, deviation, plan, reason}`, and the stage and the evidence that earned it sit beside the
ticket. Every fixture handed the guard a plan carrying `stage: "confirmed"`, so the suite was green while a real run
could never confirm anything. This is the gap `SESSION_SELECTION_DEPLOY_20261209.md` §6 and `TRADE_MODEL_SOP.md` §4.14
recorded as owed work; this change closes it. Nothing was changed about *which* set-up qualifies.

## 1. What was wrong, in one line of code

```js
// before
if (!plan || plan.stage !== "confirmed") return { ok: false, note: null };
```

`plan` came from `reading.plan`, and `reading.plan` is the confirmed branch's ticket - `{side, entry, stop, target,
target_level, risk, reward, r_multiple, ...}` - which carries no `stage` field at all. `plan.stage` was therefore
`undefined` on every live reading, so `standingReplacement` answered `{ok: false, note: null}` on every FTMO 2 tick: the
standing level kept the pair and no note was written, exactly as lane 1's retention reads. The rule was not refused
loudly; it was silent, which is why the silence was only found by reading the planner.

## 2. What the guard reads now

`confirmedSetUp(reading, plan = null)` in `scripts/run-live-trading-trader.js` answers the question the rule is actually
about, from the object the planner actually returns:

| it requires | why |
| --- | --- |
| `reading.stage === "confirmed"` | the planner's own verdict, where the planner writes it |
| a ticket, from `reading.plan \|\| plan` | the prices to place, from whichever object carries them |
| ticket-stage agreement, if a ticket states one | a plan saying `waiting` beside a confirmed reading is not one set-up |
| `deviation.left === true` | the newest close on the far side, the first of the owner's three legs |
| `deviation.bar.time_utc` | the close that held the level - the refusal point must be a candle |
| `deviation.excursion.time_utc` | the close that left it |
| `confirmation.time_utc` | the close back across it, which is the candle the ticket is authorised on |

`standingReplacement` calls it with the reading alone (`plan` defaults to `null`), prices `reading.level.price` and falls
back to `confirmed.entry` only where the reading states no level, and returns `{ok: false, note: null}` for anything
unconfirmed - so an unconfirmed reading leaves lane 1's and lane 2's rows reading exactly as they read before, and a
note about the morning range is written only where a confirmed set-up was offered and the range refused it.
`confirmedSetUp` is exported beside `standingReplacement` so a test can assert the shape rather than infer it.

This is a **tightening, never a loosening**: nothing that was refused before is placed now. The three legs are required
individually, so a reading that arrives `confirmed` without them (a lane that asked for no deviation, a hand-built
reading, a half-read set-up) still prices nothing.

## 3. What each shape does

| shape handed in | result |
| --- | --- |
| `confirmed` reading from `buildPlan()`, all three legs, level inside the range | the pair is replaced at the new line, and the row says what it replaced |
| `confirmed` reading, `deviation.left` false or a leg's stamp missing | silent refusal: the standing level keeps the pair |
| `waiting` / `blocked` reading | silent refusal, and no question asked about the morning range |
| `confirmed` reading with no boundary frozen for the session | the standing level keeps the pair, and the row says the range could not be read |
| `confirmed` reading outside the range, or at the same line | refused, with the range or the "not a replacement" note |
| an open position, a working ticket from this loop, or a spent confirming bar | answered before the replacement path, unchanged |

## 4. The tests, restated so they can fail

- `tests/live_trading_trader.test.js` (106 tests, 106 passing) - the tests that described the gap are now built by the
  planner instead of by hand: `buildPlan()` over the loop's own ladder, the session's own bars and the call's own
  direction, and the morning range read by `morningBoundary()` from those same bars. Four cases run end to end through
  `decide()`:
  - *the set-up the live planner confirms takes the pair the market has left* - asserts `reading.stage === "confirmed"`,
    `reading.plan.stage === undefined`, all three legs present, the range 82500/84500 from a 83600 open, and the placed
    row's level, entry, stop, target, R and authorising candle;
  - *a live reading the candles have not confirmed prices no replacement* - `waiting`, no ticket, the put-back's own
    refusal, and no question asked about a range;
  - *a short set-up at the upper end of the morning range replaces the level the market has walked away from* - the
    other direction at the other end, `== upper` allowed;
  - *a pair that already carries exposure prices no replacement* - the open position, this loop's own working ticket,
    and the restart that reads a spent confirming bar out of the state file.
  - *FTMO 2's own ladder, both ways across it* - three cases added on 2026-12-10 for `--grid half`, where a pair's lines
    are the marked three *and* the midpoints between them, and a replacement can cross from one kind of line to the
    other. They do not hand `decide()` a reading built in the file: `laneTwoReading()` calls `strategyReadings()` - the
    function the loop itself calls - with the lane's own arguments (`grid: "half"`, `rMultiple: 3`,
    `requireDeviation: true`, `sessionExpiry: false`) and the case is asserted on what that returns.
    - *a midpoint takes the pair from a main line, and a main line takes it back from a midpoint*: the candles held
      84000, left it by 100 points and reclaimed it, so the confirmed line is a midpoint rather than either marked line
      beside it; the ticket is 84000, its target is the marked 84500 above it, its stop is 83833.33 (a fifth of the
      midpoint-to-marked-line distance, which is the lane's 3R) and its row names the 84500 main line it replaced. The
      morning range is asserted to be read off the marked lines alone - opened at 84600, so 84500 nearest and 83500 to
      85500 - so a midpoint never moves it.
    - *a main line takes the pair back from a midpoint the market has left, and the ticket aims at that midpoint*: the
      same call over the same bars in the other direction, where the confirmed 83500 line is the range's own lower end
      (both ends included) and the ticket's target is the 84000 midpoint it replaced.
    - *a sequence the candles never completed prices no replacement, and a target retired in an earlier session retires
      nothing today*: the closes held 84000, walked only to 84100 and came back, so `strategyReadings()` states
      `waiting` with a null plan and no `deviation` at all, the row is `skip` with the put-back's own refusal and no
      question asked about a range; and a `retired` row stamped `2026-10-04` does not retire a set-up the candles
      confirm today, which places and names the level it replaced.
- `tests/live_trading_lane1_session.test.js` - the case that used to assert the gap now asserts the fix on a
  module-built reading, and the local `live` fixture was renamed `liveReading` so the reading and the ticket cannot be
  confused again.
- The rest of the suite is unchanged. The whole local run was taken twice on 2026-12-10 and reads 1,822 tests
  (**1,781 pass, 37 fail, 4 skipped**) and 1,826 tests (**1,785 pass, 37 fail, 4 skipped**); the totals move by a few
  because some files generate their cases from data, while the set of failures does not move at all. 36 of them are the
  known pre-existing ones - the stale fixtures of `l2l_strategy` (23 pass / 15 fail), `l2l_half_grid` (5 / 7) and
  `live_trading_lane2` (9 / 10), the stale-artefact checks of `live_trading_deviation_sequence` (74 / 1),
  `input_reconciliation` (7 / 1) and `data_gatherer_n8n_workflow` (12 / 2) - and each was re-run on the commit before
  this change, checked out into a separate worktree, at the same counts. The 37th is "the command line analyses and
  compares saved runs, and never exits zero on a refusal" in `backtester/tests/layer1_engine_analysis.test.js`: that file
  is untracked and uncommitted in this checkout (part of the layer 1 engine work in progress), it passes 4 of 4 when run
  on its own, and nothing this change touches is near it. Nothing fails in the trader, post-fill, lane-rungs,
  invalidation-race, effective-config, registration, lane-isolation or Live Trade Logic suites, and the trader suite
  itself is 103 of 103.

## 5. What is not proven, and what it takes to prove it

- **No live FTMO 2 replacement has been made.** That needs a session whose candles confirm a set-up inside the frozen
  range at a line other than the one the pair stands on - the market, not this change. Until then the claim is: the
  rule is reachable, tested end to end on the planner's own objects, and unchanged in every other respect. **Written
  before the deployment; the event came at `2026-12-10T07:56:35Z`, twenty-seven minutes after the copy - §8.**
- **The lanes are running this file, and it was copied the established way.** The copy into `C:\ftmo2`,
  `C:\live-trading\runtime` and `C:\ftmo3` was made over the host's own SSH route on 2026-12-10 at 07:29:33Z, with each
  lane's current `scripts/run-live-trading-trader.js` read and kept first, the file taken from the checkout's own object
  store (`git checkout origin/main -- scripts/run-live-trading-trader.js`), a blob-identity gate before anything was
  written, and the blob, sha256, size and `node --check` re-read afterwards. The digests, the rollback copies and the two
  post-deploy ticks' read-back are in §7. Nothing else in a lane changed: no task re-registered, no config row edited,
  `--standing bounded` stays lane 2's own row and `--standing held` stays lane 1's.
- **What a replacement must not disturb** is asserted, not assumed: lane 1's retention, the blind lane's own readings,
  every stop-management rule and the one-trade-per-pair guard are untouched, and `--standing bounded` remains lane 2's
  own row in `config/live-trading-lanes.json`.

## 6. The commits that carry it

`6359c6002`, on `codex/challenger-input-consumer` - `live-trading: read FTMO 2's confirmed set-up from the reading, not
the ticket`; and `a12fc546a` - `live-trading: exercise FTMO 2's half-grid replacement both ways through the planner`. Both
were pushed to `main` (they were rebased there from `2a5412331` and `d66ebddb4`; the rebase moved the numbers, not the
bytes, and `a12fc546a:scripts/run-live-trading-trader.js` is the blob `6359c6002` states). Eleven files and then one:
`scripts/run-live-trading-trader.js` (the guard, the caller and the export), the two test files, `TRADE_MODEL_SOP.md`
(§4.14's "still owed" paragraph dated, §4.15 added, the trader-suite and whole-suite counts brought to this run),
`STRATEGY_LIVE.md` §61, `SESSION_SELECTION_DEPLOY_20261209.md` §6's correction, this document, the four state notes
(`CURRENT_TASK`, `CURRENT_STATE`, `SESSION_NOTES`, `CHANGELOG`), and then the half-grid cases in
`tests/live_trading_trader.test.js` alone. Nothing else in the checkout was touched, and the untracked layer 1 engine work
in progress was left exactly as it was found.

## 7. The deployment of 2026-12-10, and what was read back

The copy was made from this checkout over the host's SSH route (`Administrator@158.220.87.240`, key
`.local\vps-access\id_ed25519`) with a script piped to the host's own `powershell -Command -`, so the host did the work
and this machine only read the transcript. The gate was the file's **identity**, not a commit label:

| read on the host | value |
| --- | --- |
| `origin/main` after `git fetch`, all three lanes | `b562f1c61e86a74bdbb1e558228f778b9708db43` |
| `origin/main:scripts/run-live-trading-trader.js` | `409592f236ea4f51130a03a59d851664c6a25d6c` |
| that file's sha256, LF as the repository stores it | `980d3081525c2235e61bc7d1c11ed15355a393beabbc2869128c308b8398a29a` |
| its size | 390,260 bytes |
| the file each lane was running before the copy | blob `93fd0f59…`, sha256 `f970c99b…`, 387,289 bytes |
| each lane's kept rollback copy | `tmp\rollback-20261210-072933\run-live-trading-trader.js`, sha256 `f970c99b…` |

The first attempt at 07:28:53Z **refused all three lanes** and wrote nothing: its guard asked for commit `a12fc546a` and
`origin/main` was `b562f1c61`, a merge commit whose tree holds the same file - the very confusion between a label and a
version this change was written about. The guard was restated on the blob and the run at 07:29:33Z verified all three:
`git checkout origin/main -- scripts/run-live-trading-trader.js`, then `git hash-object` = `409592f2…`, sha256
`980d3081…`, 390,260 bytes and `node --check` exit 0 in `C:\live-trading\runtime`, `C:\ftmo2` and `C:\ftmo3`. The refused
attempt left its own copies (`rollback-20261210-072853\`) beside the successful run's, which is why six copies of
`f970c99b…` sit on the host.

Each lane's whole change set was read before the copy and again after it, because the deploy's own status line is path
scoped: the entries and their staged states are the same on both sides - sixteen in `C:\live-trading\runtime`, six in each
of `C:\ftmo2` and `C:\ftmo3`, all of them the checks' own carried-over work - and **one blob moved**:
`scripts/run-live-trading-trader.js` from `93fd0f59…` to `409592f2…`, with `config/live-trading-lanes.json` still
`c331e693…` and `lib/l2l_strategy.js` still `a4033e47…`. No lane's config row, no registered task and no other script was
touched by the copy.

The read-back is the next two ticks of each lane, and it is read out of the files the dashboard reads rather than out of
the transcript:

| what was read | 07:36:30Z tick | 07:46:30Z tick |
| --- | --- | --- |
| `code.git_blob` / `code.sha256` in each lane's `tmp\live-trading-trader-status.json` | `409592f2…` / `980d3081…` on all three lanes | the same on all three lanes |
| the three published copies `C:\live-trading\publisher\data\live-trading-trader.ftmo-{1,2,3}.json` | the same two digests | - (the publisher copies every ten minutes) |
| each lane's `status` | `nothing_to_place` | `nothing_to_place` |
| each lane's `strategy` block | lane 1 `full` / 5R / `magic` 20261004 / `rule` call / not blind / `session_expiry` false; lane 2 `half` / 3R / `magic` 20261005 / `identity_checked` true / `reentry` sequence / `session_expiry` false; lane 3 `full` / 5R / `magic` 20261006 / `rule` blind / `blind` true / `reentry` level / `session_expiry` true | the same |
| each lane's state file | **not rewritten** - mtime 07:06:32Z (lane 1), 05:01:33Z (lane 2), 04:56:33Z (lane 3) | the same, so no placement, cancellation, close, move, fill, lock or selection row was written |

Lane 1's state file still carries the six selection rows it carried before the copy, two of them the identical
`US100.cash | 2026-12-09 | short | 26377.49` pair written before the deploy, and **neither post-deploy tick wrote a third**
- the duplicate is not compounded by the new file, which is the whole of what two ticks can show: the row is read back by
`frozenSelection()` as the newest of the rows the session holds and the loop does not re-select a session it has already
selected.

One thing stated plainly, because it is easy to misread the table: all three checkouts run the **same**
`scripts/run-live-trading-trader.js` - that is how this trader is deployed - so lane 1 and lane 3 carry this file too.
The replacement path is entered only under `options.standing === "bounded"`, which is lane 2's own row
(`strategy.standing: "bounded"` in `config/live-trading-lanes.json`, `--standing bounded` in its registered task command);
lane 1's row states `held`, which is also the command line's default and so is named on no flag of its own, and lane 3
runs `--blind`, which refuses `bounded` at the command line before a tick starts. The status block does not carry the
standing rule - it states `grid`, `r_multiple`, `magic`, `rule`, `blind`, `reentry` and `session_expiry` - so the lane's
own row and its registered command line are what place lane 2 on that path, and both read the same as before the copy.
Both other lanes' post-deploy ticks read `nothing_to_place` with their state files untouched, which is the same reading
they gave before it.

**What the local suite reads after the copy**, so the deployment is not the only thing with a number on it: `node scripts/test-local.js` gives 1,972 passing, **47 failing**, 4 skipped in 427 seconds on this checkout. The two largest groups in the failure list were measured against the file that was deployed *before* this copy - `tests/live_trading_lane2.test.js` reads 9 pass / 10 fail and `tests/l2l_half_grid.test.js` 5 pass / 7 fail on blob `93fd0f59…` exactly as on `409592f2…`, so neither the fix nor the copy moves them; the rest sit in the dashboard's browser panes and globe (`refresh_progress`, `live_trading_chart_pan`, `dashboard_globe_landmasses`, `research_library`, one file-level entry), the n8n workflow builders (`data_gatherer_n8n_workflow`, `input_reconciliation`), the Layer 1 proof identities (`usd_l1_fresh_call`) and `live_trading_deviation_sequence` - none of them a file these commits touch, which are the trader, `tests/live_trading_trader.test.js` (106 of 106 on its own) and `tests/live_trading_lane1_session.test.js`. The suite is reported as it ran, not as it should have run.

**What the two ticks left unproven, as written at 07:46Z:** no live FTMO 2 replacement had been made. Neither post-deploy
tick found a confirmed set-up, so the claim those ticks could carry was - with the deployed digests beside them - that the
running file contains the rule, that the rule is the version the tests cover, and that nothing else moved underneath it.
The first live replacement was still the market's to give, and it was expected to be visible as a `place` row whose
`event` is `replacement-of-standing-level` and whose `replaced_standing.level` names the line the pair gave up. **It came
at 07:56:35Z, on the next tick but one, and it read exactly that way - §8.**

## 8. The first live replacement: 2026-12-10T07:56:35Z, EURUSD on FTMO 2

The third tick after the copy found the set-up the rule exists for. Lane 2's `tmp\live-trading-trader-state.json` carries
the row, and the lane's own `tmp\live-trading-orders.log` carries the request that followed it:

| read on the host | value |
| --- | --- |
| row written | `placements`, `placed_at_utc` `2026-12-10T07:56:35.043Z`, lane 2 |
| `event` | `replacement-of-standing-level` |
| pair, side | EURUSD, short, comment `l2l-rule-eur`, magic `20261005` |
| the set-up's own bar | `signal_time_utc` `2026-12-10T07:50:00+00:00` |
| new line, entry | `1.087295` (limit at the level, as every entry is) |
| stop, target, risk | `1.087997`, `1.08519`, `0.000702` (`r_multiple` 3) |
| `replaced_standing` | level `1.08098`, side short, ticket `206654059`, placed `2026-12-04T04:36:35.540Z` |
| the range it was judged against, as the row states it | `reference_price` 1.08768, `reference_level` 1.0894, `spacing` 0.00421, `lower` 1.08519, `upper` 1.09361 |
| the request sent, `2026-12-10T07:56:34.959Z` | `action` 5, EURUSD, `volume` 0.01, `type` 3 (sell limit), `price` 1.087295, `sl` 1.087997, `tp` 1.08519, `magic` 20261005 |
| the answer | `retcode` 10009 `TRADE_RETCODE_DONE`, `order` `208606573`, `request_id` 3357631286 |

**The numbers in that row are the frozen row's, read back and not recomputed.** Today's EURUSD `state.boundaries` row was
written at `2026-12-10T05:01:31.973Z` from the 05:00 opening bar: the pair opened at 1.08768, the nearest main line is
1.0894, one full main-line spacing is 0.00421, and entries from 1.08519 to 1.09361 are inside the range, both ends
included. Every one of those five numbers is in the placement row's `replaced_standing.boundary`, which is the freeze
working as designed: the row was read, not asked for a second time.

**The line it took the pair from sits outside that range, and that is the rule.** 1.08098 is below `lower` (1.08519) - it
is in fact the *lower end of the 9 December range*, whose own row (written `2026-12-09T12:26:33.028Z`) reads reference
1.08519 with 1.08098 and 1.0894 either side of it. A set-up at 1.08098 today would have been refused by name; the set-up at
1.087295 is inside, and the pair keeps its one working slot only by moving to it. The new line is also the exact midpoint of
the two main lines that bound it - (1.0894 + 1.08519) / 2 = 1.087295 - which is FTMO 2's **half grid** stating itself in the
prices: its line sits between two of lane 1's main lines, and its risk `0.000702` is half the `0.001403` the same pair
carried on the full grid on 4 December. The target 1.08519 is the lower boundary itself, the next main line down, and the
stop 1.087997 is `0.000702` back from the entry.

**Nothing was cancelled to make room, because there was nothing to cancel.** At `07:46:33Z` and `07:51:33Z` the lane's own
read was `orders 0, positions 0`, and lane 2's `cancellations` rows had stopped on 7 December before this one: the standing
level 1.08098 was not a
resting order. Ticket `206654059` was placed at `04:36:35.540Z` on 4 December at that level and **filled the same day** - the
lane's own log carries it as a position from `12:51:34Z` on the 4th - so the level the pair was standing on was one the
market had already left, which is the shape the owner's rule describes. The replacement is a placement onto an empty slot,
not a swap of one working order for another, and no `cancel` request was sent to make room for it on any lane - the one
cancel that did touch it came thirty-nine minutes later and is §9's subject.

**What the ticks after it show.** The lane's own order log reads the new limit working on every tick until it was taken
out: `08:01:34Z`, `08:06:33Z`, `08:11:34Z` and `08:16:33Z` all carry `orders_open` 1, `positions_open` 0 in the tool's
account line and the order itself in the snapshot - ticket `208606573`, `ORDER_TYPE_SELL_LIMIT`, EURUSD, 0.01 lots,
`price_open` 1.0873, `stop_loss` 1.088, `take_profit` 1.08519, comment `l2l-rule-eur`, magic `20261005` - so the pair's one
working slot held the new limit and no second order was priced onto it. The published copy of lane 2 carried `status`
`placed` on the tick that placed it; the copy now on the publisher (`at_utc` `08:16:32.297Z`, written `08:16:36.067Z`)
carries `cancelled`, and what turned it is §9. Lane 1 and lane 3 were unmoved by it: lane 1's state file still has mtime
`07:06:32.940Z` with its own working limit `315318278` (XAUUSD at 3783.11) resting from before the copy, and lane 3's still
had mtime `04:56:33.697Z` at the `08:11` read, its XAUUSD buy having left the account between the 07:51 and 07:56 reads
with no close row, 9,783.97 of balance becoming 9,769.66 - an exit on the account's side, with no lane-3 row written by it.

**The deploy re-read in the same session.** At `08:11:30Z` to `08:11:32Z` all three lanes' `tmp\live-trading-trader-status.json`
files and all three published copies `live-trading-trader.ftmo-{1,2,3}.json` report `code.git_blob`
`409592f236ea4f51130a03a59d851664c6a25d6c` and `code.sha256`
`980d3081525c2235e61bc7d1c11ed15355a393beabbc2869128c308b8398a29a`, and each lane's on-disk
`scripts\run-live-trading-trader.js` hashes to that same `980d3081…`, so the read-back is the file's own and not a label
somewhere else.

**What this proves and what it does not.** It proves the rule fires from a live reading on the objects the planner builds -
one row, one request, one order, the frozen range's own numbers inside it, the pair named, the one-trade-per-pair guard
intact, no other lane touched - and §9 adds the part this paragraph could not yet state at `08:11`: the limit never filled,
the market reached the target the row named, and the lane's existing target-reached rule took the order back out. What it
still does not prove is a replacement that *fills* and carries a position, and that the range rule holds at its two boundary
instants live (`== lower` and `== upper` are asserted by tests and have not yet occurred on an account). It is one event in
one session, and this document treats it as that: the first observation of the shape, not a record of the rule.

## 9. How the replacement ended: the target was reached before the fill, and the lane took the limit back out (2026-12-10)

**The ending, read from the lane's own files.** Lane 2's `08:16:32.297Z` tick wrote a `cancellations` row for ticket
`208606573`: `decision` `cancel`, `basis` `target-reached`, `target_line` 1.08519, `target_reached` true, `reached_at_utc`
`2026-12-10T08:15:00.000Z`, and the reason in the row's own words - *"the ask is 1.08517, at or past the take-profit 1.08519
this working limit carries, so the move the deviation was left for has already happened without this entry"*. The request
went out at `08:16:34.978Z` as `action` 8 on the order's own ticket and the account answered `TRADE_RETCODE_DONE`
(`request_id` 3357631287); the `08:16:35.922Z` read is `orders_open` 0, `positions_open` 0, and the published copy of that
tick carries `status` `cancelled` with `invalidations.outcomes` `{"cancel-confirmed": 1}`.

**What that means for the numbers in §8.** The row's target was not decorative: EURUSD traded to 1.08517, two points past
the 1.08519 the replacement named, and the midpoint line 1.087295 never filled because the market went to the target without
coming back up to the limit first. So the placement's arithmetic was confirmed by the market and its order was not - the two
are different facts and this document keeps them apart. Nothing was forced: the cancel came from the rule that already
governs every working limit on every lane (the reason for the order had gone), it is a `cancel` and not a `close`, no
position existed to close, and the pair's slot is empty again at `08:31:33Z` with `entries_today` 1 and `status`
`nothing_to_place`.

**Nothing about that ending is evidence for or against the replacement rule.** A replacement that is taken out by a reached
target is the same outcome the full grid would have had on the same prices; it is the cancel rule working on a replacement's
ticket rather than on a fresh entry's, and lane 2's cancellation list shows the identical shape on US100.cash in December. It
does, however, close the question of what the replaced level did: 1.08098 was below the session's range and below the price
the whole time, so a pair left standing on it would have been waiting for a retrace that the morning's move had already
ruled out.

**The other lanes' own rows, for the sake of the record.** Lane 3 wrote a fresh entry of its own at `08:21:34.168Z` -
BTCUSD buy limit 48196.78, stop 47905.806, target 49651.65, ticket `208618509`, `TRADE_RETCODE_DONE` - which filled by
`08:31:34Z` at 48196.55 (a position, `profit` -0.56 at that read), and it refused an EURUSD buy limit at 1.08519 at
`08:31:36.360Z` because *"a buy limit at 1.08519 is at or above the market (1.08506)"*. Lane 1's `315318278` was still the
only working order on its account at that read. Neither row is the replacement rule's: lane 3 is blind and lane 1 is
`--standing held`, and both are recorded here only so that "no other lane moved at 07:56" is not mistaken for "nothing else
happened on the day".

## 10. Where the illustrated rulebook now carries it

The owner asked for this observation to be illustrated for review, so the draft SOP became **version 1.11 of
10 December 2026** (`docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.11_20261210.pdf`, 37 pages, 34
charts, 4,269,731 bytes, sha256 `95bddeb3…b36695`, build `problems: []`, status `ok`) and **no rule changed with it**:

- **Page 28, new - *The first replacement the market gave, and how it ended*.** One chart of the four recorded instants
  (confirmation on the 07:50 bar, the placement at `07:56:35.043Z` on request `3357631286` / order `208606573`, the
  target `1.08519` reached at an ask of `1.08517` on the 08:15 bar, and the cancel at `08:16:34.978Z`), each numbered
  and coloured to match the timeline row beneath it; the line selected and its target kept in their own rows, apart from
  the permitted entry boundaries `1.08519` to `1.09361`; two notes - the two paths this walks, and what it is not - and a
  caption that calls the candles illustrative while the four recorded instants stay apart.
- **Page 35** gains one FTMO 2 checklist line, **page 37** one bullet under *What this document could not verify*, and
  the references and footers past the new page move on.
- **What the page refuses to claim:** that this was a trade, that it says anything about post-fill stop management (no
  position ever existed), or that it is evidence for or against the replacement rule - the same reached target would
  have taken a full-grid limit out in the same way, which §9 says in this file's own words.
- **FTMO 2 keeps its turn.** The reached target retired that set-up and nothing else: the instrument-wide lock recorded
  for FTMO 1 on 9 December 2026 is FTMO 1's alone, the page says so, and the pair stays free to select another
  qualifying line inside the same frozen range.
- The approved copy of v1.9 and the 9 December draft are untouched; nothing in v1.11 is marked approved.


