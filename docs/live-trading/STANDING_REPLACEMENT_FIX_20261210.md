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
  rule is reachable, tested end to end on the planner's own objects, and unchanged in every other respect.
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

**Still not proven, and unchanged by the copy:** no live FTMO 2 replacement has been made. Neither post-deploy tick found
a confirmed set-up, so the claim this document can carry is still - now with the deployed digests beside it - that the
running file contains the rule, that the rule is the version the tests cover, and that nothing else moved underneath it.
The first live replacement remains the market's to give, and it will be visible as a `place` row whose
`event` is `replacement-of-standing-level` and whose `replaced_standing.level` names the line the pair gave up.
