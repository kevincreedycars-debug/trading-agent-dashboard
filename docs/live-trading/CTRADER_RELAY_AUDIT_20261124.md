# FTMO 1 → cTrader relay audit, 2026-11-24

Scope: the copying gap between FTMO 1 (MT5, login 511428614, "FTMO-Server") and the cTrader copy
destination (account 42585819, "FTMO Platform"). Read-only throughout: no order function was called,
nothing was deployed, no scheduled task was registered, changed or deleted, and no file on the VPS was
written by this audit. Every host command was `Get-*`, `Select-String`, `Test-Path`, `Get-FileHash`,
`Get-WinEvent`, `git rev-parse` or `git -C` reads.

## 1. Did anything on FTMO 1 change? No — evidence

| Item | Value now | Meaning |
| --- | --- | --- |
| `runtime\scripts\run-live-trading-trader.js` | sha256 `74b0cd18…ee0`, mtime `2026-11-22T18:11:30Z` | deployed trader is the 22 Nov file |
| `ctrader-publish\...\run-live-trading-trader.js` | `74b0cd18…ee0`, mtime `2026-11-22T18:20:22Z` | same build |
| `publisher\...\run-live-trading-trader.js` | `74b0cd18…ee0`, mtime `2026-11-22T18:20:57Z` | same build |
| `lib/l2l_strategy.js` (all three checkouts) | `db164d85…ec`, mtime `2026-11-22T18:11–18:20Z` | same library the 23 Nov audit recorded |
| `runtime` checkout HEAD | `e3406286` | unchanged |
| `ctrader-publish` checkout HEAD | `13d7de1d` | unchanged |
| Trader status artifact `runtime\tmp\live-trading-trader-status.json`, `at_utc 2026-11-24T07:46:30.014Z` | `code.script.sha256 74b0cd18…`, `git_blob b951cb55…`, `checkout_head e3406286`, `strategy.require_deviation: false` | the running loop still reports the old build and the old deviation rule |
| `C:\ctrader-relay\CTRADER_COPIER_20261119.js` | sha256 `ea83e16c…99` (mtime `2026-11-20T09:10:09Z`) | identical to `ctrader/relay/src/CTRADER_COPIER_20261119.js` |
| `C:\ctrader-relay\copier\copier-poll.ps1` | sha256 `78f4a3ee…76` | identical to `ctrader/copier/copier-poll.ps1`, still `--max-open 4 --max-lots 0.5 --interval-seconds 60 --once` |
| Task Scheduler operational log, last 3 days | 0 events of id 106 / 140 / 141 | no task registered, updated or deleted |

The deviation work is still local and uncommitted only: `lib/l2l_strategy.js` (mtime `2026-11-24T06:42:11Z`),
`scripts/run-live-trading-trader.js` (`06:42:58Z`), `package.json` (`06:46:41Z`) and six test files —
`git diff --stat` = 9 files, +188/−78, on top of HEAD `928a287a`. Nothing of it reached the VPS; the status
artifact's `require_deviation: false` proves the deployed rule is the pre-change one.

Orders and state: the last **non-status** line in `C:\live-trading\runtime\tmp\live-trading-orders.log` is
`2026-11-24T03:16:33.431817Z action=open BTCUSD sell 59835.74 → order 310070804`, placed by the lane's own
5-minute loop. Every later line is a `status` poll (`07:36:31Z`, `07:41:32Z`, `07:46:32Z`), all showing
`positions_open 0, orders_open 0, balance 10457.01`. Balance has been `10457.01` since `03:31:32Z`, so
nothing traded after that. Rollback: not applicable, nothing was deployed.

## 2. Method

Source events come from the lane's own order journal (every send it makes, with the plan and the broker
answer) plus the `status` poll stream (balance and floating P&L every 5 minutes). Destination events come
from the copier's mapping store `C:\ProgramData\ctrader-relay\copier\mappings.json`, its `health.json`, and
the published `data/live-ctrader-copier.json` (`closed_trades`, `mappings`, `differences`). The copy-side
decisions were reproduced offline with the deployed planner (`planActions` from the same `ea83e16c` build)
against the host store copied down verbatim — no sends, no host writes.


## 3. Source placements since the copier went live, and whether each was copied

| # | Source ticket | Symbol / shape | Placed (UTC) | Source outcome | Copy? |
| --- | --- | --- | --- | --- | --- |
| 1 | 309462132 | EURUSD buy limit 1.09782 | 11-20 12:41:34 | filled 12:51:32 @1.09783, exit 15:01–15:06 | yes, `lim-309462132` → filled 12:49:18, closed 15:05:27, net −0.08 |
| 2 | 309464502 | XAUUSD sell limit 3568.67 | 11-20 12:51:33 | filled 12:56:31 @3568.92, exit by 15:01:32 (−14.32 balance step) | yes, filled 12:53:30, closed 15:00:11, net −14.36 |
| 3 | 309523908 | EURUSD buy limit 1.09782 | 11-20 15:11:35 | gone by 17:46:32 (+0.04 floating) | yes, closed 17:42:24 accepted |
| 4 | 309523915 | XAUUSD sell limit 3568.67 | 11-20 15:11:36 | filled by 11-22 23:06:32 @3575.88, tool close 23:06:33 | yes, closed 23:07:23, net +9.41 |
| 5 | 309636663 | BTCUSD sell limit 59835.74 | 11-22 02:31:33 | tool cancel 06:06:33 | yes, cancelled 06:07:22 `source_order_gone` |
| 6 | 309640315 | BTCUSD sell limit 59835.74 | 11-22 06:21:32 | filled 08:26:31 @59838.70, exit 08:31:31 (+1.22) | yes, filled 08:24:42, closed 08:31:26, net −0.58 |
| 7 | 309641887 | BTCUSD sell limit 59835.74 | 11-22 08:31:33 | left the book unobserved, never a position | **no** — `limit_on_wrong_side` at poll time |
| 8 | 309642625 | BTCUSD sell limit 59835.74 | 11-22 08:46:33 | filled 09:21:31 @59836.44, exit 09:36:31 (−0.85) | **no** — same refusal |
| 9 | 309656029 | EURUSD buy limit 1.09782 | 11-22 22:06:33 | never a position | **no** — `limit_on_wrong_side` |
| 10 | 309656142 | EURUSD buy limit 1.09782 | 11-22 22:11:33 | never a position | **no** — same refusal |
| 11 | 309663598 | XAUUSD buy limit 3568.67 | 11-22 23:16:33 | filled 11-23 00:41:32 @3568.66, exit 02:11:32 (+25.24) | yes (last copy ever), closed 02:09:53, net +18.50 |

| 12 | 309680266 | EURUSD buy limit 1.09782 | 11-23 00:46:33 | filled 01:06:32, exit 09:31:32 (+0.44) | **no** — `max_open_reached` |
| 13 | 309701879 | XAUUSD buy limit 3568.67 | 11-23 02:11:34 | tool cancel 14:01:33, never filled | **no** — `max_open_reached` |
| 14 | 309717025 | US100.cash sell limit 25827.85 | 11-23 03:31:35 | filled 03:36:32 @25828.73, exit 08:51:31 (−0.28) | **no** — `max_open_reached` |
| 15 | 309793161 | EURUSD buy limit 1.09782 | 11-23 09:31:33 | filled 09:56:31, exit 10:21:32 (−0.70) | **no** — `max_open_reached` |
| 16 | 309827208 | US100.cash sell limit 25827.85 | 11-23 12:21:33 | filled 12:26:32 @25832.03, exit 13:06:32 (−0.20) | **no** — `max_open_reached` |
| 17 | 309859469 | US100.cash sell limit 25827.85 | 11-23 13:51:33 | left the book inside one 5-minute window | **no** — `max_open_reached` |
| 18 | 309875663 | XAUUSD buy limit 3640.15 | 11-23 14:01:34 | filled 19:46:32 @3640.21, exit 20:06:32 (+5.25) | **no** — `max_open_reached` |
| 19 | 310001228 | XAUUSD buy limit 3640.15 | 11-23 20:06:33 | filled 20:11:31 @3640.07, exit 23:51:32 (−11.28; balance step −14.96) | **no** — `max_open_reached` |
| 20 | 310032284 | XAUUSD buy limit 3640.15 | 11-24 00:26:33 | filled 02:51:32 @3640.27, exit 03:01:31 (+2.89) | **no** — `max_open_reached` |
| 21 | 310070804 | BTCUSD sell limit 59835.74 | 11-24 03:16:33 | filled 03:21:32 @59848.69, exit 03:31:32 (−1.03; step −2.99) | **no** — `max_open_reached` |

21 placements, 7 copied, 14 not: 4 refused at copy time on the wrong side of the destination's book, 10
refused because the copier's open-copy budget was full. Copy coverage therefore stopped at
`2026-11-22T23:17:22.723Z` (ticket 309663598) and every source trade after `11-23 00:46` is unmirrored,
including nine that filled and traded to an exit.

## 4. Why the ten were refused: the budget was consumed by four dead mappings

`mappings.json` holds exactly four rows — 309462132, 309464502, 309640315, 309663598 — all
`kind: "position"`, `unlinked: true`, `reconciled: false`, all with a `target_position_id` that the
destination closed by its own stop on 20–23 Nov. `planActions` counts `Object.keys(state.mappings).length`
as `mappedCount` and `planOrderPlacement` refuses with `max_open_reached` once
`mappedCount + places.length >= config.maxOpen`; the host passes `--max-open 4`. From the moment the
fourth mapping was written (309663598, `11-22T23:17:22.723Z`) that is `4 + 0 >= 4` on every poll.

Reproduction with the deployed planner and the host store, verbatim:

```
S1 309701879 XAUUSD buy limit 3568.67, store as deployed (4 mappings)
   store mappings: 4 | maxOpen: 4
   places: []
   refusals: [{"code":"max_open_reached","ticket":"309701879","detail":4}]
   closes planned: 4 ["309462132","309464502","309640315","309663598"]
```

The fourth line of that output is the other half of the fault: the same four tickets are planned as
`source_closed` closes on every poll, `health.closes` shows all four `sent: true, outcome: "refused"`,
and a refused close never deletes its mapping (only a close the broker did not refuse does — accepted or
unknown). So the freeze is self-sustaining: the mapping whose close the broker keeps rejecting keeps its
budget slot forever, and no new source ticket can ever be copied again.

The four refused closes also lose the broker's reason: `pollOnce` records `{ ...close, sent, outcome }` for
closes with no `code` field, so the published rows read `code: null`, and `differences.orphaned_mappings`
states "the source no longer holds the ticket; the close is due on the next poll" — a claim that has been
re-stated every minute for over a day.

## 5. Why four were refused on the side of the book

Not budget — the store held two or three mappings at those times — but the copy-time price test, which
judges the limit against the destination's reference at the moment of the poll, not against the market the
source judged at placement:

```
S2 309641887 BTCUSD sell limit 59835.74, destination 59848.00 (crossed)
   refusals: [{"code":"limit_on_wrong_side","ticket":"309641887","detail":{"entry":59835.74,"reference":59848}}]
S2b same order, destination 59820.00 (not crossed)
   places: [{"ticket":"309641887","symbol":"BTCUSD","side":"sell","price":59835.74}]
```

A source re-placement at the same level, polled a minute later after price had crossed it, is refused once
and never retried, while the source order stays live and can still fill (309642625 filled at 09:21:31 and
ran to 09:36:31). The same test explains 309656029 and 309656142: a EURUSD buy limit at 1.09782 placed while
the market was ~1.0975.

## 6. The four copied tickets, source vs destination

All four copies were closed by the destination on its own stop, at or before the source's own exit; the
copier then kept trying to close positions that no longer existed.

| Source ticket | Destination open | Destination close | Destination net | Source last floating before exit |
| --- | --- | --- | --- | --- |
| 309462132 | 11-20 12:49:18 | 11-20 15:05:27.748 | −0.08 | +0.28 at 15:01:32 |
| 309464502 | 11-20 12:53:30 | 11-20 15:00:11.833 | −14.36 | −9.20 at 15:01:32 |
| 309640315 | 11-22 08:24:42 | 11-22 08:31:26.477 | −0.58 | +1.22 at 08:31:31 |
| 309663598 | 11-23 00:40:57 | 11-23 02:09:53.976 | +18.50 | +25.24 at 02:11:32 |

The stop-distance differences (XAUUSD −14.36 vs −9.20 on 309464502; +18.50 vs +25.24 on 309663598) say the
destination's protection was not the level the source held at the exit, i.e. the copy carried the stop from
copy time and the later source `modify`s did not all land. 309523915 shows the same on the profitable side:
destination +9.41 vs source +3.19.

## 7. Reporting gaps that hid all of this

- `differences.missing_copies` is computed only from the last poll's source rows, so with the source flat it
  reads `[]` while fourteen tickets are missing (§3). The page's "no missing copies" is a statement about
  the current minute only.
- Per-poll refusals exist only in `health.json`, which each poll overwrites; `poll.log` keeps the exit status
  line only and `poll.out.txt` is replaced every minute. `health.refusals` is `[]` right now because a flat
  source never reaches the order loop, so the `max_open_reached` and `limit_on_wrong_side` refusals that
  explain §3 are unrecoverable from the VPS.
- `differences.count: 4` is the four dead mappings; it is presented beside a zero missing-copy count, which
  reads as "four loose ends" rather than "copying has been dead for 32 hours".
- The store's own `version` is `copier-20261119.1` while `health.version` is `copier-20261120.1`; the store
  was created by the older build and never re-stamped, which makes the two files look mismatched.

## 8. Separate lane-1 defect seen in the same journal

Ticket 309523915 was answered `TRADE_RETCODE_MARKET_CLOSED` 487 times between `2026-11-21T06:11:32Z` and
`2026-11-22T23:01:33Z` — the lane's own loop re-sending a cancel every five minutes for 41 hours against a
working order, then placing fresh EURUSD entries (309656029, 309656142) at a level the market had already
passed. That is a source-side loop bug, not a relay bug, but it is where two of the four wrong-side misses
came from.

## 9. What could be done (not done — each is a change, needs authorisation)

1. Drop the four dead mappings from `mappings.json` (or set `reconciled: true` and let a rule retire them).
   That alone restores copying; it is an edit to live copier state, so it is out for this read-only pass.
2. Fix the close path so a broker refusal that says "no such position" retires the mapping instead of
   re-planning the close forever, and record the broker's `code`/`message` on refused closes.
3. Keep the last N refusal records (append-only) so a gap like this is diagnosable after the fact.
4. Decide the intended rule for a limit the destination has already crossed: refuse once and forget (today),
   or keep checking while the source still holds the order.
5. State `missing_copies` from the source's recent history, not from one poll, so the page can say "14
   placements unmirrored since 11-23" instead of "none".

## 10. Evidence limits

- Source fills and exits are bracketed by the 5-minute `status` polls and the journal's own sends; MT5 deal
  history was not read, so exact source exit prices are not quoted. The floating figures in §3/§6 are the
  last observation before a ticket disappeared, and the balance steps are account-level, which is why two of
  them are quoted as steps rather than as P&L.
- The refusal codes in §3 for tickets 7–10 and 12–21 are the deterministic output of the deployed planner on
  the store as it stood (reproduced in §4/§5), not lines recovered from a log; the VPS no longer holds a
  per-ticket refusal history (§7).

## 11. What the relay does differently now, and the live proof

Written after the audit, so it is not part of the read-only pass above. One file was changed, tested and
deployed: `ctrader/relay/src/CTRADER_COPIER_20261119.js`, now `copier-20261124.1`, sha256
`69cabe27…74`, 54 tests in its own `node --test` file (the ten relay files no longer all run at 46). No other
relay file, no probe, no wrapper and no scheduled-task definition changed; `--max-open 4 --max-lots 0.5
--interval-seconds 60 --once` is exactly as it was.

What changed, in the audit's own terms:

1. **A dead mapping is retired by the broker's record, not by its absence** (§4, §9.2). A mapping whose
   position is missing from the symbol read keeps its slot until `client.getPosition` answers `state:
   "closed"`, or `null` (the broker has no such position). A read that was not made, a read that failed and a
   position the broker still reports open all keep the mapping and say why in `health.notes`. The retirement
   is one path (`retireMapping`): it writes the history row with `close_outcome: destination_closed` /
   `close_reason: mapping_reconciled`, the broker's own `closePrice`/`closeTimeUtc`, the original `request_id`
   and `copied_utc`, then deletes the mapping, its alias and any `close_unknown` entry. It is idempotent, so a
   restart asks the same question and writes nothing twice.
2. **The destination is now read for every symbol a mapping names** (§4's `destination.symbols: []`). With
   the source flat, the old symbol list was empty, so no exposure read was ever made and the four dead
   mappings could not even be examined. They are included in the read list now.
3. **A refused close is a question with an answer** (§4). The position is read once: closed or unknown retires
   the mapping with `close_refused_destination_closed` / `close_refused_not_known`; still open keeps the
   mapping and records the refusal rather than retrying into a loop. Refused closes carry the broker's
   `code` and `message` (§4's `code: null`).
4. **One capacity budget** for positions and resting orders: `planActions` hands `planOrderPlacement`
   `{maxOpen, used}`, where `used` counts the store's mappings, the claims in flight whose answers never
   arrived, and every opening already planned in this poll. `--max-open 4` still means four copies held, but
   four *live* ones.
5. **Refusals and copies outlive the poll** (§7, §9.3). The store gains `copy_log` (one row per source
   placement: `copied`/`pending`/`refused`/`unmirrored`, with `gone_utc` once the source drops it) and
   `refusal_log` (`code|ticket` with `count`, `first_utc`, `last_utc`), capped at 300 and 200 rows and stated
   in `health.log`. `state.version` is stamped on every write, so §7's store/health version mismatch cannot
   recur.

The deploy, in the README's order: the host's previous file was copied to
`C:\ProgramData\ctrader-relay\backup-20261124\` (sha256 `ea83e16c…99`, the 20 November build), the
`ctrader-copier-poll` task was disabled, the new file was copied, its hash read back on the host
(`69cabe27…74`, identical) and `node --check` run there, and the task was re-enabled and run.

Live result, one poll at `2026-11-24T08:31:24.615Z`:

| | Before | After |
| --- | --- | --- |
| build in `health.json` | `copier-20261120.1` | `copier-20261124.1` |
| live mappings / budget | 4 of 4 (all four §4 rows) | 0 of 4 |
| destination symbols read with a flat source | none | EURUSD, XAUUSD, BTCUSD |
| `health.release` | — | `{checked: 4, released: 4, kept: 0}` |
| `health.log` | — | `{placements: 0, unmirrored: 0, ended: 0, refusals_recorded: 0, copy_log: 0, refusal_log: 0}` |

The four rows were released about two seconds into the poll, each with the broker's own close time: 309462132 →
62308557 at `11-20T15:05:27.748Z`, 309464502 → 62309024 at `11-20T15:00:11.833Z`, 309640315 → 62352837 at
`11-22T08:31:26.477Z`, 309663598 → 62357296 at `11-23T02:09:53.976Z`. History went from 5 rows to 9 and
still holds every earlier row; the task was left enabled and its next scheduled poll at `08:33Z` read
`released 0`, status `ok`, so the release did not repeat.

What this does not prove: no source placement occurred between the deploy and this writing, so the first
natural FTMO 1 copy after the release is still `awaiting_live_proof` (§12 has it since). The 487-cancel lane
loop (§8), the limit-crossing rule (§9.4) and `missing_copies` from history (§9.5) are untouched.

Evidence is in the ignored folder `.local/vps-evidence/copier-20261124/`: `pre-state.txt`,
`mappings-before.json`, `health-before.json`, `hash-after-copy.txt`, `poll-run2.txt`, `mappings-after.json`,
`health-after.json`, `steady-state.txt`. Rollback is the backup folder and one poll: the store was written
only by the new build, and its four retired rows are history, which the old build ignores.


## 12. The first natural copy after the release

Forty-five minutes after the release the lane placed its own trade, with nothing arranged for this purpose: one
BTCUSD buy limit for 0.01 lot, the source's own minimum. It was copied, filled and followed, and the destination's
own deal is the record of it.

Source side, FTMO 1 (`***614`, `FTMO-Server`), from `C:\live-trading\runtime\tmp\live-trading-orders.log`:

- `2026-11-24T09:16:34.709667Z`, `action: open`: BTCUSD buy, pending limit at 59835.74, 0.01 lot
  (`symbol_min_volume` 0.01, `contract_size` 1.0), SL 59544.766, TP 61290.61, `type_time: 0` so no expiry,
  magic 20261004, comment `l2l-rule-btc`; `answer` `retcode 10009 TRADE_RETCODE_DONE`, `order: 310153561`,
  `volume: 0.01`, first attempt.
- `09:21:32Z` status: the order resting as `ORDER_TYPE_BUY_LIMIT` 0.01 @ 59835.74, SL 59544.77, TP 61290.61,
  `expiration: null`.
- `09:26:35Z` status: filled — position 310153561 BTCUSD buy 0.01, `price_open` 59833.4, SL 59544.77, TP 61290.61.
  (The probe reports MT5 server time, `11:22:44Z`; the destination's own deal time is the UTC anchor below.)

Destination side, cTrader demo `42585819` (`7348195`):

- the poll that read the source at `09:17:23Z` placed a limit order at the source's own entry under client order
  id `lim-310153561`; the store row carries `copied_utc 2026-11-24T09:17:23.010Z`, `target_order_id 178676877`
  and `expiry_ms: null`;
- the broker filled it at `2026-11-24T09:22:44.114Z` as deal `152934988`, `order_id 178676877`, `position_id
  62448129`, BTCUSD buy 0.01 lot (1 protocol unit), price 59833.4, comment `lim-310153561`, commission -0.19 —
  the account's own record, not the copier's;
- the poll at `09:23:24.310Z` bound the fill to the source ticket (`filled_utc`, `target_position_id 62448129`,
  `kind: position`), and recorded one transient `copy_no_longer_open|310153561` at `09:23:24.312Z` in
  `refusal_log` as the destination read settled; it has not recurred;
- the read at `09:30:26.674Z` returns position 62448129 BTCUSD buy 0.01 lot, entry 59833.4, stop 59544.77,
  target 61290.61 — the same three numbers the source states.

Every later poll (`09:33:26Z`, `09:35:28Z`, both `copier-20261124.1`) reads `ok` with `refusals: []`,
`stops: []` and `actions: []`: the protection already matches, so nothing is amended, and `health.release`
is `kept: 1`. `health.log` states `placements: 1, unmirrored: 0, ended: 0, copy_log: 1, refusal_log: 1`;
the store holds one live mapping, no claims, and nine history rows. Capacity is 1 of 4, and it fell to 1 by the
ordinary path: the release freed four slots at `08:31Z` and the next placement took one.

Copied parameters, side by side:

| | Source, ticket 310153561 | Destination, order 178676877 → position 62448129 |
| --- | --- | --- |
| symbol | BTCUSD (contract 1.0) | BTCUSD (min 0.01 lot, step 0.01) |
| side | buy limit | buy limit, filled long |
| volume | 0.01 lot (the symbol's minimum) | 0.01 lot = 1 protocol unit (the destination's minimum) |
| entry | 59835.74 asked, 59833.4 filled | 59835.74 asked, 59833.4 filled |
| stop | 59544.766 | 59544.77 (2 digits, rounded) |
| target | 61290.61 | 61290.61 |
| expiry | none (`type_time 0`) | none (`expiry_ms: null`) |
| id trail | MT5 order 310153561 | client id `lim-310153561` on the order, the fill and the position's comment |

The hosted document (`data/live-ctrader-copier.json`, published `09:30:43Z` from the `09:30:27.586Z` build)
carries the row as `status: open` with `entry_price 59833.4`, `stop_price 59544.77`, `target_price 61290.61`,
`order_kind: limit`, `target_order_id 178676877`, `copied_utc 09:17:23.010Z`; its verification row "Copying a
filled FTMO-1 position" reads `broker_observed` with "broker read 2026-11-24T09:30:26.674Z: #62448129 BTCUSD
buy 0.01 lot from source 310153561", and `differences.count` is 0.

One wording gap, stated rather than left to look like a fault: that same document's "Copying a resting source
order" row still says the mapping for 178676877 "records a broker order the copier placed, still working",
although the broker's deal list shows the order filled at `09:22:44Z`. The phrase comes from the host's deployed
`lib/live_ctrader_copier.js` (the copy in `.local/worktrees/live-trading-copier`, which differs from this
worktree's), where the word is chosen by the mapping row's `open` status — a status the filled position gives
it. It is a sentence about an order derived from a position, not a copier defect, and it belongs to that
worktree's lane.

What this proves: a natural FTMO 1 placement is copied at its own entry with its own protection and no expiry,
the broker accepts it, and the fill is followed back to the source ticket. What it does not prove: an
amendment, a cancellation, a re-place after a destination cancel, a partial close, or a full close of this copy
— those rows stay `tested` until the source itself does one.

Evidence added to `.local/vps-evidence/copier-20261124/`: `source-open.txt` (the placement line and its
answer), `copy-ticket.txt` (the source journal around the fill, the poll log, `refusal_log`),
`mapping-row.txt` (the store row, the snapshot keys, the fill deal), `health-now.txt` (the `09:33Z` poll),
`final-status.txt` (`09:36Z`), `snapshot.json` (the `09:30:26Z` destination read), `dashboard.json` and
`published-live-ctrader-copier.json` (the built and served document).


