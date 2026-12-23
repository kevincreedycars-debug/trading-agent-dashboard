# The copier renews its own token, reconnects and says how long it was down: 2026-12-23

What this is: the fix for the outage the note `CTRADER_COPIER_AUTH_OUTAGE_20261219.md` recorded. That note proved the
copier stopped on 19 December for want of a refresh call, that nothing renewed an access token at its expiry, that
both scheduled wrappers exited 0 whatever happened, and that `health.json` went on saying `ok` because it is only
written by a poll that finished. This note records what was changed, what was deployed, and what the host now says.

Deployed and verified on 2026-12-23 between 17:27Z and 17:33Z. The connection is back: the first restored poll at
`17:28:41Z` renewed the access token, rewrote the vault, connected to account `42585819` (demo) and read one source
position; the polls at `17:29:20Z`, `17:30:21Z`, `17:31:19Z` and `17:32:23Z` each exited 0 with nothing left to copy,
and the dashboard task at `17:30:20Z` snapshotted, built and published for the first time since 19 December.

## What was wrong, in one line each

1. The copier's command line ran `main(process.argv.slice(2))` with no dependencies, so `runCopier` forwarded
   `refresh: undefined` to `prepareCredentials`. `refreshAccessToken` existed and was exported, but only the test
   harness ever passed it, so every poll after the token's expiry ended `refresh_missing`.
2. The snapshot script did the same: `prepareCredentials({ vaultPath, store, fs })` with no `refresh` and no margin,
   so the ten-minute dashboard task failed the same way and the published read froze on 19 December.
3. Both wrappers swallowed the exit code: `$ErrorActionPreference = 'Continue'`, no `exit`, so the tasks read
   `result=0` while `poll.log` and `dashboard.out.txt` said `exit=1`.
4. Nothing recorded a connection failure, its start, its end or its duration, and the health file - only written by a
   poll that finished - kept its last `ok` for the four days of the outage.
5. Nothing retried: a refused token endpoint or a dropped socket cost the whole minute, or the whole ten minutes.

## What changed

Relay sources (`ctrader/relay/src/`, deployed to `C:\ctrader-relay\`):

- `CTRADER_CONNECTION_HEALTH_20261223.js` (new) - the connection record. One small JSON file holding the state, since
  when, the last attempt, the last success, the last failure with its code and message, the open outage if there is
  one, the last recovery, the last fifty closed outages (each with start, end, duration in seconds, failed attempts,
  first code and message, what recovered it and whether a token refresh did), and the counters: failures, recoveries,
  refreshes. Also `retryAttempts`, the retry both entry points use.
- `CTRADER_COPIER_20261119.js` - `copier-20261223.1`. The command line now wires the OAuth refresh
  (`defaultRefresh`, the same call `CTRADER_RUN_20261114.js` makes with `globalThis.fetch`), and `runCopier` falls
  back to it when no refresh was handed in. `runCopier` retries a failed connect three times (5 s then 10 s apart),
  reconnects up to twice in a running loop when a poll throws `socket_closed` or `session_closed` (reset by a poll that
  succeeds), records every attempt in the connection record (`--connection-health <file>`), and writes a `failed`
  health file with the reason when it cannot connect - so the page stops reading the last `ok`. Exit codes: 4 for a
  connection that could not be made or kept, 2 for the account confirmation mismatch, 0 otherwise, as before.
- `CTRADER_COPIER_20261119.test.js` - 60 tests (was 54): the wired refresh renews an expired token and rewrites the
  vault; a refresh that fails is retried, recorded and exits 4 with a failed health file; a connect that fails once is
  tried again and the outage is closed with its 30 s duration; a socket that drops mid-poll is reconnected and the next
  poll finishes the run; a socket that cannot be re-established ends with exit 4 and a stated failure.

Copier side (`ctrader/copier/`, deployed to `C:\ctrader-relay\` and `C:\ctrader-relay\copier\`):

- `live-copier-snapshot.js` (deployed as `copier-snapshot.js`) - supplies the refresh with an eleven-minute margin
  (the task runs every ten minutes, so a token that would lapse before the next run is renewed by this one), retries a
  failed read three times on a fresh connection and a renewed token, and records each attempt (`--connection-health`).
  Its stdout summary gains `attempts` and `refreshed`.
- `copier-poll.ps1` - passes `--connection-health "$root\connection-health.json"`, prints one summary line for the
  task's own output file and ends `exit $code`: the task's result is now the copier's.
- `copier-dashboard.ps1` - passes `--connection-health` to the snapshot step and to the build step, records a failing
  snapshot or build in `$script:exitCode`, writes `== exit <code>` into `dashboard.out.txt` and exits with it. A
  publish refusal is still recorded and not passed on, as the wrapper's own note says.

Published document (`lib/`, `scripts/`, deployed to `C:\ctrader-relay\copier-tools\`):

- `lib/live_ctrader_copier.js` - `buildDocument` takes `connectionHealth` and publishes the record under
  `connection.connection_record` (`connectionRecord()`): state, since, last success and failure, last recovery, open
  outage, counters, the ten most recent outages and `record_read_at_utc`. `null` when no record was supplied - the
  document never invents a connection fact.
- `scripts/build-live-ctrader-copier.js` - `--connection-health <file>`; the summary line carries
  `connection_record`.
- `scripts/validate_live_ctrader_copier.js` - a published record must be an object or null, its state one of
  `ok|failing|unknown`, its counters whole numbers and every outage dated and measured; a document without one still
  validates.
- `tests/live_ctrader_copier.test.js` - the published record and its refusals. `tests/live_ctrader_copier_snapshot.test.js`
  (new) - the snapshot's arguments, the renewal, a retried read and a failed one.
- `ctrader/relay/README.md` - the new module, the deploy list and the test count (eleven files, 274 tests).

## Where the record lives, and how the reviewer reads it

- `C:\ProgramData\ctrader-relay\copier\connection-health.json` - the copier's and the snapshot's own record, written
  by both wrappers. It is a state file, not source: it stays under ProgramData with the mapping store and the health
  file.
- `connection.connection_record` in the published copier document - the same record, carried into
  `data/live-ctrader-copier.json` on every build. On the host that is `C:\live-trading\publisher\data\live-ctrader-copier.json`,
  which is the file the daily trade reviewer's builder reads (its lane root is `C:\live-trading\publisher` and the
  copier is resolved as `<lane-root>/data/live-ctrader-copier.json`). The `TradeReviewDaily` task was not changed.

The record starts with this deploy: the 19-23 December outage predates it and is in the outage note, not in this file.
The first restored poll recorded one refresh (`refreshes_total: 1`) and no failures; a run that cannot connect records
its failure against this same file, so the next outage is a record with a start, an end and a duration.

## Tests

Run in the worktree on 2026-12-23, before any host write:

- `node --test` on each of the eleven `ctrader/relay/src/CTRADER_*.test.js` files: 274 pass, 0 fail (transport 42,
  adapter 37, copier 60, BTCUSD 24, relay core 22, secrets 17, journal 17, run 16, OAuth 15, consent 13, connection
  health 11).
- `node --test tests/live_ctrader_copier.test.js` 15 pass; `tests/live_ctrader_copier_snapshot.test.js` 4 pass.
- The two wrappers parse with no error under `[System.Management.Automation.Language.Parser]::ParseFile`, and
  `node --check` passes on every changed JavaScript file.

## Deployment, with the previous version kept

Backed up first, to `C:\ProgramData\ctrader-relay\backups\copier-20261223\`, by SHA-256 and length as read from the
host at `17:27:43Z`:

| file on the host | before (SHA-256, bytes) |
| --- | --- |
| `C:\ctrader-relay\CTRADER_COPIER_20261119.js` | `69cabe27...6974`, 111,986 (`copier-20261124.1`, CRLF) |
| `C:\ctrader-relay\copier-snapshot.js` | `fcdf7078...be2a`, 14,307 |
| `C:\ctrader-relay\copier\copier-poll.ps1` | `78f4a3ee...f276`, 2,228 |
| `C:\ctrader-relay\copier\copier-dashboard.ps1` | `63a572b6...4402`, 3,623 |
| `C:\ctrader-relay\copier-tools\scripts\build-live-ctrader-copier.js` | `87a5e041...72fe`, 8,604 |
| `C:\ctrader-relay\copier-tools\scripts\validate_live_ctrader_copier.js` | `2f2eae56...9fdf`, 7,461 |
| `C:\ctrader-relay\copier-tools\lib\live_ctrader_copier.js` | `738dcaf3...0dcb`, 49,337 |
| `C:\ProgramData\ctrader-relay\secrets\ctrader.vault.json` | `580275e5...6499`, 842, rewritten at 17:28:45 by the renewal |

Installed (each checked against the repository's own bytes before and after the copy, with both tasks disabled for
the swap as the relay README's deploy says, then re-enabled):

| file on the host | after (SHA-256, bytes) |
| --- | --- |
| `C:\ctrader-relay\CTRADER_CONNECTION_HEALTH_20261223.js` (new) | `b019be30...e31b`, 13,852 |
| `C:\ctrader-relay\CTRADER_COPIER_20261119.js` | `c205a167...5152`, 118,770 (`copier-20261223.1`) |
| `C:\ctrader-relay\copier-snapshot.js` | `d7a1d888...c98c`, 18,256 |
| `C:\ctrader-relay\copier\copier-poll.ps1` | `ec1dc750...949e`, 2,658 |
| `C:\ctrader-relay\copier\copier-dashboard.ps1` | `53cbca1a...e856`, 4,401 |
| `C:\ctrader-relay\copier-tools\scripts\build-live-ctrader-copier.js` | `262c6023...1a6f2`, 8,836 |
| `C:\ctrader-relay\copier-tools\scripts\validate_live_ctrader_copier.js` | `0095a3c5...e336`, 9,170 |
| `C:\ctrader-relay\copier-tools\lib\live_ctrader_copier.js` | `24056cd8...bab1`, 46,138 |

Not touched: the scheduled tasks (their actions, triggers, principals and cadence are as registered on 19-20 November;
only the enable/disable around the swap), the vault's contents beyond the renewal the copier itself performs, the
mapping store, the kill switch, the symbols file, `CTRADER_RUN_20261114.js`, `CTRADER_OAUTH_20261114.js` and every
other relay file, the publisher checkout, and the trade reviewer's own tree or task. The staging folder used for the
upload was removed after the swap; the backups above were kept.

Rollback: copy the eight backups back over the targets and run one poll (`schtasks /run /tn ctrader-copier-poll`). The
mapping store is not touched by a code swap, so nothing is re-sent.

## What the host says after the deploy

- `poll.log`: `17:28:41Z exit=0` (the manual run), then `17:29:20Z`, `17:30:21Z`, `17:31:19Z`, `17:32:23Z` each
  `exit=0` - the four days of `exit=1 failed: the access token has expired and no refresh function was supplied` end at
  `17:28:20Z`.
- `poll.out.txt` for `17:28:41Z`: `the access token was near its expiry and was refreshed; the vault was rewritten`,
  `destination: account 42585819 on "FTMO Platform" (demo)`, `copier copier-20261223.1: poll 60s, LIVE sends`, and
  `poll 1: ok source 1 position(s) open 1 close 0 refused 0 released 0`. The vault file grew from 842 to 853 bytes at
  `17:28:45` - the renewed pair written back through the same DPAPI store.
- One mapping was written on reconnection: ticket `318770600` (BTCUSD, 0.01 lot) to destination position `64035418` at
  `17:28:46.780Z` - the position FTMO-1 held open at that moment, mirrored as the copier mirrors any open source
  position. No ticket from 22 December was copied or re-sent: `mappings.json` holds exactly one mapping copied since
  22 December, and the copy log holds none.
- `health.json`: `version copier-20261223.1`, `status ok`, `finished 17:31:22.563Z`, `positions 1`, `actions 0`,
  `refusals 0`. Before the deploy it still said `ok` for `2026-12-19T07:23:20.810Z`.
- `connection-health.json`: `state ok`, `refreshes_total 1`, `last_refresh_utc 17:28:45.233Z`, `failures_total 0`,
  `recoveries_total 0`, `outages []`, `updated_utc 17:32:23.146Z`.
- `dashboard.out.txt` for `17:30:20Z`: `-- snapshot exit=0` (positions 1, orders 0, deals 203, balance 23595.91,
  `attempts 1`, `refreshed false`), `-- build exit=0` (mappings 130, differences 0, closed trades 101, `heartbeat ok`,
  `connection_record ok`), `-- publish exit=0`, and `== exit 0`.
- `publish-state.json`: `last_published_at_utc 2026-12-23T17:30:35.465Z`, commit `00b1ab095`, pushed
  `e9d9ed74d..00b1ab095` to `main`, `publish_count 4097`. The previous publish was `2026-12-19T07:20:25.586Z`.
- Tasks: `ctrader-copier-poll` and `ctrader-copier-dashboard` both `Ready`, last result `0`, next runs at `17:32:17Z`
  and `17:40:17Z`.
- The failure path, proved in a sandbox of its own under the staging folder (a vault path that does not exist, its own
  health and connection-record files, `--dry-run --once`): three attempts logged, exit `4`, and the sandbox record
  `state failing`, `failures_total 3`, `first_code vault_missing`. The production record was unchanged by it
  (`state ok`, `failures_total 0`).
- The published record travels: `C:\live-trading\publisher\data\live-ctrader-copier.json` (191,792 bytes, modified
  `17:30:59Z`) and `C:\live-trading\ctrader-publish\data\live-ctrader-copier.json` both carry
  `connection.connection_record` with `state ok`, `refreshes_total 1` and `record_read_at_utc 17:30:25.050Z`.

## What this does not do

- It does not replay the ten trades FTMO-1 placed while the copier was down (the 22 December list in the outage note),
  and nothing was sent for them: only the one open position was mirrored on reconnection, as above.
- It does not change any trading rule or risk setting: `--max-lots 0.5`, `--max-open 4`, the symbol map, the kill
  switch and the mapping store's semantics are as they were.
- It does not shorten the token's own life: the copier renews within two minutes of expiry and the snapshot within
  eleven, and both retry. If the refresh token itself is ever refused or revoked in the cTrader portal, the run records
  the failure, exits 4 and the health file says `failed` with the reason - that is the one case that still needs the
  owner's manual consent.
