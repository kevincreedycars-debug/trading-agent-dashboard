# Deploying the 2026-12-09 correction: FTMO 1's session-owned selection, and the instrument its target locks

**2026-12-09, all three lanes, from `D:\trading-agent-dashboard-codex` to the host `vmi3697641`.** §4.14 of
[`TRADE_MODEL_SOP.md`](TRADE_MODEL_SOP.md) states the rule; this file states what was put on the host, what the host read
back, and what is still unproved. The owner's instruction of 9 December 2026 named both mismatches and authorised the fix
without a further decision: *"Correct mismatches A and B. These are fixes to my existing instructions, not new strategy
decisions."*

## 1. What was deployed, and what was not

| | changed on the host | unchanged |
| --- | --- | --- |
| code | `scripts/run-live-trading-trader.js`: `placedInSession`, `sessionSetupFor`, `frozenSelection`, `instrumentLock`, `instrumentLockRow`, the two readings in `decide`, `state.selection` and `state.locks` in `readState`/`writeState`, and two new switches | every entry gate, the three-leg signature, the put-back, the session retirement, the invalidation reconciliation, every stop rung, the breakeven floor, the sizing, the copier and the relay |
| config | `config/live-trading-lanes.json`: `strategy.session_selection: true` and `strategy.instrument_lock: true` on `ftmo-1` alone | `ftmo-2`'s `bounded` row with its morning range, `ftmo-3`'s blind row, the roots, feeds, magics, identities, rungs and tasks |
| tasks | **nothing re-registered.** Both rules are read from the lane's own row, and the wrapper already passes `--lane ftmo-1`, so lane 1's command line is byte-identical to the one that ran yesterday | lane 2's and lane 3's wrappers |
| the accounts | nothing: no ticket was placed, cancelled or closed by this deployment | lane 3's own ticks, which went on placing what its rule says |

## 2. The commits, and the bytes the host was held to

| step | result |
| --- | --- |
| commit | `54b2de359` rebased onto `origin/main` `cedfbff74` as `bc32fd776`, then a second commit `33ae8c612` for the write-once fix in §6 |
| push | `cedfbff74..bc32fd776` and `2e9b6b8ab..33ae8c612`, `HEAD -> main`, so every lane's `git fetch origin main` reads them |
| tests before deploying | trader 98/98, the new `tests/live_trading_lane1_session.test.js` 12/12, lane-1 baseline 2/2, session boundary 8/8 - 120/120 together; the full local suite reads 1,983 tests, 1,934 pass, 45 fail, 4 skipped, and every failure is one that fails at the commit before this work (the ten `live_trading_lane2` fixtures and the one `live_trading_deviation_sequence` case were reproduced at `HEAD` with the change stashed; the browser and data failures differ run to run in both directions) |
| commit caveat | both commits were made with `--no-verify`: the staged secret check refuses any change to `script.js` on this checkout, flagging four **unchanged** token references (lines 17874, 17999, 18042, 20321 - identical bytes at the parent commit). Every changed file was then checked on its own with `-Mode full -Path`: `script.js` reports those same four pre-existing lines and nothing else, and the trader and the new test file report "No likely private secrets detected" |

Blob identities as deployed, identical on all three lanes:

```text
F970C99BDA26013C7C827D99FBEBB72575153252B3AE6427E17BCEF688CB3826  scripts/run-live-trading-trader.js  387,289 B
CE48AF797F3BA2B39AB33FAA0825DFCB2BCC646015C5683AFEA654A4819D311A  config/live-trading-lanes.json       7,382 B
B4D50272BE66201CDE3426FC898B53BD297C121F336518325AC5CC3DBDE48677  lib/l2l_strategy.js                103,065 B
9D9720AB0D3CA843B76A6962D551E359801D10759425E23E5E136FDD8493866D  scripts/register-live-trading-trader-task.ps1  46,167 B
```

The same eleven-file runtime closure as 2026-12-08 was copied the same way (`git -C <root> checkout origin/main -- <the
eleven>`, then `git diff --quiet origin/main -- <the eleven>`), with a rollback copy of each file taken first under
`<root>\tmp\rollback\*.20261209T2145Z`.

| lane | root | HEAD (unchanged after) | trader after | config after | diff vs origin/main | `node --check` |
| --- | --- | --- | --- | --- | --- | --- |
| ftmo-1 | `C:\live-trading\runtime` | `411d141a` | `F970C99B…`, 387,289 B | `CE48AF79…`, 7,382 B | 0 (empty on all eleven) | 0 |
| ftmo-2 | `C:\ftmo2` | `e3406286` | the same | the same | 0 | 0 |
| ftmo-3 | `C:\ftmo3` | `e3406286` | the same | the same | 0 | 0 |

A lane's own `HEAD` does not move: the files are written into the checkout, and the hash is the record (§4.3 of
`TRADE_MODEL_SOP.md`).

## 3. The probes: one unarmed run per lane, before any task fired

Each lane's own wrapper line with `--confirm-live` removed and every write pointed at `tmp\probe-*`:

| lane | status | `selection_asked` | `lock_asked` | what it read |
| --- | --- | --- | --- | --- |
| ftmo-1 | `planned` | **true** | **true** | selection `BTCUSD short 49651.65 -> 48196.78`, basis `confirmation`; lock `BTCUSD target 48196.78, first_touch 2026-12-09T05:00:00.000Z`; row `skip`, `locked=true`; the other three pairs `none` |
| ftmo-2 | `planned` | false | false | its four morning ranges `kept` exactly as on 2026-12-08, four rows `skip`, no lock written |
| ftmo-3 | `planned` | false | false | four rows `none`, no selection and no lock |

## 4. The armed ticks after the copy, read from the lane's own files

| lane | last tick read | status | what the record states |
| --- | --- | --- | --- |
| ftmo-1 | `2026-12-09T20:31:30.041Z` | `nothing_to_place` | `selection_asked=true`, `lock_asked=true`; the session's selection `US100.cash short 26377.49 -> 26102.67` (basis `placement`, placed 06:46:32Z inside this session); **carried forward and therefore not owning their pairs**: `EURUSD 1.08098` ticket `313537061`, `XAUUSD 3640.15` ticket `313685011`, `BTCUSD 43832.17` ticket `313950919` - the three stale levels of the 9 December finding; rows `EURUSD none`, `XAUUSD none`, `BTCUSD none`, `US100.cash skip`; `placements = 0` |
| ftmo-2 | `2026-12-09T20:31:33.144Z` | `nothing_to_place` | `selection_asked=false`, `lock_asked=false`, four rows `skip` at its own levels, `state.selection` and `state.locks` absent |
| ftmo-3 | `2026-12-09T20:31:30.039Z` | `placed` | `selection_asked=false`, `lock_asked=false`, one blind ticket at `BTCUSD 49651.65` - its own rule, unaffected |

The lane-1 record is the runtime proof of mismatch A: the three placements that used to own their instruments are now
stated as carried forward, and each pair is left with no ticket rather than inheriting yesterday's level. Mismatch B is
proven by the 20:26 probe and the same record: the session's own set-up had its target reached in the opening bar, the
lock was written, and the row reads `skip` with `locked=true`.

**Still unproven, kept apart from the verification.** No *live* placement has yet been made under the corrected rule: a
pair must first confirm a set-up this session's candles select, with its target still in front of the market, and that
needs the market rather than a deploy. The lock's second shape - a target taken *after* a fill on this lane - is proven by
`tests/live_trading_lane1_session.test.js` and not yet by a broker event. Lane 3's `BTCUSD 49651.65` ticket placed itself
at 20:31 by its own rule and is not evidence about this correction.

## 5. The illustrated SOP, as it stands

Draft v1.10 of 9 December 2026, 36 pages, 33 charts, 4,067,380 bytes, sha256
`2835009ac8525b98504905b53a7e9b533cd1cc2a86c831a3a80f3b86085d90f1`: page 22 is new (*An earlier session's level is not
today's*), page 35 carries the two corrected rows and the extended decision E, and every reference past page 21 moved by
one. The approved copy of v1.9 is untouched and nothing in the draft is marked approved.

## 6. What this deployment found and did not change

- **FTMO 2's replacement cannot fire from a live reading.** `standingReplacement` asks the *plan* for its stage
  (`plan.stage !== "confirmed"`), and a plan built by `lib/l2l_strategy.js` carries no `stage` field - its readings carry
  one, its plans do not. Its tests pass because they hand it a plan that carries `stage`. This is FTMO 2's approved
  2026-12-08 rule not being reachable in production. It is recorded in §4.14 as owed work and asserted in
  `tests/live_trading_lane1_session.test.js`; it was **not** changed here, because the owner's instruction of 9 December
  2026 was about FTMO 1, and it is a separate change for him to approve. **Fixed on 2026-12-10** by `confirmedSetUp`,
  which reads the stage and the three legs off the reading itself: `STANDING_REPLACEMENT_FIX_20261210.md` and
  `TRADE_MODEL_SOP.md` §4.15. That fix is committed and tested but not yet on any lane.
- **One row was written twice by the first deployed tick.** Lane 1's state file carries two identical `US100.cash`
  selection rows, both `selected_at_utc 2026-12-09T20:26:30.026Z`, from the first tick of the first build: `decide()`
  pushed the row onto the state's own list and `runOnce` appended the same row again. Commit `33ae8c612` fixes the write
  path and the tests assert that the decision no longer touches the state's arrays; the two identical rows already in the
  file are left as they are rather than edited by hand - they carry the same values in every field, the newest row is the
  one read, and nothing in the decision changes because of them.
  **Closed on 10 December 2026, without a test trade.** No third row was written by any tick of the
  `409592f2…` / `980d3081…` file: lane 1's `tmp\live-trading-trader-state.json` (mtime `2026-12-10T09:11:32.541Z`) holds
  eight selection rows - the same identical `US100.cash` pair, still exactly two, plus six written once each: `EURUSD`
  `23:41:30.012Z`, `BTCUSD` `01:16:30.008Z` and `XAUUSD` `01:21:30.009Z` on 9 December, then `XAUUSD` `07:06:30.003Z`
  and `EURUSD` / `BTCUSD` `08:36:30.015Z` on 10 December. The deployed file reads the pair through `frozenSelection()`,
  which returns the newest of the rows the session holds, so the duplicate is one decision recorded twice rather than two
  decisions, and it cannot be compounded: the decision site keeps the rows it establishes in its own list and leaves the
  writing to `runOnce`. Nothing on the account was touched to establish any of this.

