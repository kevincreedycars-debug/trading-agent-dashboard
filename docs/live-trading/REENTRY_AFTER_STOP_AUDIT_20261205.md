# Re-entry after a stop-out: audit of the seven cases that looked like missed trades

Follows the owner's clarification of 2026-12-05: **a stop-out does not end the deviation model's eligibility.**
While the setup stands, later valid deviations stay eligible, and a stopped-out trade must not by itself require a
new directional signal - but a consumed deviation sequence is never reused either.

The question this page answers is whether the engine does that, and why seven stop-outs since 2026-11-25 have no
later ticket on the same pair while ninety-odd others do.

## 1. Method

| source | what was read |
| --- | --- |
| `tmp/live-trading-trader-state.json`, all three lanes | the 200 kept `placements` rows (each with `event`, `reentry`, `placed`, `signal_time_utc`) |
| the published lane snapshots (`data/live-trading.json`, `.account2.json`, `.blind.json`) | every `closed_trades` row: `position_id`, prices, stop, target, both deals, `net_profit` |
| `tmp/live-trading-trader.log` on the host, read at 15:26Z | the per-tick rows for the seven pairs concerned, including the row's own `reason` |
| this worktree at `8322b4c1` | the code that decides (SOP §2.8) |

A close is read as a **stop** when the exit sits at or through the position's own stop, as a **target** when it sits
at the take-profit, and as **other** when it sits at neither (a hand close or a withdrawal). That is the same
`exitEnding` reading the loop itself uses, applied to the same rows.

## 2. What the engine does, in numbers (closes 2026-11-25 to 2026-12-05T15:30Z)

| | ftmo-1 | ftmo-2 | ftmo-3 (blind) |
| --- | --- | --- | --- |
| exits | 55 | 69 | 110 |
| of which stop-outs | 46 | 48 | 98 |
| of which take-profits | 5 | 20 | 8 |
| stop-outs **followed by a later ticket on the pair** | 43 | 45 | 97 |
| stop-outs with **no** later ticket | 3 | 3 | 1 |
| the later ticket's event | 33 `re-entry-after-exit`, 8 `fresh-entry`, 2 `replacement-of-unfilled-limit` | 33 `re-entry-after-exit`, 11 `fresh-entry`, 1 `replacement` | 97 `fresh-entry` |
| delay from exit to the later ticket | median 49 min, min 0.2 min | median 70 min, min 8 min | median 53 min, min 0.3 min |

Read plainly: **43 of 46, 45 of 48 and 97 of 98 stop-outs were followed by another ticket on the same pair**, and on
the two called lanes most of those were the *same level put back* (`re-entry-after-exit`) with no new signal at all.
The stated rule and the behaviour agree.

The blind lane's shape is different on purpose: a stop there **ends** the trade, the pair is re-selected, and the

## 3. The seven cases with no later ticket

| # | lane | ticket | symbol | exit (UTC) | type | exit / stop / target | net | the row recorded at the next tick |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ftmo-1 | `313537061` | EURUSD | 2026-12-04T13:30:03 | stop | 1.08296 / 1.08266 / 1.07256 | -2.04 | `ended=false`, `resting=false`: "The trade EURUSD was triggered at 1.08098 is still the pair's own ... the level is permanent, so it goes on standing with its target at 1.07256 until that target is taken or the call changes direction. The entry stays at that same level." |
| 2 | ftmo-1 | `313685011` | XAUUSD | 2026-12-04T13:30:03 | stop | 3662.87 / 3654.45 / 3568.67 | -22.78 | the same row at 3640.15, target 3568.67 |
| 3 | ftmo-1 | `313748472` | US100.cash | 2026-12-04T14:45:24 | stop | 27090.73 / 27092.02 / 27751.59 | -1.10 | `ended=true by=call`: "the call this trade was left for has ended: Layer 1 now reads BEARISH for NQ ... the level is not re-entered" |
| 4 | ftmo-2 | `206654059` | EURUSD | 2026-12-04T13:30:02 | stop | 1.08295 / 1.08238 / 1.07677 | -2.03 | `ended=false`, `resting=false`: the same "still the pair's own" row at 1.08098 |
| 5 | ftmo-2 | `206808477` | XAUUSD | 2026-12-04T13:30:02 | stop | 3662.82 / 3652.06 / 3604.41 | -22.72 | the same row at 3640.15, target 3604.41 |
| 6 | ftmo-2 | `206846144` | US100.cash | 2026-12-04T13:59:04 | stop | 27105.83 / 27110.34 / 27476.77 | -0.95 | `ended=true by=call`: the call turned BEARISH for NQ |
| 7 | ftmo-3 | `206984140` | US100.cash | 2026-12-04T20:03:12 | stop | 26872.73 / 26872.17 / 27201.95 | -0.54 | `ended=true by=stop-fill`: "the two lines are selected again - the next three-leg deviation on either of them opens the next ticket" |

Cases 1, 2, 4 and 5 are one market event: **2026-12-04T13:30Z was the first Friday of the month (08:30 ET)**, and one
print took EURUSD and XAUUSD through their stops on both accounts within a second, and BTCUSD through its target.
Nothing in the re-entry rule is implicated.

## 4. Classification

| case | classification | why |
| --- | --- | --- |
| 1, 4 (EURUSD 1.08098) | **correctly blocked by an established rule** | the trade is still the level's own: on the called lanes a stop is not one of the endings (owner, 2026-10-05). The put-back needs a limit that can rest at 1.08098, and price has been **above** that level ever since, where a sell limit would fill immediately - that is `resting=false`, not a consumed flag. The level is still armed at 15:36Z |
| 2, 5 (XAUUSD 3640.15) | **correctly blocked by an established rule** | the same fact: price has stayed above 3640.15 by 130-150 dollars since the stop, so no limit can rest there and the level waits |
| 3, 6 (US100 27201.95) | **correctly blocked by an established rule** | the Layer 1 call turned BEARISH for NQ, one of the two endings the owner stated (2026-10-05). A long at that level needs a new BULLISH call and its own crossing |
| 7 (blind US100) | **no subsequent valid deviation** | the trade ended at its stop, the pair was re-selected (`26652.31` below / `26927.13` above, selected 2026-12-05T01:51Z), and no three-leg deviation on either line completed in the 19 hours since. Nothing was refused |

Counts: no subsequent valid deviation 1, correctly blocked by an established rule 6, valid opportunity incorrectly
blocked 0, taken but unlinked in reporting 0, insufficient evidence 0.

## 5. Is this a trading issue or a reporting issue?

Neither, on this evidence: the trading side accounts for all seven and each has a recorded reason. Two reporting
weaknesses are still real, and they belong to the end-of-day report agent rather than to this page:

1. **The trader log's per-pair rows carry no symbol.** A row carries `trigger_level`, `market` (a price), `side`,
   `order_ticket`, `ended`, `ended_by`, `resting`, `target_reached` and `reason` - not the instrument's name. A report
   that wants to say "EURUSD was blocked because ..." has to match the row by its level.
2. **A later ticket is not linked to the ticket it follows.** Placement rows carry `event`
   (`re-entry-after-exit`, `replacement-of-unfilled-limit`, `fresh-entry`) and `replacement_of`, but not the exit
   ticket that ended the previous attempt; the join is by symbol and time against the account's closed-trade record.

Handover to the report agent, with the fields that would close both gaps and the tickets to test them on:

| field | where it exists today | what the report needs |
| --- | --- | --- |
| symbol on each per-pair row | nowhere on the log row | add `symbol` beside `trigger_level` |
| `previous_ticket` on a placement row | `replacement_of.ticket` for replacements only | the exit ticket (or the order ticket the exit belonged to) for `re-entry-after-exit` |
| exit type per closed trade | derivable: `price_close` vs `stop_loss` / `take_profit` | state it as `stop` / `target` / `other` so a report does not re-derive it |
| example tickets to link | ftmo-1 `313900492` (stop 10:36:44) -> `313903306` (re-entry 10:56:32, target 13:09:10); ftmo-2 `207038338` -> `207041996` -> `207042826`; ftmo-3 `207038334` -> `207040195` | one trade shown with its re-entries as one set |
| the cutoff | the report's own day window | a later trade that falls outside the cutoff must be labelled "outside the window" rather than "missing" |

next ticket is a fresh three-leg deviation - which is why its event column has one value.
