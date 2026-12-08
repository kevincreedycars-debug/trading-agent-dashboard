# The three lanes and the cTrader relay, read against the approved model

**2026-12-07, 08:30Z to 08:41Z, read-only, extended at 14:20Z.** The owner asked whether the three live FTMO lanes
and the cTrader copier still do what `TRADE_MODEL_SOP.md` says they do, after decision A was answered. This is that
reading, taken from each host's own records. Nothing was sent, placed, amended, cancelled, closed, deployed or rebuilt
to produce it: every command read a file, and no order function was called. The 14:20Z pass re-read the same published
artifacts for two reasons - the owner asked for the four traders to be stated separately (§7.2), and the question the
morning read could not answer, ticket 207265063, was answered from the terminal's own history (§7.1).

It is a **conformance** check, not a performance claim. It answers "is the rule that runs the rule that was
approved", and it says nothing about whether the model has an edge.

## 1. What was read

| read | from |
| --- | --- |
| the lanes' live settings and last tick | `tmp/live-trading-trader-status.json` on each lane |
| what each terminal actually holds | `data/live-trading.json` (the feed's snapshot, taken 08:30:21Z to 08:35:21Z) |
| what the trader has done today | `tmp/live-trading-trader-state.json`, `tmp/live-trading-trader.log`, `tmp/live-trading-orders.log` |
| the rungs each lane should run | `config/live-trading-lanes.json` in this repository, and the wrapper `.cmd` each scheduled task calls |
| the copier's own answer | `data/live-ctrader-copier.json` as published on `origin/main`, generated 2026-12-07T08:50:22.354Z |

The host is `vmi3697641`, and all three lanes share it: `C:\live-trading\runtime` (lane 1), `C:\ftmo2` (lane 2) and
`C:\ftmo3` (lane 3).

## 2. The stop rungs each lane runs

The rungs are three multiples of the trade's **own** risk: where the stop goes to the breakeven floor
(`breakeven_r`), where the trail switches on (`trail_from_r`) and how far behind the best price it then stands
(`trail_behind_r`). `config/live-trading-lanes.json` states them for lanes 1 and 2; lane 3 states none and takes the
trader's defaults, which are lane 1's numbers.

| lane | the row it runs | the tick's own `strategy` block | the live stop row that proves it |
| --- | --- | --- | --- |
| ftmo-1 | `2 / 3 / 3` | `grid full`, `r_multiple 5`, `reentry sequence`, magic `20261004` | none this morning: the account held no position, so no stop row was written |
| ftmo-2 | `1 / 1.5 / 1.5` | `grid half`, `r_multiple 3`, `reentry sequence`, magic `20261005` | ticket **207276169** US100.cash short, fill 26791.53, initial stop 26835.523333, risk 43.993333: "the market has to reach **26747.537**, **1 times** the 43.993333 this trade carries from its fill" (08:31:32Z) |
| ftmo-3 | none stated, so `2 / 3 / 3` | `grid full`, `r_multiple 5`, magic `20261006`, `blind true`, `reentry level` | ticket **207265063** BTCUSD short, fill 48197.45, initial stop 48487.754, risk 290.304: "the market has to reach **47616.842**, **2 times** the 290.304 this trade carries from its fill" (08:26:30Z) |

So the one thing decision A asked about is the figure the lane already runs. Lane 2's floor is at **1x** the risk
this trade carries from its own fill, not 2x, and its row states the trailing distance as `trail_behind_r: 1.5` -
**1.5R of the lane's own R**, which is the distance the owner approved on 2026-12-07, and not half of lane 1's 3R
price distance. The approved figure and the running figure are the same figure.

One thing this table does **not** show: a stop that a trail has moved. All three stop rows this morning read
`decision=keep`, and each says why - the market had not yet reached the trade's own trigger:

- lane 2's short needs the ask at 26747.537 and had been as low as 26764.23;
- lane 3's short needs the ask at 47616.842 and had been as low as 47717.41.

So the trail's activation and its distance are proven this morning by the row each lane runs and the arithmetic in
its own stop row, and not yet by a live amendment. That is the observation §7 keeps open.

## 3. What the lanes held and did this morning

Read from each terminal's snapshot, not from the tool's opinion:

| lane | account | at 08:30Z to 08:35Z | the tick's own status |
| --- | --- | --- | --- |
| ftmo-1 | `***614`, FTMO-Server, balance 10,315.56, 0 positions, 0 orders | flat | `nothing_to_place`, `entries_today 0` |
| ftmo-2 | `***841`, FTMO-Server3, balance 9,986.42, 1 position, 0 orders | short US100.cash 0.01 at 26791.53, stop 26835.52, target 26652.31, opened 07:52:07Z | `nothing_to_place`, `entries_today 1` |
| ftmo-3 | `***584`, FTMO-Server3, balance 9,874.98, 1 position at 08:30:21Z then 0 positions and 1 order at 08:35:21Z | short BTCUSD 0.01 at 48197.45, stop 48487.75, target 46741.91, opened 07:01:02Z; by 08:31:33Z a **buy limit 207296704** BTCUSD at 48196.78, stop 47905.81, target 49651.65 | `placed`, `entries_today 1` |

Each lane held **one** thing per market at a time: lane 2 one position and no order, lane 3 one position and then one
order (the blind lane re-selected after that position left), lane 1 nothing. That is the model's one-trade-per-market
gate as the pages describe it.

## 4. The session window

All three lanes' `caps` blocks agree, and they are the same reading three times:

```text
trade_day 2026-12-07   basis london-05:00   start_hour 5   timezone Europe/London
window   2026-12-07T05:00:00.000Z  ->  2026-12-08T05:00:00.000Z
```

05:00 to 05:00 in London, resolved from the calendar (winter, so 05:00Z), on the lane, on the target-already-reached
check and on the retirement that check can trigger (SOP page 23). The three `caps` blocks agree line for line, so no
lane is reading a different trading day from another, and each reports its own `entries_today` beside the window - a
count, not a limit. The same blocks state `max_per_day: null`, `expire_minutes: null` and `capped: false`, which is
the runtime half of §7.2's answer to decisions B and C.

## 5. The code each lane runs

| lane | `code.sha256` | `git_blob` | `checkout_head` | identity checked |
| --- | --- | --- | --- | --- |
| ftmo-1 | `c7c62987895b…` | `0515ad9f…` | `411d141a` | `false` |
| ftmo-2 | `c7c62987895b…` | `0515ad9f…` | `e3406286` | `true` |
| ftmo-3 | `c7c62987895b…` | `0515ad9f…` | `e3406286` | `true` |

The same trader file on all three lanes, byte for byte, and the two heads that have carried it since the deployment
of 2026-12-06. Lane 1's `identity_checked: false` is not a change: its registration carries no `--expect-identity`,
which is the state recorded on 2026-11-14 (`FTMO3_HOST_PREP_20261114.md`, the lane-by-lane table: lane 1 "no",
lanes 2 and 3 `--expect-identity`), because lanes 2 and 3 were armed later and the guard was part of arming them.

## 6. The cTrader copier

The copier is a **relay**, not a fourth model: it watches FTMO 1 and mirrors that account's own orders, stops and
targets onto one cTrader account. It therefore fails a conformance check in exactly two ways - by inventing
something lane 1 did not do, or by failing to carry something lane 1 did. Both are counted in the published
document, over a 30-day window from 2026-11-07.

| what it states | the reading at 08:50:22Z |
| --- | --- |
| read-only | `read_only: true`, `order_functions_called: false` ("no order function is called to build this document") |
| connection | connected, account `42585819`, broker `ftmo`, **environment `demo`**, USD, 1:100, hedging |
| source | FTMO account 1, `***614`, probed 08:49:21Z, **0 positions seen** |
| cadence | `copier-20261124.1`, mode `live`, one `--once` poll every 60s by Task Scheduler, last poll 08:49:21.724Z, heartbeat `ok` 61s old |
| tasks | `\ctrader-copier-poll` Ready, last result 0, next 08:42:17; `\ctrader-copier-dashboard` Ready, last result 0, next 08:50:17 |
| destination exposure | balance 23,546.40, 0 open positions, 0 pending orders, 74 closed trades |
| the mapping store | 80 rows, one per source ticket, the dedupe key |
| **differences** | **0** - missing copies 0, orphaned mappings 0, unresolved pending 0, unattributed closes 0 |
| rejections | 0 |
| unattributed trades | 0 (net 0) |

Its own eight conformance rows, by state, read again at 14:20:23Z the same day:

- **broker_observed** (6): copying a filled source position - `#63137501` US100.cash sell 0.01 lot from source
  `314207735`, observed at 14:20:22.640Z, which is the row that read `awaiting_live_proof` in the morning read; size
  conversion through the destination contract; the stop carried at entry; copying a resting source order (named
  EURUSD, XAUUSD and BTCUSD limits); cancelling a resting source order (twelve named cancellations in the copier's own
  history); a full close after a source exit (named destination positions with dates and nets, from named source
  tickets).
- **tested** (2): amending a stop or target after the copy, and a partial close on the source. Both are exercised on
  fixtures through the adapter, and the copier says in its own words that no source trail has moved a copy yet and
  that no partial close has happened at the source.

In the model's terms: the relay adds no entry, no stop rule and no target of its own, so it cannot diverge from the
approved rules by deciding something - only by carrying something wrong or by carrying nothing. The one live proof
still owed is a filled copy whose stop is **amended** by a lane-1 trail move.

**Equal stops do not mean equal money, and this was measured rather than assumed.** Joining the destination's 74
closed trades to the source tickets in `data/live-trading.json` gives 60 copies whose source trade is inside the same
14-day window: source net **-164.47**, copy net **-165.81**, a total difference of **-1.34**. Per trade the copy came
out between **-1.06 and +1.22** of its source (median -0.03; 41 worse, 12 better, 7 identical). The stops, targets and
sides match; the difference is the destination's own fill, its spread and its contract, which is why the relay is
verified as a copier and never described as reproducing the source's net.

## 7. The four traders, the ticket one of them closed, and the limits still owed

### 7.1 Ticket 207265063: a stop-out with slippage, not a mystery

The morning read left this one open, and it was reading the wrong minute. The position was compared against the ask
at **08:26:30Z** (48,123.07) and a best price from earlier in the session (47,717.41), and neither explained an exit.
The terminal's own history, read back through the published snapshots, does explain it:

| fact | value | where it comes from |
| --- | --- | --- |
| instrument, direction | **BTCUSD, sell 0.01 lot** | `closed_trades` in `data/live-trading.blind.json` |
| entry | **48,197.45** at **07:01:02Z** (07:01 London) | entry deal `193484046` |
| exit | **48,556.21** at **08:30:57Z** (08:30 London) | exit deal `193511136` |
| net result | **-3.91** (-3.59 price, -0.32 commission) | two deals only: no partial, no close-by |
| stop in force | **48,487.75** - the original, never moved | order history; the tick's 08:26:30Z row reads `decision=keep` |
| target | 46,741.91, i.e. 4,741 points below the exit | the same row |
| what the market did | the M5 bar starting **08:30:00** traded **48,261.06 - 48,536.64**, closing 48,532.79 | `instruments.BTCUSD.m5.bars`, in the 08:40:21Z and 09:00:21Z snapshots |

So the price crossed the stop inside the minute the position closed, and the exit printed **68.46 above the stop**
(19.57 above that minute's highest bid): the signature of a stop executed into a fast rally, not of a target, a
cancellation or a rule. The lane's next trade, which closed at 10:03:05Z at 47,904.85 against a 47,905.81 stop, is the
same mechanism in a quiet minute - a one-point stop-out.

The trader did not close it, and that is checked rather than assumed: `close_requests.taken` is `null`, the
invalidation sweep reviewed **0** rows and closed **0** in every tick around the close, and the state file's `closes`
and `moves` are zero for the day. The target was never approached, so it was not a target. What remains is the
broker's stop, filled with slippage - the only mechanism the record supports.

**What is not proved:** that the exit deal carries `reason = SL`. The publisher reads the stop and target from the
position's order history but stores only the *entry* deal's comment, so an exit deal's own comment (`[sl 48487.75]`,
or nothing for a hand-close at market) is dropped before publication, and a manual close during the same spike would
print the same price. The fix is one line in `tools/mt5-bridge/live-trading-snapshot.py` - carry `exit_deal.comment`
and `exit_deal.reason` beside the fields already there - which is an evidence improvement rather than a rule change,
so it belongs to the next scheduled bridge deployment, not to this documentation pass.

### 7.2 Effective rules, runtime, broker evidence and the gap, trader by trader

Read this morning and again on the 14:20Z publications. "Rules" is what each trader's configuration and heartbeat
state; "runtime" is what the scheduled loop reported doing; "broker" is what an account, an order or a deal shows
rather than what a file claims.

| trader | rules verified | runtime verified | broker actions confirmed | remaining gap |
| --- | --- | --- | --- | --- |
| **FTMO 1** (`***614`, `C:\live-trading\runtime`) | `grid full`, `r_multiple 5`, rungs `2 / 3 / 3` of the trade's own R, `reentry sequence`, `require_deviation`, `session_expiry false`, magic `20261004`, 05:00-05:00 London | 300 s ticks, `code.sha256 c7c62987…` on head `411d141a`, `expire_minutes null`, `max_open null`, `max_per_day null`, `capped false`; one US100.cash short held at 26,652.03, stop 26,707.27 | entries, fills, stop amendments, cancellations and invalid-fill closures all seen on this account; the relay copies them | no lane-1 fill has travelled 3R for the trail to step, so no trail amendment exists for the copier to carry |
| **FTMO 2** (`***841`, `C:\ftmo2`) | `grid half`, `r_multiple 3`, rungs `1 / 1.5 / 1.5` of its own R (decision A), `reentry sequence`, `--expect-identity`, magic `20261005` | 300 s ticks, same `sha256`, head `e3406286`, `expire_minutes null`, `max_per_day null`, `capped false`, `entries_today 1`; this morning's row read `1 times` the fill-based risk, not 2 | one fill (ticket 207276169, US100.cash short, fill 26,791.53, initial stop 26,835.523333) and its stop row | no FTMO 2 fill has reached 1.5R, so the 1.5R distance is a value the lane runs, not yet an action it has taken |
| **FTMO 3 blind** (`***584`, `C:\ftmo3`) | `grid full`, `r_multiple 5`, lane-1 defaults `2 / 3 / 3`, `blind true`, `reentry level`, `session_expiry true`, magic `20261006`; direction from whichever line completes its three legs | 300 s ticks, same `sha256`, head `e3406286`, `expire_minutes null`, `max_per_day null`, `capped false`, **`entries_today 4`** - four entries in the London day and no gate closed, which is decision C's runtime answer | the short in §7.1 closed at its stop with slippage; a re-selection placed buy limit 207296704, which then filled and closed at its own stop at 10:03:05Z | `reason = SL` on §7.1's exit deal is not published (§7.1); a stop-out **with slippage** is now seen, a trail move is not |
| **cTrader relay** (`42585819`, demo) | mirrors FTMO 1 only: size conversion, protection carried at entry, amendments sent only on a difference, cancellations followed, source closures followed; no entry, stop or target of its own | 60 s polls (`\ctrader-copier-poll`, last result 0), heartbeat `ok`, `read_only true`, `order_functions_called false`, **0 differences**, 81 mapping rows | resting-order copies, cancellations, full closes after source exits, and at 14:20Z a **filled position copy** (`#63137501` from source `314207735`) | an end-to-end stop **amendment** is fixtures only; equal stops are not equal money (60 matched tickets: source -164.47, copy -165.81) |

Both decisions this audit used to leave open are answered by the same table: **no order carries a timed expiry**
(`expire_minutes: null` on all three lanes, and `--blind` refuses the flag), and **no lane caps its entries in a day**
(`max_per_day: null`, `capped: false`, four entries in one London day on lane 3 with nothing withheld).

### 7.3 The four limits still owed

These are observations, not decisions, and none of them blocks anything.

1. **A trail actually moving a stop.** All three stop rows read `keep` and no position has reached its trail trigger
   (§2, §7.2). Lane 3 has now shown a stop-out with slippage, which is the exit path, not the trail.
2. **The FTMO 2 distance exercised.** The row that carries 1.5R matches the approved figure (§2); no FTMO 2 trade has
   travelled far enough for the trail to step.
3. **The relay's live proof of a stop amendment.** Six behaviours are `broker_observed`, the amendment and the partial
   close are `tested`; a filled copy is now observed, an amendment is not.
4. **An exit deal's own reason, published.** The one datum that would let §7.1 be attributed from files alone rather
   than from price and process state.

Re-read at 20:10Z for the approved-rule comparison (§8): item 3 has partly closed - the copier's own stop/target
amendment is now `broker_observed` (§8.3), while a trail-driven one is still owed - and items 1, 2 and 4 stand
unchanged (§8.4).

Anything about edge, net return or readiness is outside this audit: the balances date the read and are not a result.

## 8. The approved-rule comparison of 7 December 2026, at 20:10Z

This is the read the approval asked for: once the owner approved v1.9 (central SOP §4.11), one final comparison of
the **approved rules** against the **deployed code**, the **effective configuration** and the **scheduled runtime**,
trader by trader. Nothing here decides a rule; it states whether the approved rule and the running one are the same
rule. Sources: `config/live-trading-lanes.json`, the trader's own constants, each lane's published heartbeat
(19:56:30-32Z, produced on the host `vmi3697641`), the lane publisher's 20:00:55Z read, and the copier's 20:10:22Z
read. The deployed blob was compared with the repository: `git rev-parse origin/main:scripts/run-live-trading-trader.js`
= `0515ad9fac4e57efe785153aef774797b95863ed`, which is the `git_blob` every lane reports.

| trader | the approved rule, in its own terms | deployed code | effective configuration + scheduled runtime | verdict |
| --- | --- | --- | --- | --- |
| **FTMO 1** (`***614`) | full grid, target the next marked line, stop one fifth (5R to target); floor at 2R, trail from 3R, distance 3R of the trade's own R; +$0.25 net-after-costs floor; direction from the live Layer 1 call; sequence gate over the session; 05:00-05:00 London; one trade per pair, one order per confirming candle; no timed expiry, no daily cap; a reached target retires the set-up; an invalidated set-up that fills is closed at the market | `c7c62987…` on head `411d141a`, blob `0515ad9f…` = `origin/main`; `BREAKEVEN_R_MULTIPLE 2`, `TRAIL_FROM_R_MULTIPLE 3`, `TRAIL_BEHIND_R 3`, `MIN_BREAKEVEN_NET 0.25`, `DEFAULT_EXPIRE_MINUTES null`, `DEFAULT_MAX_OPEN null`, `DEFAULT_MAX_PER_DAY null` | row `rungs 2/3/3`, `grid full`, `r_multiple 5`, `reentry sequence`; heartbeat `require_deviation true`, window `session`, `session_expiry false`, magic `20261004`, `expire_minutes null`, `max_open null`, `max_per_day null`, `capped false`, `entries_today 2`, `trade_day_basis london-05:00`; one position held (`ours: 1`) - US100.cash short 0.01 at 26,377.88, stop 26,432.45, target 26,102.67, which is 5.04R of its own risk | **matches** |
| **FTMO 2** (`***841`) | the same rule on the half grid: target a level or the midpoint, stop one third (3R to target); floor at 1R, trail from 1.5R, distance 1.5R of its own R; the same `+$0.25` floor and the same size; FTMO 1's gate and window; no cap, no expiry | the same file, head `e3406286`, same blob | row `rungs 1/1.5/1.5`, `grid half`, `r_multiple 3`, `reentry sequence`, `--expect-identity`; heartbeat `identity_checked true`, `reentry sequence`, window `session`, `session_expiry false`, magic `20261005`, caps all `null`, `capped false`, **`entries_today 4`** with nothing withheld, one position held | **matches** |
| **FTMO 3 blind** (`***584`) | no call: the side is whichever three-leg pattern completes at either watched line; full grid 5R; lane 1's stop management (2 / 3 / 3); every exit ends the pair, two new lines and a fresh pattern; the reading expires at the end of the trading day; no cap, no expiry | the same file, head `e3406286`, same blob | row states no rungs, so the trader's defaults apply (`2/3/3`); heartbeat `blind true`, `rule blind`, `call_read none`, `reentry level`, window `exit`, `session_expiry true`, magic `20261006`, caps all `null`, `capped false`, **`entries_today 8`**, three positions held | **matches** |
| **cTrader relay** (`42585819`, demo) | copies FTMO 1 only, one copy per source position, duplicates refused; size converted through the destination contract; protection carried; amendments sent only on a difference; cancellations and closures followed; no entry, stop or target of its own | relay and harness, not a trader: `copier-20261124.1`, one `--once` poll every 60 s | `read_only true`, `order_functions_called false`; source `***614` probed 20:09:22Z with 1 position seen; destination demo, balance 23,546.88, 1 open copy, 76 closed; heartbeat `ok` 60 s; **84 mapping rows, 0 differences, 0 rejections, 0 unattributed**; the open copy `#63171280` (source `314375105`) carries stop 26,432.45 and target 26,102.67 with the amendment accepted 19:43:22.732Z | **matches** |
### 8.1 What the comparison found

**No rule is running differently from the approved rulebook.** Decisions B and C are the runtime's own state rather
than a change: `expire_minutes`, `max_open` and `max_per_day` are `null` on all three lanes, `capped` is `false`, and
lane 3 entered eight times in one London day with no gate closed. The 05:00-05:00 window is the same reading three
times, and `entries_today` sits beside it as a count rather than a limit. The copier adds nothing and omits nothing
inside its 30-day window.

**One mismatch, and it was copy rather than code.** The **Live Trade Logic** tab carried a card headed *One thing is
out of step on this machine*, saying the task registered on 2026-10-05 still enforced `--max-open 1` - one working
ticket across all four markets. That has not been true since lane 1 was re-registered on 2026-11-22 without the flag
([`TRADER_COVERAGE_NO_DAILY_CAP_20261122.md`](TRADER_COVERAGE_NO_DAILY_CAP_20261122.md) §6), and every heartbeat since
reports `max_open: null`. The card now states that record instead of a mismatch, and the tab's own test asserts the
corrected wording. Two further stale statements were corrected in the documents: page 26 of the illustrated copy still
said FTMO 2's session-wide window was not yet deployed (it has been since 2026-12-06), and central SOP §1 still
described lane 2's gate as `--reentry-crossing` and every lane's deployed trader as `63aac364…`.

**Nothing was deployed, and nothing needed to be.** The deployed trader's blob is the blob `origin/main` holds, so a
redeploy would have copied an unchanged file onto three live lanes.

### 8.2 What was re-run to hold this

| suite | result |
| --- | --- |
| `tests/live_trade_logic_tab.browser.test.js` | 5/5 - the approved link, the tag, the four answers, the corrected machine-state card, the read-only anchor, and the layout from 1440 px to 390 px |
| `tests/live_trading_{trader,lane_rungs,post_fill,blind_lane,session_boundary,effective_config,invalidation_race,deviation_sequence}.test.js` | 234 tests, 233 pass, 1 fail: *without `--require-deviation` the first approach from below still places*, which fails identically on a clean `origin/main` worktree with the same eight files in one run (order-dependent fixture state, not a regression) and passes 86/86 when its own file is run alone |
| the build guards | the approved PDF built from its own source with `problems: []`, 34 pages, 33 charts, every chart drawn, no page running into its footer |

### 8.3 One live proof moved since the morning read

Row 4 of the morning's eight (§6) read *amending a stop or target after the copy* as `tested` on fixtures. It is now
**`broker_observed`**: mapping `#63171280` records the amendment the broker accepted at 19:43:22.732Z. That is the
copier applying and then correcting the protection on a filled copy; it is **not** a stop moved by a lane-1 trail step,
because no lane-1 fill has travelled 3R. The distinction is the one §7.3.3 kept: a lane-1 trail step carried end to end
is still owed.

### 8.4 Pending operational evidence, not open questions

None of these keeps the implementation milestone open; each is an observation the first natural case will supply.

1. **A live stop moved by a trail** - FTMO 1 at 3R or FTMO 2 at 1.5R of its own risk. Every stop row so far reads
   `keep` (§2), and the arithmetic is pinned by tests.
2. **A live exit at the small-profit floor** - the level has been computed on live positions, but no trade has been
   seen leaving at it, so realised net after costs stays unproved (illustrated copy, page 34).
3. **A relay amendment caused by a lane-1 trail step** - the copier's own stop/target amendment is now observed
   (§8.3); a trail-driven one is not.
4. **An exit deal's own `reason`** - `tools/mt5-bridge/live-trading-snapshot.py` still stores only the entry deal's
   comment, so §7.1's stop-out is attributed from price and process state rather than from the deal's own field. The
   fix is an evidence improvement for the next scheduled bridge deployment, not a rule change, and it is deliberately
   out of scope here.

## 9. How to read it again

The same readings, without writing anything:

```powershell
# each lane's own settings, session window and code identity
Get-Content C:\live-trading\runtime\tmp\live-trading-trader-status.json -Raw | ConvertFrom-Json | Select-Object -ExpandProperty strategy
# what the terminal holds, from the feed's own snapshot
Get-Content C:\ftmo2\data\live-trading.json -Raw | ConvertFrom-Json | Select-Object -ExpandProperty positions
# the stop rows behind the rungs, from the runs' own log
Select-String -Path C:\ftmo2\tmp\live-trading-trader.log -Pattern '"stops"' | Select-Object -Last 1
# the copier's published answer
git show origin/main:data/live-ctrader-copier.json
```

The rungs are compared against `config/live-trading-lanes.json` in this repository, which is the row each lane is
registered from - not against the SOP pages, which describe it.
