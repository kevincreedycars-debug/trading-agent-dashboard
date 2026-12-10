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

- `tests/live_trading_trader.test.js` (103 tests, 103 passing) - the tests that described the gap are now built by the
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
- **The lanes are not running this file yet, and this checkout cannot reach them.** The change is committed and tested;
  the copy into `C:\ftmo2` (and, for the shared closure, `C:\live-trading\runtime` and `C:\ftmo3`) is the deployment
  step. `Test-Path` on all three returns `False` from this machine, so the copy has to be made from a host that holds
  them, the established way: read each lane's current `scripts/run-live-trading-trader.js`, keep a rollback copy beside
  it, copy the committed file from the checkout's own object store (`git show <commit>:scripts/run-live-trading-trader.js`
  written to the lane's path, never a hand-edited paste), check `Get-FileHash -Algorithm SHA256` against the committed
  blob and `node --check`, then read `code.sha256` back out of the next tick's `tmp/live-trading-trader-status.json`. The
  committed hash and size are the gate; this document does not state them in advance, because a number written before the
  copy is a claim and the read-back is the evidence. Nothing else in the lane changes: no task re-registered, no config
  row edited, `--standing bounded` stays lane 2's own row and `--standing held` stays lane 1's.
- **What a replacement must not disturb** is asserted, not assumed: lane 1's retention, the blind lane's own readings,
  every stop-management rule and the one-trade-per-pair guard are untouched, and `--standing bounded` remains lane 2's
  own row in `config/live-trading-lanes.json`.

## 6. The commit that carries it

`2a5412331`, on `codex/challenger-input-consumer` - `live-trading: read FTMO 2's confirmed set-up from the reading, not
the ticket`. Eleven files: `scripts/run-live-trading-trader.js` (the guard, the caller and the export), the two test
files, `TRADE_MODEL_SOP.md` (§4.14's "still owed" paragraph dated, §4.15 added, the trader-suite and whole-suite counts
brought to this run), `STRATEGY_LIVE.md` §61, `SESSION_SELECTION_DEPLOY_20261209.md` §6's correction, this document, and
the four state notes (`CURRENT_TASK`, `CURRENT_STATE`, `SESSION_NOTES`, `CHANGELOG`). Nothing else in the checkout was
touched, and the untracked layer 1 engine work in progress was left exactly as it was found.
