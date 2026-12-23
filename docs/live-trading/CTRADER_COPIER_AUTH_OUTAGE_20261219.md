# The FTMO-1 to cTrader copier stopped on 19 Dec: why 22 Dec was not copied and the tab has not moved since (LiveTrader-06)

Read-only audit, **LiveTrader-06**, run 2026-12-23 from 15:40Z to 16:10Z. Two questions were asked: why the copier
missed FTMO-1's trades on 22 Dec 2026, and why the published cTrader data has been stale since 19 Dec. Nothing was
written to the VPS, to a task, to a vault, to a lane or to an order: every remote read was a short read-only script
(`Get-Content`, `Get-ChildItem`, `Get-ScheduledTask*`, file copies) whose text output was kept locally under
`tmp/lt06/`, and no cTrader session was opened (the token is expired, and re-consenting would rewrite the sealed
vault). All times UTC. Follows `CTRADER_COPIER_LIVE_20261119.md`.

## 1. The answer in three lines

* The copier has been dead since **2026-12-19T07:24Z**, not since 22 Dec: the cTrader access token sealed on 18 Nov
  expired at **07:26:09Z on 19 Dec**, and both scheduled scripts call a code path that supplies no refresh function,
  so every poll from that minute to this audit has thrown `refresh_missing` and copied nothing.
* The 22 Dec misses are a consequence, not a separate fault: **every one of the 37 FTMO-1 trades closed between 10 Dec
  and 18 Dec was copied, and none of the 10 closed between 20 Dec and 23 Dec was seen at all** (three of them on 22
  Dec). No per-trade fault exists.
* The published tab is stale for the same single reason: its document is rebuilt only when a cTrader snapshot
  succeeds, the snapshot needs the same token, so the served `data/live-ctrader-copier.json` is still the
  **2026-12-19T07:20:20.797Z** document while the rest of the published data is current. It recurs every 30 d 10 h
  (18 Jan 2027 for a token renewed at the 19 Dec expiry) unless the refresh is wired or the consent is redone.

## 2. What the copier and its tasks say

| Evidence on the VPS | What it holds | Time |
| --- | --- | --- |
| `C:\ProgramData\ctrader-relay\copier\poll.log` | 2,000 lines, **2,000 `exit=1`**, 0 anything else, each `failed: the access token has expired and no refresh function was supplied`, one per minute | `2026-12-22T06:50:20Z` .. `2026-12-23T16:09:20Z` (file capped at 2,000 lines = 33.3 h) |
| `poll.out.txt` | same one line plus `== exit 1` | rewritten every minute; read `16:06:20Z` |
| `dashboard.out.txt` | `-- snapshot exit=1`, `! failed: refresh_missing: ...`, build and publish never reached | rewritten every 10 minutes, `16:00:23Z` |
| `health.json` | last **successful** poll, `status ok`, `source 0 positions` | `2026-12-19T07:23:20Z`, not rewritten since |
| `mappings.json` | 121 `copy_log` rows (119 copied, 2 refused), 129 `history` rows, 80 `refusal_log` entries, `mappings {}`, `pending {}`, `attempts` empty | `2026-12-19T07:23:20Z` |
| `snapshot.json`, `dashboard.json`, `publish-state.json` | last destination read and last published document | `07:20:20Z` .. `07:20:25Z` on 19 Dec |
| `C:\ProgramData\ctrader-relay\secrets\ctrader.vault.json` | 842 bytes, the sealed token pair | **not rewritten since `2026-11-18T21:26:10Z`** |
| Task `ctrader-copier-poll` (1 min, IgnoreNew) | `LastTaskResult 267009` (still running when read), `misses 0` | last run `2026-12-23T16:07:18Z` |
| Task `ctrader-copier-dashboard` (10 min) | `LastTaskResult 0` despite the failed snapshot | last run `2026-12-23T16:00:18Z` |

The 33.3 h the log still holds is `4 d 8 h 45 min` short of the outage: from 07:24:20Z on 19 Dec to 16:09:20Z on
23 Dec is 6,285 minutes at one poll a minute, so **roughly 6,285 failed polls**, of which the file keeps the newest
2,000. The oldest surviving line is not the first failure.

## 3. The token, and why nothing could renew it

| Fact | Value | Source |
| --- | --- | --- |
| consent written to the vault | `2026-11-18T21:26:10Z` | vault file mtime |
| access-token expiry | `2026-12-19T07:26:09.982Z` | `expiresAtMs 1797665169982` (with `hasRefreshToken true`) in the inventory line `tmp/vps-20261119/relay/relay-inventory-20261119.txt` |
| life of one token | **30 d 10 h 0 min** | the two rows above |
| refresh margin the code keeps | 120 s (`marginMs = 120000`) | `CTRADER_RUN_20261114.js:154` |
| first poll that could fail | the `07:24:20Z` poll on 19 Dec (margin boundary `07:24:10Z`) | expiry minus margin, rounded to the poll grid; reconstructed, the log no longer reaches it |
| last poll that succeeded | `2026-12-19T07:23:20Z` | `health.json` mtime and tasks |
| last publish | `2026-12-19T07:20:25Z` | `publish-state.json` mtime |

The failure is a wiring gap, not a missing credential. `prepareCredentials` (`CTRADER_RUN_20261114.js:148-177`) reads the
vault, judges the token fresh while `expiresAtMs - 120000 > now()`, and otherwise falls through to
`if (!stored.refreshToken) throw token_expired` (line 172) **before** `if (typeof refresh !== "function") throw
refresh_missing` (line 176).
The error the poller has thrown every minute since is the second one, which is only reachable when the vault **does** hold a
refresh token. The token could have been renewed in place, without a browser, if a refresh function had been passed.

It never was, on either path the tasks use:

| Call site | Passes `refresh`? | Line |
| --- | --- | --- |
| `CTRADER_RUN_20261114.js` own CLI (relay `main`) | yes, `refreshAccessToken` from `CTRADER_OAUTH_20261114.js` | `605-617` |
| the copier CLI `copier-poll.ps1` runs (`C:\ctrader-relay\CTRADER_COPIER_20261119.js`) | **no** — `main(process.argv.slice(2))` with no deps | `2149-2158` |
| the snapshot script `copier-dashboard.ps1` runs (`C:\ctrader-relay\copier-snapshot.js`, repo `ctrader/copier/live-copier-snapshot.js`) | **no** — `run.prepareCredentials({ vaultPath, store, fs })` | `93` |

`refreshAccessToken` is defined at `CTRADER_OAUTH_20261114.js:261` and exported at `316`, and the copier's own
`runCopier` already forwards `deps.refresh` (line `2017` of the deployed copier). The only thing that wires it today is
the test harness (`tmp/vps-20261119/relay/relay-test.js:75`). So the gap was in the copier from the day it was
installed: it was always going to stop on 19 Dec, one token life after the 18 Nov consent.

The copier line numbers are from the file the VPS runs, commit `fd30271b7` (24 Nov) of
`ctrader/relay/src/CTRADER_COPIER_20261119.js`: its blob hashes to `efea99f2…` with LF endings, and the deployed
`69cabe27…74` (`copier-20261124.1`, `.local/vps-evidence/copier-20261124/final-hash.txt`) is that same blob re-hashed
with CRLF endings, so the line numbers are the deployed ones. The snapshot script's line `93` is from the repository
copy; the VPS file was not hashed here, but its error line (`failed: refresh_missing: …`) is the one that code prints
at `live-copier-snapshot.js:321`. Older worktree copies of the copier (`copier-20261120.1`, sha256 `ea83e16c…99`) put
the same two lines at `1711` and `1837-1846`.

## 4. What it copied before it stopped: every trade in reach

The FTMO-1 broker feed (`C:\live-trading\publisher\data\live-trading.json`, `generated_at_utc
2026-12-23T15:50:21Z`, account `***614`) holds the account's last 14 days of closed trades, 47 of them, from
`2026-12-10T02:00:36Z` to `2026-12-23T12:27:23Z`. Matched by source ticket against the copier's `copy_log` and
`history` in `mappings.json`:

| Closed | `copy_log = copied` | Destination deal carrying the ticket | Verdict |
| --- | --- | --- | --- |
| 10 Dec .. 18 Dec (37 trades) | 37 | 37 | **37 of 37 copied**, one row each, no gaps |
| 20 Dec .. 23 Dec (10 trades) | 0 | 0 | **10 of 10 never seen** |

The third column is the destination side: the 19 Dec snapshot holds 218 deals (fetched from 19 Nov onwards), 109 of
them closing deals whose comment is `copy-<source ticket>` or `lim-<source ticket>`, one per closed position, and all
37 of the 10-18 Dec tickets appear among them. The snapshot predates the ten later trades, so the destination can say
nothing about those; what it does confirm is that the copier's own record and the broker's deals agree for every trade
in reach.

The last copy the destination ever made is the US100 ticket `317664680`: opened on cTrader at `2026-12-18T08:17:23Z`,
closed `08:51:22Z`. The last mapping activity is ticket `317697655`, an EURUSD sell limit copied at `10:07:23Z` and
released at `14:32:24Z` when the source order disappeared (no destination fill, so no deal). After that the source
account was flat — no position and no working order — until `17:46:33Z` on **19 Dec**, which is why the outage had no
order to miss for its first 10 h 22 min, and no trade closed and missed for 19 h 39 min (until `03:03:36Z` on 20 Dec),
so nobody saw it.

Over the copier's whole live life `copy_log` ends with two tickets `refused`, and both are its own guards, not
omissions: `313900492` (BTCUSD sell limit, `limit_on_wrong_side`) and `313903306` (BTCUSD position,
`source_stop_wrong_side`), both on 5 Dec. `refusal_log` is a retry counter rather than a list of lost trades: 80
ticket/code entries and 538 counted refusals between 24 Nov and 17 Dec, and the transient ones cleared on a later poll
(`313933993`, a wrong-side limit, copied at 20:00 on 5 Dec; `315996632`, a BTCUSD send refused through Saturday
12 Dec, copied at the Sunday 00:00 open).

## 5. The reconciliation: the ten FTMO-1 trades not copied, three of them on 22 Dec

Source side from the broker feed; the two right-hand columns say whether the copier has any record of the ticket and
what it was doing at that minute.

| Closed (UTC) | Ticket | Symbol | Side | Lots | Open | Close | Gross | Net | In copier | Poll at that minute |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-20T03:03:36 | `317895021` | BTCUSD | buy | 0.01 | 46,738.14 | 46,434.55 | -3.04 | -3.34 | absent | rotating out of `poll.log` |
| 2026-12-20T21:37:47 | `317916387` | BTCUSD | buy | 0.01 | 46,739.50 | 46,434.16 | -3.05 | -3.35 | absent | rotating out |
| 2026-12-21T07:06:47 | `317979895` | EURUSD | buy | 0.01 | 1.06835 | 1.06751 | -0.84 | -0.90 | absent | rotating out |
| 2026-12-21T11:13:19 | `318053821` | US100.cash | buy | 0.01 | 28,026.78 | 27,969.33 | -0.57 | -0.57 | absent | rotating out |
| **2026-12-22T06:49:59** | **`318034683`** | EURUSD | buy | 0.01 | 1.06833 | 1.06751 | -0.82 | **-0.88** | absent | `06:50:20Z exit=1` (oldest surviving line) |
| **2026-12-22T11:24:25** | **`318311678`** | EURUSD | buy | 0.01 | 1.06835 | 1.06943 | 1.08 | **+1.02** | absent | `11:24:20Z exit=1`, `11:25:19Z exit=1` |
| **2026-12-22T13:02:31** | **`318076272`** | XAUUSD | sell | 0.01 | 3,640.19 | 3,568.32 | 71.87 | **+71.40** | absent | `13:01:20Z`, `13:02:20Z`, `13:03:20Z` all `exit=1` |
| 2026-12-23T06:01:03 | `318373129` | EURUSD | buy | 0.01 | 1.06834 | 1.06739 | -0.95 | -1.01 | absent | `exit=1` every minute |
| 2026-12-23T08:07:10 | `318626226` | EURUSD | buy | 0.01 | 1.06834 | 1.06750 | -0.84 | -0.90 | absent | `exit=1` every minute |
| 2026-12-23T12:27:23 | `318640657` | EURUSD | buy | 0.01 | 1.06832 | 1.06742 | -0.90 | -0.96 | absent | `exit=1` every minute |

Ten trades, **net +60.51 USD** on the source account, none of it mirrored. `copy_log` has no row for any of the ten
tickets and `history` has none either, so the copier never reached the point of planning them, let alone refusing one:
the run ended at `prepareCredentials` before the broker connection opened.

The lane's own journal (`trade-review-archive\ftmo-1\2026-12-22T21-01-58-465Z.json`, a snapshot taken at
2026-12-22T21:01:58Z, so the two entries made on 23 Dec came after it) shows the same orders from the source side and
adds the one order that never filled:

| Placed (UTC) | Ticket | What it was | Outcome |
| --- | --- | --- | --- |
| 2026-12-19T17:46:33 | `317895021` | BTCUSD buy limit 46,741.91 | filled 18:01:11Z, closed 20 Dec |
| 2026-12-20T17:06:32 | `317916387` | BTCUSD buy limit 46,741.91 | filled 17:11:08Z, closed 20 Dec |
| 2026-12-21T01:51:34 | `317960793` | US100.cash buy limit 27,751.59 | **cancelled unfilled** the same day: the target was reached without the entry |
| 2026-12-21T03:31:34 | `317979895` | EURUSD buy limit 1.06835 | filled 03:42:03Z, closed 21 Dec |
| 2026-12-21T08:56:34 | `318034683` | EURUSD buy limit 1.06835 | filled 22 Dec 05:06:20Z, closed 22 Dec |
| 2026-12-21T10:26:35 | `318053821` | US100.cash buy limit 28,026.41 | filled 10:26:38Z, closed 21 Dec |
| 2026-12-21T12:21:34 | `318076272` | XAUUSD sell limit 3,640.15 | filled 12:26:58Z, closed 22 Dec |
| 2026-12-22T07:11:36 | `318311678` | EURUSD buy limit 1.06835 | filled 07:30:46Z, closed 22 Dec |
| 2026-12-22T11:26:35 | `318373129` | EURUSD buy limit 1.06835 | filled 23 Dec 04:10:01Z, closed 23 Dec |

So 22 Dec's three closures were two EURUSD trades and one gold trade, and the gold one is the one that mattered: a
sell from 3,640.15 to 3,568.32 for +71.40 net. The 24 stop moves the lane made on 22 Dec between 01:06Z and 13:01:36Z
(18 on the gold ticket, 6 on the EURUSD) were on the source only. Even a live copier would not have mirrored those — it
does not amend a stop or target, by design — but it would have mirrored the entries and the exits.


## 6. Why the published tab is stale since 19 Dec, and nothing else is

The tab reads `data/live-ctrader-copier.json` from the published Pages site. Fetched during this audit:

| Published file | `generated_at_utc` | Verdict |
| --- | --- | --- |
| `data/live-ctrader-copier.json` (`live-ctrader-copier-v1`) | **2026-12-19T07:20:20.797Z** | frozen: this is the 19 Dec document |
| `data/live-trading-lanes.json` | 2026-12-23T15:50:56.365Z | current |
| ftmo-1 feed inside it | 2026-12-23T15:50:21.323Z | current |

`copier-dashboard.ps1` runs three node steps in order and stops at the first non-zero exit: **snapshot**
(`C:\ctrader-relay\copier-snapshot.js`, the deployed copy of `ctrader/copier/live-copier-snapshot.js`, one read of
cTrader account 42585819) → **build**
(`build-live-ctrader-copier.js`, the document) → **publish** (`publish-ctrader-copier.js`, into the checkout
`C:\live-trading\ctrader-publish`, minimum 540 s apart). The snapshot is the step that needs the access token, so
since 19 Dec it has exited 1 every ten minutes and neither the build nor the publish has run. The served copy is
therefore exactly the 19 Dec build; nothing else about it has changed. The failure is what protects the tab here: the
publisher's strictly-newer rule compares `generated_at_utc`, and the build stamps that with build time
(`build-live-ctrader-copier.js:148-149`), so a build over the frozen `snapshot.json` would have passed that check and
published 19 Dec account data under a fresh timestamp.

That is the whole of the staleness. The lanes' own publisher writes `C:\live-trading\publisher\data\*` and is healthy
(23 Dec 15:50Z). The copier's publish checkout `C:\live-trading\ctrader-publish` still holds 19 Dec copies of
`live-trading*.json` because that checkout is only reset when a publish runs; it is a working copy, not what the site
serves, and the site's own copies of those files are current.

## 7. Why nobody was told: three blind spots

1. **Both wrappers swallow the exit code.** `copier-poll.ps1` captures `$LASTEXITCODE` and writes it into `poll.log`
   but never `exit $code`; `copier-dashboard.ps1` records `-- snapshot exit=1` in `dashboard.out.txt` and returns from
   the script. Task Scheduler therefore records `LastTaskResult 0` for both tasks — the dashboard's 16:00:18Z run
   today ended `0` even though its own `dashboard.out.txt` for that run (written 16:00:23Z) says `-- snapshot exit=1`.
   Result-code monitoring cannot see this outage. (The poll task shows `267009`, which only says a run was in
   progress when it was read.)
2. **`health.json` is only written by a successful poll.** The failure path throws before the health write, so the
   last health file still says `status ok` at 19 Dec 07:23:20Z. The built document's heartbeat (`age_seconds 60`,
   "the last poll finished 60s ago and reported ok") was true when it was built and is judged against the document's
   own `generated_at_utc`, so a frozen document can never look stale by its own reckoning. Only a reader comparing
   `generated_at_utc` with the wall clock, or an operator reading `poll.log`, sees it.
3. **Neither failure names the fix.** The poll's error is a bare one line on stderr (deployed copier line `2155`) and the
   snapshot's adds a `refresh_missing:` prefix. The words do say the token expired and no refresh function was
   supplied, but neither names the vault, the expiry date or the consent command an operator would need.

None of these caused the outage; each is why it ran 4 days 8 hours unnoticed. The lanes' own publisher is current
(section 6) and is not part of this fault.


## 8. Is it a genuine recurring fault?

**Not a per-trade fault, but yes a recurring one.** Two separate statements, both needed:

* **Copy correctness is intact.** Before the token expired the copier copied 37 of the 37 FTMO-1 trades closed
  between 10 and 18 Dec, with one mapping row and one destination order each, and left `pending` and `mappings`
  empty. In its whole life `copy_log` ends with two tickets `refused`, both on 5 Dec and both by its own guards
  (section 4). Nothing in the 22 Dec trades was refused, mis-sized, mis-mapped or dropped: they were never read.
* **The stop is deterministic and will repeat.** One access token lasts 30 d 10 h. The 18 Nov consent ran out on
  19 Dec; a token refreshed at that moment would run out on 18 Jan 2027 and a fresh consent taken on 23 Dec would
  run out around 23 Jan 2027. Unless the refresh is wired, the poller dies again at that minute and stays dead. The
  fix is small and already half-present:
  `refreshAccessToken` exists (`CTRADER_OAUTH_20261114.js:261`), `runCopier` already forwards `deps.refresh`
  (deployed copier line `2017`), and the vault already holds a refresh token (the observed error proves it) — the two
  entry points (copier line `2149-2158`, `live-copier-snapshot.js:93`) pass no refresh function, and the relay's own
  CLI shows the six lines that do (`CTRADER_RUN_20261114.js:612-617`).

Not touched, and needing the owner's say-so:

* **Re-consent** (the consent command, an interactive browser sign-in on the VPS) rewrites the sealed vault and would
  restore both the copier and the tab. It is the only way to copy again without a code change.
* **Wiring `deps.refresh`** into the copier and snapshot entry points, and **propagating exit codes** in the two
  `.ps1` wrappers, are changes to the deployed copier and are out of scope for a read-only audit.
* **A monitoring line** on `poll.log`, or on the age of `health.json`, rather than on task results would have caught
  this within an hour.

## 9. State at the close of the audit, and what was not at risk

| Fact | Value |
| --- | --- |
| FTMO-1 (source, `***614`) | balance 10,431.16, **0 positions, 0 orders**, read `2026-12-23T15:50:21Z` |
| cTrader destination (42585819, demo) | balance 23,595.91, 0 positions, 0 orders, 218 deals, 109 closed trades, read `2026-12-19T07:20:20Z` (frozen) |
| source flat when the copier died? | yes: flat from 18 Dec 14:32Z to 19 Dec 17:46Z |
| closes stranded on the destination? | none: `mappings {}` and `pending {}` were empty at the outage, and the destination held nothing |
| live risk today | none from this fault: the source is flat and the tab cannot trade |

cTrader could not be read live after 19 Dec, for the same reason the copier could not: the token is expired and
refreshing or re-consenting would mutate the vault. Every destination fact above is therefore from the 19 Dec
snapshot and the published document, and is labelled as such.

## 10. How this was read (read-only)

Local scratch and downloads are in the ignored worktree folder `tmp/lt06/` (`reconcile.js` / `reconcile.txt`,
`late.js` / `late.txt`, `remote-5..7.ps1`, `mappings.json`, `snapshot-20261219.json`, `dashboard-20261219.json`,
`ftmo1-20261222.json`, `live-trading-ftmo1-20261223.json`). Remote reads were: `Get-ChildItem` with timestamps over
`C:\ProgramData\ctrader-relay\copier` and `secrets`, `Get-Content` of the last lines of `poll.out.txt` and
`dashboard.out.txt`, the 2,000-line `poll.log` counted and filtered by minute, `Get-ScheduledTask` and
`Get-ScheduledTaskInfo` for the two copier tasks, and copies of `mappings.json`, `snapshot.json`, `dashboard.json` and
`trade-review-archive\ftmo-1\2026-12-22T21-01-58-465Z.json`. Local reads were the copier and relay sources in
`ctrader/copier` and `ctrader/relay/src` (the deployed copier identified by re-hashing commit `fd30271b7`'s blob with
CRLF line endings against the VPS hash in `.local/vps-evidence/copier-20261124/final-hash.txt`),
`config/live-trading-lanes.json`, and the broker feed `C:\live-trading\publisher\data\live-trading.json`. Two
published JSON files were fetched over HTTPS to compare `generated_at_utc` with what the VPS holds. No file on the VPS
was written, no task was run or edited, no vault was opened, and no broker connection was made.

