# Lane 1's put-back gate: deployed 2026-12-01

The owner's ruling of 2026-12-01, in their words: the full M5 leave-and-reclaim sequence must be complete before entry,
the gate must use only closed candles available at that moment, and **do not** add a requirement that the dip starts
after the previous exit. `--reentry-sequence` is that ruling, and this page is the record of putting it on lane 1 and
nothing else.

## What the gate reads

`strategy.reclaimSequence` in `lib/l2l_strategy.js` states it once: the level held, a close left it, and a later close
came back across it, all inside one session, with the reclaiming close being the newest completed candle at the moment
of the read. The window opens at the session's first candle rather than at the previous exit, which is the half of the
ruling that keeps the 15:10Z and 18:01Z fills of 2026-11-30 valid while refusing the 13:24:57Z fill of `311628131` - no
completed close sits under 3 640.15 before that fill. The trader states which gate ran in its own status line
(`reentry`, `deviation_guard_window`), so the published page can be checked against the task's command line.

## What was deployed

| fact | value |
| --- | --- |
| branch, pushed to origin | `lane1/reentry-sequence-20261201` |
| runtime checkout after | `9864d95d6a9b00962344809a6c8a25afed3b0071` (detached), from `e34062868b62ad039497532c5dbfa4f0d63789dd` |
| commits on top of the host's tree | `9ec6e02e` trader + gate + daily review, `b3c3c240` review date, `3a506888` review state, `9864d95d` review layout |
| checkout | `C:\live-trading\runtime` on `vmi3697641` (Windows, UTC) |
| task | `LiveTradingTraderTick019`, `Administrator` / Interactive / **Highest**, every five minutes |
| wrapper | `C:\live-trading\runtime\tmp\live-trading-trader-run.cmd`, previous copy kept as `...bak-before-reentry-20261201.cmd` |
| the only flag that changed | `--reentry-sequence` added; every other word of the command line is what it was |

Registration, run on the host (the same numbers lane 1 already carried, so nothing else moved):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\live-trading\runtime\scripts\register-live-trading-trader-task.ps1 `
  -RepoRoot C:\live-trading\runtime -Lane ftmo-1 -Published C:\live-trading\publisher `
  -HiddenRunner C:\Users\Administrator\.trading-agent-dashboard\scripts\run-hidden.vbs `
  -Elevated -Arm -ReentrySequence
```

`-Show` was run first: it wrote nothing (`wrapper_sha256` unchanged, `71f7ddf2...`), and its plan printed
`put_back_gate = sequence: the level held, a close left it and a later close reclaimed it, all in one session...`.

The loop command line after registration, read from the wrapper:

```
--once --align --settle-seconds 90 --confirm-live --quiet --python "C:\Program Files\Python313\python.exe"
  --state ...\tmp\live-trading-trader-state.json --log ...\tmp\live-trading-trader.log
  --lock ...\tmp\live-trading-trader.lock --journal ...\tmp\live-trading-orders.log
  --lane "ftmo-1" --reentry-sequence --max-per-day unlimited
  --terminal "C:\Program Files\FTMO Global Markets MT5 Terminal" --published "C:\live-trading\publisher"
```

Files, byte for byte (sha256, checked on both sides after the checkout): `lib/l2l_strategy.js` `3f288763...`,
`scripts/run-live-trading-trader.js` `ee2410f2...`, `scripts/register-live-trading-trader-task.ps1` `5ca736d1...`.
Lanes 2 and 3 were not touched: no task of theirs was re-registered and no wrapper of theirs was rewritten.

## Observed, and what that does and does not prove

The first tick on the new code, `2026-12-01T19:31:30.010Z`:

- status `nothing_to_place`, `armed=true`, `reentry=sequence`, `deviation_guard_window=session`, `deviation_guard=true`;
- EURUSD at 1.0894 - `crossed=true`, window basis `session`, newest close 1.08575 against the previous 1.08958, 365
  points beyond: the sequence is complete, so its resting ticket stands;
- US100.cash at 27201.95 - `crossed=true` (close 27493.63, previous 27200.23, 29168 points beyond), and one ticket per
  pair was already working, so nothing new was left;
- BTCUSD at 61290.61 and XAUUSD at 3640.15 - `crossed=false` on this session's candles, so no ticket would be put back
  at either level; both had filled once already today;
- `placements=0`, `cancellations=0`, the single pending order reviewed and kept.

That is the gate deciding on real candles, and it is the strongest thing this deployment can claim without a fresh fill:
**deployed and observed**, not yet *verified by a live qualifying event*. The day it refuses a put-back the old command
line would have placed, or lets one through after a completed sequence, that page gets a line with the ticket and the
two close prices.

## The pending order that bypasses the gate: audited, valid, retained

When the gate went on, one working limit was already resting in the account:

| ticket | order | level | stop | target | placed |
| --- | --- | --- | --- | --- | --- |
| `312314918` | EURUSD sell limit, 0.01 | 1.0894 | 1.09024 | 1.08519 | 2026-12-01T14:06:33Z |

`reviewPending` keeps a resting limit while the call still stands and its target is still in front of the market - it
does not re-ask the candles - so this ticket **bypasses the new gate entirely**: it fills at 1.0894 whatever the M5
sequence is doing. It is the one entry on the account the owner's ruling cannot reach, because the old command line left
it.

### The audit the owner asked for

The question was whether the ticket's own three legs were complete against the closed candles available at the instant it
was placed. They were. Read with the same function the gate calls - `strategy.reclaimSequence`, `side: short`,
`level: 1.0894`, `point: 0.00001`, window from `sessionStartMs(14:06:33Z)` = `2026-11-30T23:01:33Z` - over only the 506
M5 bars that had closed by then (newest: the 14:00 bar, which closed at 14:05):

| leg | bar (UTC) | close | against 1.0894 |
| --- | --- | --- | --- |
| 1 held | 07:15 | 1.08907 | 33 points below |
| 2 left | 13:55 | 1.08958 | 18 points above |
| 3 reclaimed | 14:00 | 1.0892 | 20 points below |

Verdict `crossed: true`: "EURUSD held 1.0894 at 07:15, left it at 13:55 and closed back below it at 14:00 (1.0892): the
three legs are complete inside the 2026-12-01 session, so the level is put back and the ticket waits with a limit for the
retrace."

**Outcome: retained. Nothing was cancelled and no order call was made.** Removing it would have thrown away an entry the
new gate also allows. It is still working at `20:16:30Z`: each tick re-reads it (`pendings.reviewed: 1`, decision
`keep`), and each tick's own sequence reading on EURUSD is `crossed: true` with the ticket `resting: true`, so nothing
new is placed at that level.

Two limits on the claim: the audit is a re-read of the same rule over the same snapshot the account's record carries, not
independent evidence; and it says the rule would have put this ticket back, not that the entry was justified.

### What the new gate has read since the deployment

Six ticks are in the log with `"reentry":"sequence"` and `"deviation_guard_window":"session"` (`19:31:30Z`, `19:41:30Z`,
`20:01:30Z`, `20:06:30Z`, `20:11:30Z`, `20:16:30Z`). In all six `placements` and `cancellations` are empty. The gate kept
reading the same way after the review task was repaired: the tick at `21:21:30Z` came back `status: nothing_to_place` with
`pendings.reviewed: 1` (ticket `312314918`, decision `keep`), `placements: []` and `cancellations: []`. Per pair at
`20:16:30Z`:

| pair | level | gate | why nothing was placed |
| --- | --- | --- | --- |
| EURUSD | 1.0894 | crossed, 301 points beyond | the ticket `312314918` is already resting there |
| US100.cash | 27201.95 | crossed, 31918 points beyond | the position `312219391` is open from that level |
| BTCUSD | 61290.61 | not crossed | no close back across the level has happened |
| XAUUSD | 3640.15 | not crossed | no close back across the level has happened |

So the gate is **deployed and reading**, and it is not yet *verified by a placement*: no fresh ticket has been put back by
the new command line, because the only two levels the sequence allows already carry tickets.


## Rollback

Three lines, in this order: the code, the command line, and the registration that makes both survive the next tick.

```powershell
git -C C:\live-trading\runtime checkout e34062868b62ad039497532c5dbfa4f0d63789dd
Copy-Item C:\live-trading\runtime\tmp\live-trading-trader-run.bak-before-reentry-20261201.cmd `
          C:\live-trading\runtime\tmp\live-trading-trader-run.cmd -Force
powershell -NoProfile -ExecutionPolicy Bypass -File C:\live-trading\runtime\scripts\register-live-trading-trader-task.ps1 `
  -RepoRoot C:\live-trading\runtime -Lane ftmo-1 -Published C:\live-trading\publisher `
  -HiddenRunner C:\Users\Administrator\.trading-agent-dashboard\scripts\run-hidden.vbs -Elevated -Arm
```

Note the last line: re-registering *without* `-ReentrySequence` is what makes the rollback stick, because any
registration rewrites the wrapper from its own arguments - which is why the middle line is belt and braces rather than
the whole rollback. Verify with `Get-Content C:\live-trading\runtime\tmp\live-trading-trader-run.cmd` (no
`--reentry-sequence`) and the next log line's `"reentry":"level"`.

## Still open

- A restart of the host has not been observed with this task: `StartWhenAvailable` is set, the wrapper is on disk and the
  task is `Ready`, but "survives a reboot" is a statement about the scheduler's settings, not something seen today.
- The review task's natural 21:00 firing has now been **seen and it failed, then was fixed the same evening**: the `21:01`
  tick exited 1 without a log line because the task's interactive token could not read the mail secret; a SYSTEM
  registration then failed on Playwright's browsers living in the Administrator profile; the task now runs as
  `Administrator`/`Highest` and delivered `trade-review-2026-12-01.pdf` at `21:14:54Z` as message `1a23375e5b7c1d4f`,
  writing `.delivered-2026-12-01`. What has still not happened is a delivery produced by the tick *without* a re-registration
  that afternoon: the next clean test is tomorrow's 21:00 tick, and the detail is in `TRADE_REVIEW_DAILY.md`.
- The gate has not yet put back a fresh ticket: every tick since the deployment reads the same four levels, and the two
  the sequence allows are already in the market. The first refusal or admission that produces a ticket is the missing
  evidence; add its ticket and the two closes to this file when it happens.

