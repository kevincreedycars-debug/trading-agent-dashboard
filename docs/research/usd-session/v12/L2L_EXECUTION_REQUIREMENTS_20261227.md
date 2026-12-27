# The L2L execution requirements: the level rule, the setup rule, and the five decisions still open

window 2024-12-02 to 2026-11-30 (521 sessions) · research only · `FOR_REVIEW` · written 2026-12-27

Conditions 3 and 4 of the USD 25-factor backtest are the two L2L mechanics tests. Both are **blocked**
(`data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json`), and condition 2 scores three of its four
markets because sealed dataset version 12 carries no BTC/USD series. This note answers three narrow questions about
that block and nothing else: how the level ladder reproduces historically without lookahead, which arming and
selection rules are already documented, and which rule decisions are genuinely still open.

Nothing here is a new source investigation, a new architecture review, an edge claim, a position or an order. The
sealed version 12 record, its seal record and the four-condition report are unchanged; anything these decisions
later produce is written to a separate execution artefact.

## 1. The level ladder, and how it reproduces without lookahead

**What the ladder is.** Two seed prices marked by hand on the dashboard chart, one ladder step apart. The distance
between them is repeated ten times below the lower seed and ten times above the upper one, giving **22 rungs** per
instrument. Every generated rung is pure arithmetic on the two seeds and carries the measurement that produced it
(`spacing_price`, `anchor_high`, `anchor_low`, `marked_at_utc`). The arithmetic lives in one module,
`lib/l2l_ladder.js` (`DEFAULT_STEPS = 10`, `readLevels`, `ladderStats`, `ladderAlert`, `ladderExtension`); the
writer that owns the document is `lib/l2l_levels_store.js` behind `scripts/l2l-levels-tool.js`
(`scripts/README-l2l-levels-tool.md`).

**What is reproducible, and what is not.** The derived rungs reproduce from the seeds alone. The seeds reproduce
from nothing: they are a judgement made on a chart on a date. So a backtest can never regenerate a past ladder from
price data - the only honest question is *did these lines exist before the session was traded*, and that question is
already answered in code:

| Piece | Where | Rule |
| --- | --- | --- |
| Archive of dated snapshots | `data/usd-layer1-backtester/level-snapshots/index.json` | each snapshot is verified against its indexed sha256; an edited snapshot is refused, not used |
| Loader | `backtester/lib/usd_layer1_backtester/level_snapshots.js` | `loadArchive`, `snapshotInForce(ordered, sessionStartMs)` |
| Eligibility | `backtester/lib/usd_layer1_backtester/level_provenance.js` | a session may be priced only by the latest archived snapshot whose stamp (and, where recorded, whose git commit) is **earlier than that session's 05:00 London start** |
| Session start | same file | `sessionStartMs(date)`: 05:00 Europe/London resolved to UTC (2026-10-05 is 04:00 UTC, BST) |
| Live file | same file | `data/l2l-levels.json` is re-marked in place, so it is a candidate for future sessions only and can never re-date a past one |

With the archive as it stands there is exactly **one** snapshot - `l2l-levels-2026-10-04T16-14-19Z.json`, stamped
2026-10-04T16:14:19Z, 22 rungs per instrument - so the first session it can price is **2026-10-05** and it prices
**41 of the 521 sessions in the window, 6 of them called**. The other 480 sessions opened before every mark that
exists; no arithmetic, and no approval, can give them a ladder after the fact. That gap is decision **D2** below.

Two consequences worth stating: a re-marked ladder never back-dates history (the comparison is against the session
start, not against a claim about the past), and the ladder a session is priced by is the last snapshot **before**
it, never a newer one - so building the as-of ladder is a lookup, not an inference.

## 2. The documented arming and selection rules

**The reclaim (arming).** One module states the rule as a backtest rule and names its sources:
`lib/layer1_backtesting/l2l_reclaim.js` (`RULE_VERSION = l2l-reclaim-backtest-v1`, `ESTABLISHED`, `RULES`,
`SOURCE_DOCUMENTS` = `docs/live-trading/STRATEGY_LIVE.md` §§10, 40-43, 46, 49,
`docs/live-trading/LIVE_L2L_BLIND_RULESET.md` §§4, 5, 7, `docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md` §§1-2,
`docs/live-trading/TRADE_MODEL_SOP.md` §4.8).

* **Three legs, closes only, M5 only, one symbol, one session.** Held (a closed M5 candle closes at least one grid
  point on the trade's own side), left (a later close at least one point beyond the line on the far side; several
  such closes are one excursion), reclaimed (a later close back on the trade's own side, at least one point past).
  The arming instant is that third close.
* **The session is 05:00 to 05:00 Europe/London** (owner decision, `TRADE_MODEL_SOP.md` §4.8; the blind ruleset's
  §4 note records the supersession from the Prague day).
* **What establishes nothing:** a wick, a close exactly on the line, a first crossing that was never held, a
  holding that was never left, and any two legs in two sessions.
* **The ticket:** a **limit at the reclaimed line**, placed after the arming close (the arming candle can never
  fill it); the target is the **next ladder line in the trade's direction**; the stop is that distance divided by
  the rule's multiple - **5 on the full grid, 3 on the half grid** - and a stop under one grid point is refused
  rather than widened; a target touched before the limit fills cancels the entry.
* **Conservative resolutions, declared not implied** (`walkEvent`): the stop is taken first on a candle that
  touches both, and a gap through the stop exits at the open.

**Selection (which lines may arm at all).** Two things are already documented and implemented:

* **One active setup per pair.** The live lane holds the two nearest original rungs (one above, one below) and
  re-selects only at the events listed in `LIVE_L2L_BLIND_RULESET.md` §4; it is one working ticket per instrument
  (owner, 2026-10-06). `l2l_reclaim.js` carries this as `ARMING_MODES = ["per_line", "first_per_pair"]` and states
  plainly that **both are implemented and neither is chosen** (`UNRESOLVED.one_active_setup_per_pair`).
* **The entry point.** `simulateReclaims({ session, candles, levels, point, rule, arming, lines, direction })`
  walks every event it is given and returns each path's outcome, R and cancellation reason; `sessionTape` cuts a
  tape to one 05:00-to-05:00 session and counts the bars it dropped either side, so the window is provable.

**The second implementation, and why both still exist.** `lib/layer1_backtesting/l2l_simulation.js` is the frozen
mechanics engine the four-condition report names for conditions 3 and 4 (`full_5r`: original ladder, target 5R,
stop 1R; `half_3r`: original ladder plus every midpoint, target 3R, stop 1R). It fills **on a touch of the level**,
with no reclaim sequence in front of it. When the stop is set to the target distance divided by the multiple the two
geometries reach the same target, but they disagree on *when a setup exists*: the mechanics engine arms on any trade
through a marked line, the documented rule arms only after a three-leg reclaim completed in one session. That
difference is decision **D5**.

## 3. What the block is actually made of

Per market, over the 521-session window (four-condition report, `l2l_availability`):

| Input | EUR/USD | XAU/USD | NAS100 | BTC/USD |
| --- | --- | --- | --- | --- |
| Five-minute execution tape | 0 sessions | 0 sessions | 0 sessions | 0 sessions |
| One-hour OHLC tape | 13,341 bars | none (the gold bundle holds boundary prices: no high or low to walk a stop through) | sealed CFD series | none |
| Pre-session ladder in force | 41 of 521 | 41 of 521 | 41 of 521 | 41 of 521 |
| Declared setups | 0 | 0 | 0 | 0 |

Three inputs are missing and each is a different kind of absence: the **tape** (nobody has collected five-minute
bars for the window), the **ladder** for 480 of the 521 sessions (it cannot be recovered, only decided - D2), and
the **setup declaration** (the rule that says which line is armed, on which side, on which session - D1 and D5).

For condition 2, BTC/USD is unscored for a simpler reason: sealed dataset version 12's fifteen packages are vix,
front, spread, real, broad, ice, gold, qqq, calendar, eurusd_h1_tape, usdjpy_h1_tape, usdjpy_d1_pct, usdchf_d1_pct,
vix_lookback_prints and nasdaq100_cfd. There is no BTC/USD series of any timeframe, so nothing is borrowed from
another lane (decision **D4**).

## 4. The intake contract for the gatherer's package

Nothing has been delivered yet: there is no outcome package and no M5 execution package in this checkout, and the
Data Gatherer's assignments in flight are the 25-factor collection ones. When the package arrives it is integrated
on these terms and no others.

**Outcome package (completes condition 2 for BTC/USD).** Per session, the 05:00-to-05:00 Europe/London move: the
open of the bar timestamped at the start boundary and the close of the bar that closes into the end boundary, both
at or before the boundary they are read at (`docs/research/usd-session/v2/OUTCOME_SESSION_SCORABILITY_20261205.md`
is the rule already used for the other three markets). An absent endpoint stays absent - no carry, no interpolation,
no nearest print.

**M5 execution package (unblocks conditions 3 and 4).** Per market, per session: five-minute OHLC bars stamped
UTC, covering 05:00 to 05:00 Europe/London, with either bid/ask series or a declared round-turn spread if fills are
to be modelled on quotes rather than on a mid tape. The package must carry its own counts, coverage statement and
digests, and must not relabel itself as a factor input: it is an execution input the 25-factor model does not read.
On arrival the intake checks counts, coverage, digests and that no bar is stamped after the boundary it is used at,
then declares setups under the decided rules, runs them through `l2l_simulation.simulatePath` (or
`l2l_reclaim.simulateReclaims`) and writes the result to a **new** artefact - for example
`data/usd-layer1-inputs/usd-25f-v12-l2l-execution-results-v1.json`. The version 12 record, its seal and the two
scored conditions stay exactly as they are.

## 5. The decision register - only what the documents do not settle

| # | Question | Options | Why it cannot be answered from the repository |
| --- | --- | --- | --- |
| **D1** | Which lines may arm on a session? | (a) `per_line`: every marked line, every reclaim, a distribution over lines; (b) `first_per_pair`: only the two-line watch the live lanes hold, one setup at a time | `l2l_reclaim.js` implements both and says so in `UNRESOLVED.one_active_setup_per_pair`; publishing one as "the strategy's distribution" before the choice is refused by that note |
| **D2** | What ladder, if any, do the 480 sessions before 2026-10-05 get? | (a) report conditions 3 and 4 on the 41 ladder-eligible sessions only (6 called); (b) authorise a mechanical historical seeding rule - which then has to be defined, because no such rule exists today | the marks are dated 2026-10-03/04 and the eligibility rule refuses any snapshot stamped after a session's start; extending that is a rule, not a repair |
| **D3** | What is the fill basis? | (a) mid OHLC tape with a declared round-turn spread (the `spread` parameter `simulatePath` already takes); (b) require bid/ask tapes and refuse a session without them | the frozen engine declares its conservative resolutions and takes a spread, but no spread series is sealed for the four markets |
| **D4** | Where does the BTC/USD outcome tape come from? | (a) a new sealed BTC/USD one-hour OHLC tape at the 05:00 London boundaries; (b) leave condition 2 at three of four markets | no BTC/USD series exists in seal h1-v12 of any timeframe |
| **D5** | Which rule defines a setup for conditions 3 and 4? | (a) the frozen mechanics rule the report names today (`l2l_simulation.js`: entry on a touch of a marked line, 1R stop, 5R/3R target); (b) the documented reclaim (`l2l_reclaim.js`: three legs on closed M5 candles, limit at the line after the arming close, target the next line, stop at reward/5 or reward/3) | the report's rule field names (a) while the "declared setups" language of the block is (b)'s; the two coincide on geometry once the stop is set to the target distance divided by the multiple, and differ on when a setup exists |

Nothing in D1-D5 can be settled by reading more of the repository: each is a choice between rules that are already
written down and already tested. Everything else in the L2L block is mechanical and is settled here.

## 6. What the dashboard now says

The Required inputs card prints, for each of the four conditions, the three states **apart** - what the seal
collected for the model, whether the model is executable at all, and whether that condition can be tested on it -
because a blocked condition is not a missing input and an executable model is not a passing condition
(`backtester/assets/required-inputs-intended.js`, `Condition N readiness`). The distinction is asserted in
`backtester/tests/required_inputs_intended.test.js` and rendered in `backtester/tests/backtest_engine_v2.browser.test.js`.

## 7. What this note does not claim

No direction is scored for BTC/USD, no L2L trade is simulated, no R multiple or drawdown is stated for conditions 3
and 4, no ladder is extended, and no rule is approved by being written down here. The five decisions above are the
owner's; until they are answered, conditions 3 and 4 stay blocked and the panel says so in the report's own words.

## 8. The owner's answers, 2026-12-27

The five decisions are answered. Sections 1 to 7 above stand as written: they record the blocked state the
answers were given against. The answers themselves are carried, in the owner's words, in
`data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json#owner_decisions` and applied by
`scripts/build_usd_25f_v12_phase22_results.js`; the results are written up in
`docs/research/usd-session/v12/PHASE22_OUTCOME_EXECUTION_RESULTS_20261227.md`.

| # | Question | Answer |
| --- | --- | --- |
| **D1** | Which lines may arm on a session? | `first_per_pair`, matching the documented live approach |
| **D2** | What ladder the 480 sessions before 2026-10-05 get? | the 41 historically evidenced L2L sessions only; no levels are invented for the remaining 480 |
| **D3** | What is the fill basis? | genuine bid/ask execution data as the primary basis, instrument identity and source-use restrictions preserved, alternative source results kept separate where necessary |
| **D4** | Where does the BTC/USD outcome tape come from? | the collected BTC/USD hourly outcome data, with FTMO BTCUSD explicitly labelled as the broker CFD; coverage 510 of 521 sessions |
| **D5** | Which rule defines a setup for conditions 3 and 4? | `l2l_reclaim.js` and the documented three-leg reclaim mechanism for both the Full L2L 5R and the Half L2L 3R |

One consequence of D3 is new code rather than a parameter: `l2l_reclaim.js` walks one price series, so
`lib/layer1_backtesting/l2l_reclaim_bid_ask.js` composes its ladder, three legs, geometry and summary with a
genuine two-sided walk - legs on bid closes, a long filling on the ask and exiting on the bid, a short filling on
the bid and exiting on the ask. With bid equal to ask it reproduces `l2l_reclaim.simulateReclaims` path for path,
which `tests/l2l_reclaim_bid_ask.test.js` asserts.

