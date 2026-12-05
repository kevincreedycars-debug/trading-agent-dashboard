# The breakeven floor is the trade's own costs and +0.25, with no execution allowance (2026-12-05)

Owner's instruction, 2026-12-05, on the floor the 2026-12-03 change had put on all three lanes: *"For our USD
accounts, the breakeven stop must target at least +$0.25 net profit (25 US cents) after all applicable trade costs.
For another account currency, use +0.25 in that account currency. There must be no additional fixed 20-point, pip or
basis-point allowance in the breakeven stop calculation."* The rest of the instruction - preserve every lane's
activation and trailing rules, never loosen a stop, respect the broker's own constraints, do not open a test trade -
is answered section by section below.

Status, 2026-12-05: the code and the page are corrected and committed; the three lane checkouts have **not** been
re-copied, because this session ran on a machine that has no `C:\live-trading`, `C:\ftmo2` or `C:\ftmo3` (its own
`LiveTrading*` tasks are disabled). Live broker verification is therefore **pending**, exactly as it was for the merge
this corrects: `stops.reviewed` is 0, no `modify` carrying the floor has been sent, and no test trade was opened.

## 1. What changed in the calculation

| | before (2026-12-03) | now (2026-12-05) |
| --- | --- | --- |
| the sum | `+0.25` + round-trip commission + negative swap + **20 points** of execution allowance | `+0.25` + round-trip commission + negative swap |
| the constant | `MIN_BREAKEVEN_NET = 0.25` **and** `BREAKEVEN_SLIPPAGE_POINTS = 20` | `MIN_BREAKEVEN_NET = 0.25` only |
| the published costs | `{commission, swap, slippage, min_net, total, commission_source}` | `{commission, swap, min_net, total, commission_source}` |
| an unstated fee | counted as `0` and named in the move's reason | **refused**: no level is written and the stop stays |
| a pair priced in another currency | measured as if it were the account's own | **refused** when the snapshot states a different `currency_profit` |

`scripts/run-live-trading-trader.js`: `BREAKEVEN_SLIPPAGE_POINTS` is deleted from the constants and from the module's
exports; `breakevenFloor()` loses its `slippagePoints` parameter and its `slippage` term, gains `commissionObserved`
and `accountCurrency`, and now rounds the requirement up to the first whole step of the symbol's grid, writes it on the
symbol's own digits, and re-checks the written level so the money it leaves can only be more than the floor and never
less. The entry the level is measured from is still the terminal's own `price_open` - the actual fill - and the volume
is still the position's own remaining volume.

What deliberately did **not** change: the 2R activation, the 3R trail and its 3R distance, one amendment per position
per run, never behind the stop already standing, never at or past the target, the top-up of a stop that stands behind
this trade's floor, the trail being floored by it, and the order tool's own execution settings - `--deviation 20`
(a market order's slippage tolerance) and the symbol's `stops_level` (where a stop may stand at all) - which are
execution settings rather than part of this number.

## 2. One worked example, gross profit, costs and net profit

The trader suite's own fixture, and the same arithmetic the live accounts produce:

- BTCUSD, 0.01 lot, filled at **84500**, `point 0.01`, `contract_size 1`. One point is worth 0.01 of money at this
  size, and the account's own closed trades state a **0.25** round trip on 0.01 lot (the entry deal's fee plus the exit
  deal's, summed into one row by the snapshot).
- Requirement: `+0.25` to keep + `0.25` of commission + `0.00` of swap = **0.50** of money = **50 points**.
- The level is **84550**. Gross at that level: `(84550 - 84500) × 0.01` = **+0.50**. Costs: 0.25 of commission, and the
  swap is 0 with no allowance added. Net: **+0.25**. The entry-level stop it replaces would have netted **-0.25**.
- On the live account's own numbers, the 0.01-lot EURUSD pair whose every closed trade states a 0.06 round trip:
  `0.25 + 0.06 = 0.31` of money at 1,000 a price unit = **31 points**, so a fill of 1.25 is held at **1.25031**
  (gross `+0.31`, costs 0.06, net **+0.25**). Under the removed allowance the same level was 1.25045 - 45 points.
- A short is the mirror image: the same money, the level below the fill, rounded away from the entry.

## 3. Why the fee cannot be double counted, and why a missing one is refused

The snapshot builds each closed-trade row by summing the commission booked on the *in* deals and the *out* deals
(`tools/mt5-bridge/live-trading-snapshot.py`, `commission = sum(... sides["in"] + sides["out"])`), so one row is one
round trip. `roundTripCommission()` divides that by the row's own volume and takes the median per lot, then multiplies by
**this** position's volume: the entry fee and the exit fee, each once. Nothing adds the row's swap a second time either
- the floor reads the swap off the open position (`row.swap`), which is the financing that position has actually
accrued.

An unstated fee is a different thing from a zero fee. A stated `0.00` is a measured zero and the level is written from
it (the index books no commission at all on these accounts). A pair whose records state no commission at all has no
readable fee, so `breakevenFloor` refuses: *"no closed BTCUSD trade states a commission, so the fee this exit pays is
not known here - and a floor that counted an unknown fee as nothing would leave less than the +0.25 it is meant to
keep"*. The stop keeps whatever protection it has and the next run asks again. All four pairs on all three accounts
already carry commission records - read from the published snapshots on 2026-12-05: BTCUSD, EURUSD, XAUUSD and
US100.cash on `data/live-trading.json` (74 closed trades), `data/live-trading.account2.json` (85) and
`data/live-trading.blind.json` (143) - so this refusal is a guard rather than a live obstacle.

## 4. The page, published and read back

`index.html` carries `script.js?v=20261205-breakeven-net`, and the published page was read back cache-busted from
`https://kevincreedycars-debug.github.io/trading-agent-dashboard/` after the push (`74d5e837`):

| read | result |
| --- | --- |
| `index.html` | HTTP 200, 37,817 bytes; the script tag it serves is `script.js?v=20261205-breakeven-net` |
| `script.js` | HTTP 200, 1,216,228 bytes |
| `Breakeven targets at least +0.25 in the account currency after all applicable trade costs` | 1 occurrence |
| `Slippage or a gap at the exit can still take the realised result` | 1 occurrence |
| `still leaves 25 cents after the round-trip commission` (the allowance's own wording) | 0 occurrences |

Both requests carried a fresh query string, so the bytes checked are the ones a visitor with a cold cache receives.
The page's stop step now reads, in full: *"…once the trade has run to twice the risk it was placed with it goes to
breakeven - a step past the entry rather than the entry itself. Breakeven targets at least +0.25 in the account
currency after all applicable trade costs: the round-trip commission the account's own records state for the pair (the
entry fee and the closing fee), plus any swap the position has already paid, with the level rounded a tick further in
the trade's favour so it cannot land short and with no fixed allowance of points added on top - the worst it can do
from there is that small profit. Slippage or a gap at the exit can still take the realised result either side of the
figure: the level is placed so the costs and the quarter are covered, not so the fill is guaranteed. Once the trade
has run to three times that risk it follows the market instead…"* The GitHub Pages builds API answers 404 for this
repository, so the served assets are the evidence rather than a build record.

## 5. Tests, and what each one holds down



`node --test tests/live_trading_trader.test.js` **84 of 84**. The floor's own cases, in the one test that owns them:
a long and a short at 0.2 of commission and 0.05 of swap (total 0.25, level 84550, net exactly 0.25); a bigger size
(0.03 lot, 0.15 of fee, requirement 0.40, level 84513.34 - the first step past 13.33 points); a requirement that does
not land on the grid (EURUSD, 0.4633 of money, 46.33 points, written at 1.25047 and netting 0.26); a swap the position
has earned not counted as income; a **stated zero** measured (level 84525); an **unstated fee refused** with no costs
published; a pair priced in another currency refused and the same currency measured; the contract size, the volume, the
grid and the side each refused in their own words; the fee read from three closed trades with the median chosen and
another pair's fee excluded; and the broker's own distance guard unchanged. Beside it: the 2R rung reading the fill,
the top-up of a stop standing at the entry, a stop already **ahead** of the floor left exactly where it stands (no
`new_stop`, nothing sent - the owner's "never loosen" rule), the trail floored by the level, the same level under
`ORDER_MAGIC` and `HALF_LANE_MAGIC`, and an armed run whose `modify` carries `--stop-loss 84575` from a 0.4 fee plus a
0.1 swap.

`node --test tests/live_trading_lane_isolation.test.js` **13 of 13**, with the fixture stating GBPUSD's own round trip
(0.06 on 0.01 lot): the 2R move is 1.25031, the +0.25 and the 0.06 and nothing else.

`node --test tests/live_trading_lane2.test.js` **9 pass, 10 fail - the same 10 failures this file has on `main` before
this change** (clock-and-fixture cases: the crossing and re-entry window tests that read the wall clock). Its breakeven
case passes and now reads **102.5** on the index at 0.1 lot, from the 0.00 commission that account actually books, with
lane 2's own 2R trigger and half-grid R untouched.

`node --test tests/live_trade_logic_tab.browser.test.js` **5 of 5**: the page states *Breakeven targets at least +0.25
in the account currency after all applicable trade costs*, the number of cents is read out of the loop's
`MIN_BREAKEVEN_NET` rather than typed in, the words `20-point` are asserted **absent** from the step, the note that
slippage or a gap can take the realised result either side of the figure is asserted present, and the loop is asserted
to carry no `BREAKEVEN_SLIPPAGE_POINTS` at all.

**The full local suite** (`npm test`, 160 local test files) on the corrected tree: **1,649 tests, 1,601 pass, 43
fail** in 16 minutes. None of the 43 is in `tests/live_trading_trader.test.js`,
`tests/live_trading_lane_isolation.test.js` or `tests/live_trade_logic_tab.browser.test.js`, which pass in full, and ten
of them are `tests/live_trading_lane2.test.js`'s own known clock-and-fixture cases. The other thirty-three are in
suites this change neither reaches nor touches: the dashboard's build-tree and globe browser tests, the research
library, the l2l strategy module's half-grid and coverage readings, two artefact-reproduction tests and one readiness
artefact. The only shared files this commit changes are `script.js` (one string inside the Live trade logic data) and
`index.html` (a cache-buster), and none of those suites imports either, so a failure among them cannot be this
change's. What this record claims is the measured total above, not a comparison with an older tree: the previous
session's figure (49 of 1,315) was taken on a smaller tree a day of automated publishes ago and is not like-for-like.

## 6. Lane by lane: what is shared, and what is each lane's own

| | lane 1 `ftmo-1` | lane 2 `ftmo-2` | blind `ftmo-3` |
| --- | --- | --- | --- |
| activation of the first amendment | 2R of its own risk | 2R of its own risk | 2R of its own risk |
| trailing activation | 3R, then 3R behind the extreme | 3R, then 3R behind the extreme | 3R, then 3R behind the extreme |
| R | one fifth of entry-to-target (`--r-multiple 5`) | one third (`--r-multiple 3`) | one fifth (`--r-multiple 5`) |
| the floor | costs + 0.25, no allowance | the same function, the same constant | the same function, the same constant |
| identity | magic `20261004` | magic `20261005`, `--expect-identity` | its own magic, `--expect-identity` |
| management difference | a turned call also exits | none beyond its own grid | no call to turn: a position leaves on its stop or its target only |

FTMO1/blind parity is a property of the code path rather than a promise: `stopReview()` receives the lane only as a
magic filter, so the level is computed by one function from one constant, and the trader suite asserts both magics
return the same number. Lane 2's triggers are asserted unchanged by its own suite: the same 2R rung, its own R, its own
half-grid levels.

Never loosening an existing stop is two rules that survive the correction: the top-up only ever raises a stop that
stands *behind* this trade's floor, and the trail's `never behind where the stop already stands` check is untouched. A
stop placed under the old allowance sits *further* from the entry than the new floor does - 1.25045 against 1.25031 on
the EURUSD example - so it is already ahead of it and stays exactly where the terminal holds it. The `ahead` case in the
trader suite is that stop.

  deal's, summed into one row by the snapshot).
- Requirement: `+0.25` to keep + `0.25` of commission + `0.00` of swap = **0.50** of money = **50 points**.
- The level is **84550**. Gross at that level: `(84550 - 84500) × 0.01` = **+0.50**. Costs: 0.25 commission (the swap
  is 0, and no allowance is added). Net: **+0.25**. The entry-level stop it replaces would have netted **-0.25**.
- On the live account's own numbers, the 0.01-lot EURUSD pair whose every closed trade states a 0.06 round trip:
  `0.25 + 0.06 = 0.31` of money at 1,000 a price unit = **31 points**, so a fill of 1.25 is held at **1.25031**
  (gross `+0.31`, costs 0.06, net **+0.25**). Under the removed allowance the same level was 1.25045 - 45 points.
- A short is the mirror image: same money, level below the fill, rounded away from the entry.

## 3. Why the fee cannot be double counted, and why a missing one is refused

The snapshot builds each closed-trade row by summing the commission booked on the *in* deals and the *out* deals
(`tools/mt5-bridge/live-trading-snapshot.py`, `commission = sum(... sides["in"] + sides["out"])`), so one row is one
round trip. `roundTripCommission()` divides that by the row's own volume and takes the median per lot, then multiplies
by **this** position's volume: entry fee, exit fee, both once. Nothing adds the row's swap a second time either - the
floor reads the swap off the open position (`row.swap`), which is the financing that position has actually accrued.

An unstated fee is a different thing from a zero fee. A stated `0.00` is a measured zero and the level is written from
it (the index books no commission at all on these accounts). A pair whose records state no commission at all has no
readable fee, so `breakevenFloor` refuses: *"no closed BTCUSD trade states a commission, so the fee this exit pays is
not known here - and a floor that counted an unknown fee as nothing would leave less than the +0.25 it is meant to
keep"*. The stop keeps whatever protection it has and the next run asks again. All four pairs on all three accounts
already carry commission records - read from the published snapshots on 2026-12-05: BTCUSD, EURUSD, XAUUSD and
US100.cash on `data/live-trading.json` (74 closed trades), `data/live-trading.account2.json` (85) and
`data/live-trading.blind.json` (143) - so this refusal is a guard rather than a live obstacle.

## 7. Broker-confirmed amendments

**None, and none can be reported from this session.** A stop amendment is broker-confirmed only when a live position
naturally reaches its 2R rung and the tool's `modify` comes back `TRADE_RETCODE_DONE` with the stop the run asked for,
read back from the account. No position is open on any of the three lanes in this checkout, `stops.reviewed` is 0 in
every published heartbeat, and no test trade was opened to manufacture one - the owner's instruction says not to. What
would close it is written down rather than implied: the next position on any lane that reaches twice the risk it was
placed with, read from that host's `tmp/live-trading-trader.log` (`stops.rows` carries `fill`, `breakeven_stop`,
`breakeven_net`, `net_at_held_stop`, `breakeven_costs`, `topped_up`; `stops.moves` carries the level sent and the
tool's answer) and from `tmp/live-trading-trader-state.json`'s `moves`. The published `data/live-trading-trader.<lane>.json`
is a heartbeat and carries no stop rows, so it is not the place to look.

## 8. Deployment, stated as what is pending

The corrected file is committed and pushed to `main` (commit `74d5e837`, sha256
`63aac36452a1d122b574b85d79ae761b8468012debc9a03590dc02c3325e9dc6`, 251,259 bytes, `MIN_BREAKEVEN_NET` reading five
times in it), which is the same route the 2026-12-03 floor took, and the page that states the rule is published from
`main` as well (§4). What has **not** happened is the copy into the three checkouts the lane tasks run in, because
those folders are on the VPS and this session ran without them:

| lane | task | checkout | file |
| --- | --- | --- | --- |
| `ftmo-1` | `LiveTradingTraderTick019` | `C:\live-trading\runtime` | `scripts/run-live-trading-trader.js` |
| `ftmo-2` | `LiveTradingTraderTick-ftmo2` | `C:\ftmo2` | `scripts/run-live-trading-trader.js` |
| `ftmo-3` | `LiveTradingTraderTick-ftmo3` | `C:\ftmo3` | `scripts/run-live-trading-trader.js` |

Until that copy is made the three lanes keep running the 2026-12-03 file (sha256 `33966df9…58`), which still carries
the 20-point allowance: the arithmetic on the account is unchanged, nothing is loosened, and no stop moves further than
the old rule allowed. The procedure is the one the 2026-12-03 deploy used, and the rollback is the same one-file
backup: keep each current file as `C:\live-trading\state\run-live-trading-trader.pre-net-floor-20261205.<runtime|ftmo2|ftmo3>.js`,
copy the committed `scripts/run-live-trading-trader.js` over the checkout's own, check `Get-FileHash` against the
committed blob, run `node --check`, and then read the next tick's `code.sha256` in each lane's
`tmp/live-trading-trader-status.json` - which is the only evidence that the running file is the committed one. That
read-back is the step this record leaves open, and it is named as open rather than assumed. In commands, once the
checkout has fetched `74d5e837`:

```powershell
# lane 1; repeat with C:\ftmo2\... .ftmo2.js and C:\ftmo3\... .ftmo3.js for the other two
Copy-Item C:\live-trading\runtime\scripts\run-live-trading-trader.js C:\live-trading\state\run-live-trading-trader.pre-net-floor-20261205.runtime.js
Copy-Item <checkout-at-74d5e837>\scripts\run-live-trading-trader.js C:\live-trading\runtime\scripts\run-live-trading-trader.js
Get-FileHash -Algorithm SHA256 C:\live-trading\runtime\scripts\run-live-trading-trader.js   # 63aac364…25e9dc6
node --check C:\live-trading\runtime\scripts\run-live-trading-trader.js
Get-Content C:\live-trading\runtime\tmp\live-trading-trader-status.json | Select-String code.sha256
```

## 9. What this record does not prove

- No live position has been stopped at this level, on either version of the rule: it is a tested function, not an
  observed fill, and `stops.reviewed` is 0 on all three lanes.
- The page is published; the loop the accounts run is not (§8). A published page is not a deployed trader.
- Slippage and gaps are not modelled, and the arithmetic does not pretend to: the level covers the costs and the
  quarter at the level itself, and a stop filled worse than its level can realise less. That is stated on the page in
  the owner's own terms.
- Nothing here is evidence of edge. Entries, targets, exits, the one-trade-per-market hold and the daily count are
  untouched; what moves is a stopped-out winner's worst case, from a small loss to a small gain.

