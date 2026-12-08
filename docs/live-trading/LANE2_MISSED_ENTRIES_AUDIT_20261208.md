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
placed `2026-12-05T15:56:32.904Z` as ticket `207069217`, the attempt ended `2026-12-05T16:40:38.000Z` at `43692.45`, and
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
| **unresolved evidence** | (a) whether the half grid should state lane 2's entry at the midpoint *below* the marked line rather than the one above it is a rung question this audit did not decide and did not change; the record of that choice is the 5 Dec 15:56:32.904Z placement at `42377.3`; (b) the schedule is the task's own read-back (trigger, last run, exit code), not an independent uptime measurement; (c) the lanes row names `LiveTradingLane-ftmo2` and `LiveTradingTerminalStartup-ftmo2`, and the host has neither - the feed half is explained, because lane 2's feed runs as the first command inside the same wrapper (`-ChainFeed`) and needs no separate lane task, while nothing here establishes why no terminal-startup task was registered for the second terminal; the trader path, which is the one that carries the gate, is `LiveTradingTraderTick-ftmo2` and exists; (d) the 6 December report showed no FTMO 2 trades, which is now explained rather than doubtful: there were none to show |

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

