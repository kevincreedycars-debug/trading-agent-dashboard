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

## The pending order that bypasses the gate - reported, not touched

When the gate went on, one working limit was already resting in the account:

| ticket | order | level | stop | target | placed |
| --- | --- | --- | --- | --- | --- |
| `312314918` | EURUSD sell limit, 0.01 | 1.0894 | 1.09024 | 1.08519 | before this deployment |

`reviewPending` keeps a resting limit while the call still stands and its target is still in front of the market - it
does not re-ask the candles - so this ticket **bypasses the new gate entirely**: it fills at 1.0894 whatever the M5
sequence is doing. It is the one entry on the account the owner's ruling cannot reach, because the old command line left
it. As it happens its sequence is complete (see above), so the gate would have allowed it; that is luck, not proof.
Cancelling it is a live act (`tools/mt5-bridge/live-trading-order.py --confirm-live`) and was not taken: the lane's own
rules had already accepted it when it was left, and the owner asked for it to be reported.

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
- The review task's 21:00 firing has not happened yet; only forced builds have run.
- The gate has not yet refused or admitted a *fresh* placement. Everything above is a reading, not a fill.

