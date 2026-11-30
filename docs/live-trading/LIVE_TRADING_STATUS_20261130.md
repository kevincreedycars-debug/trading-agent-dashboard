# Live trading status review, 30 November 2026 (read-only)

Observation window `2026-11-30T10:46Z` to `11:10Z`. Nothing was started, stopped, deployed, cancelled or
published by this review. Every figure below was read from the host `vmi3697641` over SSH (read-only
PowerShell: scheduled tasks, processes, file hashes, order logs, copier state) or from the three hosted
dashboard JSON files and the hosted lanes document at `2026-11-30T10:50:56Z`. Raw captures stayed in the ignored
local folder `.local/tmp/review-20261130/`.

## 1. What changed since 24 November

`main` gained **three** commits that are not automatic data publishes, and nothing else:

| Commit | Date (UTC) | What it is |
| --- | --- | --- |
| `560126dd` | 24 Nov | this relay audit, read-only (`docs/live-trading/CTRADER_RELAY_AUDIT_20261124.md`) |
| `fd30271b` | 24 Nov 09:05 | copier lifecycle fix: retire a mapping on the broker's own close, count only live copies against `max_open` |
| `4d1a4589` | 24 Nov 21:55 | note recording the first natural copy after the release (`310153561`) |

Everything else in that window is the publisher writing lane data: `origin/main` is `1,336` commits ahead of
`4d1a4589`, the newest being `eaea3282` ("publish the cTrader copier read for 2026-11-30T11:00:22.005Z, data
file only"). The local canonical checkout has no unpushed commit and sits at `4d1a4589` on `verify/main`.

**Deployed build, identical in all four checkouts** (`C:\live-trading\publisher`, `C:\live-trading\runtime`,
`C:\ftmo2`, `C:\ftmo3`), checkout `e3406286` (publisher `4bc38ed0`, detached HEAD):

- `scripts/run-live-trading-trader.js` - sha256 `74B0CD18B065...`, written 2026-11-22T18:20Z
- `lib/l2l_strategy.js` - `DB164D858E42...`
- `lib/l2l_coverage.js` - `B6C48190F163...`

So the copier fix of 24 Nov is live (proven by behaviour, section 3) and **no trader change has been deployed
since 22 November**.

**Uncommitted local work in the canonical checkout** - `12 files changed, 246 insertions(+), 81 deletions(-)`,
none of it committed or deployed: `lib/l2l_strategy.js`, `scripts/run-live-trading-trader.js`, `package.json`,
six test files and `docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md`. It is the `require_deviation` /
session-expiry work: every lane's live heartbeat still reports `require_deviation: false` except the blind lane,
where the blind flag implies it. Untouched by the review: the unrelated USD Layer 1 input work
(`lib/layer1_backtesting/input_*.js`, `scripts/build_usd_l1_*`, `supabase/migrations/20261124_...`) and its
dirty data files.

**Documentation drift:** `docs/live-trading/L2L_AUTOMATIC_COVERAGE_20261121.md` section 8 still says every host
step is "open, not done", yet all three lanes report `coverage.status: covered` with `min_per_side: 10`,
`short: []`, `failures: []` on the 22 November build (section 2). The document's status section is out of date,
not the system.

## 2. Current runtime state

Scheduled tasks (state, last run UTC, last result, missed, next run UTC) - no missed run on any task:

| Task | State | Last | Result | Next |
| --- | --- | --- | --- | --- |
| `LiveTradingLane-ftmo1` | Running | 11:05:35 | 267009 | 11:10:34 |
| `LiveTradingTraderTick019` | Ready | 11:05:08 | 0 | 11:10:07 |
| `LiveTradingLane-ftmo3` | Running | 11:09:04 | 267009 | 11:14:02 |
| `LiveTradingTraderTick-ftmo2` | Running | 11:08:22 | 267009 | 11:13:21 |
| `LiveTradingTraderTick-ftmo3` | Running | 11:09:16 | 267009 | 11:14:15 |
| `LiveTradingPublishLanes019` | Ready | 11:00:55 | 0 | 11:10:54 |
| `LiveTradingWatchdog` | Ready | 11:01:32 | 0 | 11:11:31 |
| `LiveTradingTerminalStartup` | Ready | 11:01:33 | 0 | - |
| `LiveTradingRefresh0600` | Ready | 06:00:01 | 0 | 01 Dec 06:00 |
| `LiveTradingHostBuild` | Ready | 02 Nov | 0 | - |
| `ctrader-copier-poll` | Ready | 11:09:18 | 0 | 11:10:17 |
| `ctrader-copier-dashboard` | Ready | 11:00:18 | 0 | 11:10:17 |

`267009` is "task is currently running" as reported by `Get-ScheduledTaskInfo`, not a failure.

Lanes, from the hosted heartbeats at `10:46:30Z` and the lane snapshots at `10:50Z`:

| Lane | Account | Balance / equity | Open | Resting | Trader tick | Status | Strategy |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ftmo-1 "Live L2L Directional" | `***614` FTMO-Server | 10,433.58 / 10,433.58 | 0 | 1 buy limit XAUUSD 3640.15 (`311628131`) | 10:46:30Z `nothing_to_place` | armed | full grid, R 5, reentry `level`, rule `call`, deviation false |
| ftmo-2 "Live 0.5L2L Directional" | `***841` FTMO-Server3 | 10,023.67 / 10,023.67 | 0 | 0 | 10:46:31Z `nothing_to_place` | armed | half grid, R 3, reentry `crossed`, rule `crossing` |
| ftmo-3 "Live L2L Blind" | `***584` FTMO-Server3 | 9,890.46 / 9,893.57 | 2 (+3.11 floating) | 0 | 10:46:30Z `nothing_to_place` | armed, 6 entries today | full grid, R 5, blind, no Layer 1 call |

Lane 3's open positions: BTCUSD sell from `07:26:48Z` (+2.30) and US100.cash buy from `09:57:55Z` (+0.81).

Feeds: five-minute cadence, all `status: ok`, `live_tick` on all four instruments, `m5_current: 4`,
`m5_stale: 0`, no stale snapshot, no stolen lock, `producer_exit: 0` (last rows 11:05:20Z lanes 1 and 3,
11:06:30Z lane 2).

Supervision, as found: no Windows service carries any lane; each feed loop is a persistent
`wscript run-hidden.vbs -> cmd /c ...-run.cmd -> node ... --once --align` chain (each chain started by its own
`wscript` process, all of them children of PID 2124). Task Scheduler starts the trader ticks and the publishers
only. A dead wrapper would therefore stop a feed silently between task runs, with the watchdog task as the only
cover.

Naming is inconsistent: lane 1's trader tick is `LiveTradingTraderTick019`, lanes 2 and 3 are
`LiveTradingTraderTick-ftmo2/3`; lane 3 also has a `LiveTradingLane-ftmo3` task while lanes 1 and 2 do not; and
lane 2's feed loop is launched from `C:\ftmo2\tmp\live-trading-trader-run.cmd`, a file named for the trader.

Stale artefacts, harmless only if nothing reads them: the lane-local heartbeats
`C:\live-trading\runtime\data\live-trading-trader.ftmo-*.json`, `C:\ftmo2\data\...` and `C:\ftmo3\data\...` all
date from `2026-11-22T18:11Z` (1,082 / 1,454 / 1,536 bytes) and hold old `send_failed` / `nothing_to_place`
statuses. The live heartbeats are `...\tmp\live-trading-trader-status.json` (fresh at 11:06:32Z) and the
published copy in `C:\live-trading\publisher\data\`.

## 3. cTrader relay

`C:\ProgramData\ctrader-relay\copier\health.json`, tick `2026-11-30T11:08:20Z`: `version: copier-20261124.1`,
`status: ok`, `dry_run: false`, `refusals: []` and `actions: []` for this tick. Source is FTMO 1 only
(login `511428614`), destination `42585819`. Destination exposure: 0 positions, 1 order; `XAUUSD` reference
3,664.04.

Mapping store: **37 mappings**, 36 `closed`, 1 `not_open` (`311628131`). Copying since the release:

- **28 copies of lane-1 tickets since 24 Nov** - 24 became destination positions, 4 were destination orders
  cancelled when the source cancelled its pending order (`310279363`, `310689228`, `310693985`, `310725847`).
- **2 lane-1 tickets were never copied** - `310032284` (placed `24 Nov 00:26Z`) and `310070804`
  (`24 Nov 03:16Z`), both before the `09:05Z` release. Everything placed after it was mirrored.
- **Copy fidelity**: on the 24 paired tickets the source booked `-23.43` and the destination `-24.16`, a
  difference of `-0.73` over 24 copies - the same size (0.01 lots both sides), the same symbol, and the same
  exit minute whenever the copy carries the close.
- **16 `copy_no_longer_open` refusals** recorded in the mapping store: 16 of the 24 destination positions left
  before the source exit (destination stop or target), so two-thirds of the copies diverge in exit timing while
  the aggregate lands in the same place.

**Outstanding defect (relay).** The published `differences` block declares `311628131` an `orphaned_mapping` -
"the source no longer holds the ticket; the close is due on the next poll" - while `health.json` shows the
source holding a live `BUY_LIMIT` at 3640.15 for that ticket and the destination holding the matching order. A
pending order is being classified as a position. The copier itself did not act (its release check read
`checked: 0`), so nothing was cancelled, but the published read states that a close is due; if the close path
ever trusts that sentence it cancels a live destination order behind a live source order.

## 4. Trading during the absence (24 Nov 00:00Z to 30 Nov 11:05Z)

| Lane | Closes | Wins | Net | GOLD | EUR | NQ | BTC |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ftmo-1 | 25 | 6 | -26.83 | -5.66 (5) | -3.73 (4) | +4.83 (6) | -22.27 (10) |
| ftmo-2 | 23 | 6 | -17.12 | -12.20 (2) | -1.51 (2) | +3.71 (10) | -7.12 (9) |
| ftmo-3 blind | 55 | 11 | -59.50 | -62.33 (14) | -0.65 (9) | -3.63 (22) | +7.11 (10) |
| **Total** | **103** | **23** | **-103.45** | - | - | - | - |

Order attempts in the same window, from the three JSON-lines order logs: lane 1 40 (10 refused before send, 30
sent), lane 2 31 (5 refused), lane 3 75 (13 refused). No `send_failed` in any of the three.

**The close-retry storm, resolved.** Lane 1 sent **474 close requests between `2026-11-28T06:21:31Z` and
`2026-11-29T21:56:32Z`**, every one answered `TRADE_RETCODE_MARKET_CLOSED`, every one for the same ticket
`311490400` (EURUSD sell opened Friday 17:51Z). That is one request per five-minute tick across the weekend. It
ended by itself: at Sunday's open the close executed at `22:05:00Z` (source net `-1.02`, destination copy
`62683157` closed at the same instant) and there has been no close request since. Lanes 2 and 3 sent none.

Reading: the end state was right and the loop was self-terminating, but a weekend hold was retried 474 times
with no backoff, no single "queued until open" record, and no distinction between "the market is shut" and "the
account refuses". It is the same class as the earlier cancellation storm.

## 5. Prioritised next steps, and what this review does not claim

1. **Decide the pending-order mapping rule** (relay): either the classification learns that an order mapping is
   not a position, or the copier is allowed to cancel one. Today the dashboard says a close is due for a live
   order, and whichever side acts on that sentence is one refactor away from cancelling it.
2. **Decide the deviation change**: it exists only as 12 uncommitted files in the canonical checkout and the
   lanes run without it. Commit and park it, or deploy lane by lane with a fresh observation - leaving it
   uncommitted across sessions is the worst of the three.
3. **Decide whether closed-market close requests should back off** after the first `MARKET_CLOSED`, since 474
   attempts is what the log now contains. This changes close handling and must be deliberate, with a test that a
   weekend retry yields one journal row and one deferred close.
4. **Housekeeping, no decision needed**: refresh `L2L_AUTOMATIC_COVERAGE_20261121.md` section 8 (host steps are
   done and observed covered), delete the three stale 22 November lane-local heartbeat copies, and normalise the
   tick/lane task names.
5. **Non-claims.** 103 closed trades for `-103.45` across three demo accounts is an execution record, not
   evidence of edge: the blind lane's `-62.33` on gold is the largest single drag and lane 1's BTC `-22.27` the
   other. Nothing here shows causal feature timing, live deployment of the deviation rule, or a trading edge.

## Not verified by this review

- The per-row reasons behind `nothing_to_place` were not replayed; only the heartbeat summaries and the coverage
  block were read.
- FTMO 2's session-expiry inheritance was not inspected (no configuration file was read).
- The rendered dashboard page was not opened; only the JSON the page reads was verified.
- Why `310032284` and `310070804` were not copied is taken from timing alone (placed before the release); the
  pre-release copier logs were not read.
