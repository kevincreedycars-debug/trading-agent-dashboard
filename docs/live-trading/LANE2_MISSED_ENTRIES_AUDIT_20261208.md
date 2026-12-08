# FTMO 2 on 6 December: the level it was waiting for, not the gate it ran

**2026-12-08, read-only, taken over the host's own ssh session.** Nothing was written on any lane, no task was started,
no registration was run, no order was sent, and no strategy rule was edited. Every value below is a file or a task
definition read back from `vmi3697641`, or a line of this repository.

The question: FTMO 2 placed nothing from 2026-12-05T22:06Z to 2026-12-07T00:16Z while FTMO 1 placed a BTCUSD short at
02:56Z on 6 December, and lane 2's checkout still ran the withdrawn `crossed` put-back gate until 15:53Z that day. Was
the old gate the reason the entries were missed?

**No.** Lane 2's BTCUSD level was `42377.3` - the half grid's midpoint between the marked lines `43832.17` and
`40922.43` - and the market never closed back below it on 6 December (the day's lowest completed M5 close was
`42967.28`), so neither the gate lane 2 ran nor the gate the model approves could put that level back. The gate mismatch
was real and was closed at 15:53-15:56Z the same day; the seven confirmed ticks after the switch refused the same level,
with the same test, in the same words (§5).

**Part two (§10-§16) takes the main-line half of the same request.** `43832.17` - the marked line above the midpoint, and
the level lane 1 sent at 02:56:32.346Z - was eligible on lane 2 under its own grid and multiple (it priced, and lane 2 had
actually sent it on 5 December at 11:06:33Z), and lane 2's own reading confirmed it on the same 02:50 candle
(`beyond_points 8685`). The row still could not carry it, because the pair's one trade slot was already held by the
midpoint: one trade per pair, and a called lane's level stands until its target is taken or the call turns. That is
consistent with the rules as approved, so no correction is proposed and no rung was changed; §16 records the missing
terminal-startup task as an operational observation and leaves it alone.

## 1. What was read

| read | from |
| --- | --- |
| lane 2's own journal, every tick of 6 December | `C:\ftmo2\tmp\live-trading-trader.log` (119,038,777 B, last written 2026-12-08T12:31:34Z) |
| lane 2's state | `C:\ftmo2\tmp\live-trading-trader-state.json` (438,981 B, written 2026-12-07T19:56:33Z) |
| the command line the scheduler actually runs | `C:\ftmo2\tmp\live-trading-trader-run.cmd`, and its pre-deploy copy `.bak-20261206155309` |
| what the loop last said about itself | `C:\ftmo2\tmp\live-trading-trader-status.json` |
| the tasks | `Get-ScheduledTask` / `Get-ScheduledTask -TaskName ... .Actions` |
| lane 2's row | `C:\ftmo2\config\live-trading-lanes.json` |
| the same tick on the reference lane | `C:\live-trading\runtime\tmp\live-trading-trader.log` |
| the ladder both lanes price from | `data/l2l-levels.json` (generated 2026-12-05T01:50:55.493Z) |

Nothing was inferred from a checkout head: the journal rows are the trader's own decisions, and the wrapper is the text
Task Scheduler passes to `cmd.exe`.

## 2. The tick at 2026-12-06T02:56:31.503Z, in lane 2's own words

The tick reports `status: nothing_to_place`, `armed: true`, `placements: []`, and an account that was flat and
unblocked: `terminal` `***841`, `positions_open 0`, `orders_open 0`, `ours 0`. Four rows were reviewed and one
of them was **confirmed** - the half grid had a live call and a level:

| the row's own value | at 02:56:31.503Z |
| --- | --- |
| symbol / side | `BTCUSD`, `short` |
| stage | `confirmed` |
| level | `42377.3` |
| confirmation | `2026-12-05T15:50:00+00:00` |
| newest completed M5 candle | `2026-12-06T02:50:00+00:00`, close `43745.32` |
| previous candle | `2026-12-06T02:45:00+00:00`, close `43841.34` |
| `reentry` | `true` |
| decision | `skip` |
| reason | *"The newest completed M5 candle at 2026-12-06T02:50:00+00:00 finished at 43745.32, not below 42377.3: the level has not been crossed afresh since 2026-12-05T16:40:38.000Z and is not put back."* |

The trade it was putting back is the row's own `trade` block, unchanged all day: short `42377.3`, target `40922.43`,
placed `2026-12-05T15:56:32.904Z` as ticket `207069217`, the last exit written against it is `2026-12-05T16:40:38.000Z`
(the `43692.45` printed beside it is that tick's live bid, not the price the attempt closed at - corrected in §12), and
the call it stands for was sealed `2026-12-05T06:05:48.115Z`. So the refusal is not a missing level, a missing call, a
flat-broker rejection or a cap: it is one candle test, stated by the lane and reproducible -

```text
close 43745.32  is not below  level 42377.3  ->  the level is not put back
```

## 3. The same candle, through lane 1's gate

Lane 1's tick 500 ms earlier, on the same `2026-12-06T02:50:00+00:00` candle, placed:

| | FTMO 1 (full grid, `sequence`) | FTMO 2 (half grid, `crossed`) |
| --- | --- | --- |
| level | `43832.17` (a marked line) | `42377.3` (the midpoint below it) |
| distance from the 02:50 close `43745.32` | 86.85 **above** the close | 1,368.02 **below** the close |
| the gate's own verdict | *"BTCUSD held 43832.17 at 2026-12-06T02:40:00+00:00, left it at 2026-12-06T02:45:00+00:00 and closed back below it at 2026-12-06T02:50:00+00:00 (43745.32): the three legs are complete inside the 2026-12-06 session, so the level is put back and the ticket waits with a limit for the retrace."* | *"... not below 42377.3: the level has not been crossed afresh ... and is not put back."* |
| the send | sell limit, entry `43832.17`, stop `44414.118`, target `40922.43`, risk `581.948`, 5R, ticket `313946807`, `TRADE_RETCODE_DONE`, placed 02:56:32.346Z | none |

One candle, two levels, opposite answers - and the difference is the level, not the gate's name: `43745.32` **is** below
`43832.17` and **is not** below `42377.3`.

The levels differ because the rungs differ, by design: `lib/l2l_strategy.js` describes the second account's lane as
"the same rule on a half grid - one midpoint inserted between every pair" of marked lines (`halfGrid`), the committed
ladder carries `spacing_price 1454.87` with BTCUSD marked lines at `46741.91 / 43832.17 / 40922.43 / 38012.69`, and
`42377.3` is exactly `(43832.17 + 40922.43) / 2`. Both lanes stood for the same sealed call (`2026-12-05T06:05:48.115Z`)
and the same target (`40922.43`); lane 2's entry was one half step nearer the target and therefore 1,454.87 below
lane 1's.

## 4. The whole of 6 December, counted

Every tick of the lane's journal for that date, parsed rather than sampled:

| counted | value |
| --- | --- |
| ticks | **287** |
| ticks with `status: placed` | **0** |
| BTCUSD rows | **280**: 264 `waiting/skip`, 13 `confirmed/skip`, 3 `no-call/none` |
| levels those rows name | `42377.3` on 277 rows; no level on the 3 `no-call` rows |
| highest / lowest completed M5 close quoted that day | `47138.85` / **`42967.28`** |
| rows whose `trade.crossing.crossed` is `true` | **0** |

So there was no tick on 6 December on which a close came back below `42377.3`, which is the leg both gates require; the
closest the market came was `42967.28`, still `590` above the level. The lane was not sitting on a level it could have
taken and refusing it.

## 5. The change at 15:53Z, and what it did not change

| what | value |
| --- | --- |
| last tick read with `strategy.reentry: crossed` | **2026-12-06T15:51:31.642Z** (191 ticks that day) |
| first tick read with `strategy.reentry: sequence` | **2026-12-06T15:56:32.081Z** (96 ticks that day) |
| when the wrapper was rewritten | `C:\ftmo2\tmp\live-trading-trader-run.cmd`, written **2026-12-06 15:53:09**; its pre-deploy copy `.bak-20261206155309` differs in one token, `--reentry-crossing` for `--reentry-sequence` |
| the record of that registration | [INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md](INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md) §4 |

The switch is therefore a genuine **historical mismatch**, and it covered the whole of the Sunday window that came
before it. What it did not do is change the answer at `42377.3`. Every `confirmed` BTCUSD row of the day, in order, with
the gate that produced it:

| tick (UTC) | gate | candle quoted | close | verdict, in the row's own terms |
| --- | --- | --- | --- | --- |
| 02:56:31.503Z | `crossed` | 02:50 | 43745.32 | not below 42377.3, not put back |
| 06:21:31.472Z | `crossed` | 06:15 | 43830.06 | not below 42377.3, not put back |
| 06:46:31.697Z | `crossed` | 06:40 | 43736.31 | not below 42377.3, not put back |
| 09:06:31.975Z | `crossed` | 09:00 | 43726.61 | not below 42377.3, not put back |
| 12:56:31.392Z | `crossed` | 12:50 | 46664.47 | not below 42377.3, not put back |
| 15:51:31.642Z | `crossed` | 15:45 | 46517.34 | not below 42377.3, not put back |
| 16:31:31.614Z | `sequence` | 16:25 | 46730.83 | *"the three legs end with a close back below the level, and that close has not happened yet, so the sequence at 42377.3 is not complete"* |
| 16:46:31.480Z | `sequence` | 16:40 | 46689.47 | the same |
| 17:16:31.697Z | `sequence` | 17:10 | 46705.11 | the same |
| 20:21:31.645Z | `sequence` | 20:15 | 46593.48 | the same |
| 20:41:31.533Z | `sequence` | 20:35 | 46732.67 | the same |
| 20:51:31.620Z | `sequence` | 20:45 | 46702.07 | the same |
| 21:06:31.524Z | `sequence` | 21:00 | 46609.36 | the same |

Six refusals under the withdrawn gate and seven under the approved one, the same missing leg in all thirteen: a close
back below `42377.3`. That is this audit's answer to the question it was asked. The outdated gate is not the proven
cause of the missed entries; the level was out of reach under either gate for the whole of that day.

## 6. What lane 2 is running now, read on 2026-12-08 between 12:31Z and 12:41Z

| place | value |
| --- | --- |
| task | `LiveTradingTraderTick-ftmo2`, state `Ready` (it reads `Running` while a tick executes), every 5 minutes, action `wscript.exe "<home>\.trading-agent-dashboard\scripts\run-hidden.vbs" "cmd.exe /c \"C:\ftmo2\tmp\live-trading-trader-run.cmd\""` |
| wrapper | `C:\ftmo2\tmp\live-trading-trader-run.cmd`, written 2026-12-06 15:53:09; its own header says it is generated by `scripts/register-live-trading-trader-task.ps1` |
| trader half of the wrapper, verbatim | `--once --confirm-live --quiet ... --lane "ftmo-2" --grid half --r-multiple 3 --magic 20261005 --expect-identity "C:\live-trading\state\lane-ftmo2-identity.json" --reentry-sequence --max-per-day unlimited --terminal "C:\Program Files\FTMO Global Markets MT5 Terminal 2" --published "C:\live-trading\publisher"` |
| the gate in that wrapper | **`--reentry-sequence`; `--reentry-crossing` appears nowhere in it** (the string survives only in `.bak-20261206155309`) |
| lanes row `ftmo-2` | `enabled: true`, `root: ../ftmo2`, `strategy: { grid: "half", r_multiple: 3, reentry: "sequence", rungs: { 1, 1.5, 1.5 } }`, magic `20261005`, account `***841` on `FTMO-Server3` |
| heartbeat, 2026-12-08T12:41:32.513Z (12 s before the clock read of 12:41:44.992Z) | `status nothing_to_place`, `armed true`, `entries_paused false`, `strategy.reentry sequence`, `grid half`, `r_multiple 3`, `magic 20261005`, `caps.trade_day 2026-12-08`, `positions_open 0`, `orders_open 0` |
| the code that produced it | `code.sha256 c7c62987…f5a39a` - the hash the 19:05Z London-session deploy recorded for this file - over a checkout head `e3406286`, which is what a file-copy deploy reads: the head stays where it was |
| the bytes on disk against this repository | `git hash-object scripts/run-live-trading-trader.js` on the host = `0515ad9f…` = `HEAD:scripts/run-live-trading-trader.js`; `lib/l2l_strategy.js` = `a4033e47…` = `HEAD:lib/l2l_strategy.js` |

So the sequence gate is what the scheduler runs, what the row declares, what the running loop reports about itself, and
what the current code does. None of those four is a checkout commit read on its own.

## 7. The paths that could put the old gate back, examined

| path | what it does to lane 2 | can it restore `--reentry-crossing`? |
| --- | --- | --- |
| `register-live-trading-trader-task.ps1`, the only writer of the wrapper | reads the lane's own row and refuses a command line that disagrees with it: *"Lane $laneId's put-back gate is '$declaredReentry' in $lanesConfigPath, but this registration would write '$effectiveReentry'. Pass -ReentrySequence. Nothing is registered."* (lines 306-321); it also refuses both gates at once (326-328) and `-ReentrySequence` with `-Blind` (329-331) | not while the row says `sequence`: a registration with `-ReentryCrossing` throws before the task is written |
| `LiveTradingWatchdog` → `C:\live-trading\runtime\scripts\run-live-trading-watchdog.ps1` | restarts tasks; the file contains no reference to `trader-run.cmd`, `-Register`, `-ReentryCrossing` or `-ReentrySequence` | no |
| `LiveTradingHostBuild` → `C:\live-trading\logs\build-host.ps1 -Stage clone`, 4,759 B | builds `C:\live-trading\{installers,logs,runtime,publisher}` from runtime repository pin `9bbae55a`; no occurrence of `ftmo2`, `register`, `reentry` or `trader-run` | no |
| `LiveTradingRefresh0600` → `trigger-orchestrator-refresh.ps1` | refreshes the publisher's orchestrator | no |
| the other tasks on the host: `LiveTradingLane-ftmo1`, `LiveTradingLane-ftmo3`, `LiveTradingTraderTick019`, `LiveTradingTraderTick-ftmo3`, `LiveTradingPublishLanes019`, `LiveTradingTerminalStartup` | none invokes the registration script | no |
| the pre-deploy copy `C:\ftmo2\tmp\live-trading-trader-run.cmd.bak-20261206155309` | still carries `--reentry-crossing` | only by a hand copy over the wrapper - and it would show: `scripts/export-live-trading-effective-config.ps1` prints `put_back_gate` (read from the wrapper) beside `lanes_reentry` (read from the row), so a `crossing` wrapper against a `sequence` row reads as a stated difference rather than a tidy read-back |

Nothing found here rewrites the gate on its own. The way back is a person restoring that backup, or editing the row to
`crossing` and registering with `-ReentryCrossing`; both are acts a read-back names.

## 8. Verdict, in the four parts the audit was asked for

| part | finding |
| --- | --- |
| **historical mismatch** | real: lane 2 ran `--reentry-crossing` until **2026-12-06T15:53:09Z** (the wrapper's own write time; first tick reading `sequence` at 15:56:32.081Z), against the owner's 2026-12-05 ruling that lane 1's session-wide gate is the model for both lanes. Closed by the registration recorded in [INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md](INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md) §4 |
| **proven reason for the missed entries** | the level, not the gate. Lane 2's BTCUSD level was `42377.3`, the half grid's midpoint, and 6 December's lowest completed M5 close was `42967.28`, so the closing leg both gates require never happened: 13 confirmed rows refused it, 6 under `crossed` and 7 under `sequence`, and **0 of 287 ticks placed**. The account was flat, armed and uncapped at 02:56Z, and lane 1's placement 500 ms earlier shows the feed, the call and the terminal were healthy |
| **current runtime status** | correct: one gate (`sequence`) in the scheduler's command line, in the lanes row, in the heartbeat of 2026-12-08T12:41:32.513Z, and in code bytes that match this repository's `HEAD`; the only writer of that command line refuses to disagree with the row |
| **unresolved evidence** | (a) the rung the half grid arms on is left exactly as it is: §10-§15 answer the main-line question the same candle raised (the marked line was eligible, priced and confirmed, and the pair's trade slot was already held by the midpoint), and no rung was decided or changed; the record of the 5 Dec choice is the 15:56:32.904Z placement at `42377.3`; (b) the schedule is the task's own read-back (trigger, last run, exit code), not an independent uptime measurement; (c) the lanes row names `LiveTradingLane-ftmo2` and `LiveTradingTerminalStartup-ftmo2`, and the host has neither - the feed half is explained, because lane 2's feed runs as the first command inside the same wrapper (`-ChainFeed`) and needs no separate lane task, while nothing here establishes why no terminal-startup task was registered for the second terminal; the trader path, which is the one that carries the gate, is `LiveTradingTraderTick-ftmo2` and exists; (d) the 6 December report showed no FTMO 2 trades, which is now explained rather than doubtful: there were none to show |

Nothing here needs correcting: the deployment mismatch was closed on 6 December at 15:53Z, and the missed entries were
not the gate's doing. This audit changed no rule, deployed nothing and opened no test trade.

## 9. Reading it again

```powershell
# every tick of one date, parsed, on the host (read-only)
$m = Select-String -Path "C:\ftmo2\tmp\live-trading-trader.log" -Pattern "2026-12-06T" -SimpleMatch
$t = foreach ($x in $m) { $j = $x.Line | ConvertFrom-Json; if ($j.at_utc -like "2026-12-06T*") { $j } }
$t.Count; @($t | Where-Object { $_.status -eq "placed" }).Count
foreach ($j in $t) {
  $r = $j.rule.rows | Where-Object symbol -eq "BTCUSD"
  if ($r -and $r.stage -eq "confirmed") { "$($j.at_utc) $($r.level) $($r.close) $($r.decision)" }
}

# the gate where it is decided
Get-Content C:\ftmo2\tmp\live-trading-trader-run.cmd
(Get-Content C:\ftmo2\tmp\live-trading-trader-status.json -Raw | ConvertFrom-Json).strategy.reentry
(Get-Content C:\ftmo2\config\live-trading-lanes.json -Raw | ConvertFrom-Json).lanes |
  Where-Object id -eq "ftmo-2" | ForEach-Object { $_.strategy.reentry }
(Get-ScheduledTask -TaskName LiveTradingTraderTick-ftmo2).Actions.Arguments
```


## 10. Part two: the main line the same candle crossed

Part one asked whether the withdrawn gate caused the missed entries and answered **no**. This part takes the other half of
the same request, which is not a new item: lane 2's half grid carries the marked line `43832.17` as well as the midpoint
`42377.3`, so why was the `43832.17` short - the one lane 1 sent at 02:56:32.346Z - not taken on lane 2 as well?

The four answers, each with its evidence below:

1. **Yes, `43832.17` was eligible under lane 2's own rules.** On the half grid at three to one it prices to a sell limit
   `43832.17`, target `42377.3`, stop `44317.126667`, risk `484.956667` - and lane 2 sent exactly that ticket, with those
   exact three prices, on 5 December at 11:06:33Z (§11).
2. **The row named `42377.3` because the pair already owned a trade there.** The tick's own reading was `confirmed` at
   `43832.17` (`beyond_points 8685`, i.e. 86.85 past the line); the decision layer then replaced the reading's level with
   the level of the pair's standing trade before anything was priced (§12).
3. **Yes, a main-level set-up is evaluated while the nearer midpoint has no set-up** - that is precisely what the 02:56 row
   is: a confirmed reading at `43832.17` in the same tick that refused the put-back at `42377.3`. What the midpoint
   prevents is not the evaluation but the *ticket*, because a pair carries one trade at a time (§13).
4. **Both kinds of line exist in the grid, and both can produce entries through the live path - in turn, never at once.**
   All three of lane 2's 5 December BTCUSD placements are in the state file: `43832.17` at 11:06:33Z, then `42377.3` at
   12:51:33Z and again at 15:56:32Z (§13).

## 11. What `43832.17` prices to under FTMO 2's own rules

| element | value | where it comes from |
| --- | --- | --- |
| the line | `43832.17`, role `derived` - a marked line, not a midpoint | `gridLevels(levels, "half")` over `data/l2l-levels.json` (generated 2026-12-05T01:50:55.493Z) prints `46741.91/derived, 45287.04/midpoint, 43832.17/derived, 42377.3/midpoint, 40922.43/derived` |
| side | short | the call lane 2's row carries, `BEARISH`, sealed 2026-12-05T06:05:48.115Z |
| target | `42377.3` | the next line past the entry on the half grid: the midpoint between `43832.17` and `40922.43` |
| reward | `1454.87` | `43832.17 - 42377.3` |
| risk | `484.956667` | the reward at three to one |
| stop | `44317.126667` | `43832.17 + 484.956667` |
| the ticket | sell **limit** at the level | `ticketGeometry` through `reentryPlan`, which is what the fresh path and the put-back both price with |

Reproduced in this repository rather than recited - the same module the lane runs, against the ladder the lane prices from:

```text
node -e "… s.reentryPlan({symbol:'BTCUSD', side:'short', entry:43832.17, levels:btc.levels, point:0.01, grid:'half', rMultiple:3})"
  half grid 3R -> confirmed  entry 43832.17  stop 44317.126667  target 42377.3    risk 484.956667  reward 1454.87
  full grid 5R -> confirmed  entry 43832.17  stop 44414.118     target 40922.43   risk 581.948     reward 2909.74
```

The second line is lane 1's ticket at 02:56:32.346Z, price for price, so the replay reproduces both lanes' real orders
rather than a model of them.

And it is not a hypothetical: the lane's own state file records that ticket as **placed** on 5 December.

| the 5 December placement | value |
| --- | --- |
| placed | `2026-12-05T11:06:33.426Z`, ticket `207042826`, `event: re-entry-after-exit` |
| level / entry / stop / target / risk | `43832.17` / `43832.17` / `44317.126667` / `42377.3` / `484.956667` |
| the crossing that armed it | M5 `11:00` close `43692.67` after the `10:55` close `44102.76`, 139.5 points past the line, after the exit of `10:58:27Z` |

So `43832.17` is not merely eligible on paper under lane 2's grid and multiple. The day before the missed tick, lane 2
armed that line, priced it to that target and stop, and sent it - with the midpoint `42377.3` as its **target**.


## 12. Why the 02:56 row named `42377.3`: the reading was the main line, the decision was the trade

The row FTMO 2 wrote at `2026-12-06T02:56:31.503Z`, read field by field:

| the row's own field | value | what it means |
| --- | --- | --- |
| `stage` | `confirmed` | the reading passed the crossing, the three reclaim legs and the price arithmetic; only a `confirmed` reading carries a ticket |
| `close` | `43745.32` | newest completed M5 candle, `2026-12-06T02:50:00+00:00` |
| previous close | `43841.34` (`02:45`) | on the near side of `43832.17`, so the crossing is that line's |
| `beyond_points` | `8685` = 86.85 | `43745.32 + 86.85 = 43832.17` - the line the reading cleared |
| `level` | `42377.3` | **not the reading's level**: the standing trade's `trigger_level` |
| `trade.trigger_level` | `42377.3` | ticket `207069217`, placed `2026-12-05T15:56:32.904Z`, `ended: false` |
| `decision` | `skip` | the put-back gate's refusal, quoted in §2 |

`43832.17` is the only line the half grid could have cleared there: the next one up is the midpoint `45287.04`, which both
closes were already below, and the test is `previous.close >= level.price > confirming.close`.

The two lines that turn that reading into a `42377.3` row are in `decide()` (`scripts/run-live-trading-trader.js`):

```text
3998  const trade = cycle && !cycle.ended ? cycle : null;
4000  const ticket = trade ? trade.ticket : reading.stage === "confirmed" ? reading.plan : null;
4011  level: trade ? trade.trigger_level : reading.level?.price ?? reading.watch?.level?.price ?? null,
```

`cycle` is the pair's newest placement (`tradeCycles`, lines 1044-1053), which for BTCUSD is the `42377.3` ticket of
5 December 15:56:32.904Z. Because `ended` is false, the reading's own plan is dropped at line 4000 - **before any cap, any
retirement or any resting check** - and the row is written as that trade's put-back. The fresh `43832.17` set-up is
therefore computed, confirmed, and then thrown away, which is why the row's `stage` is `confirmed` while its `level` is
`42377.3`.

Why that trade had not ended, read against the endings the file states (lines 1321-1336): the call it was left for is still
`BEARISH`, so not `call`; nothing was withdrawn unfilled; no close or cancellation of this lane names the ticket, so not
`hand-close`; target `40922.43` was neither taken nor reached - 6 December's lowest close, `42967.28`, is 2,044.85 above it -
so neither `target-fill` nor `target-touched`; and `stop-fill`/`entry-gone` are the blind lane's endings only, because on a
called lane a stop does not end the level: the level goes back while the call stands (lines 1266-1273).

**Correction to §2.** The `43692.45` printed beside that trade is the row's `exit_price`, which is the tick's own live bid
(`exitPriceFor`, lines 1495-1499; the same row's `market` was `43691.02`), not the price the 5 December attempt closed at.
What the record does state is the instant, `last_exit_utc 2026-12-05T16:40:38.000Z`: a closed BTCUSD trade the account
opened at or after that ticket, so the limit did fill and the attempt did end. Which ending that was is not in the files
this audit holds, and it changes nothing here, because none of the endings that end the *level* on a called lane happened.

Two further facts from the same tick, each of which said no independently of the gate:

| the same tick | value | consequence |
| --- | --- | --- |
| `trade.resting` | `false` | the level `42377.3` sat 1,314 below the bid, so a sell limit there would be a sell now; line 4048 refuses a put-back on that alone, in the row's own words about the far side of the market |
| `terminal.orders_open` / `ours` | `0` / `0` | nothing of that trade was on the account; the level stands on the rule, not on a working ticket |

## 13. Both kinds of line, and what each can do through the live path

Question 4 asks for a distinction worth keeping exact, and the answer is not "the grid contains both" but "both can be
*entered*, one trade at a time". The four statements, kept apart:

| statement | true? | what proves it |
| --- | --- | --- |
| both kinds of line are in the grid lane 2 prices from | **yes** | `gridLevels(…, "half")` prints the marked lines and the midpoints side by side - `46741.91/derived, 45287.04/midpoint, 43832.17/derived, 42377.3/midpoint, 40922.43/derived` - and `halfGrid` states that "every original level and every midpoint is a line for both entries and targets" |
| either kind can open a ticket on lane 2 | **yes** | 5 December, three placements, two kinds: `43832.17` (a marked line) at 11:06:33.426Z, ticket `207042826`; `42377.3` (a midpoint) at 12:51:33.597Z, ticket `207050992`; `42377.3` again at 15:56:32.904Z, ticket `207069217` - all sent, all `TRADE_RETCODE_DONE`, all priced by the half grid at three to one |
| both kinds can open a ticket on the same pair at the same moment | **no** | one trade per pair: `buildPlan` returns `blocked` when a position is open (line 671), `decide` refuses a second ticket on a pair (line 4049), and a pair already in a trade is not read for a fresh crossing at all (lines 969-975) |
| a main-level ticket can be placed while a midpoint trade stands on that pair | **no** | 02:56: the reading confirmed at `43832.17` and its plan was dropped at line 4000 for the standing `42377.3` trade; 0 of 287 ticks placed |

So the distinction the question asks for: both types exist in the grid *and* both are enterable on this lane, but they take
turns, and the turn is held by the level that opened the standing trade until that trade ends. On 6 December the turn was
the midpoint's, because on 5 December at 15:50 the crossing belonged to the midpoint.

## 14. The moment `42377.3` was chosen, and why it could not have been `43832.17`

At `2026-12-05T15:50:00+00:00` the newest close crossed `42377.3`, and a fresh short ticket went out six minutes later
(ticket `207069217`). At that instant the market was **below** `42377.3`: the lane's own cancellation row for ticket
`207050992` at 13:11:33Z prints an ask of `41179.26`, and the ticket at `42377.3` was a sell *limit*, which sits above the
market. The marked line `43832.17` was 1,454.87 higher and had not been crossed from above at that moment, so the crossing
test - `previous.close >= level.price > confirming.close` - could only have selected the midpoint. **The selection was right
when it was made.**

What made it consequential is the day and a half that followed: the level stayed the pair's own, the market left it behind
(6 December's closes ran between `42967.28` and `47138.85`, all above it), and the entry could not have rested there anyway
(`resting: false` on the ticks of that day). Meanwhile the 02:50 candle that crossed `43832.17` crossed it on lane 2's grid
too, and was read and confirmed there - with no path to a ticket.

So there was no main-level trade to miss on the 02:56 candle: the pair's one trade had already been committed, 1,454.87
lower, by a selection made correctly a day earlier.

## 15. Does this conflict with the intended behaviour?

The intention, in the words it was given: FTMO 2 may take qualifying set-ups from both main and halfway levels, subject to
the approved direction, sequence, target-retirement and position rules - which does not mean simultaneous trades or
forcing extra ones.

| the intention, part by part | what the running code does | consistent? |
| --- | --- | --- |
| both level types eligible | `halfGrid` gives a marked line and a midpoint the same plan and the same target rule, and both kinds were entered on 5 December | yes |
| direction | no side means `no-call`; lane 2's short stood on `BEARISH` all of 6 December | yes |
| sequence | the put-back gate reads the three legs at the trade's own level; it refused `42377.3` on 6 December, correctly | yes |
| target retirement | `retirementFor` retires a level whose target this session has reached; `40922.43` was not reached | yes |
| position rule | one trade per pair, and the trade's level owns the pair until the trade ends - the owner's correction of 2026-10-05, quoted at lines 894-899 and 969-975 | yes |
| no simultaneous or forced trades | the pair carried exactly one trade all day and it was not doubled | yes |

**The selection logic does not conflict with the intention, and no correction is proposed.** In one sentence: the
main-level trade was unavailable because the pair's single trade slot was already taken by the midpoint level, and a called
lane's trade ends only when its target is taken, its call changes, or a hand takes it out - not because a better line
appears while it stands.

One consequence, stated for the record rather than as a fault: on the half grid a trade's entry can sit a full spacing
nearer its target than the marked line (`42377.3` rather than `43832.17`, against the same `40922.43`), so a midpoint the
market never reclaims holds that pair - and every fresh crossing on it - for as long as the trade stands. On 6 December that
is what happened, and it is why the requested distinction matters: the midpoint could not produce an entry either, but it
held the turn. If the owner ever wants a called lane to let go of a level the market has left by more than its own spacing,
that is a new **ending** to be decided, not a repair of this one. Nothing of the kind was decided or changed here.

## 16. Operational observation, left unchanged as instructed

| observation | evidence |
| --- | --- |
| lane 2's row names a terminal-startup task the host does not have | `config/live-trading-lanes.json`, row `ftmo-2`, `tasks.startup`: `"LiveTradingTerminalStartup-ftmo2"` (line 57); `Get-ScheduledTask` on `vmi3697641` returns no such task, and the host's only startup task is lane 1's `LiveTradingTerminalStartup` |
| nothing in this repository would create it | `scripts/register-live-trading-trader-task.ps1` contains no reference to a startup task at all; the name appears only in the documents that expected it - `LANE2_VPS_RUNBOOK.md` line 206, `SECOND_LANE_HALF_L2L.md` line 140, `SECOND_LANE_HALF_L2L_REVIEW.md` line 87 |
| the watchdog would not start it either | `run-live-trading-watchdog.ps1` names one startup task, `$StartupTask = "LiveTradingTerminalStartup"` (line 67) |
| it does not sit on the trader or gate path | lane 2's feed runs as the first command inside the same wrapper (`-ChainFeed`, `register-live-trading-trader-task.ps1` lines 93, 157, 395), so the tick chain that carries the gate is complete without a startup task |

Recorded here and left as it is, as instructed: registering a startup task for the second terminal is a deployment act,
not an audit finding, and this audit changed nothing on the host.

