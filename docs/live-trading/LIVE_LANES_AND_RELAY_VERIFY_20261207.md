# The three lanes and the cTrader relay, read against the approved model

**2026-12-07, 08:30Z to 08:41Z, read-only.** The owner asked whether the three live FTMO lanes and the cTrader
copier still do what `TRADE_MODEL_SOP.md` says they do, after decision A was answered. This is that reading, taken
from each host's own records. Nothing was sent, placed, amended, cancelled, closed, deployed or rebuilt to produce
it: every command read a file, and no order function was called.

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
count, not a limit, which is what decision C still asks about.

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

Its own eight conformance rows, by state:

- **tested** (4): size conversion through the destination contract; the stop carried at entry; amending a stop or
  target after the copy (only a difference is sent, and as protection rather than as an entry); a partial close on
  the source.
- **broker_observed** (3): copying a resting source order (named EURUSD, XAUUSD and BTCUSD limits the copier placed);
  cancelling a resting source order (named cancellations in the copier's own history); a full close after a source
  exit (named destination positions with dates and nets, from named source tickets).
- **awaiting_live_proof** (1): copying a filled source position - "no copy is open on the destination in this read".
  The last copy to close was `63094571` BTCUSD, opened 2026-12-06T07:15:17.181Z and closed 09:53:16.942Z; lane 1 has
  been flat since, so there has been nothing to copy this morning.

In the model's terms: the relay adds no entry, no stop rule and no target of its own, so it cannot diverge from the
approved rules by deciding something - only by carrying something wrong or by carrying nothing. This morning it
carries nothing because there is nothing, and its difference count of zero says that rather than leaving it to
silence. The one live proof still owed is a filled copy whose stop is **amended** by a lane-1 trail move; the
amendments so far are fixtures, and the copier says so in its own words.

## 7. What this audit does not establish

1. **Who closed lane 3's BTCUSD short, and when.** Ticket 207265063 was on the account in the 08:26:30Z run
   (`positions reviewed=1`) and gone by the 08:31:30Z run (`positions reviewed=0`). The trader did not close it: its
   journal holds only `status` rows between 08:26:32Z and 08:31:32Z (the 08:31:32Z row reads `pos_open=0`), and the
   state file's `closes` and `moves` are 0 for the day. Neither of the position's own exits is explained by the
   readings held - its stop was 48487.75 against an ask of 48123.07 at 08:35, and its target 46741.91 against a best
   price of 47717.41. **This is the one thing on the record that the audit cannot answer.** It is not a
   rule-conformance defect - nothing the trader was asked to do is missing - but it is a position that left the
   account by a route these files do not name, and the terminal's own history (or whoever was watching the account)
   is where it would show. Do not read it as a stop-out, a target or an invalid-fill closure.
2. **A trail actually moving a stop.** All three stop rows read `keep` and no position on any lane has reached its
   trail trigger (§2).
3. **The FTMO 2 distance being exercised.** The row that carries it has been read and matches the approved figure,
   but no FTMO 2 trade has travelled far enough for the trail to step. The distance is proven as a value the lane
   runs, not yet as an action it has taken.
4. **The relay's live proof of a copy and of a stop amendment.** Its own verification rows say
   `awaiting_live_proof` and `tested` (§6).
5. **Anything about edge, net return or readiness.** The balances are stated because they date the read, not as a
   result.

## 8. How to read it again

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
