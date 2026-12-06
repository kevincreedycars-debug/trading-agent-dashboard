# Deploying the invalid-late-fill closure, the post-fill rungs and lane 2's gate (2026-12-06)

Follows [TRADE_MODEL_SOP.md](TRADE_MODEL_SOP.md) §4.6, §4.7, §4.9 and §4.10, and
[BREAKEVEN_FLOOR_DEPLOY_20261205.md](BREAKEVEN_FLOOR_DEPLOY_20261205.md), whose route and method this deployment
reuses. This page is the record: what each lane ran at 15:42Z, what replaced it, what the first ticks read, what went
wrong on the way, and what is still unproved.

## 1. What was authorised, and what was not

| instruction | state after this deployment |
| --- | --- |
| **D**, a fill that loses the race to a cancellation is closed at the market when the target came first (§4.10) | deployed to all three lanes; **no such fill occurred**, so the closure path is tested but not yet observed on an account |
| **R2**, FTMO 2's floor at 1R and trail from 1.5R with the distance at 1.5R in its own R | deployed: lane 2's row states 1 / 1.5 / 1.5 and its own run reports `rungs=1/1.5/1.5` from that row |
| **R1 / L4**, FTMO 2 enters and re-enters on lane 1's session-wide gate | deployed: lane 2's wrapper was re-registered from `--reentry-crossing` to `--reentry-sequence`, and nothing else in it changed |
| **P1–P7**, tracking starts at the fill, R fixed at the fill, the fill candle excluded, the +0.25 net floor with no fixed allowance | deployed (they were already on this branch) |
| **S1–S6**, a target the session reached retires the set-up, across a restart | deployed |
| **A**, FTMO 2's trailing distance 1.5R in its own R | settled, and deployed as R2's third number |

## 2. The merge, and the commit that was deployed

| step | result |
| --- | --- |
| branch | `live-trading/post-fill-stop-and-session-retirement-20261205` |
| code commit | `97f18d17` - the invalidation closure, its 15 tests, SOP §4.10 and the v1.3 PDF |
| merge | `a0eea055`, merging `origin/main` `006c6241` into the branch; conflicts in `docs/CHANGELOG.md`, `docs/CURRENT_TASK.md` and `docs/SESSION_NOTES.md` resolved by keeping both sides |
| tests on the merged tree | `node --test` on the seven affected suites: **154 passing, 0 failing** (trader 86, post-fill 20, lane rungs 7, invalidation race 15, effective config 6, registration 7, lane isolation 13) |
| push | `git push origin HEAD:main` fast-forwarded `origin/main` `006c6241..a0eea055`; `git ls-remote` read back `a0eea055` |
| canonical checkout | `D:\trading-agent-dashboard-codex` - its `main` ref moved to `a0eea055` by `git update-ref` after `git fetch origin main`; its working tree was not switched and nothing in it was edited |

The blob identities the host was held to, read from the canonical checkout at `a0eea055`:

```text
scripts/run-live-trading-trader.js             84cecbb70b8b50b5b785cb5ea83c2af720376df8
config/live-trading-lanes.json                 5ee28ce1353a6f03324645b5b30fbe3b3cdf6cc1
tools/mt5-bridge/live-trading-order.py         3ca879181c549a6daf5e543e55c4f57291e8b36a
scripts/register-live-trading-trader-task.ps1  5174b86304b2d93d9fb453101b5fdc4dd0d3b075
```

## 3. What each lane was running at 15:42Z, before anything moved

| lane | checkout | HEAD | trader file | account | state |
| --- | --- | --- | --- | --- | --- |
| ftmo-1 | `C:\live-trading\runtime` | `411d141a` | `63aac364…`, 251,259 B, 2026-12-05T15:10Z | `***614`, flat: 0 positions, 0 orders | 200 placements, 200 cancellations, 200 closes, 200 moves |
| ftmo-2 | `C:\ftmo2` | `e3406286` | the same bytes | `***841`, flat: 0 positions, 0 orders | 200 placements, 30 cancellations, 200 closes, 50 moves |
| ftmo-3 | `C:\ftmo3` | `e3406286` | the same bytes | `***584`, **2 positions, 0 orders**: XAUUSD `206998898` short, BTCUSD `207120766` short | 200 placements, 16 cancellations, 1 close, 170 moves |

The audit that decided nothing was invalid: every working-order review on the three lanes returned no cancellation (no
lane had a working order at all), the two open positions were `keep` on both the call reading and the stop review, and
the heartbeat's `close_requests.published` was 0 on every lane. **No broker action was taken by hand**: nothing was
cancelled and nothing was closed outside the code paths below.

## 4. The copy

Each lane, in the order ftmo-1 → ftmo-2 → ftmo-3, with the rollback copies taken first:

| step | result, all three lanes |
| --- | --- |
| rollback copies | `<root>\tmp\rollback\run-live-trading-trader.js.20261206T1552xxZ`, hash `63AAC364…`, 251,259 B, plus the run.cmd and (second pass) every file below |
| `git fetch origin main` | exit 0 on all three; `origin/main` had moved on with data publishes (`f66cbe5d`, later `faeb51f9`) |
| the copy | `git -C <root> checkout origin/main -- <the 11 files>` |
| `git diff --quiet origin/main -- <each of the 11>` | **empty on all 11 paths, on all three lanes** - the working files are the merged commit's content |
| trader hash after | `50B4EE61BB74EA87B58E49D23A657503C803492786EC5F49242449A219E49BD5`, 328,565 B, identical on all three |
| `lib/l2l_strategy.js` after | `3F2887632250940EDF24117BD3D267D6272C54B7BD338A6981DDE73AA9C2E358`, 97,463 B, identical on all three |
| `config/live-trading-lanes.json` after | `F77D803E76B8B92346EED4E8706810E158F5047D25A2E927A6EC2D2D78A252BD`, 5,406 B |
| `tools/mt5-bridge/live-trading-order.py` after | `56C20C8786153C07A9EB06B1F71B7E0578B6DC53715A58B51AAA4DD36FE6B01E`, 63,330 B |
| `node --check` on the trader | exit 0 on all three |
| `ast.parse` on the order tool | exit 0 on all three |
| state file hash | unchanged on all three (`87CF3FFA…`, `C95A1A8E…`, `8D13C1CE…`) immediately after the copy: nothing was migrated, reset or re-placed, and no stop was loosened |

The eleven files are the trader's own runtime closure, not a preference: `scripts/run-live-trading-trader.js`,
`scripts/publish-live-trading-feed.js`, `scripts/ensure-l2l-coverage.js`, `scripts/validate_live_trading_feed.js`,
`lib/l2l_strategy.js`, `lib/l2l_coverage.js`, `lib/l2l_levels_store.js`, `lib/live_trading_close_request.js`,
`config/live-trading-lanes.json`, `tools/mt5-bridge/live-trading-order.py` and
`scripts/register-live-trading-trader-task.ps1`.

Lane 2's task was re-registered in the same pass, from its own checkout and its own row:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\ftmo2\scripts\register-live-trading-trader-task.ps1 `
  -RepoRoot C:\ftmo2 -Lane ftmo-2 -Grid half -RMultiple 3 -Magic 20261005 `
  -ExpectIdentity C:\live-trading\state\lane-ftmo2-identity.json -TaskName LiveTradingTraderTick-ftmo2 `
  -ChainFeed -Published C:\live-trading\publisher -Terminal 'C:\Program Files\FTMO Global Markets MT5 Terminal 2' `
  -HiddenRunner 'C:\Users\Administrator\.trading-agent-dashboard\scripts\run-hidden.vbs' `
  -Node 'C:\Program Files\nodejs\node.exe' -Python 'C:\Program Files\Python313\python.exe' `
  -ReentrySequence -Arm -NoStart
```

exit 0, `task_state Ready`, principal `Administrator / Interactive / Limited`. The wrapper before and after differs in one
token and nothing else: `--reentry-crossing` became `--reentry-sequence`. The feed half of lane 2's chained wrapper, its
paths, its magic, its grid, its R multiple, its identity file, its terminal and its `--max-per-day unlimited` are
byte-identical to before.

## 5. The fault in the first copy, and how it was closed

The first pass copied four files - the trader, the lanes config, the registration script and the order tool - and **left
the modules the trader requires at the branch's new interface**. The ticks that followed (15:54-16:29Z) failed with
`status: error`, `error: strategy.sessionStartMs is not a function`: the host's `lib/l2l_strategy.js` was the checkout's
older copy, which does not export the session helpers the new code reads.

What that cost and what it did not: the run failed **before** any send - the error is raised while the run is reading the
session, before a cancellation, a close, a placement or a stop move is built - so no ticket was placed, cancelled or
closed in that window, and `close_requests.published` stayed 0, so no dashboard ask was missed. The two open positions on
lane 3 kept the stops placed with them at entry; what stopped was the management around them (§6).

Closed at 16:29Z by copying the full runtime closure on all three lanes, in the same way, with rollback copies: the
`MATCHMERGED` check is empty on all eleven paths on all three lanes, and an **unarmed** run of each lane then read:

| lane | probe exit | status | error | reentry | rungs | rungs source | positions / orders |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ftmo-1 | 0 | `planned` | none | `level` (the hand run passed no gate; the task's own wrapper carries `--reentry-sequence`) | 2 / 3 / 3 | ftmo-1's own row | 0 / 0 |
| ftmo-2 | 0 | `planned` | none | `sequence` | **1 / 1.5 / 1.5** | ftmo-2's own row | 0 / 0 |
| ftmo-3 | 0 | `planned` | none | `level` | 2 / 3 / 3 | the defaults, because ftmo-3 states no rungs | 2 / 0 |

An unarmed run reads everything and sends nothing: `--confirm-live` is not passed, so no ticket, cancellation, close or
stop move can come out of it. The probe wrote its own `tmp\probe-*` files and touched no lane state.

## 6. What the lanes ran while the fault was open

| lane | ticks | what the records show |
| --- | --- | --- |
| ftmo-1 | 15:56:30Z and every five minutes to 16:26Z | `status: error`, `strategy.sessionStartMs is not a function`, `terminal` 0 positions / 0 orders |
| ftmo-2 | 15:56:32Z and the same cadence | the same, and the wrapper already carried `--reentry-sequence` |
| ftmo-3 | 15:56:30Z and the same cadence | the same, with `terminal` still reading its **2 positions** and 0 orders - the account was intact, the management was not running |

Rollback for any lane, if it were needed: copy `tmp\rollback\run-live-trading-trader.js.20261206T155254Z` (`63AAC364…`,
251,259 B) over `scripts\run-live-trading-trader.js`, and for lane 2 restore `tmp\rollback\live-trading-trader-run.cmd.*`
and re-register from it. Nothing in this deployment needs a state change to be undone: no failed tick wrote the state
file (a run that dies before its sends writes nothing), and the state hashes are the ones the lanes held at 15:42Z.

## 7. The ticks after the copy, as each lane's own log has them

Read at 16:49:55Z, two ticks per lane:

| lane | last two ticks | status | error | rungs read | reentry | account | invalidations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ftmo-1 | 16:41:30Z, 16:46:30Z | `nothing_to_place` | none | 2 / 3 / 3 from its own row | `sequence` | 0 positions, 0 orders | 0 reviewed, 0 closed |
| ftmo-2 | 16:41:31Z, 16:46:31Z | `nothing_to_place` | none | 1 / 1.5 / 1.5 from its own row | `sequence` | 0 positions, 0 orders | 0 reviewed, 0 closed |
| ftmo-3 | 16:41:30Z, 16:46:30Z | `nothing_to_place` | none | 2 / 3 / 3 (the defaults) | `level` (blind: no call) | **2 positions**, 0 orders | 0 reviewed, 0 closed |

The heartbeat of each lane carries `code.sha256 = 50b4ee61…`, `armed: true`, and `close_requests.enabled: true` with
`published: 0`. Lane 1's and lane 2's state files are byte-identical to their pre-deployment hashes (`87CF3FFA…`,
`C95A1A8E…`) with `placements` still 200. Lane 3's state file hash moved from `8D13C1CE…` to `3526D378…` on its first
fully-new tick, and that move is the documented behaviour rather than an action: the new build writes the `fills` and
sighting rows it keeps for the two open positions so their rungs are measured from their own fills, and no placement,
cancellation, close or move was recorded by those ticks (`placements` still 200, `status: nothing_to_place`).

## 8. Still unproved
- **No invalid late fill has been closed on an account.** The closure is tested (`tests/live_trading_invalidation_race.test.js`,
  15 tests) and deployed; whether the terminal accepts the close, and what the account books it as, is an observation
  that has not yet been made.
- **No stop has been amended by this build on a live position**: lane 3's XAUUSD `206998898` and BTCUSD `207120766` are
  both short and neither has reached its 2R rung since the build landed.
- **FTMO 2's 1R / 1.5R rungs have not moved a stop**: its account was flat at the deployment, so the first exercise of
  those numbers is still ahead.
- **The parity is proved at registration and in a hand run**, not by a live lane 2 fill: its next entry is the evidence.

## 9. Where the written rules now point

The illustrated SOP was written while this deployment was still prepared on a branch, so its page 23 said the closure was
"not deployed", page 33 said what each lane "will run once deployed", and page 29 still asked the owner to rule on FTMO 2's
trailing distance. Version 1.4 - re-issued on the evening of 2026-12-06, so the copy served is
`docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.4_20261206.pdf`, 34 pages, 4,051,155 bytes, built by
`npm run sop:pdf` with `problems: []` and status `ok` - says what this record proves instead: the closure is deployed on
all three lanes (page 23, with the 15:54-16:29Z `strategy.sessionStartMs is not a function` fault and its consequence kept
on the page), each lane's own read-back is stated on page 33 (FTMO 1 `2 / 3 / 3`; FTMO 2 `1 / 1.5 / 1.5` with
`reentry: sequence`; FTMO 3 the trader's defaults), and page 29 records decision A as **in force at 1.5R in
FTMO 2's own R (`0.00063`) but not separately instructed** (see `SESSION_BOUNDARY_TRACE_20261206.md` §3), keeping the
1.8R reading as its reason and asking for the one line that would settle it. The same day's earlier build
(4,050,815 bytes) said *settled 5 December 2026*; that sentence is what the correction removed. Nothing in this section
changes anything above it: no file on a lane was touched by the reconciliation, and v1.0 to v1.3 stay committed beside
v1.4 as records of what was approved at the time.

## 10. Read back from the running lanes, 2026-12-06 17:41-17:51Z

Read over the host's own session (ssh to `158.220.87.240`), not from a branch: each lane's files hashed on disk, its
task listed with its trigger and last run, and the last tick of its trader log parsed.

| lane | running version | effective thresholds | entry / re-entry gate | invalid-fill close | scheduled runtime |
| --- | --- | --- | --- | --- | --- |
| FTMO 1 | `C:\live-trading\runtime`, head `411d141a`; trader `50b4ee61…e49bd5`, 328,565 bytes, written 15:53:05Z; `lib/l2l_strategy.js` `3f288763…c2e358`; `tools/mt5-bridge/live-trading-order.py` `56c20c87…e6b01e` | floor 2R, trail from 3R, 3R behind | `reentry: sequence` | enabled | `LiveTradingTraderTick019`, every 5 min, last 17:47:18Z |
| FTMO 2 | `C:\ftmo2`, head `e3406286`; same three files, same hashes, written 15:53:06Z / 16:29:30Z | floor 1R, trail from 1.5R, 1.5R behind | `reentry: sequence` | enabled | `LiveTradingTraderTick-ftmo2`, every 5 min, last 17:48:30Z |
| FTMO 3 | `C:\ftmo3`, head `e3406286`; same three files, same hashes, written 15:53:07Z / 16:29:35Z | the trader's defaults 2 / 3 / 3 (its row states none) | `--blind`, `reentry: level`, no deviation gate | enabled | `LiveTradingTraderTick-ftmo3`, every 5 min, last 17:49:16Z |

Each lane's tick at 17:51:30Z/17:51:31.400Z reports `armed: true`, `entries_paused: false`,
`caps.trade_day: "2026-12-06"`, `caps.trade_day_timezone: "Europe/Prague"`, `session: "2026-12-06"`, `retired: 0`,
`close_requests.enabled: true`, and its rungs with the source line that names its own row (lane 3: "the defaults in this
file, because ftmo-3 states no strategy.rungs").

**Post-fill tracking is running, and the evidence is lane 3's two open positions.** Both stop rows carry a fill instant
read from the terminal's own snapshot, a window that opens at that instant and excludes the candle the fill landed in,
`risk` fixed from the fill against the stop the trade was placed with, and `decision: keep` with the level it is waiting
for: XAUUSD `206998898`, entry 3783.11 filled 3783.22 at 2026-12-04T19:44:37Z, stop 3797.406, risk 14.186, needs
3754.848, holding 25 bars since the fill; BTCUSD `207120766`, entry 46741.91 filled 46743.89 at 2026-12-06T13:05:34Z,
stop 47323.858, risk 579.968, needs 45583.954, holding 57 bars. Neither has reached its 2R rung, so nothing was amended
and nothing needed to be. The state file confirms `fills tracked=2`, last written 17:46:32Z.

**Broker-confirmed facts, separated from runtime claims.** The snapshot each tick reads shows lane 3 holding those two
tickets (XAUUSD short 0.01, BTCUSD short 0.01), lane 1's account flat with 0 positions and 0 orders, and lane 2's flat
with 0 positions and 0 orders. `close_requests.published: 0` on all three, `invalidations.reviewed: 0`, `closed: 0`,
`outcomes: {}` — the closure path is deployed and unexercised, exactly as §8 says. Nothing here is a fill the trader
booked; every fill instant above comes from the terminal's snapshot, not from the trader's own journal.

**One config file, three rows.** `config/live-trading-lanes.json` is byte-identical on all three lanes
(`f77d803e…a252bd`, 5,406 bytes), so the rungs are not a per-host file: each lane reads its own row. That is also why
lane 2's `1 / 1.5 / 1.5` is a one-line change to a shared file, and why a change to it would reach every lane's next
tick.

**The published copy, compared after the push.** Before this evening's correction the Pages URL served 4,050,815 bytes,
sha256 `919e1705…56c6e247`, byte-identical to the committed v1.4 of 6 December. After the re-issued file was committed
(`75276790`) and fast-forwarded onto `origin/main` (`543745ef`), the same URL was downloaded again and hashed:
**4,051,155 bytes, sha256 `0ac9a04500a316891d2e274906380fce6260cbbbddcd5a9467134029f98fa100` — identical to the
committed file**, so the link in §9 now opens the corrected copy and not the one that said "settled".



## 11. Still unproved after this read-back

- **No retirement row exists on any lane** (`state.retired` holds 0 everywhere): the retirement path is deployed, read
  back in the tick (`retired: 0`) and unexercised in production.
- **FTMO 2's 1 / 1.5 / 1.5 rungs have still not moved a stop**: its account was flat at every read-back today.
- **The closure is deployed and unexercised**: `invalidations.reviewed: 0`, `closed: 0`, `outcomes: {}` on all lanes.
- **The first five minutes of the trading day are not read** by the retirement check (phase-shifted session window).
  **Fixed the same evening:** the window is now resolved from the calendar at 05:00 London, so the opening bar is inside
  it - see §12.
- **Decision A is in force without an approving instruction** (`TRADE_MODEL_SOP.md` 4.5 R2c).
- **The schedule is the task's own read-back** (trigger `PT5M`, last run, exit code `267009` = still running), not an
  independent uptime measurement.


## 12. The 05:00-to-05:00 London session, deployed 2026-12-06 18:55-19:17Z

The owner answered the session question on 2026-12-06 - **05:00 to 05:00 London**, for both the target-already-hit check
and the session the levels are judged in - so the `Europe/Prague` day Â§10 read back was replaced the same evening. The
trace, including why Prague appeared in the first place, is `SESSION_BOUNDARY_TRACE_20261206.md`; the rule as it now
stands is `TRADE_MODEL_SOP.md` Â§4.8, and the illustrated copy is version 1.5.

| what | value |
| --- | --- |
| commit carrying the change | `0f56fce7`, on `live-trading/sop-v1.4-deployed-reconciliation-20261206`, published to `main` as merge `87971686` |
| `lib/l2l_strategy.js` | `b4d50272be66201cde3426fc898b53bd297c121f336518325ac5cc3dbde48677`, 103,065 bytes (was `3f288763â€¦c2e358`, 97,463) |
| `scripts/run-live-trading-trader.js` | `c7c62987895bab7e6760273579a181d2eb0e69a330212cf8e6fbd5b723f5a39a`, 337,315 bytes (was `50b4ee61â€¦e49bd5`, 328,565) |
| the copy | both files scp'd to `C:\live-trading\deploy-20261206-london\`, then `Copy-Item -Force` into the lane, one lane at a time: FTMO 1 at 18:55Z, FTMO 2 and FTMO 3 at 19:05Z |
| the file each lane replaced | kept in that lane's `tmp\pre-london-session-20261206\{lib,scripts}\`, hashed before and after the copy |
| `node --check` after the copy | exit 0 on both files, on all three lanes |
| rollback | copy the two files back from `tmp\pre-london-session-20261206\`; nothing else on a lane changed |

**Read back from each lane's own tick after the copy.** The heartbeat's `code.sha256` is the hash of the running trader,
so this is the deployment's own statement that the new bytes are what executed:

| lane | task and tick | `code.sha256` | what the tick says |
| --- | --- | --- | --- |
| FTMO 1 | `LiveTradingTraderTick019`, every 5 min, tick at 19:11:30Z | `c7c62987â€¦f5a39a` | `trade_day 2026-12-06`, `trade_day_timezone Europe/London`, `trade_day_start_hour 5`, `trade_day_basis london-05:00`, `trade_day_window 2026-12-06T05:00:00.000Z .. 2026-12-07T05:00:00.000Z`, `status nothing_to_place` |
| FTMO 2 | `LiveTradingTraderTick-ftmo2`, tick at 19:11:31Z | `c7c62987â€¦f5a39a` | the same window and basis, `status nothing_to_place` |
| FTMO 3 | `LiveTradingTraderTick-ftmo3`, tick at 19:16:30Z | `c7c62987â€¦f5a39a` | the same window and basis, plus `session 2026-12-06`, `rule.retired 0`, `rule.target_coverage 0`, `status nothing_to_place` |

**Nothing else moved.** The rungs, the gates and the instruments are as Â§10 read them. Lane 3's two positions are still
`keep` with their fill instants unchanged - XAUUSD `206998898` `2026-12-04T19:44:37Z`, BTCUSD `207120766`
`2026-12-06T13:05:34Z` - so the post-fill stop window is still the fill's and not the session's.
`invalidations.reviewed: 0`, `closes: []`, `closed: 0`, `outcomes: {}` on every lane.

**What this deployment did not do.** No order was placed, cancelled or amended, no position was closed and no test trade
was opened: every tick above decided `nothing_to_place` or `keep`. No retirement existed before the change
(`state.retired` and `state.invalidation` read back empty on all three lanes at 18:52Z), so no row had to be migrated in
production - the migration path is tested (`tests/live_trading_session_boundary.test.js`) but has not run on an account.

**Still unproved after this deployment.** No target has been touched inside a live 05:00 session yet, so the opening-bar
reading is proven by tests rather than by a fill; the retirement path remains unexercised in production; and the two
questions in Â§11 that are not the session's - FTMO 2's trailing distance (decision A) and the unexercised closure - stand
unchanged.
