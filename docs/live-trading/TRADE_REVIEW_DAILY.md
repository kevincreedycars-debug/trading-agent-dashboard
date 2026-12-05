# The daily trade review: one PDF per window, at 21:00 Europe/London

What it is: every trade the three FTMO lanes have on the review, as one A4-landscape page each, for the 24 hours that
end at a fixed 21:00 London cutoff - a trade is on it when it was opened or closed inside the window, or was still open
at the cutoff - plus a cover that states the window as instants, what each lane published, and the rule every page is
judged by. The PDF is built from what each lane published only: its closed trades, the positions still open, the M5
candles beside them, the marked ladder and, when the host has it, that lane's own trader state for placements and stop
movements.

What it is not: proof that a trade was live, that a fill was causal, or that the lane has an edge. Nothing in the build
reads the terminal, places an order, moves a stop or asks the broker anything.

## What a page states

- **Entry reason** - the line the trade was triggered on, how the line was identified, and the three legs the owner's
  rule reads, each with its close: held, left, reclaimed, ticked or crossed. The sequence is measured *at the fill*, on
  the closes that had finished before it, by `reclaimSequence()` in `lib/l2l_strategy.js` - the same function the lane's
  own put-back gate calls under `--reentry-sequence`. A page therefore states the verdict the loop would state, and a
  disagreement between the page and the log is a bug in one of them.
- **Sequence: two checks** - the same three legs read a second time, at the instant the limit was placed, beside the
  reading at the fill. `BEFORE FILL COMPLETE` and `BEFORE PLACING NOT COMPLETE` are different statements and both appear:
  an order that rested before the reclaim closed passes the first and fails the second, and its page is headed that way
  rather than `valid`. The placement is matched on the order's own ticket (`order_ticket` equals the position ticket),
  so a second limit at the same level cannot be read as this trade's; the level-and-time match remains only as a
  fallback for a state file that carries no ticket.
- **Stop movements** - the lane's own move rows for that ticket, read from `held_stop`/`new_stop`. When none were
  delivered the page says so and states the stop the entry was placed with; a lane with no trader state says *that*
  instead, so a missing file is never read as a quiet ticket. It never infers a trail from an exit price.
- **Exit reason** - which of the two placed prices the exit sits nearer, in the instrument's own points, with the fill
  and exit instants and the holding time. A position still open at the cutoff has no exit: the page states the snapshot
  it was last seen in, its current price and its floating profit, and says that no exit reason can be given.
- **Result** - net, profit, commission and swap for a closed ticket; floating profit for one still open, marked *not
  realised* and kept out of the night's realised total. No R multiple is stated: an R needs the money risk and the
  account's record carries the risk as a price distance only.
- **Two badges, not one flag** - `BEFORE FILL …` and `BEFORE PLACING …`, each `COMPLETE`, `NOT COMPLETE` or `NOT
  STATED`, with `· LINE INFERRED` when the ladder's marks are closer together than twenty grid points and a fill cannot
  be tied to one line.

## The window, and what the cover has to say about it

The window is instants, not a calendar day: `[21:00 London on the day before, 21:00 London on the review day]`. It is
23 or 25 hours on the two days the clocks change and the cover prints the measured length rather than "24". A trade is
included once, inside its own lane, when it was opened or closed inside the window or was still open at the cutoff; a
ticket that was open at the cutoff and has closed since (a catch-up run reads a snapshot written after 21:00) is on the
review as a position the cutoff caught, with its money marked realised.

The cover states, per lane: the account, the snapshot it was read from, the counts of closed and open trades, the
realised total and the open profit/loss - never added together - and a note line for everything that could not be
stated: a lane with no published snapshot, a lane whose trader state is not on the host, M5 candles missing for a pair,
or a snapshot written before/after the cutoff with the minutes named. A lane is never omitted for being unavailable.


## Two things the page states as limits rather than guesses

The published record does not carry the level a trade was triggered on, so the page uses the marked line the fill sits
nearest - and only when the fill is nearer that line than half the ladder's step. Where the marks are dense the line is
reported as provisional. The record also carries no money risk, so no R is computed.

## Running it

```
node scripts/build-trade-review-pdf.js                         # the 24 hours to 21:00 London today, every lane
node scripts/build-trade-review-pdf.js --date 2026-12-02       # the window ending 21:00 London that day
node scripts/build-trade-review-pdf.js --send                  # build it and email it
node scripts/build-trade-review-pdf.js --send --dry-run        # run the relay's conversation to DATA, send nothing
node scripts/build-trade-review-pdf.js --lanes C:\live-trading\publisher\config\live-trading-lanes.json \
  --levels C:\live-trading\publisher\data\l2l-levels.json \
  --state C:\live-trading\runtime\tmp\live-trading-trader-state.json      # what the task passes on the host
node scripts/build-trade-review-pdf.js --feed <one snapshot> --magic 20261004   # a single-lane run, outside the file
```

`--lanes` names the file every lane is read from; each lane's `published` path is resolved against the folder above the
lanes file (`--lane-root` overrides that). `--state` is repeatable: a bare path belongs to the lane whose `root` is `.`
(the checkout the local trader runs in), and `ftmo-2=<path>` names another lane's file explicitly. A lane with no state
is stated as unstated rather than borrowing its neighbour's.

`--date` names the day whose 21:00 London cutoff closes the window; the default is today in London, which is what the
21:00 run wants.

Outputs, in `.local/tmp/trade-review/daily/` unless `--out` says otherwise (ignored by git):

- `trade-review-<day>.pdf` - the document;
- `trade-review-<day>.html` - the same pages as HTML, which is what the PDF is printed from;
- `trade-review-<day>.json` - every measured value the pages state, for a reader who wants the numbers;
- `trade-review-<day>.eml` - the assembled message, written whenever the mail is not configured or a dry run was asked
  for;
- `deliveries.jsonl` - one line per delivery decision on the n8n route: day, slot, transport, file name, bytes, sha256,
  whether the workflow confirmed the attachment's hash, whether the run was a duplicate, the attempt count, the message id,
  the delivery instant and the recipients. No PDF bytes and no token, by design (see "The audit trail" below).

The wrapper the task runs adds the clock, the marker and the mail route to that script:

```
powershell -File scripts/run-trade-review-daily.ps1 -Send -MailConfig C:\live-trading\secrets\trade-review-mail.json
powershell -File scripts/run-trade-review-daily.ps1 -Send -DryRun -Force -MailKey 2026-12-02-check   # a hand test, its own slot
powershell -File scripts/run-trade-review-daily.ps1 -Send -BrowsersPath C:\live-trading\ms-playwright  # what the task passes
```

`-BrowsersPath` is the folder the chromium build lives in; a task running as a service account needs it, because Playwright
otherwise resolves the browser inside that account's own profile, where none was installed. Registering such a task without
it is refused rather than registered.

The wrapper and the scheduler both call the script directly; there is no npm shortcut, because `package.json` in this
tree is carrying another line of work's edits.

## The schedule: 21:00 UK, through the daylight-saving change, with a same-evening catch-up

Windows Task Scheduler triggers on the host's clock, and the trading host is not on Europe/London. A task set for
"21:00" local therefore drifts by an hour twice a year. So the task fires **every fifteen minutes** and the wrapper
decides:

- `scripts/run-trade-review-daily.ps1` converts the host's clock to `Europe/London` and acts on any run at **21:00 or
  later the same evening** whose marker for the day does not exist - not only inside 21:00-21:14. `StartWhenAvailable`
  means a host that was down at 21:00 fires late, and a window that closed at 21:14 would then lose the evening; a run
  after 21:14 logs `catch-up at HH:mm London` so a 22:40 review is not mistaken for the 21:00 one;
- the review day is the **London date the run is in**, because at 21:00 the trading day is over and the published
  snapshot carries that day's trades. The snapshot is not one day's file - the run at `21:16` on 2026-12-01 found 4 trades
  for `2026-12-01` and 5 for `2026-11-30` in the same published file - so the day has to be named rather than assumed, and
  a run that names yesterday by habit reviews the wrong day without failing;
- `.delivered-<day>` marks a day already **sent** and `.built-<day>` a day already **built** in build-only mode. The two
  are different claims: with one marker name a build-only task would rebuild at every quarter hour, and a sending task
  could think a build was a delivery;
- `.schedule-since` records the day the schedule was first seen, so the missed-report sweep (below) never accuses the
  host of missing reviews it was never asked for. `-Force` overrides the window and the marker for a hand run;
- the log is `.local/logs/trade-review.log`.

**Missed reports are recorded, not inferred.** Every run - including the ones that do nothing because it is 09:00 -
sweeps the days since `.schedule-since` back eight days. A day with neither a built nor a delivered marker gets
`.missed-<day>` beside the PDFs and a `MISSED <day>` line in the log; the next PDF's cover states it:

> **Not delivered.** No review left the host for 2026-12-02: the run at 21:00 London did not happen and the same
> evening's catch-up did not reach the mailbox either. That day has no emailed review, and this line is the record of it.

Registration, run by hand on the machine that should send the mail:

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Send -MailConfig C:\live-trading\secrets\trade-review-mail.json
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Unregister
```

Without `-Send` the task builds the PDF and sends nothing.


## The mail route: n8n's Gmail connection, with SMTP as the fallback

The only mailbox this project is already authorised to send from is the Gmail account bound to the n8n instance as the
`Gmail OAuth2 API` credential (`a8zQUSrZhplJsK43`), which lives in n8n and not on any host. So the host posts the PDF to
a workflow that owns the send, and `--send` takes that route first:

| variable | what it is |
| --- | --- |
| `TRADE_REVIEW_N8N_WEBHOOK` | the workflow's webhook URL; the path is a secret |
| `TRADE_REVIEW_N8N_TOKEN` | the shared token the workflow checks in `x-review-token` |
| `TRADE_REVIEW_MAIL_TO` | the recipient, stated on the message and in the log; the workflow holds the real `sendTo` |

`-MailConfig` names a JSON file **outside this repository** (`{webhook, token, to}`) that the wrapper reads and hands to
the child as environment variables, so neither secret appears in the task's arguments, the log or the tree.

One process builds and sends: the PDF is written, then its bytes are read and posted in the same run, and the body
carries `pdf_sha256` and `pdf_bytes`. The workflow `Live Trading - Daily Review Mail` (`USJNmocdO5OSF5lp`) is:

```
webhook → check the token and the body → Already sent? ──yes──→ answer {ok, duplicate:true, message_id}
                                            └──no──→ Gmail (3 tries, 60 s apart) → record the delivery → answer {ok, message_id, attachment_sha256}
```

- **The answer states the attachment's hash.** `Record the delivery` echoes the `sha256` and byte count it was handed, so
  the host compares them with the file it just built and refuses to record a delivery whose attachment is a different
  file (`lib/n8n_mail_client.js`, `attachment_verified`).
- **The workflow holds the duplicate guard.** It records the slot it delivered in its own static data and answers a
  repeated slot with the message already sent, without touching Gmail. This is the answer to an ambiguous timeout: the
  host's POST arrived, its answer did not, the ladder retried five seconds later, and the retry is answered rather than
  sent.
- **A successful execution is not saved** (`saveDataSuccessExecution: none`), because the webhook node's own output *is*
  the review - the base64 body - so any saved success record holds the PDF. Failures are still saved in full, where the
  bytes are the evidence that is wanted.
- A `200` without `ok:true` is refused, so the host's marker is never written on an answer that did not say it sent.

Retries on the host are `lib/n8n_mail_client.js`: three further attempts at 5 s, 15 s and 45 s on a transport failure,
`429` or a `5xx`. A `4xx` is not retried - it is the workflow refusing this review, and a refused attempt repeated is
how one review is delivered twice.

**Duplicate protection is now on both sides, and the workflow's half is the one that survives a dropped answer.** The host
still writes `.delivered-<slot>` only after a `200 {ok:true}`; the workflow refuses a second send for a slot it has already
delivered. Measured on `2026-12-01T21:39Z` and `21:41Z`, twice, with a deliberately dropped first answer: one mail,
`attempts: 2`, `duplicate: true`, the same message id on a third POST a moment later, and no execution record saved for
any of the three runs.

**The earlier note here was wrong and is corrected, not deleted.** It said `$getWorkflowStaticData` did not carry between
executions, on the evidence of two production posts at `2026-12-01T20:07:32Z` and `20:07:39Z` that both sent. The static
data *did* persist - the old node wrote `{"global":{"delivered":{"undefined": "2026-12-01T20:18:01.377Z"}}}`, a single key
literally named `undefined` because the write referenced a variable that did not exist, so every slot shared one key and
no check could ever be right. The guard was removed rather than left in place looking like one; it is back with the slot
as its key. `--mail-key` still exists for the hand-run test that must not consume the day's slot; the scheduled wrapper
never passes it.

### The audit trail, and what is deliberately not kept

| where | what it holds |
| --- | --- |
| `deliveries.jsonl` beside the PDFs | one JSON line per send or duplicate decision: day, slot, bytes, sha256, whether the attachment's hash was confirmed, message id, delivery instant, recipients |
| `trade-review.log` | the same facts as prose, plus the build's trade lines and any `FAIL` |
| the Gmail message | its subject names the slot: `[trade-review-<slot>] Trade review <day>: …` |
| the workflow's static data | one small object per delivered slot: message id, instant, attachment name, sha256, bytes |
| n8n executions | **failures only**; a successful run is not stored, so no execution record holds the review |


### The SMTP fallback, and what it still needs

The send is `lib/smtp_client.js`, standard library only: STARTTLS on a plain connection, implicit TLS on 465, or a plain
relay; AUTH LOGIN when a user is supplied; DATA with dot-stuffing. No mail dependency was added to `package.json`.

| variable | what it is |
| --- | --- |
| `TRADE_REVIEW_SMTP_HOST` | the relay's host |
| `TRADE_REVIEW_SMTP_PORT` | the port; defaulted from the mode (465 implicit, else 25) |
| `TRADE_REVIEW_SMTP_SECURE` | `starttls` (the default on a non-465 port), `implicit`, or `none` for a local relay |
| `TRADE_REVIEW_SMTP_FROM` | the sender, a bare mailbox or `Name <mailbox>` |
| `TRADE_REVIEW_MAIL_TO` | one or more recipients, comma or semicolon separated |
| `TRADE_REVIEW_SMTP_USER` | the relay's user, when it wants one |
| `TRADE_REVIEW_SMTP_PASSWORD` | that user's password; never logged, never written into the tree |

**Not configured on this host, and not needed there.** No `TRADE_REVIEW_SMTP_*` variable is set and none is wanted: the
n8n route above is the one in use. With neither route configured a `--send` builds the PDF, writes
`trade-review-<day>.eml` beside it and names every missing variable from both routes in the log.

A credential belongs in the environment the scheduled task runs in, or in the host's own configuration - never in the
tree. `--send --dry-run` is the acceptance test for a new route: on n8n it states the webhook host, the file, its size,
the first twelve characters of its hash and the slot, and posts nothing.

## On the trading host, 2026-12-01

Registered on `vmi3697641` (`Administrator@158.220.87.240`). Registered by hand with

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\live-trading\runtime\scripts\register-trade-review-task.ps1 `
  -Feed   C:\live-trading\publisher\data\live-trading.json `
  -Levels C:\live-trading\publisher\data\l2l-levels.json
```

That first registration was **build-only** (no `-Send`), which is why the day's first PDF exists and nothing was mailed;
the sending registration is recorded under "Delivery" below.

- **Why those two paths.** The host keeps two checkouts: `runtime` trades, `publisher` publishes. The runtime's own
  `data/l2l-levels.json` was nine days old on the day of the build (22 Nov) because only the publisher rewrites it; the
  published copy was current. The snapshot is the published one for the same reason.
- **The clock.** The task fires every fifteen minutes (`PT15M`, `StartWhenAvailable`, 45-minute limit) and the wrapper
  decides whether the evening's review is still owed: any run at 21:00 London or later whose marker for the day is absent.
  `Europe/London` does not resolve in Windows PowerShell 5.1 on that host; `GMT Standard Time` does, and the wrapper's second
  attempt is what makes 21:00 UK computable there - a host carrying neither stops with a stated error instead of skipping
  silently.
- **Who the task runs as decides whether it can work at all.** `Administrator` with `RunLevel Highest`; the two failed
  registrations and the reason are under "The 21:01 tick failed twice" below.
- **The date reviewed is the London date the run is in**, not the one before it: at 21:00 the trading day is over and the
  published snapshot carries it. The snapshot holds more than one day - at `21:16` on 2026-12-01 it held 4 trades for
  `2026-12-01` and 5 for `2026-11-30` - so an earlier note here that the file "holds none for 2026-11-30" was wrong, and a
  run that names the previous day by habit builds a full review of the wrong day instead of an empty one.
- **The renderer.** `playwright@1.62.1` with chromium is installed in `C:\live-trading\node_modules` - the parent of both
  checkouts, so node resolves it from `runtime\scripts` without touching the running checkout's own tree. Installed with
  `npm install --no-audit --no-fund playwright@1.62.1` then `npx playwright install chromium` in `C:\live-trading`.
- **Where the files land.** `C:\live-trading\runtime\.local\tmp\trade-review\daily\trade-review-<date>.{pdf,html,json}`
  and the log at `C:\live-trading\runtime\.local\logs\trade-review.log`. The markers beside them are the schedule's own
  record: `.delivered-<slot>` after a send, `.built-<day>` after a build-only run, `.missed-<day>` for an evening that
  produced neither, `.schedule-since` for the day the sweep started counting. They are written only when the run
  succeeded, so a failed send is retried at the next quarter hour rather than marked done.
- **The trader's own state is passed** (`tmp/live-trading-trader-state.json`, the file the lane-1 trader task writes), so
  a page can state the instant the limit was placed instead of saying it is not stated.

First real build on the host: `trade-review-2026-12-01.pdf`, 4 trades, 179,959 bytes, five pages - one cover and one page
per trade, ruling XAUUSD `312098321` invalid, BTCUSD `312225531` invalid, XAUUSD `312136681` valid (closed away from
both), XAUUSD `312324418` valid.

### Delivery: enabled through n8n, and proved by a real send

The route is the one described above. What is on the host, as of `2026-12-01T20:18Z`:

| item | state |
| --- | --- |
| `C:\live-trading\secrets\trade-review-mail.json` | the webhook URL, the 48-character shared token and the recipient; ACL is `SYSTEM:(F)` and `BUILTIN\Administrators:(F)` with inheritance removed, so no other principal can read it |
| workflow | `Live Trading - Daily Review Mail`, id `USJNmocdO5OSF5lp`, active, 7 nodes (webhook, token check with the slot memory, the `Already sent?` decision, Gmail, record, two answers), `saveDataSuccessExecution: none` |
| task | `TradeReviewDaily`, `-Send -MailConfig C:\live-trading\secrets\trade-review-mail.json`, registered `2026-12-01T20:16Z`; re-registered `21:14Z` as `Administrator`/`Highest` after the 21:01 failure below |
| build | `trade-review-2026-12-01.pdf`, 179,951 bytes, sha256 `6f325b6b…`, 4 trades |
| send | execution `7433`, `2026-12-01T20:17:58.694Z` → `20:18:01.380Z`, `sent to a17@live.co.uk as 1a23341d06705438 after 1 attempt, delivered 2026-12-01T20:18:01.377Z` |

The Gmail node's own answer carries `threadId 1a23341d06705438` and the `SENT` label, and the execution record holds the
payload it posted, so the bytes attached can be checked against the `sha256` the host logged. The hand run used the slot
`2026-12-01-test`, so `.delivered-2026-12-01-test` exists beside the PDFs and the day's own slot was still free for the
`21:01` London tick.

Two bring-up facts worth keeping: the two probe sends at `20:07:32Z` and `20:07:39Z` are in the owner's mailbox (the
second proved that n8n static data does not carry a duplicate guard between executions), and the log's first lines were
mojibake until `Write-Log` was told to append UTF-8.


### The 21:01 tick failed twice before it delivered

The first scheduled run started at `21:01:01` London and exited **1 having written no line at all**. `Get-ScheduledTaskInfo`
said only `result=1`. Two causes, both found by making the run speak:

1. **The task's token could not read the secret.** The registrar had registered the task as the interactive caller with
   Windows' filtered token (`Interactive`, `RunLevel Limited`), and the secret's ACL is `SYSTEM` and `Administrators` only.
   A refused read looks *absent* to `Test-Path`, so the wrapper threw at its mail-configuration check, before the first log
   line. Registered instead as `NT AUTHORITY\SYSTEM` (`ServiceAccount`, `Highest`), the secret reads and no login is needed.
2. **Then the renderer failed, with a line this time.** Running as SYSTEM, the print step answered
   `browserType.launch: Executable doesn't exist at C:\windows\system32\config\systemprofile\AppData\Local\ms-playwright\...`:
   Playwright's chromium is installed under the Administrator profile, so SYSTEM cannot see it. So the task is registered as
   `Administrator` with `RunLevel Highest` - the shape the lane-1 trader task already runs on that host, which both reads the
   secret (its elevated token holds the `Administrators` ACE) and finds the browsers.

Three changes came out of it, and they are the reason the next silent failure is not silent: the wrapper's whole body is
inside a `try` that logs `FAIL <message>` and exits 1; the registrar always sets an explicit principal - `-Principal`
defaults to SYSTEM, and the working host uses `-Principal Administrator -RunLevel Highest` - and prints the principal it
registered; and every failure that reaches the log names the account that could not do the thing.

A SYSTEM registration is still possible and would survive a reboot with nobody logged on, but it needs the browsers where
SYSTEM can reach them: `PLAYWRIGHT_BROWSERS_PATH` plus its own copy of the chromium build. Until that is done on a host, the
elevated interactive account is the one that works.

The delivery that followed, on the same evening:

| item | state |
| --- | --- |
| task start | `21:14:46` London, the quarter-hourly tick's own command line, no hand arguments |
| build | `trade-review-2026-12-01.pdf`, 179,945 bytes, sha256 `17fb4ba9…`, 4 trades |
| send | `sent to a17@live.co.uk as 1a23375e5b7c1d4f after 1 attempt, delivered 2026-12-01T21:14:54.506Z`, exit 0 |
| marker | `.delivered-2026-12-01` written `21:14:54Z`; the `21:16` tick then found it and exited 0 without a line, as designed |

**A fourth thing the log was hiding:** the child's UTF-8 output was being decoded with the console's code page, so
`-14.40 net` was landing in the log as `I"AªA+14.40` - mojibake that a reader would take for a sign error. The wrapper now
sets `[Console]::OutputEncoding` and `$OutputEncoding` to UTF-8, and a `-Date 2026-11-30 -Force -DryRun` run at `21:16`
proves the log reads back clean (`+20.92`, `-13.94`, `-14.52`, `-14.40`) while posting nothing.

### What the evening of 2026-12-01 proved, and what it did not

| check | result |
| --- | --- |
| the delivered PDF, copied off the host to the owner's PC | `.local/evidence/trade-review/trade-review-2026-12-01.pdf`, 179,945 bytes, sha256 `17fb4ba90625473c94e51a65fa7c61194672e442eff40c970575cb8a9d98b09f`, five pages - a cover and one page for each of the four trades |
| fresh attachment | execution `7434` recorded `send_key 2026-12-01`, `sha256 17fb4ba9…`, `bytes 179945` - the same bytes as the copy on the PC, so the attachment was the file just built rather than a stale one |
| delivery confirmation | `sent to a17@live.co.uk as 1a23375e5b7c1d4f after 1 attempt, delivered 2026-12-01T21:14:54.506Z`, exit 0, `.delivered-2026-12-01` written `21:14:54Z` |
| duplicate prevention after an ambiguous timeout | dropped first answer, retried at +5 s: one mail, `duplicate: true`, `attempts: 2`; a third POST a moment later named the same message id (`1a2338c272c09cbd`, then `1a2338de770f7e47` on the repeat) |
| no PDF bytes in successful executions | the successful runs at `21:39`/`21:41` left no execution record at all; `ListExecutions` still ends at `7434` |
| evening catch-up | a dry run at `21:33` under its own slot logged `catch-up at 21:33 London: the 21:00 run did not happen, delivering 2026-12-01 now`, built the review, posted nothing and left `.delivered-2026-12-01` untouched |
| the quarter-hourly ticks after delivery | `21:16`, `21:31`, `21:46` exited 0 with no line, because the marker exists |

One consequence worth stating: the `21:34` dry-run rebuild **replaced the host's copy** of `trade-review-2026-12-01.pdf`
(179,952 bytes, sha256 `6e622612…`, because the state file and the ladder had moved since `21:14`). The copy on the PC is
the one that was emailed; the host's copy is that later rebuild. Anything comparing the two must not read the difference
as a mismatch - the emailed bytes are named by the log line and by `deliveries.jsonl`.

### Still open before it runs unattended

Deployed to the host the same evening: `C:\live-trading\runtime` moved from `776707ce` to `fa89ac86` (detached, only
`data/live-trading.json` dirty, as it should be), the review suite runs `16/16` there, and a dry run through the wrapper at
`21:49:09Z` posted nothing, left `.delivered-2026-12-01` at `21:14:54` and wrote no marker for its own slot.

- **A clean 21:00 tick has not been observed.** Both `21:01` attempts failed and the delivery at `21:14:54` came from the
  same command line started by hand. The first tick that has to work with nobody watching is
  `2026-12-02T21:01:00 Europe/London` - `GMT` in December, so `21:01:00Z` - and the ticks after it need only exit 0.
- **Reboot survival is configured but unobserved.** The task's principal is `Administrator` with `Interactive` logon and
  `RunLevel Highest`, so it fires only while that account is logged on. Autologon is set up by
  `scripts/harden-live-trading-autologon.ps1` and has not been tested through a reboot. The alternative - `SYSTEM` -
  survives with nobody logged in but needs its own Playwright chromium, because the installed one lives under the
  Administrator profile (that path is exactly what failed at `21:13:57`).

Both bullets are answered by the SYSTEM registration below, except for the reboot itself: that still needs a maintenance
window, and until one happens "survives a restart" is a reading of the task's settings rather than something observed.

## On the trading host, 2026-12-02: the task moves to SYSTEM

The 2026-12-01 failure was never about the secret's ACL (SYSTEM holds an ACE on it) or about SYSTEM being unable to run
node (node is on the machine's PATH and SYSTEM inherits it). It was one line of Playwright's own resolution: the browser
was installed under `C:\Users\Administrator\AppData\Local\ms-playwright`, and a task running as SYSTEM looks in
`C:\windows\system32\config\systemprofile\AppData\Local\ms-playwright`, finds nothing, and says so. So the fix is to put the
browser where both accounts can name it, not to keep the task tied to a logged-in desktop.

**The browser, at an explicit path.** The tree Playwright had already downloaded was copied to `C:\live-trading\ms-playwright`
(735,085,581 bytes in total: `chromium-1234`, `chromium_headless_shell-1234`, `ffmpeg-1011`, `winldd-1007`; `chrome.exe`
reports `151.0.7922.34`), and `SYSTEM` was granted `ReadAndExecute` on it explicitly, inheritable. It is outside every user
profile, so a reinstall of the browser through the Administrator account cannot move it out from under the task.

**The wrapper names it.** `run-trade-review-daily.ps1` gained `-BrowsersPath`: the folder is checked, `PLAYWRIGHT_BROWSERS_PATH`
is set to it before node starts, and the run logs `chromium: C:\live-trading\ms-playwright` ahead of the build. A folder that
is not there is a `FAIL` line in the log rather than a print that dies a minute later.

**The registrar refuses the shape that failed.** `register-trade-review-task.ps1` gained `-BrowsersPath` and now throws when
a service account is registered without it, because that registration is exactly the one that cannot print. It prints the
browser folder in its receipt beside the principal it registered.

**What is registered now** (`Get-ScheduledTask TradeReviewDaily`, `Export-ScheduledTask`):

| item | state |
| --- | --- |
| principal | `S-1-5-18` (`NT AUTHORITY\SYSTEM`), `ServiceAccount`, `HighestAvailable` - no session, no stored password |
| action | `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\live-trading\runtime\scripts\run-trade-review-daily.ps1" -Send -Feed "…publisher\data\live-trading.json" -Levels "…publisher\data\l2l-levels.json" -MailConfig "…secrets\trade-review-mail.json" -BrowsersPath "C:\live-trading\ms-playwright"` |
| timing | `<StartWhenAvailable>true</StartWhenAvailable>`, every `PT15M` from `2026-12-02T00:01:00Z`, no end, `MultipleInstancesPolicy` `IgnoreNew`, `ExecutionTimeLimit` `PT45M` |
| battery / idle | `DisallowStartIfOnBatteries` false, `StopIfGoingOnBatteries` false, `RunOnlyIfIdle` unset, no wake |
| the evening's tick | the sequence is `:01, :16, :31, :46` each hour, so the evening delivery tick is `2026-12-02T21:01:00Z`, which is `21:01` London in December |

**Measured as SYSTEM, not assumed.** A one-off task (`TradeReviewDaily-SystemProbe`, registered for the probe and removed
straight after it reported) ran the checks under that account rather than under the administrator who was asking:

| check | result |
| --- | --- |
| account | `NT AUTHORITY\SYSTEM`, `IsSystem = True`, working directory `C:\live-trading\runtime` |
| node | `C:\Program Files\nodejs\node.exe`, `v22.19.0`, found by name on SYSTEM's own PATH |
| the review's inputs | all read: `live-trading.json` 2,504,094 bytes, `l2l-levels.json` 87,083, `live-trading-trader-state.json` 590,806, `build-trade-review-pdf.js`, `node_modules\playwright\index.js` |
| the mail secret | `trade-review-mail.json` opened and parsed, keys `webhook, token, to` present (no value printed) |
| the output folder | a probe file written into `.local\tmp\trade-review\daily` and removed again |
| chromium | `C:\live-trading\ms-playwright\chromium-1234\chrome-win64\chrome.exe` present, version `151.0.7922.34` |
| the build itself | `-Send -DryRun -Force -MailKey 2026-12-02-systemcheck` through the registered command line: `trade-review-2026-12-02.pdf`, 170,453 bytes, sha256 `5e2b45eb…`, 4 trades, `exit 0` |
| the first scheduled tick under the new principal | `18:46:01Z`, `result 0`, no line added to the log - before 21:00 London the wrapper exits after its missed-day sweep, which is the designed behaviour and proof that SYSTEM starts the task |

That dry run is the print that failed on 2026-12-01, made by the account that failed, from the path the task now names. It
posted nothing (`dry run: … nothing was sent`), left no marker, and `.delivered-2026-12-02` was still absent afterwards, so
the evening's own slot is untouched. Its one page-1 line, `the facts column still overflows by 1 px at 86%`, is the
documented behaviour of the shrink rule and not a failed print.

**Not changed:** Winlogon autologon (`AutoAdminLogon = 1`, `DefaultUserName = Administrator`, no `DefaultPassword` stored),
the host's boot time (`2026-11-03T14:00:02Z`, so no restart was involved anywhere in this change), and the trading tasks -
the lane, trader-tick, copier and watchdog tasks were all mid-cycle and `Ready`/`Running` with their own results either side
of the registration.

**The 21:01 delivery happened, unattended.** The tick at `21:01:01Z` (task result `0`) built
`trade-review-2026-12-02.pdf` (170,440 bytes) and posted it through n8n; the workflow answered with message
`1a2388fade324bef`, `delivered_at_utc 2026-12-02T21:01:09.798Z`, recipient `a17@live.co.uk`, and
`attachment_sha256` matching the file that was built (`eb518607a02b…`). `.delivered-2026-12-02` was written by that run,
`deliveries.jsonl` holds exactly one line for the slot, and the log ends `exit 0`. That is the first review built,
printed and mailed by an account with nobody logged on: the failure mode of 2026-12-01 (silent, filtered token) is gone.

**Still open:** reboot survival - configured (`ServiceAccount`, `StartWhenAvailable`) but not yet observed, because no
restart has happened since the registration and none should be forced during live trading.

## On the trading host, 2026-12-02: three lanes, a fixed 21:00 window, and two checks

The owner's correction, in three parts: the PDF must cover all three FTMO lanes over the preceding 24 hours ending at a
fixed 21:00 UK cutoff (including the positions still open at it), it must keep realised results apart from open
profit/loss, and it must stop calling a trade valid when the order was placed before the reclaim had completed. What the
build now does:

- **Every lane in the lanes file.** `ftmo-1` (`data/live-trading.json`, magic `20261004`), `ftmo-2`
  (`data/live-trading.account2.json`, `20261005`, half grid) and `ftmo-3` (`data/live-trading.blind.json`, `20261006`).
  The cover lists each one with its account, its snapshot time, its closed and open counts, its realised total and its
  open P/L; an unavailable lane is a row with the reason, never an omission.
- **The window as instants.** `[21:00 London the day before, 21:00 London on the review day]`, computed from the London
  clock (21:00Z in winter, 20:00Z in summer, 23/25 hours across a clock change) and printed on the cover both as words
  and as instants. A trade is on the review when it was opened or closed inside the window, or was still open at the
  cutoff; each appears once, inside its own lane.
- **Realised and open money, apart.** `−58.25` realised on 21 closed tickets and `+7.23` floating on 5 positions at the
  cutoff, on one line each, with the sentence that they are never added together. *Superseded on 2026-12-03: the finished
  build reads snapshots written after the cutoff and reports −56.35 and +6.72, with the three tickets that closed since
  and the two that were revalued named in "The 2 December numbers, and why they moved" below.*
- **Two checks, not one verdict.** Each page carries `BEFORE FILL …` and `BEFORE PLACING …` badges and a two-row table
  naming the instant and the reading of each: the sequence at the fill (what the gate reads) and the sequence at the
  instant the limit was placed (whether the order rested ahead of its evidence). `placed_early` is its own verdict, so a
  trade that passes the first and fails the second can no longer be printed as valid.

**Measured, as a build over the real published files** (`--date 2026-12-02`, the three lanes, the ladder and the runtime
trader state), on the host at `21:23Z` - a build only, no `--send`, into
`.local/tmp/trade-review/sample-all-lanes/`:

| item | measured |
| --- | --- |
| window | `2026-12-01 21:00Z → 2026-12-02 21:00Z` (24 h) |
| lanes | `ftmo-1` 4 closed / 2 open, `ftmo-2` 6 / 1, `ftmo-3` 11 / 2 - all three published |
| money | realised `−58.25` (21 closed), open `+7.23` (5 positions at the cutoff) - superseded, see below |
| pages | 28: cover, index, 26 trade pages (one per ticket) |
| `ftmo-1` checks | every ticket read `BEFORE FILL COMPLETE` **and** `BEFORE PLACING COMPLETE`, each with its own instant (`312219391`: placed `10:41Z` reclaim `10:35`, filled `13:13Z` reclaim `13:05`) |
| `ftmo-2` / `ftmo-3` checks | `BEFORE PLACING NOT STATED` with the reason on the page: those lanes' trader states are not on this host |
| the file | 586,572 bytes, sha256 `945E689c…`, printed by the SYSTEM-owned chromium folder |

**Not claimed:** that the two-check reading is right for lanes 2 and 3 - their placement instants are simply not on this
host, and the pages say so rather than borrowing `ftmo-1`'s state (which would put another account's limit beside their
tickets). Supplying `-State ftmo-2=<path>` / `ftmo-3=<path>` when those traders publish their own state files is the
whole change needed for those two columns to fill in.

**Registration changed with it.** `TradeReviewDaily` now runs
`… -Send -Levels "…publisher\data\l2l-levels.json" -Lanes "…publisher\config\live-trading-lanes.json" -LaneRoot
"…publisher" -State "…runtime\tmp\live-trading-trader-state.json" -MailConfig "…secrets\trade-review-mail.json"
-BrowsersPath "C:\live-trading\ms-playwright"`, principal unchanged (`SYSTEM`, `ServiceAccount`, `Highest`). The
`-Feed` form stays in both scripts as a single-lane run, which is what the unit tests exercise.




### Two layout facts the first builds settled

A stop-move rule is a paragraph and the stop-move table split an unsized fixed layout into five equal slivers, so one
row became a one-word-per-line ribbon 600 px tall and pushed page 4's Result block 117 px below the page edge. The rule
cell is now cut at a clause boundary (the case JSON keeps it whole), the move table sizes its own columns, and a page
whose facts column still overflows is measured in the browser before printing and shrunk by `zoom` to no less than 74%,
with the overflow stated on the page if even that is not enough. `renderPdf` also rewrites the HTML beside the PDF with
the laid-out document, so the two files are the same pages rather than one at 100% and one at 86%.

Two more layout facts the 2026-12-02 builds settled. The facts column had to be where the text went, so the chart went
from 700 to 656 px and the column from 344 to 396: a two-check table, a leg table, a move table and four paragraphs do
not fit a 344 px column at any readable zoom. And `.body` needed `align-items: flex-start`: a stretched flex child
reports the row's height rather than its own, so every page in the first three-lane build claimed to overflow by 2 px at
the 74% floor while the text fitted easily - the measuring code was right and the box it measured was wrong.


## On 2026-12-03: the relay on every page, and a chart that stops at 21:00

Commit `4c64758f` on `fix/trade-review-system-principal`: two files, `scripts/build-trade-review-pdf.js` and
`tests/trade_review_pdf.test.js` (23 tests, all passing). The report it builds was checked against the real published
files, not a fixture, and the build was then deployed to the host as a file copy.

- **The relay is on every page that has a copy.** The copier's own document pairs a lane ticket with the destination
  position (`source_ticket` → `target_position_id`), and each page states the copy it became: the position, the prices
  and volume it was copied at, when it opened and closed, and its money on that account. On 2026-12-02 that is 4 copies
  closed and 2 open at the cutoff, realised −16.66, plus −0.06 for the copy the cutoff caught, and no refusals. The
  counts are per ticket, so a refusal is a page that says so rather than a row in a mapping store, and a refusal is
  dated by the instant the mapping closed rather than by when the copier placed the order.
- **Thirty candles before the fill, the whole trade, fifty after, and nothing past 21:00.** A page used to draw a 24-bar
  lead-in and 6 bars after the exit, which cut a long position's middle out of its own chart. `windowBars()` now draws
  30 completed bars before the fill, every bar the trade lived through, and up to 50 after the exit bar, then drops any
  bar that opens at or after the cutoff - a catch-up build reads a snapshot written hours later, and those candles are
  the next review's. The cutoff is drawn as a dashed line and named in the chart's footer only where it is what ended
  the chart: 8 of the 26 trade pages on 2 December, not all 26.
- **Stop moves stop at the cutoff, and the ones that did not are counted.** The state file read the morning after the
  cutoff still carries the moves made the next morning - 20 rows for EURUSD `312867157`, of which 13 carry an instant
  after 21:00. The page prints the rows inside the window and says how many it left out and why, so a 3 December trail
  cannot read as part of the 2 December night. This also removed the page that overflowed by 198 px: the table now
  carries shorter rule text as it grows (110 characters up to three rows, 84 up to five, 66 beyond), and the case JSON
  keeps every word.
- **The open figure names the instant it was read at.** Floating P/L is the snapshot's, and a catch-up build reads
  snapshots written after the cutoff (06:06-06:10Z here, 547-550 minutes after it). The cover's Money paragraph now says
  so and prints the latest snapshot's instant and its distance from the cutoff, instead of leaving a reader to assume
  the open figure is a 21:00 mark.
- **A page that still cannot fit says so where it can be read.** The 74% floor stands; the statement is now inserted at
  the top of the facts column, because a paragraph appended under a column that is already too tall is a statement
  printed off the page. On this build no page needs it.

### The 2 December numbers, and why they moved

The 21:23Z sample build on 2026-12-02 reported 21 closed tickets and realised −58.25 with 5 positions open at +7.23.
The finished report reads snapshots written at 06:06-06:10Z on 2026-12-03 and reports 24 closed, −56.35, 2 open, +6.72.
The window did not change and neither did any ticket's money: what changed is which column three positions were in,
and what a snapshot says the other two are worth.

| ticket | lane | at 21:10Z | at 06:10Z |
| --- | --- | --- | --- |
| `312628465` US100.cash | ftmo-1 | open, floating +1.42 | closed 2026-12-02T23:52:17Z, net −0.07 |
| `205707993` US100.cash | ftmo-3 | open, floating +1.42 | closed 2026-12-02T23:52:17Z, net −0.07 |
| `205957447` EURUSD | ftmo-2 | open, floating +1.39 | closed 2026-12-03T01:06:00Z, net +2.04 |
| `312867157` EURUSD | ftmo-1 | open, floating +1.50 | open, floating +3.36 |
| `205957431` EURUSD | ftmo-3 | open, floating +1.50 | open, floating +3.36 |

Realised: −58.25 + (−0.07 + 2.04 − 0.07) = **−56.35**. The three that closed were carried at the cutoff and are stated
that way, with their lane's note saying so.
Open: 7.23 − (1.42 + 1.39 + 1.42, the three that left the open column) + (3.36 + 3.36 − 1.50 − 1.50, the revaluation of
the two still open) = **+6.72**. Both figures are the snapshot's, and the cover now says which snapshot.

### What the finished 2 December report is

Built from copies of the published lane files and the copier document taken at 06:06-06:10Z on 2026-12-03, the marked
ladder and lane 1's own trader state (`C:\live-trading\runtime\tmp\live-trading-trader-state.json`, pulled read-only),
with `--date 2026-12-02` and no `--send`:

| item | measured |
| --- | --- |
| pages | 28: cover, index, 26 trade pages - `ftmo-1` 6, `ftmo-2` 7, `ftmo-3` 13 |
| money | 24 closed, realised −56.35; 2 positions open at the cutoff, floating +6.72 |
| per lane | `ftmo-1` 5 closed / 1 open, −16.54 / +3.36; `ftmo-2` 7 / 0, −25.19 / 0.00; `ftmo-3` 12 / 1, −14.62 / +3.36 |
| relay | `ftmo-1` → `#7348195` demo: 4 copies closed, 2 open at the cutoff, no refusals, realised −16.66, −0.06 caught by the cutoff |
| charts | 26 drawn, each with 30 candles before its fill; 8 end at the cutoff and say so; no page draws a bar at or after 21:00 |
| checks | `ftmo-1` reads `BEFORE FILL` and `BEFORE PLACING` from its own state; `ftmo-2` and `ftmo-3` read `NOT STATED` with the reason, because their trader states are not on this host |
| layout | 0 pages with a chart mark past the facts column, 0 with a column taller than its box, 0 drawn past the sheet, 4 shrunk columns, no overflow statement |
| file | 626,348 bytes, 28 PDF pages |

The verification is a throwaway script in `tmp/review-20261202/` (`verify8.js`), which reads the built JSON and HTML and
lays both out in the browser: it asserted the 30/50/cutoff window on every page, that each of the 6 copies opens inside
its page's drawn window, that the 6 relay blocks are the 6 copies, and that the PDF's page count equals the HTML's.

### Deployed, and what it did not touch

The host carries these files as working-tree copies while the runtime checkout stays where it is
(`411d141a`, detached, four files dirty - `data/live-trading.json` plus the three review scripts). On 2026-12-03:

| step | result |
| --- | --- |
| backup | `C:\live-trading\runtime\.local\backup\trade-review-20261203\build-trade-review-pdf.js`, 104,188 bytes, sha256 `2216d548…` |
| placed | 141,327 bytes, sha256 `6c661738…`, which is the file in `4c64758f` |
| syntax | `node --check` exit 0 |
| task | `TradeReviewDaily` unchanged: `SYSTEM`, `Highest`, last run 2026-12-03T10:16Z result `0`, next 10:31Z |
| build from the placed file | into `.local\tmp\trade-review\deploy-20261203`, exit 0: 28 pages, 6 relay blocks, 8 cutoff marks, 623,477 bytes |
| the delivered folder | untouched: `.delivered-2026-12-02` still 2026-12-02 21:01:09, `trade-review-2026-12-02.pdf` still 170,440 bytes sha256 `eb518607…`, no `.missed-*` marker |

That host build reads the 10:10Z snapshots, twelve hours later again, and so reports 26 closed and 0 open with realised
−53.41: both positions the cutoff caught have closed since. It is evidence that the placed file runs on the host with the
host's own inputs; it is not the finished 2 December report, which is the build in the table above, whose inputs are
fixed at 06:10Z. The 21:01Z delivery, its message id and its `.delivered-2026-12-02` marker are untouched by either.

**Still open on this lane:** `ftmo-2` and `ftmo-3` placement checks are `NOT STATED` until those traders publish their
own state files (`-State ftmo-2=<path>`, `-State ftmo-3=<path>`); the relay's document publishes no floating value, so
the two open copies are counted but carry no P/L; and the copier document was 238 minutes old when the local report was
built, past the 30 minutes it allows itself, which its own note states.



`tests/trade_review_pdf.test.js` (23 tests): which tickets the window holds (opened or closed inside it, the positions
still open at the cutoff, a close after the cutoff marked as caught by it, and the 23/25-hour windows across the clock
changes), which marked line a fill can be tied to and when the line is provisional, a fill with no completed reclaim
behind it being incomplete, a fill whose sequence completed at the fill but not at the placement being `placed_early`
rather than valid (and the same entry placed after the reclaim passing both checks), that a placement is matched on its
own ticket before its level, how an exit is named, that the stop columns read the trader's `held_stop`/`new_stop`, that
a ticket with no move row is stated that way, that a stop moved after the cutoff is counted on the page rather than
printed as part of the night, that a chart draws thirty candles before its fill and fifty after its exit and none past
the cutoff - and says the cutoff ended it only when it did - that the document carries the window, the coverage, the two checks and no
page it cannot fill, that an unavailable lane is a row with its reason, that a position still open has its own page with
its floating money kept out of the realised total, that a run with no relay builds the files and sends nothing, that a
dry run without a send is a usage error, the message and dot-stuffing rules - and, for the n8n route: the two variables
it names, that neither the token nor the webhook path is ever printed whole, the payload's hash and size, a 503 retried
into a delivery, a 401 reported once and not retried, a `200` without `ok:true` refused, a transport failure stated with
its attempt count, and `deliver` posting the built file under its slot while a refusal leaves the caller with an error
(which is what keeps the marker unwritten). The two newer tests hold the duplicate path - a workflow answer of
`duplicate: true` is not a send, its receipt names the message already sent, and the audit line beside the PDF records
`duplicate: true` while carrying neither the PDF nor the token - and the attachment assertion: an answer stating a
different `attachment_sha256` is an error rather than a delivery, the right hash is a delivery marked verified, and an
answer that says nothing about the attachment is a delivery with no such claim. The PDF itself is printed by a browser
and is not asserted in the unit suite.

## Provenance

Built from the same reading as `docs/live-trading/TRADE_REVIEW_20261130.md`, whose sample is
`.local/tmp/trade-review/daily/trade-review-2026-11-30.pdf` - six pages, five trades, the three gold stop-outs flagged
invalid, valid, valid. The snapshot it was built from is a copy of the published lane file taken for that review; on the
host, the job reads `data/live-trading.json` as published.

## 2026-12-03: three page defects fixed, and the fix is on the host

Commit `ead378e5` carries three corrections to the pages a reader actually looks at, and `tests/trade_review_pdf.test.js`
now holds them:

- **A five-digit axis that reads its own prices.** The chart's left gutter was measured from a fixed character budget, so
  a price such as `27500.00` was drawn clipped - and a clipped monospace label reads as a different price rather than as a
  clipped one, which is how a US100 pane showed `7500.00`. The gutter is now measured from the widest tick label the chart
  will actually print, so US100 and BTCUSD carry their true five-digit axes and XAUUSD still fits.
- **Times that fit the box.** The first and last time labels were always anchored `middle` and were cut by the pane's
  edge; they are now anchored inward (`start` at the left edge, `end` at the right).
- **The relay's open money, quoted from the document.** A relay page states the destination's open P/L as
  `equity - balance` only while `account.open_positions` equals the number of copies this review holds open, marks it
  `est`, and quotes the copier document's own `equity_basis` as `basis_text` rather than paraphrasing it. The earlier
  sentence that the relay's document publishes no floating value was false - it publishes an account-wide estimate - and
  is gone. Freshness is judged against the report cutoff, not the build clock: the 2 December relay read is `23` seconds
  late and `stale false`, while its `age_seconds` is still reported.

Focused suite: `26/26` pass (`node --test tests/trade_review_pdf.test.js`).

**Deployed to the trading host** (`158.220.87.240`, `C:\live-trading\runtime`) on 2026-12-03 between 20:41Z and 20:43Z,
before the 21:00 London run:

- `scripts/build-trade-review-pdf.js` LF-normalised sha256 `07063828D3CB2A1...E32DA7161` (172,402 bytes) and
  `tests/trade_review_pdf.test.js` `9E3BE7F5EB43200...17DCAE634` (58,798 bytes), both byte-identical to `ead378e5`.
  Before the copy the host held the `7664698e` builder (`9508A49DE8A5E5A...093803A7E`), so nothing host-only was lost;
  the previous files are backed up in `C:\live-trading\runtime\.local\backup\trade-review-deploy-20261203T204138Z`.
- On the host: `node --test tests/trade_review_pdf.test.js` is `26` tests, `26` pass, `0` fail.
- A real render of the 2026-12-03 window with the task's own arguments, to a scratch `--out` and with no `--send`, wrote
  31 pages and sent nothing; the day folder `.local/tmp/trade-review/daily` was not touched.
- The 2026-12-02 report that was emailed at 21:01Z, its `170,440`-byte PDF and its `.delivered-2026-12-02` marker are
  untouched, and no historical report was resent. The scheduler (`TradeReviewDaily`, SYSTEM, every quarter hour) picks
  the deployed builder up on its own next 21:00 London run.
- What this proves: the host now builds with the fixed code. What it does not prove: that tonight's report is correct -
  that is read from the PDF the 21:00 run delivers.

**Read back from the automatic run at 21:01Z the same evening.** The task fired at 21:01:10Z, built 31 pages
(`trade-review-2026-12-03.pdf`, 696,265 bytes, sha256 `831def3f182f3a...b83c2737`), posted it to the n8n workflow and
delivered it to `a17@live.co.uk` as message `1a23db61c5e96340` at 21:01:15Z, attachment hash confirmed by the workflow, one
attempt, no duplicate, and wrote `.delivered-2026-12-03`. The log carries the relay sentence only the fixed builder
writes - `+1.96 ... the document marks that equity an estimate on its own stated basis: "broker balance plus the open
positions marked at the broker's own reference price"` - so the emailed report was printed by `ead378e5`, not by the
previous builder. The 2026-12-02 delivery line in `deliveries.jsonl` is unchanged (message `1a2388fade324bef`,
170,440 bytes) and nothing historical was resent.


## 2026-12-05, later: the pages redesigned - numbers on the right, two windows under each chart, labels in the margins

The owner read the revised 4 December presentation and asked for six changes to how a trade page is laid out. All six are
in the builder on this branch, printed again from the same seven frozen 4 December inputs and saved **separately** as
`after/trade-review-2026-12-04-redesign.{pdf,html,json}`. The delivered report and the emailed revision are untouched,
no mail was sent, and neither `deliveries.jsonl` file changed.

**1. The numbered explanations moved into the right-hand column.** 1, 2 and 3 are ringed badges in the facts column,
matching the chart's own marks, each naming the bar and the close it stands on. They keep the meaning they have always
had, which was verified before anything was moved: 1 the close that held the level, 2 the close that left it, 3 the close
that came back across it - the three legs of the leave-and-reclaim sequence, not an order and not a fill. A separate
block now states, in plain English, what established the setup, what triggered the signal, and when the limit was placed
and the trade actually filled; the order and the fill are events of their own, with their own instants, taken from the
trader's placement row rather than inferred from the fill.

**2. Two detail windows under every chart.** An *entry detail* centred on the fill and a *stop/exit detail* centred on the
exit, each holding ten M5 candles before the event candle and ten after it, drawn from the same published series the main
chart draws: actual candles with a real price and time axis, not a sketch. Each window carries the trigger level and the
rungs around it, the stop's path inside that window, the stops it changed to, and - where it falls inside the window -
the signal mark. A position the cutoff caught has no exit bar to centre on, so its window is the last ten candles
published before 21:00, under the stop it was carrying, labelled "Still open at cutoff". Every window states its own
coverage: how many candles it holds, how many the series could not supply, and whether the cutoff ended it. A stop exit
is named only where the exit price sits at the stop in force; otherwise the window states the exit reason it can support,
or says the record carries none.

**3. Every label moved into the margins.** The numbered badges, the fill and exit labels, the stop's levels and the
level and target labels all stand in a band reserved outside the plotting area, joined to their exact point by a short
leader and a small dot. The bands are cut before a candle is drawn, so a label cannot sit on one. The event coordinates
themselves did not move, the stop's path was not shifted to make room for anything, and the one label that still lives
inside the plot is the `R` of a later re-entry - which the review keeps as one small, unobtrusive mark. The chart's own
audit (`chartAudit`) now measures all of this: a label in the candles, a label over a mark or another label, a leader
through a label, a label outside its band, or a label the chart could not place at all are all failures, and it runs over
the main chart and both windows of every page.

**4. The stop is red.** The stepped stop line is drawn in its own red (`#8c1c1c`), dashed `9 4` and heavier than any
placed price, on the main chart and in both windows, so it is distinguishable from a red candle body and from a sell
marker. Its recorded prices and amendment instants are unchanged, and the long stop-movement log is still not on the page:
the facts state the count, the first level and the last, the chart labels only the levels that begin a run wide enough to
read, and the "history incomplete" warnings stay one sentence.

**5. FTMO 2 draws both grids - and is read on the one it trades.** An FTMO 2 page draws the marked L2L lines solid and
the halfway (0.5 L2L) lines dashed, with a one-line key under the chart and the trade's own line drawn heavier and
labelled. The grid is read by `lib/l2l_strategy.gridLevels`, the function the lane's own gate calls, and never guessed:
every price on the page is a marked price or the exact midpoint that module inserts between two of them. This corrected
the level on **seven FTMO 2 tickets**, which had been tied to a marked line 137-727 points from the fill: the trader's own
placement rows record the midpoints to three decimals, so the evidence was already there. Two of the seven - `206685354`
and `206715952` - change from `NOT COMPLETE` to `COMPLETE`, because the legs had been read against a line 725 points away
where no leg could be read. Every ticket, count, price and net is otherwise unchanged, and the guard proves it.

**6. The report is ordered model -> instrument -> entry time -> ticket.** ftmo-1, ftmo-2, ftmo-3 (the relay's copies stay
on the lane it mirrors and keep their own row on the cover), and inside each lane EURUSD, NASDAQ/US100, Gold/XAUUSD,
Bitcoin/BTCUSD, then anything else; within an instrument, the actual entry time, with the ticket breaking a tie. The
broker's own symbol is what the page prints; the alias (`US100.cash` = the Nasdaq) is used only to group. The index
follows the same order, carries an instrument heading per group, and now states each trade's own page number - 60 rows,
all 60 correct.

What did not change, deliberately: fifty completed M5 candles before the fill, the whole trade, up to fifty after the exit
and never past 21:00 London; the BUY/SELL headers; both sequence checks; realised money kept apart from cutoff open P/L;
every missing-evidence label; one small `R` for a later re-entry and nothing else of that trade; no filenames on a page.

**Checked:** `node --test tests/trade_review_pdf.test.js` is **42 tests, 42 pass, 0 fail** (five added: the grid a half
lane is read on, the two windows with their coverage, the tail window of a position the cutoff caught, the report's order,
and the index's page references). `_tools/compare-cases.js` - rewritten to match cases by lane and ticket, because the
pages are now in a different order - reports **698 differences: 8 provenance, 525 presentation, 165 restated fields on the
7 named tickets, 0 FAILED**, so no other ticket, money, count or verdict moved. Over the built document: 64 pages, nothing
past the sheet edge, the facts column shrunk on 35 pages with a floor of 0.85, **0 problems from the chart audit over all
180 charts**, 0 labels dropped, every index reference correct, and the order verified from the case document.

**Deployed** to `C:\live-trading\runtime\scripts\build-trade-review-pdf.js` (272,020 bytes, sha256
`398ed6ec...63ee4d9`, byte-identical to the file reviewed here, blob `8ecbeead...` once git has normalised its line
endings as it does for every file here, `node --check` exit 0). The builder it replaced - the marker-fix
file, `9861098c...` - is kept beside it as `build-trade-review-pdf.pre-398ed6ec.js`, with the two older ones still there.
The `TradeReviewDaily` task, its wrapper, its arguments, its quarter-hourly cadence and the n8n route are untouched; the
deployed builder prints from the 2026-12-05 window on. **The branch is deployed but not merged**: `main` does not contain
it (`git merge-base --is-ancestor main agent/daily-trade-reports` exits 1) and has moved on its own in the meantime -
another agent's live-trading commit, `32930a43` when this was written - so nothing of `main` was merged here and nothing
of this was merged there. No mail was sent in this pass, and the 4 December report a reader was already emailed keeps the
presentation it was sent with.


