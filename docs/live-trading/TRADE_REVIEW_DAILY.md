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
  realised* and kept out of the night's realised total. Each closed ticket also carries its R before and after costs: the
  net result over the money the ticket risked - the distance from the stop it was **accepted** with to the price it
  actually filled at, times the contract size and the lot size, in the account's own money (`rMultiple`). The chart's
  small `R` re-entry marker is a different thing: it marks a later re-entry, not a multiple.
- **Two badges, not one flag** - `BEFORE FILL …` and `BEFORE PLACING …`, each `COMPLETE`, `NOT COMPLETE` or `NOT
  STATED`, with `· LINE INFERRED` when the ladder's marks are closer together than twenty grid points and a fill cannot
  be tied to one line.

## The summary page, and what a reader takes from it

The first page states the night in four figures and four cards, the four periods beneath them, and nothing else:

- **Net realised P/L** - every closed trade's net result, on all four accounts, in the accounts' own currency (they
  declare USD; nothing is converted).
- **Net R** - the signed sum of every closed trade's R after costs, winners added and losers subtracted, with the
  before-costs figure beside it. It is **Unavailable** the moment any closed trade on any of the four accounts has no
  evidenced risk: a total over part of the night is not the night's result. When only some accounts are whole, their sum
  is stated as a labelled **subtotal** - `FTMO 1, FTMO 2 and FTMO 3 only: −4.23R, a subtotal and not the review's R` -
  never as the headline, and never in place of a period's figure.
- **Win rate** - wins over every closed trade across the four accounts, with a break-even counted in the denominator.
- **Positions open** - how many positions the cutoff caught, with their P/L only where a snapshot written at 21:00 valued
  them; otherwise `open P/L Unavailable`, never zero and never another instant's reading.

Beneath them the summary prints the day, the week to date, the month to date and the rolling 30 days from **one shared
block** (`summary.periods` in the case JSON): a row each, with the window it covers and the hours it held, closed trades,
wins / losses / break-evens, net realised P/L, Net R and the win rate, then each period's instruments. The day is this
review's own window; the week opens at the 21:00 close of the Sunday before, the month at the 21:00 close of the last day
of the previous month, and the rolling 30 days at the 21:00 close thirty days before the review's - thirty consecutive
reporting days to the same cutoff, 720 hours, or 721 where the clocks went back inside it - all running to the same
cutoff, and a closed trade is in a period by the instant it closed.

**The four figures of a period do not share one coverage.** Each is stated from the evidence it needs, and a gap in one
never blanks the others:

| Figure | Stated when | Not stated when |
| --- | --- | --- |
| Realised P/L | every closed ticket in the period states an amount, and the account's record reaches the period's first instant | the record falls short, or a ticket states no money |
| Closed count, wins / losses / break-evens, win rate | the same rows; the rate divides by every closed ticket, break-evens included | the period is not stated at all, or a ticket states no money |
| Net R (and its split) | every closed ticket in the period states an evidenced original risk | one ticket has no evidenced stop - the cell reads **Unavailable**, and the note names the subtotal the accounts that are whole do state |
| Open P/L | a snapshot written at the cutoff valued every position the cutoff caught | no reading at the cutoff |

So the cTrader relay's copies are **in** the week, the month and the rolling 30 days for their money, their closed counts
and their win rate wherever its store reaches the period's first instant, even though a copy placed on the destination
before the copier started has no source ticket to read an original stop from and therefore no R. Its R is withheld and
labelled; its cash is not. The relay's reach is the horizon the copier states it read - `horizon.from_utc`, thirty days
back - and not the oldest copy in that horizon: a destination that made no trade for four days has four verified quiet
days, not a four-day hole.

A week, a month or a rolling 30 days is stated only where every account's record reaches back to its first instant; where
one falls short the period is printed in words with the reason, never as a smaller figure wearing the period's name. A
snapshot's oldest close is **not** proof of where an account's history begins: the bridge reads a bounded window
(`history.window_days`, fourteen days) and publishes it every five minutes, so the reason says *this account's snapshot
holds a 14-day window that begins 21 November, after that period opened (its oldest closed trade is 22 November)* where a
bounded export is what fell short, and keeps the plain *the oldest closed trade this account's snapshot holds is …* where
no window was stated. Where an account genuinely had no earlier trade the second sentence is the true one, and the two
are never interchanged. The reach is proven rather than merely early: the recovered record merges the windows its sampled
reads state and says so (`complete`, with any stretch of the period that sits behind no read named), so *reaches back to*
means the window was read throughout, not that one old close happens to precede it.

Where more than one account falls short, the reason is one sentence when they fall short for one cause - *no account can
state this period: the oldest closed trade any account's snapshot holds is 22 November, after that period opened* - and
names each account with its own reason when the causes differ, because a reader holding the review has to be able to tell
which record is short; an account's own page, which is about that account, states the reason without naming it again.
Each model's own page prints its own four rows from the same block, and so do both mail bodies: the HTML mail stacks them
under their windows, the plain text puts one padded line beside each label.

The four cards are FTMO 1, FTMO 2, FTMO 3 and the cTrader relay: each states its net realised P/L, its Net R (after costs,
with before costs beside it), trades entered / closed / open, wins / losses / break-evens and the win rate, its
instruments on one line, and its open P/L where it holds one. The relay is the fourth account and is **in** the headline:
a lane's ticket and the copy it became are two accounts' results and both count, while a retried copy, a duplicate record
or a position closed in parts counts once. One short evidence line under the cards names anything the four figures cannot
say for themselves, and points at the appendix.

Everything a reader might want to check - the definitions, the gaps, each account's own notes, the recovered history
behind the longer periods, the two checks and the sources - is the **appendix**, which is the last page and leaves every
trade page where it was. The case JSON beside the PDF carries the same summary, every deal and every caveat.

## Recovering a period's history

A snapshot is a fourteen-day window, so a rolling 30 days cannot be stated from the night's own file alone - and the
oldest close in it is the window's edge, not the account's first trade. Two sources are read, in this order, before any
period is called unstateable:

1. **The publisher's archive.** The host commits every snapshot, so an earlier commit still holds the closes this one has
   dropped. `scripts/recover-trade-history.js --lane <id> --file <snapshot> --until <newest read> --cutoff <report cutoff>
   --from <period start> --out <file>` reads one snapshot every `--stride-hours` (default 12) back from the newest read, keeps
   going for `--overshoot-hours` (default 12) past the period's first instant, and writes the union of the account's own
   rows, each carrying the commit it was read from, into `inputs/data/recovered/<lane>.json`. Beside the rows it writes the
   proof that the period was covered: the spans its reads' stated windows merge into (`coverage.spans`), the holes between
   them, the holes that fall inside the period (`coverage.window_holes`), `reaches_target` and `complete`, with
   `coverage_reason` where completeness fails. A field two reads disagree about is written into `conflicts` rather than
   resolved silently, a read listing fewer closes than its own states is counted in `coverage.declared_mismatches`, and a
   commit carrying a copy of the file older than itself is refused rather than merged into `stale_reads`. The builder reads
   the file with `--history-dir <dir>` (or `--history <lane=path>`) and carries the verdict into the case JSON as
   `history_recovered.complete`, so a stated period can be read beside the proof that its window was read throughout.
2. **The copier's own store** for the relay's copies, over the horizon it states it read (`horizon.from_utc`), and a second
   read of the same document at the cutoff (`--copier-later`) which is compared with the frozen one and never substituted
   for it.

**Two coverage states, and they are not the same claim.** `complete` is the *history*: the sampled reads begin at or before
the period's first instant and no stretch to their newest read sits behind no read at all. `report_coverage.complete` (and
`covers_cutoff`) is the *report's own window*: the same reach, and a read whose stated window includes 21:00 - so the minutes
between the night's snapshot and the cutoff were read rather than assumed quiet. A record can be whole as history and stop
short of the cutoff, and every night frozen before 21:00 is. The two are written side by side in the recovered file and in
the case JSON (`history_recovered.coverage.report_complete` beside `history_complete`, and `summary.coverage` for the whole
report), and the appendix states both. Where the second is false the account's day, week, month and rolling figures are
labelled partial through its last read, and the metrics that do not depend on the missing minutes stand as stated.

The sample is deliberate rather than a walk back by each read's stated window: a walk steps over a read whose rows stop
short of the window it states, and never consults a read written *after* that stated start - which is how four closes
went missing from records that read 5 November and 22 November and still called the rolling 30 days stated. Sampled every
half day, the reads overlap: each speaks for a fortnight, so an instant in the middle of a period a fortnight or longer
sits inside twenty-eight of their windows, and a close the read nearest that instant had already dropped is still held by
the reads either side of it. The period's first hours have no such neighbour, so the walk overshoots the period's first
instant by one stride (`--overshoot-hours`, 12 by default) and those hours sit inside two reads rather than one: rebuilt on
2026-12-05 without the overshoot, the only read covering the window's first minutes was one whose rows trailed its own
window, and a close at 21:25Z on 5 November went missing with it. The union of every read, not the nearest one, is what the
periods are counted from.

`--until` and `--cutoff` are two instants on purpose. `--until` bounds the *reads* - the newest commit sampled - and
`--cutoff` bounds the *executions*: a close at or after 21:00 belongs to the next night and is written into `after_cutoff`
rather than among the rows, while the read that carries it is still the proof those minutes were read. That is how the
recovery answers the question a snapshot taken at 20:50 cannot: nothing closed in the ten minutes to the cutoff (the 21:10
read states a window including them and lists no close in it), the book open at the cutoff is rebuilt from the entry
instants (`open_at_cutoff`: a position whose entry precedes the cutoff and whose close does not was open at it), and no
floating value from a later read is ever used as the cutoff's. A position still open at the cutoff therefore stays without
a valuation unless a snapshot was written at 21:00 - proven open, unvalued, and stated that way.

The relay's interval is proven the same way and with the same restriction: the frozen document and a later read of it are
compared close by close, mapping by mapping, and on balance and open count. With no difference, the interval was read and
the relay's window is covered to the cutoff. With a difference - a copy closed inside the window the frozen read does not
hold, a ticket sent in the gap, a balance that moved - the difference is named as a gap and no figure is taken from the
later read.

What neither source can reach is stated as a gap with the instant the archive's first commit was published, never as zero
activity. A close that recovered history supplies extends the week, the month and the rolling 30 days and adds no page to
the night: it is a close from an earlier review's window, not a trade this one holds.

## Reconciling two nights

`scripts/reconcile-trade-review-periods.js --previous <json> --current <json>` reads the two case JSONs' ledgers and
checks, first, that a longer period is its own closes before the day plus the day; then that this night's week and month
differ from the previous night's by the day's cash plus, ticket by ticket, whatever else moved - closes that entered the
window, closes that left it as it advanced, amounts the record revised between reads, and copies the relay's account
brought into the period. Its report (`RECONCILIATION.md` beside the PDF) states each of those with the tickets named and
the amount unexplained, which is zero when the two nights are one arithmetic.



The window is instants, not a calendar day: `[21:00 London on the day before, 21:00 London on the review day]`. It is
23 or 25 hours on the two days the clocks change and the cover prints the measured length rather than "24". A trade is
included once, inside its own account, when it was opened or closed inside the window or was still open at the cutoff; a
ticket that was open at the cutoff and has closed since (a catch-up run reads a snapshot written after 21:00) is on the
review as a position the cutoff caught, with its money marked realised.

The summary page names the day, the reporting period and the four figures above, with one short evidence line for
whatever it cannot state. Each account's own notes - a lane with no published snapshot, a snapshot written before or
after the cutoff with the minutes named, M5 candles missing for a pair, a copy the destination refused - are in the
appendix, and no account is ever omitted for being unavailable: an account with no data gets a card that says so.


## Two things the page states as limits rather than guesses

The published record does not carry the level a trade was triggered on, so the page uses the marked line the fill sits
nearest - and only when the fill is nearer that line than half the ladder's step. Where the marks are dense the line is
reported as provisional. The record states the stop a ticket was accepted with and the price it filled at, so an R is
computed from those two and the contract size; where any of them is missing the ticket's R is Unavailable with the reason,
and the overall Net R with it.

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
powershell -File scripts/run-trade-review-daily.ps1 -Date 2026-12-08 -Force -Send -Revised `
  -Name trade-review-2026-12-08-corrected -Subject "Corrected daily trade review: 8 December 2026" `
  -MailKey corrected-2026-12-08 -Note "<what this correction changed, in your own words>"                    # a correction
```

`-Name` is the file stem (`trade-review-<day>` by default), `-Subject` the message's subject line, `-MailKey` the slot the
marker and the duplicate protection use, and `-Out` the folder - so a correction is written under its own four names and
cannot overwrite the day's delivered PDF, its case JSON or its `.delivered-<day>` marker. `-Revised` tells the builder this
is a second presentation of a window already delivered: the cover, the mail body and the mail HTML then open by saying so,
and `-Note` supplies the sentence in the words of whoever asked for the correction. With no `-Note` the sentence is the
generic one - the same window, the same tickets, the same money, any difference stated on the page it is on.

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
carries `pdf_sha256` and `pdf_bytes`. The body carries two versions of the mail itself: `text` (the plain fallback every
client can read) and `html` (the designed summary). The workflow hands `html` to its Gmail node's HTML field and keeps
`text` as the plain alternative; until that node is pointed at `html`, it reads `text` and behaves exactly as before, so
the host may post the field before the workflow is switched over. The workflow `Live Trading - Daily Review Mail`
(`USJNmocdO5OSF5lp`) is:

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



## 2026-12-06: the summary becomes four figures and four cards, and the relay joins the headline

The owner's brief: the summary still carried far too much text. This pass replaces the cover's table, its per-lane note
lines and its definitions paragraph with a header (**Daily Trade Review**, the date, one reporting-period line), four
headline figures (**Net realised P/L**, **Net R**, **Win rate**, **Positions open**), four account cards (FTMO 1, FTMO 2,
FTMO 3, the cTrader relay) and **one** short evidence line. Everything the cover used to argue with itself about - the
definitions, the gaps, the two checks, each account's own notes, the sources - is now the **appendix**, which is the last
page. The trade pages are untouched: 60 of 60 are byte-identical to the build before this pass apart from the page total
in their footer (61 pages became 62) and the build clock, checked by comparing the two HTML files page by page.

**The relay is in the headline.** Before this pass the relay was a fourth row and its money was deliberately kept out of
the totals. The owner ruled the other way: the copies are trades he took on an account he funds, so the four accounts are
added. One summary is computed once (`summaryOf`) and the cover, the appendix and the mail are all set from it, so the
four documents cannot disagree. The frozen 2026-12-04 window reconciles like this:

| account | closed | open | net realised P/L | Net R after costs | before costs | win rate |
| --- | --- | --- | --- | --- | --- | --- |
| FTMO 1 (`ftmo-1`) | 15 | 0 | −27.41 | +2.94R | +4.10R | 6/15 |
| FTMO 2 (`ftmo-2`) | 16 | 0 | −22.07 | +6.05R | +7.56R | 8/16 |
| FTMO 3 (`ftmo-3`) | 27 | 2 | +58.46 | −2.40R | −0.68R | 9/27 |
| cTrader relay (`#7348195`) | 15 | 0 | −27.97 | +5.44R | +7.19R | 6/15 |
| **overall** | **73** | **2** | **−18.99** | **+12.03R** | **+18.17R** | **29/73 = 40%** |

## 2026-12-06, evening: each position's own risk, the split of Net R, a calculation ledger, and the relay's week back

The owner asked for four things beyond the layout: proof that every Net R is a sum of *position* R and not a return on an
account; the three contributions that make a period's Net R (winners, losers, charges) printed on each account's page; a
traceable daily audit with the calculation ledger beside it; and the relay's week and month to date, which the last build
put outside both. All four are in, built dry from the same seven frozen 4 December inputs into
`reports/trade-review/2026-12-04/revised-1214/`, and **nothing was sent**: with no `TRADE_REVIEW_*` variable on this
machine the run assembled the message, wrote it beside the PDF and stopped (`mail is not configured: ... The message was
written to ...eml and nothing was sent.`). No delivery marker, no `deliveries.jsonl` line, and the delivered 4 December
report and the earlier `revised-1206` build are untouched.

| file | bytes | sha256 (first 12) |
| --- | --- | --- |
| `trade-review-2026-12-04-revised.pdf` | 1,748,577 | `86AFD094AB2A` |
| `trade-review-2026-12-04-revised.html` | 2,968,442 | `492D111E6D32` |
| `trade-review-2026-12-04-revised.json` | 4,823,996 | `2E33428966FA` |
| `trade-review-2026-12-04-revised-ledger.csv` | 113,784 | `145C27A5135B` |
| `trade-review-2026-12-04-revised-email.html` | 21,680 | `9D2DF4EDBEAC` |
| `trade-review-2026-12-04-revised.eml` | 2,426,322 | `E770D9ADC60D` |

The PDF is **68 pages**: cover, three model pages (2, 18 and 35), the 60 trade pages, the relay's page (65), and three
appendix pages - 66 the definitions and limits, 67 the day's position ledger, 68 the week and month instrument by
instrument. No page was cut and the only blocks shrunk are the same five BTCUSD trade pages at 97%; the cover, the model
pages, the relay page and all three appendix pages printed at 100%. The ledger page was measured at 679 px of body in a
694 px page, and its table's row height was taken from 13 to 12 px to keep that clearance rather than shrinking the page.


**1. Every R is a position's own.** `rMultiple` divides each position's result by its own denominator, and `rTotals` now
adds the unrounded quotients and rounds once: the headline is not a total profit over a total risk, an average risk, a
balance or a percentage return. The worked example is a test: 100.00 on 20.00 of gold risk is +5R, 25.00 on 5.00 of
EURUSD risk is +5R, together +10R, and a further -1R position - on its own 50.00 of risk - takes them to +9R. The
definition on the appendix page says so in words ("summed position R ... never a total profit over a total risk, an
average risk, an account's balance or an account percentage return").

**2. The denominator is the stop the order was accepted with, and it is evidenced.** A new `originalStopEvidence` reads
the original stop from the lane's own trader state - the placement row that carries the stop the order was sent with, or
the `held_stop` of the first accepted amendment - and `rMultiple` takes that level, stating the record it came from, the
level the stop was later moved to, and whether the account's own record still agrees. Where a lane's trader state is not
read (ftmo-2, ftmo-3 on this build) the account's own stop is used and named as that. Against the frozen inputs the audit
found **19 of the 58 lane tickets had a stop amendment, and for every one of them the snapshot's stop is still the
accepted level**, so no denominator changed; 0 tickets were left without accepted-stop evidence, and 0 of the 58 tickets'
review risk differs from the risk recomputed from the raw fill, accepted stop, contract size and lot size. A trailed stop
can no longer become a denominator: the test that fills at 3640, accepts a stop at 3630 and trails it to the fill gets
+2.45R from the accepted level, and the same ticket with no trader state gets *Unavailable* ("the fill sits on the stop")
rather than a division by nothing.

**3. "How Net R adds up" is on every model page and the relay's.** Three rows - Daily, WTD, MTD - with the winners' gross
R, the losers' gross R (minus sign kept), the cost adjustment and the Net R, under the one-line explanation the owner
asked for. The three are computed from the same exact values as the total and rounded once, so at full precision they add
to it; the cost column is printed as the remainder of the two gross columns so every row adds exactly, and where that
differs from the charges' own total by a hundredth the page says so in the same sentence (it does on FTMO 1's Daily and
FTMO 3's Daily and MTD). This replaced the one-line "Net R before costs" note, which the split now contains.

**4. The day's position ledger, its JSON and its CSV.** Appendix page 67 prints one row per position over the day,
grouped by account, with Ticket, Original risk, Gross P/L, Costs, Net P/L, Gross R and Net R, a subtotal per account and
the day's own line. Every figure on it is recomputed from the account's own fields (the fill, the accepted stop, the lot
size, the monetary value) and *compared* with the figure the page states: 332 ledger rows over the day, the week and the
month, **332 agree to two places and 0 disagree**. The same rows are in `summary.ledger` of the case JSON and in the
`.csv` beside it, each with the fill, the stop and the record it was read from, the size, the monetary value, the
currency, the risk, the money, both R values, the period attribution (`daily`/`wtd`/`mtd`) and the partial-close note. A
position closed in parts is one row (its `deal_count` stated); a position with no evidenced risk states that and makes
its set's R total unavailable rather than disappearing from it.

**5. The relay's week and month are back, and they are stated.** The copier's document reads thirty days of the
destination account (`horizon.from_utc 2026-11-04`), and every one of the 37 copies it closed inside the week names its
source ticket, has a mapping row, and can be matched to the stop that ticket was accepted with - 37 of 37, with the
document's own `differences.count` at 0 and no missing copies, orphaned mappings or unattributed closes. So the relay now
states WTD and MTD like the lanes do: **WTD 37 copies / -110.69 / -8.29R, MTD 31 / -86.31 / -4.34R**, against the day's
15 / -27.97 / +5.44R. The overall week and month grew with it - WTD 188 closed / -275.29 / -33.38R (was 151 / -164.60 /
-25.13R over the three lanes), MTD 157 / -182.05 / -10.98R (was 126 / -95.74 / -6.66R) - and every instrument table
reconciles against its own period (`reconciles.ok` true for all three, on the overall rows and on each account's).

**6. What the rebuild changed in the figures, and why.** The day's money is the same -18.99 USD over the same 73 closes -
but its Net R moved from +12.03R to **+12.05R**, and the lanes' week and month moved by a hundredth or two, because the
totals are now the exact quotients added and rounded once instead of the sum of 73 already-rounded figures, and because
ftmo-1's denominators are read from its own placement rows rather than from the snapshot's stop. The revised banner, the
mail's first line and the case JSON's revision note say exactly that - "Net R is summed at full precision and split into
winners, losers and costs; each position's risk is stated with the record it was read from; and the week and month to
date now include the relay's copies" - rather than the old "no figure changed".


**What the build still does not state.** Unchanged and still named on every page that needs it: ftmo-2 and ftmo-3 trader
state is in the frozen inputs and is not read, so *before placing* remains not stated for their 45 tickets; the snapshots
were written 10 minutes before the 21:00 cutoff, so open P/L is Unavailable and the -6.38 read at 20:50Z is labelled as
that earlier reading; the relay's document was written 10 minutes before the cutoff, so its own `complete` is false for
the window. The ledger states the evidence kind per position, so a reader can see that ftmo-2's and ftmo-3's stops come
from the account's own record and ftmo-1's from its placement rows.

Tests: `node --test tests/trade_review_pdf.test.js tests/trade_review_periods.test.js` - **83/83** (71 + 12), thirteen
new or rewritten: the owner's +5R/+5R/+10R/+9R example; the same 2.00 of costs costing 0.10R on one risk and 0.40R on
another; a trailed stop not becoming the denominator and the same ticket without state being Unavailable; a missing risk
never leaving a total silently; the split adding to Net R with its rounding residue carried; the ledger's independent
recomputation, disagreement flag and partial-close counting; the ledger page's place between the definitions and the
longer periods; and, in the periods suite, exact summation with a single rounding, the three contributions adding to the
period's own Net R, and a split that is not stated where a ticket states no gross result.

Measured and read back with four scratch scripts under `.local/tmp` (untracked, not part of the review): `verify-1214`
reads what each page carries, `r-audit-1214` recomputes every position's risk from the frozen inputs and states the
per-account largest winner and loser (ftmo-1 +15.29 / -22.78, ftmo-2 +8.13 / -22.72, ftmo-3 +71.89 / -3.52, relay
+7.89 / -21.80), `ledger-check-1214` sums the ledger's own rows against the period tables - equal in closed count, money
and R for every account and every period - and `fit-1214`/`measure-1214` report the layout. Preview screenshots of the
cover, a model page, the relay page, the ledger page and the mail (desktop and phone widths) are in
`.local/tmp/shots-1214/`.



- **The R headline is a net sum.** The FTMO lanes alone are **+6.59R** - and that figure does include their losses,
  because `ftmo-3` is −2.40R in it. Adding the relay's copies, which are their own executions, gives **+12.03R** after
  costs and **+18.17R** before them. A positive Net R beside negative cash is expected here: the accounts risk different
  cash per trade, and the signs are not forced to agree.
- **A copy's R is the copy's own.** Its own fill, its own lot size, its own commission and swap, over the money it was
  placed at risk with: the stop its source ticket was accepted with, evidenced by the copier's own store - where the stop
  was never moved the mapping still holds that price, and where the copier trailed it the mapping holds exactly the level
  the trader moved its own stop to. Where neither is true the copy's R is Unavailable with the reason, and the overall
  Net R with it. The copier's own `account` block states the currency and its `symbols` table the lot size; nothing is
  borrowed from the FTMO lane's spec file.
- **Win rate now divides by every closed trade.** The owner's rule: a break-even counts in the denominator. A negative
  result is a loss, a positive one a win, and an open position is in neither figure.
- **Deduplication** is by account and trade identity: a retried copy, a duplicate record or a snapshot listing a position
  twice counts once, and a position closed in parts is one trade. The appendix states any difference between the copier's
  own count and the copies on the pages rather than reconciling it by guesswork.

**The mail is a real HTML body**, not plain text in a browser: a 640px table with inline styles, one column that collapses
on a phone, the four figures two by two and the four accounts one block each, closing with *"Full trade charts and
explanations are in the attached PDF."* The plain-text fallback is the same facts in 25 lines - 43 once each account's
three periods are stated (the 2026-12-06 periods pass below). `lib/smtp_client.js` now
builds `multipart/alternative` inside `multipart/mixed` (text first, HTML base64 because its lines exceed SMTP's limit,
and an alternative boundary that does not begin with the outer one), and `lib/n8n_mail_client.js` posts `html` beside
`text`. The exact HTML part is written beside the PDF as `<stem>-email.html`, so the file a reader opens is byte for byte
the part the message carries - checked against the decoded `.eml` on the 2026-12-04 build. **Nothing was sent and no
workflow was changed**: with no `TRADE_REVIEW_*` variable on this host the run wrote the `.eml` and stopped, naming the
five keys it would need.

**Two decisions a reader of the delivered report should know about.**

- **The frozen inputs include `ftmo-2` and `ftmo-3` trader state, and this build does not read them.** The delivered
  2026-12-04 report was built from `ftmo-1`'s state only, so its `ftmo-2` and `ftmo-3` pages state "before placing: not
  stated". Reading the other two would assess 45 of the 60 pages' placement check for the first time - more evidence, no
  price or money changed - but that is a separate change and is left for the owner to approve rather than slipped in
  under a redesign.
- **Open P/L stays Unavailable.** The only snapshot the build holds was written ten minutes before 21:00, so the two
  positions still open in `ftmo-3` are counted and not valued. The appendix states the reading it does hold as the
  observation it is.

Tests: `node --test tests/trade_review_pdf.test.js` - **55/55**. Five are new: the headline adds the relay and the cards
add up to it; losses reduce Net R and a trade with no risk cannot slip out of it; a copy's R is the copy's own and an
unevidenced stop is Unavailable; the win rate's denominator includes break-evens; and the mail is a real
`multipart/alternative` with the workflow handed both bodies.


## 2026-12-06: the day, the week and the month to date, from one summary

The report stated the night. He trades a week and a month, and asked for all three from one arithmetic, in every document
he is sent. This pass adds them without touching a single trade page.

**One block, `summary.periods`.** `lib/trade_review_periods.js` adds up each period once - the three periods, over every
account, and each account's own three - from the same rows the cards are built from. The cover's table, each model's own
page and both mail bodies are set from that block and from nothing else; `reconciles()` checks every period's instrument
rows against its own total, so a table that does not add up fails rather than prints.

- **The windows are London instants, not calendar days.** Week to date opens at the 21:00 close of the Sunday before,
  month to date at the 21:00 close of the last day of the previous month, and both run to the same 21:00 cutoff as the
  day. Each prints the hours it held (24 / 120 / 96 on 2026-12-04), so a 23- or 25-hour day is visible rather than
  assumed. A closed trade is in a period by the instant it closed.
- **A period is stated only over the whole set.** `coverageOf` distinguishes an account whose record is `short` of the
  period (the month is longer than its snapshot reaches back), one that is `absent` (published nothing - a named card,
  the other totals stay whole), and one whose caller states the period does not apply (`noted`, and `excluded` where the
  account is out of the period altogether). Where any account is short, the period prints in words with its reason: never
  a smaller figure wearing the period's name.
- **The relay stands outside the week and the month.** The copier's document is read for this window's copies only, so it
  is not a shorter record of the week - it is not a record of the week. Its 15 rows are out of the WTD and MTD totals, one
  sentence beside the table names it, and its own line states both periods as *not stated*. Counting them would put a
  day's copies inside a week's total.
- **The all-excluded edge is handled rather than guessed**: where every account stands outside a period, the period is
  not stated at all and names them, rather than printing a zero over an empty set.

On the frozen 2026-12-04 window the three rows read:

| period | window (UTC) | closed | net realised P/L | Net R | win rate |
| --- | --- | --- | --- | --- | --- |
| Daily | 2026-12-03 21:00 → 2026-12-04 21:00 | 73 | −18.99 | +12.03R | 29/73 = 40% |
| WTD | 2026-11-29 21:00 → 2026-12-04 21:00 | 151 | −164.60 | −25.13R | 42/151 = 28% |
| MTD | 2026-11-30 21:00 → 2026-12-04 21:00 | 126 | −95.74 | −6.66R | 39/126 = 31% |

**Each model gets its own page.** The cover's table was one thing; a reader who wants to know what FTMO 2 did this week
should not have to subtract. Each lane's model page now sits immediately before its trades (pages 2, 18 and 35 on this
build) and prints its own three rows, its instruments period by period, and the note that its snapshot was written
minutes before the cutoff. The document is **65 pages**: cover, three model pages, 60 trade pages, appendix.

**What did not change.** The 60 trade pages are byte-identical to the delivered `summary-cards` build apart from the page
total and the build clock (0 of 15, 0 of 16, 0 of 29 differ), and the case documents say the same thing: against
`summary-cards` the only differences are the new period fields and the clock, and against `redesign-final` every one of
the 152 is an **addition** - the relay's own money on its copies, `totals.scope` and the summary block - with not one
existing key changed. The reading is the same - `ftmo-1`'s trader state only, so `ftmo-2` and `ftmo-3` still state
*before placing: not stated*. The route, the recipient, the schedule and the delivery record are untouched, and nothing
was sent: with no `TRADE_REVIEW_*` variable on this host the run writes the `.eml` and stops.

Tests: `node --test tests/trade_review_pdf.test.js` - **57/57**, two new: the cover, the three model pages and both mail
bodies state the same three periods; and a preview states the week and month as *not stated* in every document rather
than printing the night's figure under a longer period's name. `node --test tests/trade_review_periods.test.js` -
**9/9**, the new file: the windows and their DST lengths, a tally that states a total only over the whole set, coverage,
the reconciliation and the all-excluded edge. Measured on the built HTML: no block over its page limit (0 of 65) and no
fit shrink needed; the cover is 8 px clear of the footer rule, the model page 173 px, the appendix 52 px. The previews
are in `reports/trade-review/2026-12-04/periods/`.


## 2026-12-06, later: the relay's own page, the appendix's week and month, and a rebuild that adds up

The revision the owner asked for is now one document rather than three ideas: the cover states the night and the three
periods, each model states its own day, week and month and then its trades, the cTrader relay has a page of its own
between the last trade and the appendix, and the appendix prints the week and the month instrument by instrument. Built
dry from the same seven frozen 4 December inputs, written to `reports/trade-review/2026-12-04/revised-1206/`, **nothing
sent**: with no `TRADE_REVIEW_*` variable on this machine the run assembled the message, wrote it beside the PDF and
stopped (`mail is not configured: TRADE_REVIEW_SMTP_HOST, TRADE_REVIEW_SMTP_FROM, TRADE_REVIEW_MAIL_TO,
TRADE_REVIEW_N8N_WEBHOOK, TRADE_REVIEW_N8N_TOKEN. The message was written to …eml and nothing was sent.`). No delivery
marker, no `deliveries.jsonl` line, and the delivered 4 December report and its emailed revision are untouched.

**What was built.**

| file | bytes | sha256 (first 12) |
| --- | --- | --- |
| `trade-review-2026-12-04-revised.pdf` | 1,719,051 | `963510EE44C4` |
| `trade-review-2026-12-04-revised.html` | 2,940,508 | `8256F72276B6` |
| `trade-review-2026-12-04-revised.json` | 4,071,392 | `8580B2396DD6` |
| `trade-review-2026-12-04-revised-email.html` | 21,571 | `72BED1AC11AE` |
| `trade-review-2026-12-04-revised.eml` | 2,385,634 | `895D31FA0F5B` |

The PDF is **67 pages**: cover, three model pages (2, 18 and 35), the 60 trade pages, the relay's page (65) and the
appendix's two pages (66 the definitions and limits, 67 the week and the month instrument by instrument). The cover's
day table is one grid with the Open column, and its last line points at page 67 by number, so the reader is told where
the longer windows are rather than left to find them.

**It adds up, and the arithmetic was read back out of the case JSON rather than off the page.** The four accounts'
realised money is −18.99 whether taken from the cards or the overall figure; their Net R is +12.03R the same way, of
which the three lanes are +6.59R and the relay's copies +5.44R; their closed counts are 73 = 58 lane trades + 15 copies.
Each of the three periods' instrument rows were summed against the period's own tally: Daily 73 closed / −18.99 /
+12.03R, WTD 151 / −164.60 / −25.13R, MTD 126 / −95.74 / −6.66R - equal in closed, money and R, `reconciles.ok` true for
all three, and the page states that the rows add exactly rather than leaving it to the reader. Nothing was dropped as a
duplicate (0), no two currencies were added (none), all four declared accounts were published, and the copier's own
document counts 15 copies of the lane's tickets where the pages hold 15, so the appendix prints no reconciliation note:
that section exists for the day a difference does.

**Signed R was checked ticket by ticket**: over the lanes' 58 closed tickets, 23 carry a positive R and 35 a negative
one, none is missing, every ticket whose money is negative carries a negative R, and the win rate's denominator (23W ·
35L · 0BE · 58) is every closed ticket - with the relay's 6W · 9L it is the cover's 29W · 44L over 73, 40%.

**The relay's page** states its own day (14 entered · 15 closed · 0 open), its result after and before costs
(−27.97 · +5.44R · +7.19R), and then 15 rows - source ticket, the page that draws that ticket, the destination position,
the instrument, the side, both instants, the copy's net P/L and its Net R - closed by a total row that repeats the
account's own figures. The 15 rows sum to −27.97 exactly, each on a distinct destination position, and the table is
withheld in words rather than printed short if a page ever holds fewer copies than the day's figures count (that branch
has its own test; it does not trigger on this build). The page also states, in words, that this account's week and month
are not stated and why, so a reader cannot read the day's copies as a week's.

**Two defects the rebuild exposed, both fixed here.**

- **Caveats ran together.** An account's notes and its unstated periods were joined with a space, so the page read
  *"…after that period opened MTD is not stated…"* and *"…is not stated the snapshot was written 13 minutes before the
  cutoff…"*. They are now printed as sentences - each capitalised, each closed with a full stop - by one helper
  (`sentencesOf`) used by the model page, the relay page and the appendix's per-account notes. A test pins it: two
  unstated periods and two notes must come out as four sentences.
- **The appendix promised an absence it did not print.** A period the account cannot state printed *"no instrument table
  is printed for it"* and then printed a table whose only row was the reason. The sentence now says *"no instrument is
  printed for it"*, which is what the page does. The test that reads the appendix now asserts the limit-only row (one
  cell, no instrument, no total) instead of the absence of a table, and the appendix's own introduction was corrected
  from *"the trade pages beneath it"* to *"the trade pages this page sums"*: page 67 is the last page, so nothing sits
  beneath it.

**The week and the month are stated, not deferred, on this window.** All three lanes state WTD and MTD (FTMO 1 37 and 31
closed, FTMO 2 49 and 46, FTMO 3 65 and 49), the cover and both mail bodies print them, and the copier's account is the
only one named *not stated* - beside the cover's totals, on its own page and in the mail - because its document is read
for this window's copies only. So the coverage question is answered for this build: nothing is `short`, nothing is
`absent`, and the one account outside the longer windows is excluded by name rather than silently.

**What this build still does not state.** `ftmo-2` and `ftmo-3` trader state was in the frozen inputs and is not read,
so *before placing* is not stated for 45 tickets (16 + 29); the appendix names the count and the lanes, and each page
carries its own badge. Open P/L is Unavailable: the snapshots were written 10 minutes before the 21:00 cutoff, the two
positions ftmo-3 still held are counted and not valued, and the only reading, −6.38 at 20:50Z, is stated as an earlier
reading and not as the cutoff's. The mail states both limits in its shorter form and names no 20:50Z reading, so the PDF
is the fuller document; every figure the two share is set from the same summary block and is the same figure.

Measured on the laid-out HTML: no page was cut (0 of 67) and five BTCUSD trade pages were shrunk to 97% so their facts
column stays clear of the footer rule; the cover, the three model pages, the relay's page and both appendix pages
printed at 100%.

Tests: `node --test tests/trade_review_pdf.test.js` - **64/64**, one new (the sentences above). `node --test
tests/trade_review_periods.test.js` - **9/9**. The rebuild was made with the task's own arguments against the frozen
inputs, and the artefacts it wrote were read back by two scratch scripts under `.local/tmp` (untracked, not part of the
review): one states what each page carries, the other audits the case JSON's cash, R, period and coverage arithmetic.



## 2026-12-06, night: costs stated as themselves, an evidence page, and the 5th and 6th built

Two corrections to the builder, then two nights built with it. Nothing was sent, deployed or activated, and the 4 December
report and its delivery markers were not touched.

**The cost column is the charges, not a remainder.** *How Net R adds up* prints what each position actually paid: its own
signed costs (net result less gross result, which on these accounts is the venue's commission and swap) divided by that
position's own original risk, summed at full precision and rounded once - `costsInR` in the builder, `costs_r`/`costs_r_exact`
on every R and on every period row, `r_cost` in `lib/trade_review_periods.js`. The old column was the remainder left after
the two rounded gross columns, chosen so a printed row always added; it could not be checked against a venue statement and
it was not the charges. Where the printed columns now land a hundredth away from the printed Net R, the table says so once
(`the printed columns can differ from the printed Net R by 0.01R (WTD)`), and the ledger carries the unrounded figures plus
the identity `gross_r_exact + costs_r_exact - net_r_exact = 0` per row (largest observed difference 8.9e-16, floating point).
The per-position rule is unchanged and still pinned by a test: gold +5R on 20.00 risk, EURUSD +5R on 5.00, together +10R,
and a -1R position takes it to +9R - never summed R weighted by cash.

**Which record establishes each original stop, counted exactly.** A new appendix page - *what evidences each position's
original stop* - replaces the approximate sentence ("41 tickets, 16 on ftmo-2 and at most 27 on ftmo-3") with a table per
account, **closed apart from open**, in three kinds: the trader's placement row; the level held before the first accepted
amendment; the account's own record. It states in words what each kind proves and that agreement between two later records
does not prove the stop was never moved (a snapshot stop and a later amendment agree by construction after a trail), prints
the count that rest on each, and lists the files with bytes, sha256 prefix and each file's own instant. `originalStopEvidence`
now reads a case's `initial_stop` as well as a record's `stop_loss`, and a placement row with no ticket match is only tied
to a ticket whose own open instant is known - a same-symbol order with no ticket and no open time is no longer read as that
ticket's accepted stop. No separately-inspected trader-state file was available for these two nights (see below), so that
clause of the handout has nothing to record here; the page says so in its own words instead of implying a placement row
established anything.

**A build taken before its own cutoff is provisional.** `provisional` is computed on every build: the latest instant any
input states (data-through), the minutes to the cutoff, and whether the build itself precedes it. Where it does, the cover's
first line, the appendix, the plain-text mail, the HTML mail and the case JSON all say *Provisional preview - not the
completed daily report*, with the data-through instant and the statement that the missing hours are missing rather than
zero. A completed build carries none of it.


**The 5th and the 6th, from the publisher's own history.** The host's SSH door refused every connection (`kex_exchange_identification`
resets, then a banner-exchange failure), so both nights were frozen from the publisher's git history instead - the same
read-only procedure as 4 December, and it reproduces that freeze's own snapshot hash (`d35a8740…`) as a control on every run:

| night | snapshots | copier read | marked ladder | lanes file |
| --- | --- | --- | --- | --- |
| 2026-12-05 | `491d0065`, publish 20:50:20Z | `5dc10f8e`, 20:50:20Z | `45fcfbab`, 01:50:55Z | `376fd834` (unchanged since 21 Nov) |
| 2026-12-06 | `7e1535e6`, publish 19:20:20Z | `ac20223c`, 19:20:21Z | `45fcfbab` (same) | `4b2200b9` (13:36Z; only `reentry`/`rungs` added) |

5 December is a **completed** report: the cutoff has passed, the snapshot was written 10 minutes before it, and the window
is 4 December 21:00 → 5 December 21:00 London. 6 December is an explicitly **provisional preview**: built at 20:2xZ, 100
minutes before its 21:00 cutoff, from records whose latest instant is 19:20Z. The final 6 December build is still pending.

| | 5 December (completed) | 6 December (provisional) |
| --- | --- | --- |
| closed / open | 13 / 1 | 8 / 2 |
| net realised | +45.13 USD | −36.94 USD |
| Net R after costs | **+12.82R** (before +13.97R; cost −1.16R) | **Unavailable** - FTMO lanes alone −4.23R |
| win rate | 31% (4/13) | 25% (2/8) |
| WTD | 165 closed · −122.85 · −13.45R (cost −11.85R) | 170 closed · −147.33 · −17.69R (cost −12.09R) |
| MTD | 140 closed · −53.99 · +5.01R (cost −10.73R) | 145 closed · −78.47 · +0.77R (cost −10.97R) |
| pages | 22 (cover, 3 model, 14 trade, 4 appendix) | 15 (cover, 2 model, 7 trade, relay, 4 appendix) |
| ledger | 307 rows, 0 disagreeing, 37 relay copies excluded | 309 rows, 0 disagreeing, 37 excluded |

**What these two nights genuinely cannot state, and where the page says it.** No trader-state file is in either build: the
lanes' state lives in each lane's runtime on the host, not in the publisher. So (a) *before placing* is not stated for any
ticket, (b) every one of the 14 (5th) and 9 (6th) denominators is the stop the account's own record carries - 0 placement,
0 amendment - which the evidence page states as a limit of the evidence, not as a zero cost to it, and (c) the relay's
**week and month to date are not stated**: its 30-day store holds 37 copies before the window that can be tied to the stop
their source ticket was accepted with and 12 that cannot, because the copier trails its own stop and the trader's amendment
rows that would tie them back are exactly what is missing. The relay is therefore named as standing outside WTD and MTD on
the cover, in the mail and on its own page, and those totals are the three FTMO lanes' - labelled as such, never as four
accounts. `Net R` for 6 December is Unavailable for the same reason on the day: one of the three relay copies (destination
stop 43,779.06 against a fill of 43,838.06, neither the accepted stop nor a recorded trail) has no evidenced original risk,
and a total over part of the night is not the night's result; the FTMO-only figure is printed beside it, and each account's
card now states the scope it covers (*"−2.19R over 2 of 3 closed"*) rather than a partial sum under the account's name.

Open P/L is Unavailable on both nights (the snapshots were written before the cutoff, the positions still open are counted
and not valued); the 5 December cover names the only reading, −7.88 at 20:50Z, as an earlier reading and not as the cutoff's.


**Verification.** Tests: `tests/trade_review_pdf.test.js` **75/75** (four new: the evidence counts by kind with closed apart
from open, the evidence page's counts/limit/file hashes, the provisional labelling in the PDF and both mail bodies, and the
ledger's cost R with its identity), `tests/trade_review_periods.test.js` **12/12**. On the built artefacts: 0 of 22 and 0
of 15 pages cut, every page measured in the browser the PDF is printed from; each day's ledger rows reconcile to the page
(0 disagreeing), the day's money ties to the ledger's own sum over the day's rows, and the mail's HTML part is byte-identical
to the `-email.html` beside it. Nothing was sent: `deliveries.jsonl` does not exist beside either build, and the mail route
is unconfigured - it printed the five missing variables and wrote the assembled `.eml`.

Artefacts (all under `reports/`, which Git ignores): `reports/trade-review/2026-12-05/inputs/` and `2026-12-06/inputs/`
(the frozen files and a MANIFEST each), `2026-12-05/final/trade-review-2026-12-05.{pdf,html,json,eml}` with `-ledger.csv`
and `-email.html`, and `2026-12-06/provisional/trade-review-2026-12-06-provisional.*` likewise. The 4 December report,
`revised-1206/`, `revised-1214/` and every delivery marker are untouched.

## 2026-12-08: the two data checks before handover, and what a missing R does not mean

The 5 and 6 December previews were finished after two data checks that had been left open. Neither moved a figure: the
first proved a coverage statement both reports already made, and the second added the sentence a reader needs beside a
chart that carries no R. The restored chart layout - the dot at the event, the thin vertical leader at that event's own x,
the label in a row reserved above or below the pane - is untouched, and so is every calculation. Nothing was sent,
deployed or emailed.

**The 21:00 interval is covered, on both nights, for all three lanes and for the relay.** The freeze cut each night where
the review was written, so the snapshots end before the cutoff: 5 December at 20:50:20Z (FTMO 2 at 20:46:30Z) and
6 December at 19:20:20Z (FTMO 2 at 19:16:30Z). The publisher went on publishing after those instants, and every read from
the frozen one to the first at or after 21:00 was walked and compared with the read before it
(`.local/tmp/cash-coverage.js`, reading the publisher's own branch by `git show`):

| night | lane | reads walked | closes | balance | open at the last read |
| --- | --- | --- | --- | --- | --- |
| 2026-12-05 | ftmo-1 | 20:50:20Z → 21:10:20Z | 75 → 75 | 10,327.60 → 10,327.60 | 0 |
| 2026-12-05 | ftmo-2 | 20:46:30Z → 21:06:30Z | 86 → 86 | 9,986.42 → 9,986.42 | 0 |
| 2026-12-05 | ftmo-3 | 20:50:20Z → 21:10:20Z | 145 → 145 | 9,902.08 → 9,902.08 | 1 |
| 2026-12-05 | relay | 4 copier reads, 20:50:20Z → 21:20:21Z | 71 closes, 78 mappings | 23,558.44 throughout | 0 |
| 2026-12-06 | ftmo-1 | 7 reads, 19:20:20Z → 21:20:20Z | 75 → 75 | 10,315.56 throughout | 0 |
| 2026-12-06 | ftmo-2 | 7 reads, 19:16:30Z → 21:16:30Z | 85 → 85 | 9,986.42 throughout | 0 |
| 2026-12-06 | ftmo-3 | 7 reads, 19:20:20Z → 21:20:20Z | 144 → 144 | 9,889.49 throughout | 2 |
| 2026-12-06 | relay | 13 copier reads, 19:20:21Z → 21:20:21Z | 74 closes, 80 mappings | 23,546.40 throughout | 0 |

Not one close appeared between the frozen read and the cutoff, no balance moved, and the open book at the cutoff is the
book the frozen read already held - so the minutes that night's snapshot stopped short of were read rather than assumed
quiet. The relay's 21:00:20Z read states the same 71 (5th) and 74 (6th) closes, the same mappings and the same balance as
the frozen one, 21 seconds after the cutoff. The last session's own extracts of lane 1 (`snap-1205-2050` against
`snap-1205-2110`, `snap-1206-1920` against `snap-1206-2100`, `.local/tmp/snap-pair.js`) say the same thing from the file
on disk: 0 closes added, balance identical, open positions 0 → 0, and on 5 December the one working order still working at
21:10Z (ticket 313933993, placed 18:36:32Z, filled 21:32:25Z on the next night's side of the line).

What that check does not buy is a cutoff valuation, and the reports already say so in the two places that matter: Open P/L
is Unavailable on both nights (no file valued the positions still open at 21:00, and the only read is named with its
distance from the cutoff), and the candles a chart draws end at the snapshot they were published in. Execution-history
coverage and the cutoff's floating value stay two separate statements, and the interval that has no valuation remains
labelled partial rather than being filled from a later read.

**A chart with no R is not a night with no later entry.** The 5th and 6th were frozen without the lanes' trader state, and
the `reentry: true` row in that file is the only record that says a fill was a re-entry. The cover said that once ("The
charts for ... can mark no later re-entry"), which is true but incomplete: a reader could take it for "nothing followed
those exits". The account's own record holds the other half of the question, and it is now counted beside that sentence -
`reentryEvidence` in the builder, `reentry_evidence` on every lane in the case JSON, one sentence on the cover:

| night | lane | later fills on the same instrument and comment, after that lane's exits | inside the candles the charts draw | after the exit, outside them | after the cutoff |
| --- | --- | --- | --- | --- | --- |
| 2026-12-05 | ftmo-1 | 1 | 1 | 0 | 0 |
| 2026-12-05 | ftmo-2 | 6 | 4 | 2 | 0 |
| 2026-12-05 | ftmo-3 | 21 | 6 | 15 | 0 |
| 2026-12-06 | ftmo-1 | 3 | 2 | 1 | 0 |
| 2026-12-06 | ftmo-2 | 0 (no exit that night) | 0 | 0 | 0 |
| 2026-12-06 | ftmo-3 | 3 | 1 | 2 | 0 |

The counts are per chart: one fill that follows two of the night's exits is counted for each of them, and each row carries
the file it was read from - the lane's own snapshot with its publish instant, or the recovery commit
(`data/recovered/<lane>.json`, rows with `recovered_from`). A fill the cutoff caught still open counts, which is how
6 December's ticket 207120766 (BTCUSD, opened 13:05:34Z, still open at 21:00) appears twice: it is a later entry after two
of FTMO 3's exits and it is outside both charts' candles.

Three states, and the wording keeps them apart: **verified no later entry** (the record holds none after any of those
exits - printed as exactly that, with the admission that a placement that never filled would not appear in the record);
**a later entry outside the chart's own window** (counted separately, so it is never printed as "none"); and **evidence
missing** (the placement rows that would say a fill was a re-entry, which the cover names as the thing that is absent). No
R is drawn from any of this: `reentriesFor` is unchanged and still needs the placement row, so these counts mark nothing
and no fill was classified as a re-entry to produce them. Nor was any placement-validity assessment touched: *before
placing* is still NOT STATED for every ticket on both nights, for the same missing file.

**Verification.** `tests/trade_review_pdf.test.js` **86/86** (two new: the record's later fills counted where they fall -
inside the candles, outside them, after the cutoff, never the trade's own ticket or another instrument's fill - with the
same fill marked only where a placement row says `reentry`; and the cover sentence's counts, its "no later fill" wording
and the absence of either where the lane supplied its state), `tests/trade_review_periods.test.js` and
`tests/recover_trade_history.test.js` **22/22** together. On the rebuilt artefacts: 0 of 22 and 0 of 15 pages overflowing,
every page measured in the browser the PDF is printed from, and the chart audit clean on both - 136 and 62 labels, 108 and
53 vertical leaders, 0 diagonal, 0 overlaps, 0 dropped, 0 outside the plot's columns. Each build's `.eml` carries the
`-email.html` byte for byte and the PDF on disk as its attachment (`eml-html-match`), and at that point no
`deliveries.jsonl` existed beside either build - the re-sends recorded below add one to each.

Artefacts: `reports/trade-review/2026-12-05/rolling30/` and `reports/trade-review/2026-12-06/rolling30/` - the PDF, HTML,
case JSON, ledger CSV, the assembled `.eml` and the `-email.html` beside each. The frozen inputs, `PERIODS.md`, the
reconciliations and every delivery marker are as they were; the 4 December builds were not rebuilt.

## 2026-12-08, later: the two reviews re-sent as revisions, each under its own key

The previews were accepted and both days were mailed again, one message per date, through the same n8n workflow
(`Live Trading - Daily Review Mail`, `USJNmocdO5OSF5lp`) that owns the Gmail connection. Nothing else moved: no task was
registered, altered or run, no `.delivered-<day>` marker was written, and the automatic 21:00 schedule still holds its own
slots. The sends were posted from the builder's own client (`lib/n8n_mail_client.js`) with the revision keys below, so a
retry of either message re-posts the same key and the workflow answers it with the message it already sent.

| day | send key | recipient | subject | attachment | bytes | sha256 (12) | message | delivered |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-05 | `2026-12-05-rev1` | a17@live.co.uk | Revised daily trade review: 5 December 2026 | `trade-review-2026-12-05.pdf` | 529,330 | `6b66944f7326` | `1a255e7341217b85` | `2026-12-08T13:45:45.608Z` |
| 2026-12-06 | `2026-12-06-rev1` | a17@live.co.uk | Revised daily trade review: 6 December 2026 | `trade-review-2026-12-06.pdf` | 340,481 | `616e14d6521c` | `1a255e73c2933b19` | `2026-12-08T13:45:48.033Z` |

Both answered `ok:true` on the first attempt with `duplicate:false`, and each audit line is in the `deliveries.jsonl`
beside its PDF (the only file either send added to `reports/`). The body of each message is the `text/plain` part the
builder had already assembled beside the PDF - the same summary the cover and the HTML part are set from - opened with one
sentence saying what the revision is. The HTML part was not sent: this workflow's Gmail node is `emailType: text` and
takes `$json.text`, so the `-email.html` stays on disk as the preview rather than as a second part the route cannot carry.

**Which file was attached.** The bytes posted were read from the PDF on disk and hashed at that moment
(`6b66944f732690e7e5326638d65289f0723c3b0a5e94dad9c7c408973eb7fb62` and
`616e14d6521ca5849d9bf605475db1082c036ea2c923819b4c26275d46865171`), the file was proven to be the audited build first -
its 22 and 15 pages equal the pages the HTML holds, and its `Built 2026-12-08 12:44Z` stamp equals the case JSON's
`build_utc` - and the workflow answered with the same filename and the same hash. That answer echoes the hash the host
stated in the payload rather than re-hashing the decoded bytes on n8n's side, so it proves the workflow attached *this*
build's payload and not an earlier one; the Gmail message itself is the record of the bytes it carried. Both PDFs were
re-hashed after the sends and are unchanged, `mtime` still `12:44:50Z` and `12:44:56Z`.

One consequence worth stating plainly: the workflow saves no successful execution (`saveDataSuccessExecution: none`), so
no n8n execution record exists for either send and none was expected. The evidence is the workflow's own answer, the two
`deliveries.jsonl` lines and the two Gmail messages.

## 2026-12-08, evening: the same two files sent again, deliberately, under `rev2`

The request came a second time, and the check came first: both PDFs on disk were byte-identical to the ones `rev1` had
carried (`6b66944f7326…fb62` and `616e14d6521c…5171`, `mtime` still `12:44Z`, no rebuild), so a new key could not be a new
revision - it could only be a second copy of the same file. Asked which was wanted, the answer was a second copy, so both
days were posted again under `rev2`. Nothing else changed: no rebuild, no task, no marker, no schedule.

| day | send key | subject | attachment | bytes | sha256 (12) | message | delivered |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-05 | `2026-12-05-rev2` | Revised daily trade review: 5 December 2026 | `trade-review-2026-12-05.pdf` | 529,330 | `6b66944f7326` | `1a25733177ae1c3f` | `2026-12-08T19:48:15.944Z` |
| 2026-12-06 | `2026-12-06-rev2` | Revised daily trade review: 6 December 2026 | `trade-review-2026-12-06.pdf` | 340,481 | `616e14d6521c` | `1a257331da8d4e49` | `2026-12-08T19:48:17.765Z` |

Both answered `ok:true`, `duplicate:false`, one attempt, and named the same attachment and hash. Each `deliveries.jsonl`
now holds two lines - `rev1` at 13:45Z and `rev2` at 19:48Z - which is the record that the same bytes went out twice on
purpose, rather than one send being retried unnoticed. No `.delivered-<day>` marker was read or written for either key,
so the nightly slot each day was recorded against still stands.

The two files were re-audited before this send rather than trusted from the earlier one: `chart-audit.js` on the HTML the
PDF is printed from finds 42 charts with 136 labels and 108 leaders on the 5th, 21 charts with 62 labels and 53 leaders on
the 6th - every leader vertical, 0 diagonal, 0 overlaps, 0 dropped, 0 outside the plot's columns in both - and the gaps are
labelled where they are: the cover states **NOT STATED for 14 and 7 tickets** whether the order rested before the sequence
completed (no trader state from any of the three lanes was among the inputs), and the appendix says per lane that no R can
be drawn there, because an R needs that lane's own placement row and no such row was supplied.

## 2026-12-08, night: the sideways leaders came back from a stale checkout, and three gates now stop it

The report mailed at 21:01 on 8 December drew some event labels the old way: a label stacked at the side of the chart,
reached by a two-segment elbow - across, then down - instead of the vertical leader the pages had been redesigned around.
The first question was whether the renderer had regressed.

It had not. `C:\live-trading\runtime\scripts\build-trade-review-pdf.js` was `398ED6EC`, 272,020 bytes, 4,395 lines - and those
bytes are commit `327c1840`'s builder (2026-12-05, *the numbers on the right, two windows under each chart, and every label
in a margin*) with CRLF endings: `git cat-file blob 327c1840:scripts/build-trade-review-pdf.js` is 267,625 bytes, and one CR
per LF makes it 272,020 with that same sha256. Its own comment says what it draws: *"A label is joined to its own point by an
elbow - a vertical run inside its band, and a ..."*. The wrapper beside it, `4E5BE47D`, 14,611 bytes, is commit `b1606dea`'s
(2026-12-02) by the same arithmetic. So the host was running the two files last copied to it on 5 and 2 December, and
everything after them had never been deployed: the vertical leaders committed on 8 December, and then the marks, the audit
and the template stamp, which were still only **working-tree** changes when the 21:01 report went out. Nothing compared what
ran with what this branch reviewed, and the renderer was innocent. That is the whole of the fault: **deployment drift, not a
drawing bug**, and it will present as a renderer bug every time it happens.

Three gates now stand between a stale file and a reader: a build that will not print a document whose labels it cannot
audit, a wrapper that will not record a delivery without that audit beside the PDF, and a host build stage that can no
longer replace the files it checks out over. Two facts belong with them.

**The renderer marks what it draws.** Every event label carries `data-kind="callout"` with `data-for="<event>"`, and every
leader `data-kind="leader"` with the same anchor. Nothing else in the SVG carries those words, so the price grid, the
heavier marked L2L line and the red stepped stop path cannot be mistaken for a leader, and the audit never has to guess from
stroke width or geometry.

**The build audits the page it is about to print.** `auditAnnotations(html)` reads every chart in the document and fails on
each of: a label stacked at the side, a leader that is not vertical, a leader whose x is not its own event's x, a label with
no leader, a leader with no label, an event word printed inside the plot, and a label the drawing quietly dropped. Problems
are reported by chart index and label text. `BUILD_TEMPLATE_VERSION = "trade-review-template-3-vertical-leaders"` is printed
on every page and written into `<base>-annotations.json` beside the PDF. A document that fails is not printed and not sent:
the build exits 1 and writes no delivery line, so a reader cannot be told a corrected thing about an uncorrected page.

**The wrapper gates the delivery on that record.** After the child exits, `scripts/run-trade-review-daily.ps1` reads the
annotations file and requires `ok === true` and the approved template version before it writes `.delivered-<slot>`; a
missing or unapproved record is a refusal, not a warning. The builder's own line in the log names the file's sha256, the
commit the checkout is on, the template version and the chart count.

**Where the commit comes from.** The task runs as SYSTEM and `git` is not on that context's PATH, so the builder names its
own commit from the checkout's own files: `readGitHead(root)` reads `.git/HEAD` - a detached hash, a loose ref or
`packed-refs` - and returns `null` when it cannot, in which case the log says `commit (not stated)` rather than inventing
one. It never fails a build.

**And the host's build stage can no longer drop the pipeline.** `C:\live-trading\logs\build-host.ps1` checks the two
checkouts out at its pin (`9bbae55a`), where the builder and its wrapper do not exist in the tree at all: running that stage
would have deleted them, and running it at an older pin would have replaced them with an older builder. It now holds
`scripts/build-trade-review-pdf.js`, `scripts/run-trade-review-daily.ps1`, `lib/n8n_mail_client.js` and
`lib/trade_review_periods.js` outside the working tree for the length of the checkout, puts back any file the checkout
deleted or moved, and throws unless the builder stamps a template version and the wrapper requires the approved one. Run
against the real checkout it reports `review pipeline intact: builder 571CEECF6DED, wrapper 38E6BAC0E02D`.

What that stage is, exactly. The task `LiveTradingHostBuild` runs as SYSTEM at the highest level, and its action is
`-File C:\live-trading\logs\build-host.ps1 -Stage clone`. Its only trigger is one time boundary, `2026-11-02T00:00:00`, with
**no repetition**: it last ran on 2026-11-02 at 18:00:15 with result 0, and the task reports no next run, so it fires only if
someone starts it by hand. If they do, `Save-ReviewCode` copies the four files to `logs\host-build-keep-<stamp>\`, the
checkout goes to `9bbae55a` - where `git cat-file -s 9bbae55a:scripts/build-trade-review-pdf.js` answers `fatal: path ...
exists on disk, but not in '9bbae55a'`, and the wrapper's path answers the same - and `Restore-ReviewCode` puts them back
before the stage checks that they are there and still carry the gates. The live guard is 8,033 bytes
`DC994D8B800A2372...`; the 4,759-byte file it replaced (`C91070ED4D25`, 2026-11-02 17:45:47) is kept beside it as
`build-host.ps1.20261208T2145Z.bak`.

The nightly job is a different task and was not touched: `TradeReviewDaily` fires every quarter hour (`PT15M`, from
`2026-12-02T00:01:00`) and does the work only after 21:00 on a day with no delivered marker, so its 21:46 run after tonight's
correction wrote nothing at all - the review log's last write is 21:42:54.

### What was deployed, and what the production-context build said

| what | where | version |
| --- | --- | --- |
| the builder | `C:\live-trading\runtime\scripts\build-trade-review-pdf.js` | 560,083 bytes, sha256 `571ceecf6ded260f3b0a725890e7419f4d815be5266a3f6908b724e96862a814` |
| the wrapper | `C:\live-trading\runtime\scripts\run-trade-review-daily.ps1` | 18,655 bytes, sha256 `38e6bac0e02d9ae6...`, parses clean on the host |
| the previous builder | `C:\live-trading\runtime\.local\tmp\backup-trade-review-20261208-213335\scripts_build-trade-review-pdf.js` | `398ED6ECED23`, 272,020 bytes, 4,395 lines, written 2026-12-05 19:32:11 - commit `327c1840`'s builder (blob `8ecbeead`, 267,625 bytes) with CRLF endings, the file that drew the elbows; pulled to `.local\tmp\host\build-trade-review-pdf.js` |
| the previous wrapper | `scripts_run-trade-review-daily.ps1` in the same folder | `4E5BE47D6E09`, 14,611 bytes, written 2026-12-02 21:41:38 - commit `b1606dea`'s wrapper (blob `1c58cb21`, 14,381 bytes) with CRLF endings, no template gate and no `-Name`/`-Note` |
| the previous mail client | `lib_n8n_mail_client.js` in the same folder | 8,796 bytes, `40D046EF3ED1`; the branch's 9,289-byte `F7F3A763A545` replaced it, so the guard holds four files rather than two |
| the 21:33 pair | `C:\live-trading\runtime\.local\tmp\backup-trade-review-20261208T2140Z\` | builder `4894A6F55029` (558,513 bytes) and wrapper `E23702E51A1C` (18,077), both written 21:33:42-43 - the pair the preview build ran on, which is why the corrected PDF printed on this PC at 21:42:13 names `4894A6F5` |
| the host build guard | `C:\live-trading\logs\build-host.ps1` | 8,033 bytes, sha256 `DC994D8B800A2372...`; the previous kept as `build-host.ps1.20261208T2145Z.bak` |

The two deployed files were checked by the same arithmetic that identified the stale pair: `f767ec40`'s builder blob is
551,686 bytes and renders to 560,083 with one CR per LF (8,397 of them), sha256 `571CEECF6DED...`, and its wrapper blob
18,375 renders to 18,655 (280 lines), `38E6BAC0E02D...`, which is what the host's files hash to - so the deployed files and
the reviewable commit are now one thing, checkable from either end.

The first build after the deployment was made by the task principal itself rather than by a logged-in shell: a SYSTEM task
registered from the wrapper with the six arguments the nightly task passes, plus `-Date 2026-12-08 -Name ... -MailKey ...`,
and no `-Send`. It exited 0 and logged

```text
builder: scripts/build-trade-review-pdf.js · sha256 571ceecf6ded. · commit 411d141a3f19 · template trade-review-template-3-vertical-leaders · node v22.19.0
annotations: 39 charts, 0 problems · every event label above or below its point on a vertical leader
```

The `commit` in that line is the checkout's own HEAD - `411d141a` - and not a claim that the file is that commit's
builder: the builder runs as a working-tree copy laid over that tree, which is the drift this section is about, so the line
names both the file's hash and the tree it was run from.

Every page of the built HTML holds as many leaders as labels, chart for chart, and four pages were rendered at print scale
and looked at rather than only measured: the busiest chart (nine labels above and below their own points), a chart whose
stop was amended and drawn as the red stepped path it actually held, an XAUUSD short with labels on both sides of the plot,
and the cover carrying the revision banner.

### The correction: one message, its own four names, the day's own record untouched

| what | value |
| --- | --- |
| command | `-Date 2026-12-08 -Force -Send -Revised -Name trade-review-2026-12-08-corrected -Subject "Corrected daily trade review: 8 December 2026" -MailKey corrected-2026-12-08 -Note <the sentence below>` |
| attachment | `trade-review-2026-12-08-corrected.pdf`, 502,453 bytes, sha256 `58b5ebc661dc91e242388079d7693bd1c1d36ee1fe70a433417a391dd4737afb` |
| message | `1a2579c0a2a8dd3e`, one attempt, delivered `2026-12-08T21:42:54.131Z` to a17@live.co.uk, attachment hash confirmed by the workflow |
| record | a new line in the daily folder's `deliveries.jsonl` under slot `corrected-2026-12-08`, carrying the builder's sha256, commit, template version and `annotations: {charts: 39, ok: true}` |
| marker | `.delivered-corrected-2026-12-08`; the day's own `.delivered-2026-12-08` was neither read nor written |
| the day's files | `trade-review-2026-12-08.pdf` `9A19895DEF7E`, `.html` `3F134089D264`, `.json` `17EF55FB58D3` and `.delivered-2026-12-08` `64FFE543EE5D` - identical before and after the send |
| pulled back | `.local\tmp\corrected\sent-trade-review-2026-12-08-corrected.pdf` - 502,453 bytes, sha256 `58B5EBC6...4737AFB`, the bytes the delivery record names, hashed again on this PC |
| its audit, pulled back | `<base>-annotations.json` from beside it on the host: 39 charts, `ok: true`, no problems, template `trade-review-template-3-vertical-leaders`, builder `571ceecf6ded...`, commit `411d141a3f19` |

Nothing was re-assessed: 11 closed, 2 open at the cutoff, realised **-40.50 USD**, Net R **-8.49R**, win rate 18% (2/11),
all four accounts and the relay line as they were. The one figure that differs is stated on the cover, on the page that owns
it, and in the mail: a rebuild after the cutoff cannot recover the marks the first copy read, so the two positions still
open at 21:00 read **open P/L Unavailable** here, where the 21:01 copy valued them at **+23.06** - and the log keeps the
reading it took at build time apart from it (`later read 2026-12-08 21:40Z: +28.77`, per ticket `+1.22` and `+27.55`).
The sentence that says so came from the caller rather than from the builder:

> This is the 8 December 2026 review again, redrawn: every event label now stands above or below its own point on a thin
> vertical leader at that event's own time, and none is stacked beside the chart. The tickets, the counts and the closed
> money are untouched - 11 closed, 2 open at the cutoff, -40.50 USD realised, -8.49R net. One figure does differ, because
> this copy was rebuilt after the cutoff: the two positions that were still open at 21:00 read Unavailable here, where the
> first copy valued them at +23.06. No trade was re-assessed and nothing was re-priced.

Two builds of the corrected pages exist on this PC and only one of them was sent, so a reader can keep them apart:
`.local\tmp\corrected\trade-review-2026-12-08-corrected.pdf` is 502,446 bytes, sha256 `46A98B49...`, printed at 21:42:13
by the builder as it stood then (`4894A6F5`, the copy the 21:34 preview named); the sent file is the row above - 502,453
bytes, `58B5EBC6...`, printed at 21:42:47 by the deployed `571CEECF`. Diffed page for page, the two HTMLs differ in
**nothing but the build instant** (1,323 lines each, 40 differing lines, every one of them the `Built ... 21:41Z` stamp) -
so the 7 bytes between the PDFs are that stamp, not a number.

The suite that gates this work is `node --test tests/trade_review_pdf.test.js tests/trade_review_periods.test.js
tests/recover_trade_history.test.js`: **115 tests, 115 pass, 0 fail**, including a byte-accurate 8 December fixture whose
three charts must audit clean, a document-level audit over every chart, an end-to-end run that drives the wrapper's refusal
with `TRADE_REVIEW_SELFTEST_SIDE_STACK=1`, and a test that the builder names its commit from the checkout's own files when
`git` cannot be run. The code is committed as `f767ec40` - *an event label on its own vertical leader, and a build that
audits before it prints* - and pushed to `origin` on `agent/daily-trade-reports`; the host holds that commit's two files
byte for byte, which is the state this section is a record of.


## 2026-12-09, rebuilt on 2026-12-10: the week and the month state R, and the rolling 30 days counts its own window

The 9 December review was delivered at 21:01:19Z with the day stated - 16 closed, −28.61 USD, −0.28R, 50% - and **R
withheld for the week, the month and the rolling 30 days**, which named 31 earlier copies the relay could not tie to a
stop. Two separate causes sat behind that one sentence, and both are now fixed: the relay's gap was counted against every
period at once, and the pipeline read no recovered history at all, so the rolling 30 days was a snapshot's fourteen days
counted as thirty. The review was rebuilt on 2026-12-10 from the publisher's own record, and nothing was mailed.

### A relay's gap belongs to the period the copy closed in

The rule that withheld the week was blunt: if the relay's store held one copy it could not tie to a stop, no period
stated R. A copy that closed on 12 November was making the week of 9 December unstateable - a gap in a window that had
already ended, charged again to every window after it. A copy's rateability is now decided per period, on the instant it
closed (`closed_ms`): untied and closed inside the period, it is that period's gap; untied and closed before the period
opened, it is not in the period at all, and the period does not mention it.

Checked against 6 December, a night whose page had stated the same reason and whose record holds both kinds of copy:

| | the week to date | the month to date | the rolling 30 days |
| --- | --- | --- | --- |
| the rule as deployed (31 copies against all three) | 29 holes | 29 holes | 29 holes |
| counted by the period each copy closed in | **12** | **11** | 29 |

The rolling 30 days is unchanged at 29 because all 29 of those copies closed inside it - that is the check that matters:
the change removes the copies outside the period and keeps every copy inside it. Nothing was made rateable to tidy a
figure; the 29 that were unrateable in the rolling window still are.

### What the wrapper does before it builds

`run-trade-review-daily.ps1` now recovers each lane's thirty days before the build and passes the result as
`--history-dir`, so the week, the month and the rolling 30 days are counted from the publisher's commits rather than from
the night's snapshot. Three decisions in that path are deliberate:

- **A run before 21:00 London does not recover.** The recovery bounds its newest read by the cutoff - a read at the
  cutoff is what proves the window was read to its end - and before the cutoff no such read exists. Rather than pass a
  bound the script will refuse, the wrapper states the reason in its log, writes nothing and passes no `--history-dir`,
  and the page says the periods reach only as far as the published snapshot.
- **A lane that fails is recorded, not fatal.** Each lane's recovery runs inside its own `try`/`catch`. Run without that,
  the first lane's stderr - written while `$ErrorActionPreference` is `Stop` - ended the wrapper before the build, so one
  account's missing history cost the whole evening's review rather than that account's week.
- **Nothing written, nothing passed.** If no lane record was written, `$historyDir` goes back to `$null` and the builder
  is not handed a directory of nothing.

### The trader state is one of the inputs, not a detail

A relay copy is rated against the stop its source ticket was accepted with. When the destination's stop is neither that
stop nor a level the trader moved to, the trader's own placement rows are the only evidence there is, and they arrive as
`--state`. The difference is not cosmetic: on the same nine files, without the state the relay withholds the week (1
copy untied), the month (13) and the rolling 30 days (31), one account withholding withholds the four-account table, and
the page states R for the day alone. With it, the relay states the day (−1.01R), the week (−1.15R) and the month
(−7.66R), and only the rolling 30 days withholds R, naming 6 copies.


### The rebuild, and what it states

The files were frozen from the publisher's Git history at **2026-12-09T21:02:00Z** - the instant the delivered build's
own log records it reading the snapshot published 21:00:21Z; frozen at 21:00:00Z exactly, the freeze steps back to the
20:30 publish and reproduces a review the pipeline never built. Each file is the blob as git holds it, with no
line-ending normalisation, and the recovered history around them reaches 30 days per lane (123, 157 and 194 closes, 34
reads each, no hole between the reads' stated windows). The inputs, their hashes and the command of record are in
`reports/trade-review/2026-12-09/inputs/MANIFEST.md`; run locally from those files, the builder's period rows are
identical to the host build's, row for row.

| | delivered 9 December, 21:01:19Z | this rebuild |
| --- | --- | --- |
| day, 24 h | 16 closed · −28.61 · −0.28R · 50% | 16 closed · −28.61 · −0.28R · 50% — unchanged |
| week to date, 72 h | 51 closed · −93.28 · **R not stated** | 51 closed · −93.28 · **−18.72R** |
| month to date, 216 h | 230 closed · −270.52 · **R not stated** | 230 closed · −270.52 · **−24.45R** |
| rolling 30 days, 720 h | **318 closed** · −467.23 · R not stated | **552 closed** · −161.58 · R not stated, **6** copies untied |
| the relay's own copies | R not stated for week, month and rolling 30 days: 31 copies untied | −1.01R day · −1.15R week · −7.66R month; rolling 30 days still withholds, 6 untied |

The week's and the month's cash and closed counts are the delivered page's own, unchanged; only their R is new. The
rolling 30 days is the one figure that moved in size - 318 closes against 552 - because the delivered page counted a
fourteen-day snapshot window as the period, and the period is 720 hours that genuinely hold 552 closes. The 6 that
remain tied to nothing are copies the cTrader copier placed on the destination before it started mapping, so no source
ticket exists to carry their stop; they keep their cash, their count and their win rate, state no R, and the page names
them rather than filling them in.

### On the host: a SYSTEM task reading another account's clone

The rebuild's first attempt on the host failed where the delivered review had never gone: `git -C C:/live-trading/publisher
log` answered `fatal: detected dubious ownership in repository at 'C:/live-trading/publisher'`. The publisher's clone is
owned by Administrator, the scheduled wrapper runs as SYSTEM, and Git refuses a repository another account owns - so the
recovery could not read a single commit, for any lane. Fixed in SYSTEM's own configuration, not the repository's:
`git config --system --add safe.directory C:/live-trading/publisher`. And because a `Start-Process` launched over SSH dies
with the session, the rebuild, the rerun and the wrapper smoke test each ran as a temporary scheduled task under SYSTEM,
deleted afterwards.

### Deployed, and what is not

| file | host bytes | sha256 | proves |
| --- | --- | --- | --- |
| `build-trade-review-pdf.js` | 561,761 | `7FA8B80669A6…` | identical here and on the host; `node --check` exit 0 |
| `run-trade-review-daily.ps1` | 26,710 | `3079D5B1FEE1…` | identical here and on the host; `Parser::ParseFile` reports 0 errors |
| `recover-trade-history.js` | 33,511 | `B6AF2660…` | identical here and on the host; `node --check` exit 0 |

`node --test tests/trade_review_pdf.test.js tests/trade_review_periods.test.js tests/recover_trade_history.test.js` reads
**116 pass, 0 fail**, and the wrapper's whole path was proved end to end as SYSTEM on the 9 December window: the log reads
`recovered history: reading …`, then `recovered history: 3 lane records`, then the builder's own line carrying
`--history-dir`, then `exit 0`. The files these replaced are kept in
`C:\live-trading\runtime\.local\tmp\backup-trade-review-20261210T2115Z`.

Nothing was sent. Both runs wrote into their own `-Out` folders, the delivered folder's newest write is still
2026-12-09T21:01:19Z, `deliveries.jsonl` has no new line, and no `.eml` exists anywhere under `C:\live-trading` from the
last thirty-six hours. The PDF a reader received on 9 December is on disk, unchanged, beside its marker.


## The 9 December pages, drawn: the stop's own path, the risk guides, and the re-entry marks (2026-12-10)

The review was rebuilt once more after the chart work, into `reports/trade-review/2026-12-09/rebuild-r2` (25 pages, 48
charts, the builder `82c019dd640b…`, from the frozen inputs and the recovered history; each page's own footer states the
minute it was built). Nothing was mailed. The requirement each page is now answerable to, the page or file that evidences
it, and what is still not evidenced:

| requirement | where it is evidenced | verified | remaining gap |
| --- | --- | --- | --- |
| the stop is drawn as the levels it actually held, not as one placed price | every ticket page's step line and its **Stop history** line: `rebuild-r2` p.3, p.5, pp.7–19 | yes | none of 9 December's own 17 positions had its stop amended **in that build's reading of the record**, so on that day every page read `no amendment recorded for this ticket`; the eleven-amendment case is evidenced from 4 December, below. `rebuild-r3`, which was handed each lane's own state, is the build that reads the amendments: 8 of the 16 FTMO positions rest on one |
| the risk a position was placed at is drawn as guides from the fill to the ladder's own R levels | p.3 (FTMO 1: `1R` and `2R` of five), p.5 (FTMO 2: `1R`, `1.5R`, `2R`), p.7 and pp.8, 10, 12–19 (all five lines), p.9 (three), p.11 (four) | yes | none for a guide line: each is drawn from the lane's own config (`r_multiple`, `rungs.breakeven_r`, `rungs.trail_from_r`) and from the stop the position was accepted with. A multiple's *word* is placed only where it clears the marks - p.7 draws five guide lines and prints four words, and `data-guide-labels` on the figure says so - because a word moved off its own line would label the wrong level; the one position open at the cutoff (p.20) draws no guide, having no realised R to divide |
| the key names only what the chart drew | p.3 `(2 of 5 drawn: 3 sit outside this window's price range)`, p.5 `(3 of 4 drawn: one sits outside …)`, p.9 `(3 of 5 drawn: 2 sit outside …)`, p.11 `(4 of 5 drawn: one sits outside …)`, and p.7 with no clause because all five were drawn | yes | none: `chartLegend` reads the figure's own `data-guides` / `data-guides-off-scale` and cannot name a level the drawing omitted |
| a re-entry is marked where it was placed and where it filled (`RP`, `RT`) | 4 December preview p.3 and p.4; the fixture `.local\evidence\trade-review\2026-12-09\from-local-tmp-evidence\shots\fixture-rp-rt.png` (copied out of `.local\tmp\evidence\shots\`, which is scratch) | yes, from another day's record and from a fixture | 9 December holds **no** re-entry the record can verify: no page of that day carries the mark, and p.22 states why - `ftmo-1`'s record holds no later fill at all, `ftmo-2` and `ftmo-3` supplied no placement row, and `ftmo-3`'s 13 later fills inside its candles and 13 outside them are counted as unproved rather than marked |
| every event label stands on its own vertical leader, and a page that breaks the rule is not printed | `rebuild-r2`'s `-annotations.json` (`charts: 48`, `ok: true`, `problems: []`) and the 4 December preview's (`charts: 9`, `ok: true`) | yes | none |
| no candle, fill, stop amendment or valuation from at or after 21:00 | `.local\evidence\trade-review\2026-12-09\rebuild-r3-evidence\cutoff-check.txt`, computed from this build's JSON (the copy it was first computed in, `.local\tmp\evidence\cutoff-check.txt`, is kept byte-identically under `from-local-tmp-evidence\`) | yes | none: 0 candles at/after the cutoff, 0 stop segments ending after it, 0 state amendments counted after it, 0 fills or placements at/after it, `totals.closed_after_cutoff` 0. The trader state is the host's cumulative file (read 2026-12-10T07:20Z), so it holds rows written after the cutoff; the builder drops those and counts them, every position of this day reports `stops.after_cutoff` 0, and p.23 prints the file's own instant rather than the review's |
| a recovered record that is not this run's is refused rather than merged | `tests/trade_review_pdf.test.js` (a file naming the wrong lane and a file read to the wrong cutoff are both refused, and both lanes fall back to their snapshot alone), and the wrapper's own emptying of the history directory | yes | none |
| each account's stop evidence says which record the stop came from | appendix p.23 (counts by account and by record, and the files with their hashes) | yes | 15 of the 17 positions rest on the account's own record alone, because FTMO 2 and FTMO 3 supplied no trader state on 9 December; p.23 says so and the lane notes repeat it |
| whether the ticket reached the cTrader account is stated on the ticket's own page | the relay block on p.3, p.5 and pp.7–19; the relay's own page 21; the rolling-30 note on p.25 | yes | the relay's rolling 30 days still states cash, count and win rate and no R: 6 earlier copies have no evidenced original stop (four placed on the destination before the copier started, two setup tests) |
| the week, the month and the rolling 30 days are counted from the publisher's record, not from a fourteen-day snapshot | appendix p.25; `summary.accounts[*].periods[*].tally` in the case JSON | yes | none: 123 / 157 / 194 closes per lane and 78 copies for the relay, 552 in the rolling window |

The day's own figures are unchanged by all of it: 16 closed, −28.61 USD, −0.28R, 50% (8/16), 1 open at +4.76.



### Where the two marks 9 December cannot show were drawn instead

Two of the features are about events that did not happen on the 9th, so the day's own pages cannot evidence them. Both
were drawn by this builder from a day that did hold them, with that day's own frozen inputs, and neither is retouched:

```
node scripts/build-trade-review-pdf.js --date 2026-12-04 \
  --lanes reports\trade-review\2026-12-04\inputs\config\live-trading-lanes.json \
  --lane-root reports\trade-review\2026-12-04\inputs \
  --levels reports\trade-review\2026-12-04\inputs\data\l2l-levels.json \
  --copier reports\trade-review\2026-12-04\inputs\data\live-ctrader-copier.json \
  --state ftmo-1=...\state\ftmo-1\live-trading-trader-state.json \
  --state ftmo-2=...\state\ftmo-2\live-trading-trader-state.json \
  --state ftmo-3=...\state\ftmo-3\live-trading-trader-state.json \
  --only ftmo-1:313565343,ftmo-1:313717750,ftmo-2:206681702 \
  --out .local\tmp\evidence\rebuild-1204
```

| page | what it draws | how it was checked |
| --- | --- | --- |
| p.3, `ftmo-1` ticket 313565343 | the stop as the twelve levels it actually held, `26872.17 → 26949.88 → … → 27020.64`, and **Stop history: placed 26872.17 · 11 accepted amendments · last 27020.64 from 2026-12-04 12:36Z** | the JSON's `stops.segments` has 12 spans over 12 distinct prices; `stops.accepted` 11; the page renders and was looked at at print scale |
| p.3, the same page | `RP` at 27201.95 (the level the re-entry order was placed at, 14:36:34Z) and `RT` at 27200.88 (the price it filled at) | `reentries[0]`: `order_ticket` 313748472, `placement_price` 27201.95, `price` 27200.88, `accepted: true` |
| p.4, `ftmo-1` ticket 313717750 | the key's partial-drawing clause on a 10-second trade: `1R–5R, 2R = the stop's floor, 3R = its trail (3 of 5 drawn: 2 sit outside this window's price range)` | `data-guides="3"`, `data-guides-off-scale="2"` in the figure's own markup |
| p.6, `ftmo-2` ticket 206681702 | the half-grid lane's ladder, `1R`/`2R`/`3R`, over a stop that was amended once | `stops.segments` 2, `stops.accepted` 1 |

The preview is in `.local\evidence\trade-review\2026-12-09\from-local-tmp-evidence\rebuild-1204` (copied out of `.local\tmp\evidence\rebuild-1204`, which is scratch) - HTML `a32ef82e157b`, PDF `f8b2c3d65e7e` (226,329 bytes, 11 pages),
case JSON `6a101acbf09e`, annotations `9 charts, ok: true` - and it is a `--only` preview: it states no week, month or
rolling 30 days, and its own pages say so.

### Deployed: the same two files the host now runs

The builder and the wrapper changed since the 9 December build, so they were carried to the host and checked there:

| file | host bytes | sha256 | check |
| --- | --- | --- | --- |
| `scripts/build-trade-review-pdf.js` | 587,501 | `82c019dd640b8a83b78550d205f6668cb81b046dea16f4d1f02346198242c566` | identical here and on the host; `--help` exits 0 on the host; stamps `trade-review-template-3-vertical-leaders` |
| `scripts/run-trade-review-daily.ps1` | 27,295 | `694a49559111e8fa8a0e013a78bb4626d04ab6fb06b2686236cf604b7fe6a520` | identical here and on the host; `Parser::ParseFile` reports 0 errors |
| `lib/n8n_mail_client.js` | 9,289 | `f7f3a763a545…` | unchanged since 2026-12-08; identical here and on the host |
| `lib/trade_review_periods.js` | 32,119 | `b111c69061da…` | unchanged since 2026-12-08; identical here and on the host |

What the pair it replaced was kept as: `C:\live-trading\runtime\.local\tmp\backup-trade-review-20261210T0842Z` - builder
`7FA8B80669A6` (561,761) and wrapper `3079D5B1FEE1` (26,710), the pair the 07:07 deployment left and the 21:01 build on the
9th had run. The earlier 8 December pair (`571CEECF` / `38E6BAC0`) is still in `backup-trade-review-20261210T2115Z`.

`TradeReviewDaily` is untouched and still runs the deployed wrapper as **SYSTEM** (`ServiceAccount`, highest, every 15
minutes from `2026-12-02T00:01:00`, action `-File C:\live-trading\runtime\scripts\run-trade-review-daily.ps1 -Send …`);
`LiveTradingHostBuild` still runs `C:\live-trading\logs\build-host.ps1 -Stage clone`, which keeps and restores the four
files itself. The host's checkout reports both files as ` M` - they are delivered over the pin, as every deployment since 8
December has been.

**The scheduled path was driven end to end on the host, and nothing was sent.** A `-Force` run of the deployed wrapper for
the 9 December window, with no `-Send`, wrote into its own `.local\tmp\trade-review\smoke-1210`:
`recovered history: reading …` → `3 lane records` → the builder's line → `exit 0`, with
`annotations: 48 charts audited clean by scripts/build-trade-review-pdf.js (template trade-review-template-3-vertical-leaders, sha256 82c019dd640b…, commit 411d141a3f19)`
and `wrapper exit 0`. The folder holds `.built-2026-12-09` and **not** `.delivered-2026-12-09`; `deliveries.jsonl` still has
9 lines, its last the 9 December delivery at 21:01:19Z; no `.eml` was written anywhere under `C:\live-trading` in the last
day; and the delivered folder's 9 December files are exactly as the 21:01 run left them.

`node --test tests/trade_review_pdf.test.js tests/trade_review_periods.test.js tests/recover_trade_history.test.js` reads
**121 pass, 0 fail**.


## The 9 December pages, drawn with every lane's own state (2026-12-10T11:44Z)

`rebuild-r2` left one thing stated against the wrong record. The wrapper passed a single `-State`, this checkout's own
lane, so `ftmo-2`'s page called its placement unrecorded and its stop's silence unproven, and `ftmo-3`'s said the same
fourteen times - while the files that evidence both sat on the host unread, at `<lane-root>/<root>/tmp/live-trading-trader-state.json`,
one per lane. The wrapper now resolves them itself, and the build in this chapter is
`reports/trade-review/2026-12-09/rebuild-r3`: 25 pages, 48 charts, 660,806 bytes, built 2026-12-10T11:44:46Z by builder
`49dfa5f5cae7422b…` (609,619 bytes) from commit `8eb97d5aaeb8`, which the builder itself states as
`matches_repository_head: true`. Nothing was sent, and no delivered file, marker or `deliveries.jsonl` line was touched.

### The wrapper reads each lane's own file

```powershell
if (-not $Feed) {
  $lanesBase = if ($LaneRoot) { $LaneRoot } else { Split-Path -Parent (Split-Path -Parent $lanesPath) }
  foreach ($laneDef in @((Get-Content -LiteralPath $lanesPath -Raw | ConvertFrom-Json).lanes)) {
    if (-not $laneDef.id -or -not $laneDef.root) { continue }
    # This checkout's own lane is the bare path passed above; naming it twice would only restate the same file.
    if ([string]$laneDef.root -eq '.') { continue }
    $laneState = Join-Path ([System.IO.Path]::GetFullPath((Join-Path $lanesBase ([string]$laneDef.root)))) 'tmp\live-trading-trader-state.json'
    if (-not (Test-Path -LiteralPath $laneState)) {
      Write-Log ('trader state: ' + $laneDef.id + ' has none at ' + $laneState + ', so its placements and its stop amendments are stated as not recorded')
      continue
    }
    $arguments += @('--state', ([string]$laneDef.id + '=' + $laneState))
    Write-Log ('trader state: ' + $laneDef.id + ' read from ' + $laneState)
  }
}
```

A lane whose file is absent is passed nothing and its log line says so; a lane left without a file states the gap on its
own pages instead of borrowing another account's numbers. Proved on a throwaway tree laid out the way the host is - a
lanes file whose roots are `../ftmo2` and `../ftmo3`, each holding `tmp\live-trading-trader-state.json`, and the bare
`-State` pointing at a path that does not exist:

```
trader state: ftmo-2 read from D:\…\wrapper-state-check\ftmo2\tmp\live-trading-trader-state.json
trader state: ftmo-3 read from D:\…\wrapper-state-check\ftmo3\tmp\live-trading-trader-state.json
run: node … --lanes … --lane-root … --levels … --state ftmo-2=… --state ftmo-3=… --out …
  builder: scripts/build-trade-review-pdf.js · sha256 49dfa5f5cae7… · repository head 8eb97d5aaeb8 · bytes match that commit
```

and the `ftmo-1` page then reads `no trader state for ftmo-1 was among the files this review was built from, so whether
its orders rested before the sequence completed is not stated` - a stated gap, which is what a missing file must
produce, rather than another account's figures standing in for it.

### The sentence a chart prints for more than one unclassified fill

`ftmo-3`'s 13 later fills sit in 8 charts. With the state in hand each of those fills can be asked why it is not a
re-entry, and the answer is per fill, not per chart: it is the placement row that became that fill that fails to mark it.
A chart holding one such fill said so correctly; a chart holding two or three listed them and then gave one reason behind
them all, which read as though a single row spoke for every fill on the chart. The sentence now names each fill with its
own reason in its own brackets and closes on `none of them is marked`:

```
3 later fills inside this chart carry no R - a fill at 2026-12-09 19:23Z on ticket 208415165 at 49651.65 (the placement
row that became this fill does not mark it a re-entry), a fill at 2026-12-09 19:47Z on ticket 208432293 at 49648.19 (…),
a fill at 2026-12-09 20:32Z on ticket 208460488 at 49650.64 (…) - and none of them is marked: a fill is not a re-entry,
so nothing is drawn; the chart's silence on them is this sentence, not an absence.
```

The single-fill sentence is unchanged, and both are pinned by `a chart holding two unclassified fills keeps each fill's
own reason with that fill` in `tests/trade_review_pdf.test.js`. The same change fixed a formatting bug beside it: a fill
whose price was absent printed `at 0.00`, because `Number(null)` is `0`, so the price is now printed only when the
snapshot states a finite one.


## The 9 December close-out: the branch, what each account retains, and where the proof now lives (2026-12-10T13:24Z)

This close-out is about the reporting lane only: what is on the branch, what each account's record
retains, which bytes drew the pages, and where the evidence sits now that `.local\tmp` has stopped
being a place anything is kept. Nothing was sent, nothing was merged into `main`, no delivered file,
marker or `deliveries.jsonl` line was touched, and the approved chart work and the original delivered
report are exactly where they were.

### The branch, and what is not on main

`agent/daily-trade-reports` is pushed, and its remote head equals its local head: `git ls-remote origin
refs/heads/agent/daily-trade-reports` prints the same object as `git rev-parse HEAD`, so the remote is
neither behind nor ahead of the reporting history, and the newest commit on the branch is the one that
carries this paragraph. This close-out was added by `a6c528c99`; the commits above it only correct this paragraph's ancestry
sentence. `main` does not carry any of it: `git merge-base --is-ancestor` says
neither head nor `7cb2c13cc` is on `origin/main`, and the commits `main` took while this was being
written were the publisher's own snapshot commits (`a01a4cfb8`, `b211d2296`). The reporting branch is
pushed and deliberately not merged. Behind that head sit the day's builds and their
corrections - `8eb97d5aa` (the sentence each fill carries), `8a3a7af01` (the open figure's own instant
and each lane's own state), `c62081ea0` (the stop's own path and the risk guides), `5f5bb6c1b` (a
relay's gap belongs to the period the copy closed in), `f767ec404` (a label on its own vertical
leader) - and the documentation commits above them do not touch the builder, the wrapper or any
input.

### Retention, account by account

Seventeen positions stand on the pages: 1 FTMO 1, 1 FTMO 2, 14 FTMO 3 and 1 relay copy. What each
account's own record retains, read from `rebuild-r3`'s case JSON and from the three state files that
build was given, is `retention\retention.txt`:

| | FTMO 1 | FTMO 2 | FTMO 3 | relay |
| --- | --- | --- | --- | --- |
| accepted placements in the window | 1 (314876855) | 1 (208121807) | 14 | copies, not placements |
| the placement row's own re-entry flag | `reentry: true`, `event: re-entry-after-exit` | `reentry: true`, `event: re-entry-after-exit` | **no `reentry` field**; every row is `event: fresh-entry` | `source_ticket` where the copier mapped one |
| later fills the lane's record holds | 0 | 0 | 26 (13 inside these candles, 13 outside) | 1 copy in the window, tied to 314876855 |
| actual fills and original accepted stops | 1 of 1 names its placement row | 1 of 1 | 14 of 14 (`accepted_evidenced: 14`) | 1 of 1 in the window; 6 of 78 in the rolling 30 days have no source ticket |
| accepted stop amendments, with effective instants | 0 | 0 | 20, each with its own instant | none, and none possible |
| proved or merely unrecorded | proven, record begins 2026-11-04 05:51:33Z | proven, begins 2026-11-10 23:21:34Z | 8 amended, 6 proven silence (begins 2026-11-16 14:41:33Z), 0 unproven | not applicable, stated as such |
| original size, conversion inputs, actual costs | 0.01 lots × contract 1; 5512 pts = 0.55 USD; costs 0.00 | 0.01 × 1; 4596 pts = 0.46 USD; costs 0.00 | 0.01 lots × contract (1 BTC/US100, 100 XAUUSD, 100000 EURUSD); costs −0.06 to −0.32 | 0.01 lots, the destination's own net per copy |

### A silence, and a gap, said apart

Of the sixteen FTMO positions, 8 rest on an amendment and 8 on a proven silence; **none** is left
unproven. `no amendment made` names the instant the record begins and says the lane's file holds every
amendment it has made since then; `no amendment recorded` is the sentence for a record that does not
reach back before the placement. No page of 9 December says the second. The one thing the pages could
not do is name a re-entry that happened: FTMO 3's placement rows never carry a `reentry` flag, so 13
later fills are held unmarked, each with its own reason in its own brackets, rather than guessed at.



### The open figure is an observation, not a valuation

`+4.76 open, read 21:00:21Z`. The printed sentence is the account row's own: *"The position still open
at the cutoff is stated at +4.76, read 21:00:21Z (22 seconds after the cutoff): floating, not realised,
and out of every figure on this page."* The note under the open position says the cutoff stays at 21:00
and "the figure is labelled with the instant it was observed at". The built HTML carries that instant in
three places (account row, the open position's note, the caption), and the case JSON states it as data:
`exact_at_cutoff: false`, `read_utc: 2026-12-09T21:00:21.577965+00:00`, `seconds_after_cutoff: 22`,
`reason: "… not a valuation made at 21:00"`. Nothing on any page reads as a 21:00 valuation, and the
figure is out of the realised total, the periods, the win rate and R.

### Which bytes drew it, and which head is which

Four different things get called "the version", so the appendix and this record state them apart:

| | value | what it is |
| --- | --- | --- |
| the builder's bytes | `scripts\build-trade-review-pdf.js`, sha256 `49dfa5f5cae7422b4d6241a67dc3185c023ed073a29669728a7ed0ede43171d2`, 609,619 bytes | **the authoritative version of the artifact**; the file on disk still hashes this today |
| the checkout the build ran from | commit `8eb97d5aaeb8`, `repository_blob` = `working_blob` = `c3ee8c7da70a…`, `matches_repository_head: true` | true of the build's own minute: the commit names the checkout, the hash names the bytes |
| the branch head when this was filed | `7cb2c13cc` | documentation only; it does not touch the builder, so the identity above did not move |
| the pair deployed on the host | builder `82c019dd640b…` (587,501 bytes), wrapper `694a4955…` (27,295 bytes) | what the scheduled task runs tonight, and it predates the per-lane `-State` resolution that made `rebuild-r3` possible |

Read the appendix as it is written: *"Drawn by scripts/build-trade-review-pdf.js at sha256
49dfa5f5cae7422b…, from a checkout at commit 8eb97d5aaeb8; those bytes are exactly that commit's, so the
code that drew this is the code in the repository. The builder's sha256 is the authoritative version of
this artifact: the commit names the checkout, the hash names the bytes."*

### Where the proof lives now

`.local\evidence\trade-review\2026-12-09\` - outside the scratch folder, private, gitignored, and the
same convention as the copy taken of the 1 December delivery. Sixty-one files, 4,603,309 bytes:

| folder | what it is | checked |
| --- | --- | --- |
| `rebuild-r3-evidence\` | the seven evidence texts and six scripts `rebuild-r3` wrote, copied verbatim | 13 of 13 match `rebuild-r3\SHA256SUMS.txt` |
| `from-local-tmp-evidence\` | the former `.local\tmp\evidence` tree - the 4 December preview, the RP/RT fixture, the page shots and the scratch scripts | 45 of 45 byte-identical to what was in `.local\tmp` |
| `retention\` | `retention.txt` (per-account retention, generated) and the script that makes it | re-run reproduces it |
| `README.md`, `SHA256SUMS.txt` | provenance, the gaps, and the manifest of all sixty-one | `sha256sum -c SHA256SUMS.txt` → 61 entries, 0 problems |

The two references that pointed into `.local\tmp` in the chapters above now point here (the r2 cutoff
check and the 4 December preview fixture), and each says which scratch path it was copied from.

### Still not evidenced - the precise list

1. **FTMO 3's placement rows carry no re-entry flag** (no `reentry`, `last_exit_utc`, `crossing` or
   `replacement_of`, which FTMO 1's and FTMO 2's rows carry), so the 13 later fills inside that lane
   cannot be tied to a re-entry. A capture gap in the lane's own record; the review states it per fill.
2. **Six relay copies in the rolling 30 days have no source ticket** (four placed on the destination
   before the copier started, two setup tests), so their accepted stops are not evidenced and the
   rolling window states no R. The week's and the month's R are stated.
3. **The relay document has no later read**, so the 23 seconds between its 21:00:23.286Z read and the
   cutoff are not covered (`coverage.verified: false`); the page prints the document's own instant.
4. **The ledger's `costs` cell on the open position reads −4.76.** The row computes `net_profit - profit`
   and an open position's `net_profit` is null, so `Number(null)` makes it `0 - 4.76`. No printed figure
   depends on it (every cost column and total is over closed rows, and the row states no net and says
   why), but the CSV cell should be null; the fix is one line in `ledgerRows()` and was not made here,
   because it would change the artifact's bytes and every hash in this folder for a cell no figure reads.
5. **The host still runs the 08:42Z pair**, so tonight's scheduled build would state FTMO 2's and
   FTMO 3's placements as not recorded again. Carrying `49dfa5f5…` and the current wrapper over is a
   deployment, not a reporting change, and it was not done here.

### The files a reader is pointed at

The revised 9 December report of record is the chart build, and the later build beside it is the same
day with each lane's own state:

| build | PDF | HTML |
| --- | --- | --- |
| `rebuild-r2` (the approved chart changes) | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-09\rebuild-r2\trade-review-2026-12-09.pdf` - 658,466 bytes, 25 pages, sha256 `3565af893110a75f2f51485e04617d3cc5b043d3f18ca7e8e7c06eea5f602085` | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-09\rebuild-r2\trade-review-2026-12-09.html` - 924,645 bytes, sha256 `1ccf3c5b8a4fcc86181cb3deca1730588c430ee2a77208fb4d02b766ec0a6c5f` |
| `rebuild-r3` (each lane's own state; supersedes r2's silence on FTMO 2 and FTMO 3) | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-09\rebuild-r3\trade-review-2026-12-09.pdf` - 660,806 bytes, 25 pages, sha256 `1d0a4b5bb4c41f9b9dbe601c07f381bab63c822307e9dd06524c93b5193d6d79` | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-09\rebuild-r3\trade-review-2026-12-09.html` - 940,055 bytes, sha256 `af7cddbe6f7182dabd5762e6cbdad6529e967fb67e6e1a798eff6fe95f43e3c5` |

The delivered 9 December review, its marker and `deliveries.jsonl` are untouched beside them, and no
`.eml` was written. The schedule (`TradeReviewDaily`, every 15 minutes from 2026-12-02T00:01:00, running
the deployed wrapper as SYSTEM with `-Send`) and the duplicate protection (`.built-<day>` /
`.delivered-<day>` markers and `deliveries.jsonl`) were not touched.


## The correction of 10 December 2026: the bug fixed, the revision that supersedes r2 and r3, and the deployment

The close-out above listed five open items. Four of them were fixed rather than carried, and the fifth - FTMO 3's missing
re-entry flag - turned out not to be a missing fact at all.

### 1. The ledger's fabricated cost

The open position's row read `costs: -4.76` because the guard that derived costs was
`Number.isFinite(Number(net)) && Number.isFinite(Number(gross))`, and `Number(null)` is `0` - finite. The row is ticket
208460488, still open at the cutoff, with `profit: 4.76` (the floating figure) and `net_profit: null`, so the difference came
out as `0 - 4.76`. Every money field on a ledger row is now gated on the row having closed, costs are derived in one function
(`costsOf`) that requires both figures to be stated, and the floating figure is kept in its own field with the read it came
from:

| field | rebuild-r3 | rebuild-r4 |
| --- | --- | --- |
| `realised` | (absent) | `false` |
| `gross_profit` | `4.76` | `null` |
| `costs` | `-4.76` | `null` |
| `net_profit` | `null` | `null` |
| `floating_profit` | (absent) | `4.76` |
| `floating_source` | (absent) | the read the figure came from, and that it is in no period and no cost |

No printed figure moves: every cost column and total was already over closed rows. What moves is the machine-readable ledger
and its CSV, which now say what the account did rather than what a null coerced to. `tests/trade_review_pdf.test.js` holds the
regression - the open row, the closed row whose real 5.00 of costs is preserved, the totals, and `costsOf` at the point the
defect was.

### 2. FTMO 3's re-entries: a missing flag is not a missing relationship

FTMO 3's trader writes no `reentry` field on its placement rows, so every row said the same thing and r3 could only state
thirteen later fills as unmarked. The identities the record does hold settle it: the order ticket that became the fill, the
fill's own instant, the exit before it, and whether any other position of the pair was open at that instant. Both lanes run one
trade at a time on a pair, so a fill on the same instrument and strategy that opens after the pair has gone flat is that
position's put-back; one that opens while another position of the pair is still open is a second position, and it stays
unmarked with that reason. The builder now reads that shape only where the lane's rows carry no flag at all - an explicit
`false` is still a finding, and is not overruled - and every mark carries `derived`, `follows_ticket` and its basis. Result:
13 marks over 8 pages, all from identities, 0 unmarked fills (r3: 0 marks, 13 unmarked), and the JSON counts
`marked_by_placement_row` and `derived_from_identities` apart so the weaker reading is never counted as the stronger one.

### 3. The relay's original risk: the field that is missing, named

For the six earlier copies the missing destination field is `mappings[].stop_price`. The destination's own closed-trade row for
the position states no source ticket (`closed_trades[].source_ticket` is `null`) and the copier's mapping store holds no row
for it, so no accepted stop exists in either record. Each gap row now carries `missing` (field, value, why),
`sources_checked` (the mapping store; the destination row and what it does state; `pre_copier.position_ids`; the source lane's
record where a ticket is named) and `risk` (`available: false`, `inferred_stop: false`); the period note says the same in one
sentence, and that the copies' fill, size and money are counted. Nothing is inferred.

### 4. The relay's 23 seconds: investigated with the first post-cutoff snapshot

The relay document the review names is written at 21:00:23.286Z, after the cutoff, and its destination read is at
21:00:22.760Z - 22.8 seconds after 21:00 - so every close with an event time at or before the cutoff is inside it. The
publisher's first post-cutoff commit of that document (21:10:24Z, read at 21:10:21.809Z) was extracted byte for byte and given
to the build as `--copier-later`: it adds no mapping, adds no close, drops none, and holds the same open count (0) and balance
(23545.79), so `coverage.interval_quiet` is true and the interval is evidenced by event time. It does revise one November
close's commission (61743714: -0.18 to -0.12, net -23.86 to -23.80), so `coverage.verified` stays **false** with the reason
"1 close was stated differently by the two reads", and the note states both findings - the interval quiet, the rolling 30 days
0.06 from the settled figure. The period is not called whole.

### 5. Retention: what proves the rows survive a replaced state file

The trader writes one cumulative state file per lane and replaces it whole on every tick; its arrays are 200-row ring buffers
that repeat an event many times and roll the oldest away. The publisher's git history keeps published snapshots, so fills and
money survive; the placements, stop amendments, cancellations and retired cycles do not. `scripts/retain-trade-review-state.js`
writes an append-only snapshot of those rows per lane per run and merges every snapshot with the live file, newest reading of
each event winning, into **`C:\live-trading\trade-review-archive\<lane>\retained.json`** - the file the wrapper gives the
builder. That folder is the authoritative copy and it lives **outside the working tree on purpose**: a `.local\tmp` path is
scratch, and a host clean-up or a checkout that moves takes it with it. `scripts/capture-trade-review-state.js`, run every five
minutes by the `TradeReviewCapture` task, writes the same rows into the same folder, so a state file replaced between two
evening runs still leaves the rows the publisher's history does not hold; `$env:TRADE_REVIEW_ARCHIVE` overrides the path, and a
development checkout with no host keeps its own folder under `.local` (gitignored) rather than inventing a host path.

**There is no off-host backup of that archive.** `C:\live-trading\backups` holds code backups only; the rows live on the
trading host alone, and losing the host loses them. That is stated here rather than implied, because the archive is the only
copy of the placements, amendments and cancellations the publisher's history never held.

The merge states the continuity it checks: rows read, repeats folded, distinct events held, rows only the archive still holds,
and a count that fell between snapshots as a regression. On the host's first two runs: ftmo-1 `cancellations 200 rows / 15
events`, `closes 200 rows / 2 events`; ftmo-3 `placements 200 rows / 201 events` - one placement the ring buffer has already
rolled past, kept by the archive. The 10 December system run read `411` events for ftmo-1, `314` for ftmo-2 and `429` for
ftmo-3 out of the same 200-row buffers, every one of them distinct. `tests/trade_review_retention.test.js` holds the merge: a
shrunk file keeps every row it held, the live reading wins a row both hold, a ring buffer's repeats fold once, and a row with
no identity fields is its own event rather than one key. `tests/trade_review_capture.test.js` holds the five-minute capture:
each lane's own files, the journal's last line as the idle/stale evidence, the head window and its 4 KB anchor, the rollover
count, and the per-lane completeness.



### The authoritative revision, and what a reader opens

`rebuild-r4` supersedes `rebuild-r2` and `rebuild-r3`, which stay in place unchanged as historical revisions. Every file is
under `D:\trading-agent-trade-reports\reports\trade-review\2026-12-09\rebuild-r4\`:

| file | bytes | sha256 |
| --- | --- | --- |
| `trade-review-2026-12-09.pdf` | 661,190 | `4cf98450dde533c0b0bb640cb356691ada3683455ea94d2f3d473c48cc1fbf04` |
| `trade-review-2026-12-09.html` | 951,707 | `9620228bd3c6622f0d0131f53c338777da6e30c49e3235ccc8e4ccd0c06ee2e3` |
| `trade-review-2026-12-09.json` (the case document and the ledger) | 2,689,621 | `437c4387d798758554cf1a1c300343c8877c0c937770e1b3267fbaf6654ad36c` |
| `trade-review-2026-12-09-ledger.csv` | 218,989 | `b276aca81379cf5b290e20bdb266e232d4796a2a69de5d803236d3ea6376c731` |
| `trade-review-2026-12-09-annotations.json` | 964 | `a4d7d2615c0f05e8e4f4e8a891cc7921eebd4f57079dabbb7b0b4b3a85a87b85` |

`README.md` there is the revision's manifest, `SHA256SUMS.txt` covers all 25 files in the folder, and `evidence\` holds what
each claim rests on: `stop-history.txt` (every level, every instant, per position), `stop-drawing-check.txt` (each riser read
back out of the printed SVG and compared with its instant: six charts riser by riser, 16 risers within 1 px, two charts checked
in the rendered pages), `reentries.txt` (every mark, its basis, and every fill left unmarked with the reason),
`ledger-open-row.txt` (the row before and after), `relay-coverage.txt` (both reads, byte for byte), `totals.txt` and
`retention-check.txt`.

The window, the tickets and every realised figure are unchanged from r3: 16 closed across four accounts, 1 open at the cutoff,
**-28.61 USD**, Net R **-0.28R**, win rate **50% (8/16)**; WTD 51 closed -93.28 / -18.72R; MTD 230 closed -270.52 / -24.44R;
rolling 30 days 552 closed -161.58 with Net R Unavailable. The open position's +4.76 is floating, read at
2026-12-09T21:00:21.577965+00:00 (22 s after the cutoff), and is in no period and no total.

### The eight amended positions, drawn at their own effective instants

The revision draws 8 FTMO 3 positions with accepted stop amendments - 21 amendment segments, 20 of them taking effect inside
the day - as the thin dashed stepped red line, each level joined to the next at the instant the lane's own `moves` row says the
stop moved. Ticket 208282852 carries the most: placed 49360.68, then 49710.49, 49868.74, 49876.08, 49935.59, 49999.45,
50099.97 and 50183.76 between 14:46:34Z and 17:16:33Z. The case document carries the same counts it drew
(`evidence.stop_history`: `pages_with_amendments: 8`, `accepted_amendments: 21`, `amendments_in_window: 20`,
`pages_by_lane: { "ftmo-3": 8 }`), so the claim and the drawing can be checked against each other.

The discrepancy with r2 is reconciled in the document rather than left standing: r2 drew one segment per position because its
builder read the placement row's stop and no amendment at all; r3 and r4 read the lane's `moves` rows, which is where each
accepted amendment is written down with the instant it took effect.



### The deployment, and the SYSTEM run that proves it

| file | before | now |
| --- | --- | --- |
| `C:\live-trading\runtime\scripts\build-trade-review-pdf.js` | `82c019dd640b...` 587,501 B | `3057796cf649...` 624,170 B |
| `C:\live-trading\runtime\scripts\run-trade-review-daily.ps1` | `694a4955...` 27,295 B | `8139383cd6b6...` 33,971 B |
| `C:\live-trading\runtime\scripts\retain-trade-review-state.js` | absent | `ff9e5a92...` 13,666 B |
| `C:\live-trading\runtime\lib\n8n_mail_client.js` | `f7f3a763...` | unchanged |
| `C:\live-trading\runtime\lib\trade_review_periods.js` | `b111c690...` | unchanged |

**The builder in this table was superseded on 2026-12-10** by `87435103c50e...` (626,973 B), the fix for the chart-94 failure
recorded in the next section but one; the wrapper, the retention script and the two libraries are still the bytes below.

Hashes were read back from the host after each copy; `node --check` exits 0 on both JavaScript files, the wrapper parses with
0 errors, and `--help` exits 0 on the host. Backups of every replaced file are under
`C:\live-trading\runtime\.local\tmp\backup-trade-review-20261210T161629Z\` (the 08:42Z pair), `...T162008Z` (the first
wrapper) and `...T162757Z` / `...T163003Z` (the retention script's two revisions). The deployed builder's `git hash-object` is
`631d7237...`, which is the blob commit `d943335a7` holds on this branch - the bytes on the host are the bytes in the
repository. The runtime checkout's own HEAD predates the file, so the page states the hash and "bytes not compared with that
commit"; the hash is the identity.

The host's code-preservation guard (`C:\live-trading\logs\build-host.ps1`) holds the review files outside the tree across a
`git checkout` of its pin and puts them back; it now holds the retention script too, so a checkout cannot delete what the
wrapper calls. Its pin has no builder in its tree at all, so the mechanism restores what is deployed and cannot put
`82c019dd` back.

The scheduled route was then run as **SYSTEM** with `TradeReviewDaily`'s own arguments and without `-Send`, under a temporary
task removed afterwards (recorded in `evidence\system-verify.txt`):

- the task's principal was `NT AUTHORITY\SYSTEM`, ServiceAccount, highest; it finished in 59 s with result 0, and every file
  it wrote is owned by SYSTEM;
- it resolved FTMO 2's and FTMO 3's lane folders at `C:\ftmo2` and `C:\ftmo3` (one ancestor above `C:\live-trading\ftmo2`),
  consumed each lane's own retained state and the recovered history (3 lane records, 34 reads each, no hole), and gave the
  builder `--state` for each lane;
- the builder printed `sha256 3057796cf649...`, 48 charts with 0 annotation problems, and exit 0;
- nothing was mailed: no `-Send`, no `-MailConfig`, no `.delivered-` marker, `deliveries.jsonl` still holds its 9 lines, and no
  `.eml` exists under `C:\live-trading`. The schedule, the recipient, the transport and the duplicate protection are as they
  were.

### The 10 December failure: a guide's multiple printed over a dot

The 10 December review was refused by its own annotation gate twice before it shipped:

| run | finding |
| --- | --- |
| 19:29Z, from the archive's retained state | `chart 94: "1R" is printed over a mark at 443,295` |
| 21:01Z, the 21:00 catch-up with 30 days of recovered history | `chart 94: "1R" is printed over a mark at 376,278` |

126 charts each time, one problem, exit 1, no PDF, no `.delivered-` marker, no mail. The figure is FTMO 3's ticket
**208849289**: US100.cash short from 26,379.78 at 16:26:40Z to 26,354.48 at 16:55:02Z, one pane, five original-risk guides, one
verified re-entry. The mark was that position's own stop label for the level it held at the end, 26,354.78 - 27.7 points, or
8.4 px, above the 1R guide (26,327.11, the entry less its 52.67-point risk). The multiple's box stands 9.5 px above its line with
a 10.5 px height, so the two boxes overlapped by 4.6 px across and 3.4 px down.

The cause was the drawing's order, not its information. The multiple was placed while the guide line itself was drawn, and the
frame gathered only the marks it already knew - the fill and exit triangles, the leg badges, the re-entry rings. Every callout's
own dot joins the frame's reserved ledger later, when the callout is placed, so a guide's number could be printed over a dot that
did not exist yet. On this chart the dot was the stop's.

The fix is in `chartFrame`: a guide's multiple is now queued and placed by `flush`, after every callout and every deferred stop
label is on the chart, so the number is placed against the finished ledger of boxes and cannot cover a mark drawn later. Its
candidates are every position along its own line inside the beige span, from either end, above the line first and under it only
when the line has no room above; because a trade that lasted a candle or two shades a span narrower than the word itself, the
multiple may also stand past either end of its own line, on the line's row, rather than be dropped. `inlineLabel` gained
`leadersMayPass`, used only by the multiples, so one still stands where a leader may pass behind it (the approved look, marked
masked). No mark moved, no label was lost, the faint guides, the dashed stepped stop path, RP/RT at their own instants and the
leaders are unchanged, and nothing in the fix names a chart, a ticket or a price. On the reprinted chart `1R` moved from
`368.5,276.5` to `360.5,276.5`, the same row on its own line; `2R`-`5R` and `RP`/`RT` are identical in place.

Measured over the whole day, label by label: against the builder that shipped before this change, the final drawing holds exactly
the same set of labels - none lost, none added - with **29 guide multiples moved** and every callout, badge, re-entry mark, gutter
price and leader in the same place. The day's 172 drawn guide lines carry **172 multiples**: nothing is dropped anywhere.

`tests/trade_review_pdf.test.js` holds two cases. The first is the failure: a short trade whose beige span is four candles wide
with its stop amended to just off the 1R guide, so the dot of that amendment's own label stands on the line the multiple is printed
above - it asserts the audit is clean, all five multiples are printed, a dot really does stand on the 1R guide inside the span (the
failing case and not a merely crowded one), that no multiple is printed over any mark, and that each still stands on its own line.
The second is the narrow span: a trade that lasted one candle, whose span is narrower than the word, where all five multiples are
printed on their own rows past the end of their lines and the audit is clean.


| what | evidence |
| --- | --- |
| the root cause, the position and the before/after boxes | `reports\trade-review\2026-12-10\evidence\chart-94.txt`, with 8x crops of the same corner in `shots\` |
| the failing document itself | the 21:01 build's HTML, 2,147,519 bytes, 126 charts, refused at 21:01:55 |
| the repaired chart | the delivered HTML's chart 94: `1R` at 360.5,276.5, all five multiples printed, every dot whole |

### The deployment, and the run that proves it

| file | before | now |
| --- | --- | --- |
| `C:\live-trading\runtime\scripts\build-trade-review-pdf.js` | `3057796CF649...` 624,170 B | `AF38F2E2D77A...` 627,591 B |

The previous bytes are kept at `C:\live-trading\backups\trade-review-20261210T211406Z\scripts__build-trade-review-pdf.js`
(624,170 bytes, `3057796CF649D5B762147D3A61B56CA2FE3AD1AFD7EAAA62056A41657F39B184`), beside the wrapper and the five libraries the
review runs on; the same folder holds that pre-fix file again under its digest,
`scripts__build-trade-review-pdf.3057796C.js`. An intermediate revision of the fix (`87435103C50E...`, 626,973 B) was deployed for
twenty minutes at 21:14Z and is the one that drew the delivered PDF (see below); it is commit `65a427269`'s builder (blob
`b80cbc3e`) on this branch. The deployed file's hash was read back from the host after each copy
(`AF38F2E2D77A74CD2D1C14699689F3FDFF51FFF9AEB844F45777C052714C654A`, 627,591 bytes) and `node --check` exits 0 on it. Nothing
else was replaced: the wrapper, the retention and capture scripts and the two libraries are byte-identical to what the 21:01 run
used.

The host's code-preservation guard (`C:\live-trading\logs\build-host.ps1`) holds seven review files outside the tree across a
`git checkout` of its pin and puts them back by hash; its own functions were exercised on the deployed builder without running the
checkout - the file was deleted (as a checkout of the pin, whose tree has no builder, would leave it) and then replaced by the
pre-fix bytes - and both round trips restored the deployed builder, with the guard's own line `review pipeline intact: builder
<digest>, wrapper 15955647A89F` (`reports\trade-review\2026-12-10\evidence\preserve-guard.txt`).

The scheduled route was then run as **SYSTEM**, with `TradeReviewDaily`'s own arguments, without `-Send` and without
`-MailConfig`, into its own folder and under its own `-MailKey`, under a temporary task that was unregistered afterwards. It was
run twice: once with the intermediate builder and once with the final one
(`reports\trade-review\2026-12-10\evidence\system-verify.txt`).

- each finished with result 0, and its files are owned by `NT AUTHORITY\SYSTEM`;
- each consumed the three lanes' own retained state from `C:\live-trading\trade-review-archive\<lane>\retained.json` (ftmo-2 and
  ftmo-3's lane folders resolved at `C:\ftmo2` and `C:\ftmo3`) and the recovered history for all three lanes (131, 171 and 208
  closes over 34 sampled reads each, no hole between them), and gave the builder `--state` for each;
- the final run printed `sha256 af38f2e2d77a...`, **126 charts, 0 annotation problems**, exit 0, with 172 guide lines drawing
  172 multiples and no label dropped;
- nothing was mailed and nothing was recorded as delivered: no new `.delivered-` marker (the real one stayed at 21:16:56.359Z),
  `deliveries.jsonl` unchanged at its 10 lines, the delivered PDF unchanged, and no `.eml` anywhere under `C:\live-trading`.


### The evening's delivery

The 21:00 catch-up fired at 21:16:02Z and delivered the day. The record
(`deliveries.jsonl`, 21:16:56.190Z) states one attempt, no duplicate, message id `1a261d0fdcc1f7d9` to `a17@live.co.uk`, and the
workflow's own confirmation of the attachment's hash:

| file | bytes | sha256 |
| --- | --- | --- |
| `trade-review-2026-12-10.pdf` | 1,384,735 | `382A6A587BFE971612BDC615DF7E367DD8F3E98F9B687DBE43D6986C2F710346` |
| `trade-review-2026-12-10.html` | 2,232,825 | `C9B39D2E7EF51FBB5A4BF6BA5B6CCC4DD335E62216E81AEB173D2264A48F38B3` |

The day it reviews: 52 entered, 48 closed, 5 open at the cutoff across four accounts, realised +87.87 USD, win rate 29% (14/48),
Net R **+1.95** after costs (+4.62 before), 126 charts audited clean. `.delivered-2026-12-10` was written at 21:16:56.359Z, so
the quarter-hourly catch-up will not send it again. The full record is in
`reports\trade-review\2026-12-10\evidence\delivery.txt`.

**The delivered PDF was drawn by the twenty-minute-older revision of the fix, and one thing in it is short.** It was rendered at
21:16:43Z by `87435103C50E...`, before the narrow-span half of the fix existed, so on seven of its 126 charts (10, 37, 40, 43, 52,
55 and 91) the faint original-risk lines are drawn without their multiples - 19 numbers the builder that shipped before tonight
did print. Everything else on those pages, and every other page, is the record's own: no mark, callout, badge, re-entry, gutter
price or leader moved, and the day's figures are untouched. It was not re-sent: the owner's rule is one report an evening and no
duplicates, and a second mail twenty minutes after the first is a decision for him, not a side effect of a fix. If he wants the
corrected pages, the documented correction route builds and posts them under their own name and slot without touching the day's
delivered files:

```
powershell -NoProfile -ExecutionPolicy Bypass -File C:\live-trading\runtime\scripts\run-trade-review-daily.ps1 ^
  -Date 2026-12-10 -Send -Revised -Note "correction: a guide's multiple was missing on seven charts" ^
  -Name trade-review-2026-12-10-revised -MailKey 2026-12-10-revised ^
  -Levels C:\live-trading\publisher\data\l2l-levels.json ^
  -Lanes C:\live-trading\publisher\config\live-trading-lanes.json -LaneRoot C:\live-trading\publisher ^
  -State C:\live-trading\runtime\tmp\live-trading-trader-state.json ^
  -MailConfig C:\live-trading\secrets\trade-review-mail.json -BrowsersPath C:\live-trading\ms-playwright
```

Every night after this one is drawn by the deployed `AF38F2E2D77A...`, whose 172 guide lines carry 172 multiples.


The 9 December revision (`rebuild-r4`) was not rebuilt, re-sent or touched: this change belongs to the 10 December night and to
the builder that draws every night after it.

### What is still unresolved

1. **Six earlier relay copies state no original risk**: `mappings[].stop_price` is absent because the destination's own row
   states no source ticket and the copier's store holds no row for the position. Their cash is counted; their multiple is
   unstated, and no stop is inferred.
2. **The relay's rolling 30 days is 0.06 from the settled figure** for position 61743714, whose commission the venue revised
   at 21:10, so `coverage.verified` is false and says so.
3. **One FTMO 3 placement the live ring buffer has rolled past** is held by the retention archive (201 events against 200 rows)
   but has no fill of its own, so nothing is drawn for it.

No known bug is left in place, and the production deployment is the corrected code: the pair deployed on 2026-12-10T16:16Z was
replaced at 21:14Z the same evening by the builder that draws a guide's multiple after its marks (`87435103C50E...`), and that
builder drew and delivered the 10 December review. Nothing on this host is the 08:42Z pair, and nothing is the builder that
misfiled the chart-94 multiple.


## 2026-12-26: the mail re-laid out - underlined headings, highlights and the per-pair table under the figures

The owner read the mail the nightly had been sending (the 2026-12-25 message, built by `AF38F2E2...`) and asked for
three changes, and for the corrected 9 December review to go out if it had not: it had not. All four are done and
deployed; the nightly now runs this branch's builder.

**The mail body (`emailHtml()`, `emailText()`).** The order is the one asked for: the connection alert stays first
(it is the first block whenever there is a failure, above the kicker), then the four headline figures, then
**Highlights**, then **Win rate by pair**, then the period blocks, then **By account** and the cards.

| asked | what the mail now does |
| --- | --- |
| larger, underlined section headings | `Highlights`, `Win rate by pair`, the periods heading and `By account` are `font:700 13px/1.45 Helvetica,Arial,sans-serif; text-decoration:underline; text-underline-offset:4px` - one `sectionHeading()` in `emailHtml`, where the same lines were a 10 px, 400-weight letter-spaced uppercase label with no underline |
| bold key figures | the four figures stay 23 px bold serif; a highlight sets its own figures (the closed count and win rate, net realised, Net R, the week and the month, each pair's rate, the open value) in `<b style="color:#171612;">`; a pair cell sets its rate bold over its counts |
| short bullets for the highlights | six `&bull;` rows built by `emailHighlightItems()`: today's closed / wins / losses / win rate; net realised and Net R after costs (and before, where stated); week to date; month to date; `Pairs today:` with the day's own pairs and their counts; and the position open at the cutoff. Each is a figure the cover already prints; a period the review cannot state is left to the period section's own sentence rather than made a bullet of a limit |
| win rate by pair immediately below the figures, before the cards | `emailPairScopes()` now returns **rows of pairs**, not the turned one-line-per-period form r5 carried: one table per scope, `The accounts together` first and then each account in the cover's order, columns `WTD`, `MTD`, `Rolling 30 days`, `Lifetime`, every cell the rate with the wins and closes it was counted over (`29.6%` over `(8/27)`), `All closed trades` as the foot of each table, and a period a scope cannot state as a sentence under its table rather than a column of dashes. The **day is not a column**: the day's own pairs are the `Pairs today:` bullet, and a fifth column at 375 px turns every cell into a fragment |
| the combined rate from pooled counts | the combined table is `summary.pair_tables.overall`, built in `lib/trade_review_periods.js` from the same instrument tallies the model pages print, so its foot is the accounts' wins over the accounts' closes - `37.3% (19/51)`, `31.3% (72/230)`, `28.4% (157/552)` on 9 December, where averaging the four accounts' own rates would print 31.1% / 30.4% / 27.9%. The note under the tables says which of the two it is, in words, and a test asserts pooling on a two-account fixture (75% (3/4) pooled against 83.4% averaged) |
| desktop and mobile | rendered at 700 px and 375 px by `.local\tmp\email-shots\shoot-email-v2.js`: `scrollWidth` 700 = 700 and 375 = 375, 0 clipped table cells at either width; the pair tables are `table-layout:fixed` at 31% + 4 x 17.25%, so `Rolling 30 days` wraps in its header and `NASDAQ / US100` in its row rather than pushing a column off the phone. Screenshots and positions are in `reports\trade-review\email-layout-check-2026-12-26\README.md` |

The plain-text part states the same in the same order: `Highlights` with `- ` bullets, then `Win rate by pair · <scope>`
with the same columns padded into text columns, then the period lines, then the account blocks.

Tests: `node --test tests/trade_review_pdf.test.js tests/trade_review_periods.test.js
tests/trade_review_connections.test.js tests/trade_review_capture.test.js tests/trade_review_retention.test.js
tests/recover_trade_history.test.js` - **167 pass, 0 fail**. Three mail tests replace the one that asserted the turned
table: the order of the blocks and the underlined headings with the four columns and the day in the highlights; the
pooled foot against an averaged rate; and a scope's unstated period as a sentence under its table.

**Deployed, 2026-12-26T11:59Z.** Five files to `C:\live-trading\runtime\`: `scripts\build-trade-review-pdf.js`
(`5860661684d9...`, 676,309 B, was `af38f2e2d77a...` 627,591), `scripts\run-trade-review-daily.ps1` (`520b412c8f87...`,
40,701, was `15955647a89f...` 34,946), `scripts\recover-connection-history.js` (`5023938c738b...`, 15,124, was absent),
`lib\trade_review_periods.js` (`87f8a4a1ecb2...`, 44,981, was `b111c69061da...` 32,119) and
`lib\trade_review_connections.js` (`54e55819cd1f...`, 25,501, was absent). `node --check` 0 on all four JS files, the
wrapper parses clean, the three files replaced are in `.local\tmp\backup-trade-review-20261226T1200Z\`, and the
`TradeReviewDaily` task's own action is unchanged - so the nightly draws with the new builder and the new wrapper from
the 2026-12-26 21:00 London run on. Committed as `cfa18d8af` and pushed to `origin` (`git ls-remote` reads
`cfa18d8af7db6`); the five deployed files are byte-identical to that commit's working tree. A dry-run smoke of the wrapper's own path (12-25 window, `-Send -DryRun -Force`,
its own `-Out` and `-MailKey`) exited 0 at 12:00Z: history recovered, connection history read from the publisher's
commits, 42 charts audited clean, a 67,718-byte mail body written, nothing sent, no marker written.

**The corrected 9 December review, sent once.** r5 (assembled 2026-12-23, never sent - see its own README) was rebuilt
on the host from its own frozen inputs and delivered under slot `rebuild-r5`: message `1a2b23b8c9877f99`,
2026-12-26T12:02:57Z, PDF 674,956 B sha256 `d029fa6029a7...`, 48 charts `ok: true`, attachment confirmed by the workflow.
All 13 input hashes were re-verified on the host first; the figures are r5's to the cent (16 closed, -28.61 USD, -0.28R,
50% (8/16); WTD -18.72R; MTD -24.44R; rolling 30 days and lifetime 552 closes, -161.58, Net R Unavailable, 28.4%
(157/552)); the mail body is the new layout, 69,780 B sha256 `047319b5c5ff...`. The wrapper was not used for it because
it has no `--history-dir` and would have re-recovered the 30 days from the live clone instead of reading r5's frozen
rows. The day's own delivered files, its `.delivered-2026-12-09` marker and its `deliveries.jsonl` line are untouched;
the correction has its own folder, line and `.delivered-rebuild-r5` marker. The record and the pulled-back files are in
`reports\trade-review\2026-12-09\rebuild-r5\sent-2026-12-26\`.

**What the check of the host showed before any of this.** The latest delivery was the 2026-12-25 review (message
`1a2af02920e309cb`, 21:01:51Z, builder `af38f2e2...`): its 24,435-byte mail body had 0 occurrences of `Per-pair`, 0 of
`Win rate by pair`, 0 of `Highlights` and 0 of `text-decoration:underline`, so no message after 2026-12-10 carried the
per-pair block or the newer typography. No `.delivered-rebuild-r5` marker existed anywhere on the host and
`deliveries.jsonl` had no line naming r5 or a correction of 9 December: it had never been sent. The 23 December nightly
itself was delivered once (message `1a2a4b6626b24273`, 21:02:26Z) and never re-sent or corrected.

Two things a reader should not have to infer. **A correction sent late is still the day's own figures:** nothing in the
9 December rebuild re-assesses a ticket, a count or a result, and its ledger CSV is byte-identical to r5's
(`b276aca81379...`). **And it carries no connection alert**, although the publisher's archive for that window shows three
stretches worth a look: r5's inputs never included a connections file, and adding one would have been a new claim inside a
presentation correction. The nightly from tonight on does read that archive, so a night with a failure will carry the
alert in the mail above the figures, as a red banner on the cover, and `[CONNECTION ALERT]` in the subject.

## 2026-12-26, later: the preview that could not be opened - sections under the reader's cap, one list, and a build that fails without it

The redesign of the cover was being checked by screenshot, and the check kept failing on the same thing: the mail body
at 375 px is one PNG 750 x 10,638 px (`reports\trade-review\email-layout-check-2026-12-26\email-v2-mobile-full.png`,
1,198,955 B; the desktop counterpart `email-v2-desktop-full.png` is 1,159,679 B), and a reader refuses an image over
4,000 px on either side. A refused image comes back as one error and no picture, so the preview could not be looked at
at all. The crops that were meant to solve it had the same cap broken in them:
`.local\tmp\preview-2026-12-25\review4\mail\.probe\` holds `desktop-part3of4.png` at 1400 x 2052 and
`mobile-part3of5.png` at 750 x 2268 - both over the cap, so both refused.

The limits are the reader's, not a preference: **4,000 px on either side** is a hard ceiling, and **2,000 px** is the
longest section worth handing over - 2,000 rows of a 2x shot is 1,000 CSS px of the mail, a screenful and a half with
every line still legible. So the work is not to shrink the shot but to cut it where nothing is drawn.

| piece | what it is |
| --- | --- |
| `scripts\crop-trade-review-previews.js` | cuts every tall image named into full-width numbered sections `-partNofM.png`, each no taller than `--max-height` (2,000), cutting on **a row that holds no ink** - quiet across its width and light, the test `crop-tall.js` used - so no line of text is sliced. Reads each PNG's own header for its width and height (never a browser's), reads every written section's header back and rejects it if either side is over `--max-side` (4,000) or its width is not the source's own, and trims only the blank rows above the first row of ink and below the last (16 rows kept at each end). An image already inside both limits is listed as it is, uncut and uncopied. The sources are never written to. |
| the same, as a list | `previews.txt` - absolute paths, reading order, nothing else in the file - beside `previews.json`, which records every source's size and ink rows, every section's rows on that source, `cut_on_blank_row` for each cut, and anything rejected. Exit 0 means every file named is on the list and inside both limits; **1 means something was rejected and no list exists** - an older list in the folder is removed rather than left describing a different build; 2 means the command line was wrong. |
| `scripts\shoot-trade-review-previews.js` | the whole preview in one command: the mail at 700 px and 375 px CSS wide at 2x, full height, then the pages named (`1120 x 790`, as the PDF is printed from) - and then always `cropPreviews`, so a build that cannot list its own shots is a failed build. It measures the mail while it is open as well - sideways scroll (`scrollWidth` against the document width) and clipped `td`/`th` cells - which is a defect of the mail and not of the preview. Its screenshot folder is its own: the shots it names are removed before a run, so a page number that no longer exists cannot be listed from an older run. |
| `.clinerules` | the rule for anybody reading a preview: never open a full-page screenshot; open only the files on `previews.txt`, in the order they are named; a preview with no `previews.txt` has failed - run the tool and read what it rejected. `CODEX.md` points at it. |

**One defect found in the cutter and fixed.** The first safe plan left a sliver at the tail of a long ink block: the cut
window was bounded on one side only, so a cut could land at the cap and leave a section of a few dozen rows at the end.
`planSections` now bounds the window on both sides - `lowest = from + minSection`, `highest = min(span - minSection,
from + maxHeight)` - searches forward and then backward for a blank row inside it, clamps the preferred cut into the
window, rejects `minSection * 2 > maxHeight` as a limit, and **throws if any section of a multi-section plan is shorter
than `minSection` (500 px)**. A cut that finds no blank row inside the window cuts at the cap and says so in the
manifest (`"cut_on_blank_row": false`). `tests\trade_review_previews.test.js` pins it with a 950-row ink block whose
sections must all be at least 500 rows.

**Measured, both runs.**

| images | source | sections | tallest | smallest | notes |
| --- | --- | --- | --- | --- | --- |
| the earlier probe (`.local\tmp\preview-2026-12-25\probe-safe\`, manifest 18:58:26Z) | `email-v2-mobile-full.png` 750 x 10,638; `email-desktop.png` 1400 x 7,400; `email-mobile.png` 750 x 9,220; `p1.png` 1120 x 790 | 7; 5; 6; inside the limits, listed as it is | 1,783; 1,820; 1,821; 790 | 1,042; 918; 1,020 | **19 files** on the list, `list_written: true`, `rejected: []`, every section `verified: true`, no cut off a blank row |
| the 2026-12-25 rebuild (`.local\tmp\preview-2026-12-25\review4\preview\previews\`, manifest 19:02:24Z) | `mail-desktop.png` 1400 x 7,400; `mail-mobile.png` 750 x 9,220; `page-01.png` 1120 x 790 | 5; 6; inside the limits, listed as it is | 1,820; 1,821; 790 | 918; 1,020 | **12 files** in reading order - the mail at 700 px, the mail at 375 px, then the cover. Ink rows 77..7,325 and 77..9,147; rows kept 61..7,341 of 7,400 and 61..9,163 of 9,220, so only blank margin went (60 rows above and 59 below the desktop shot, 60 and 57 the mobile), and every cut but the first is on a blank row |

**Wired into the build.** `.local\tmp\preview-2026-12-25\build.ps1` now exits on a builder failure, short-circuits
`--help`, writes `mail\email.html` from `email-preview.js` when it is absent, and then runs
`shoot-trade-review-previews.js --out <Out>\preview --pages <Out>\trade-review-2026-12-25.html --mail <mail> --page 1`,
**exiting with its code** - so a preview build whose shots cannot be listed fails instead of handing over a folder nobody
can open. The rebuild it produced is 24 pages, 7 closed / 7 open, realised -1.83, Net R +0.57R over 4/4 accounts, PDF
604,626 B; the sections of its mail were read through in order and the first begins at the masthead, the last ends at
the mail's own footer.

Re-run the same evening to check the numbers rather than trust the earlier transcript: the shooter again exited 0, the
mail measured `scrollWidth` 700 against 700 and 375 against 375 (no sideways scroll), 12 files on the list in reading
order, `list_written: true`, `rejected: []`, tallest section 1,821 px, smallest 790 px (the cover, uncut), no section
over either limit and no cut that had to give up on a blank row. Pointed at four files that do not exist it exits 1 with
`the preview list was not written: 4 file(s) rejected` - the same refusal path the tests pin, seen from the command line.

**Tests.** `tests\trade_review_previews.test.js` is new: 14 tests over the PNG header read, the refusals (non-PNG, short
file, over-wide source), the split with full coverage and blank-row cuts, the all-ink fallback, the no-tail-sliver rule,
an image that fits left uncut, an inkless image cut to the cap, a bad `planSections` input, an image inside the limits
listed without a copy, the manifest written whole or removed, `parseArgs` on both commands, the shooter's page order,
and `clearOwnShots`'s scope. All six review suites (`tests\trade_review_*.test.js`) together: **184 pass, 0 fail**. One
stale expectation in `tests\trade_review_pdf.test.js` was corrected on the way: the relay page's binding-order assertion
still counted nine
pages and four appendix sections, where the working tree's builder now binds the rolling-30-days appendix page as well -
ten pages, five appendix sections, `page 5 of 10`.

**What is not done.** Nothing was sent: the 2026-12-25 rebuild exists as files only. This machine has no
`TRADE_REVIEW_N8N_WEBHOOK` variable, no token file and no `C:\live-trading`, so `--send` would assemble a `.eml` and
stop - the webhook and token have to come from the owner before that review can go out. The two preview scripts are
preview-time tools and are not deployed to the host; the nightly's own path is unchanged.


## 2026-12-27: the cover redrawn - four figures, the period table under them, and the 30 days before beside the 30 days

The cover answered the day and nothing else: figures at the top, then the day's own detail, and no way to see whether the
rolling month was better or worse than the month before it, or what the record had done since it began. It now reads in
this order: the masthead and the window; **four figures**; **the reporting-period table**; **the day, account by
account**; **the day, instrument by instrument**; **the rolling 30 days against the 30 days before**; the evidence
sentence; then the pointers to the appendix. The mail carries the same four figures and the same period rows where the
delivered 25 December message had a list of highlights. What is counted did not change: every figure is the case JSON's.

| piece | what it does |
| --- | --- |
| `dashboardHtml()` | the four figures (`Net realised P/L`, `Net R` with the before-costs figure in its own note, `Win rate` with wins and losses beside it, `Positions open` with the open P/L as the record states it), then the period table, then the two day tables, then the trend panel |
| the reporting-period table | one row each for `Daily`, `WTD`, `MTD`, `Rolling 30 days` and `Lifetime` (the last where the build can date the record's start), columns `Period`, `Window` (UTC instants, in hours), `Closed`, `W / L / BE`, `Net P/L`, `Net R`, `Win rate`; a line under it names appendix page 23 for the same periods instrument by instrument and page 25 for the per-pair win rate |
| `accountDayTableHtml()` | the day, account by account, in the record's own USD: entered, closed, `W / L / BE`, net P/L, Net R, win rate, open, floating; a foot row `All accounts` and, per pair, the day's own line under it |
| `trendPanelHtml()` | the cover's bars - the change in net P/L between the rolling 30 days and the 30 days before, one row per account that states both windows, with each window's money under the account's name; an account that cannot state both is named with its reason, and the accounts together state **no** comparison rather than a subtotal over the ones that can |
| `trendAppendixHtml()` | appendix page 24: both windows' money, closes, rate and Net R, and the change in money, in R and in points of the rate - `the three are never mixed` |
| appendix page 25 | the per-pair win rate, model by model, over every period the review states |
| `lib/trade_review_periods.js` | `priorWindowOf()` - the thirty days immediately before the rolling thirty; `trendComparison()` - the two windows as one row's changes, where a pair that traded nothing in the earlier window has not "improved" by its whole rate but *arrived*, and a pair is counted only over the accounts that can state both windows; and `winRatePercent()` stating one decimal where the rate is not whole (`58.3%`, `33.3% (1/3)`) everywhere the document prints a rate |
| the evidence sentence | if the open P/L cannot be stated as one figure, names only the positions no file valued (`no snapshot among this build's files valued the 1 position still open at 21:00 (FTMO 2)`) and states what the other accounts hold on their own reads (`FTMO 1 states +4.37 on its 2 positions, read 21:00:21Z`, the relay's `+4.95` at the destination's own read of `2026-12-25 20:50Z`, `its open money as a whole and never one position's share`) |
| the mail | `emailPeriodLines()` replaces `emailHighlightItems()`/`emailHighlightLines()`: the order is four figures, the period lines (`The week to date, the month to date, the rolling 30 days and the lifetime of the records`), `Win rate by pair` per scope (the accounts together first, then each account), the period blocks per account, then `By account`; the Highlights heading is gone, and a test asserts the mail carries none (`assert.doesNotMatch(mail, />Highlights/)`) |

**Three wordings on the delivered 25 December figures, all checked against that message's own case JSON.** Message
`1a2af02920e309cb` was built by `af38f2e2...` at 21:01:51Z on 25 December, before the 26 December deployment, so it
printed the older rounding and the older open-P/L sentence. Its counts and its money are this build's to the cent.

| figure | delivered message | this build | why |
| --- | --- | --- | --- |
| the day's win rate, accounts together | `44% (4/9)`; FTMO 2's day `33% (1/3)` | `44.4% (4/9)`; `33.3% (1/3)` | one decimal where the rate is not whole, the rule the 26 December deployment brought in and `tests/trade_review_periods.test.js` pins; **4 wins and 9 closes in both** |
| Net R, accounts together | `−0.38R` after costs, `+0.83R` before | `−0.37R`, `+0.84R` | the delivered figure added the four accounts' *rounded* R (`−0.86 + 1.76 − 0.34 − 0.94 = −0.38`); the nine closes sum to `−0.36681R` (`+0.83858R` before costs) and are rounded once. Each account's own R is identical in both (`−0.86 / +1.76 / −0.34 / −0.94`); the FTMO-only figure moves with it, `+0.56R` to `+0.57R` |
| the open-P/L sentence | `no snapshot among this build's files valued the 9 positions still open at 21:00 (FTMO 1, FTMO 2, FTMO 3, cTrader relay)` | `...valued the 1 position still open at 21:00 (FTMO 2)` followed by the three accounts that do state a figure | the delivered sentence argued with the relay's own card on the same page, which printed `+4.95`, and with two lanes whose snapshots were read 21 seconds after the cutoff: the unvalued count is now the positions no file valued, not every open position |
| the Lifetime row, the pair tables, the period lines | absent - the 25 December message predates the 26 December mail, which carried the `Highlights` list and per-pair tables with a `Lifetime` column | present, `Lifetime: 844 closed · 272W · 568L · 4BE · +168.95 · −6.68R · 32.2%`, window `2026-10-25 21:50Z → 2026-12-25 21:00Z · 1463.16 h` | the layout the 26 December deployment introduced, read from the same recovered history the rolling 30 days is; no position is added by it |

**The inputs, frozen for the 25 December rebuild.** Nothing was re-read from the live host: the lanes and the levels came
from the publisher's 21:00 files, the copier and the relay's destination from the two 21:10 freezes, the three accounts'
retained state from the archive, the 60 days of history and the connections from the same frozen copies.

| input | file | sha256 |
| --- | --- | --- |
| lanes | `publisher-2100\config\live-trading-lanes.json` | `ac598b6f8feeab68...` |
| levels | `publisher-2100\data\l2l-levels.json` | `acb8cd0b84023457...` |
| lanes' snapshots | `publisher-2100\data\live-trading.json` / `.account2.json` / `.blind.json` | `93ca37dfefbea7de...` / `f8b554cd5c12713d...` / `073fcce5efd60482...` |
| copier, two reads | `freeze-2026-12-25\live-ctrader-copier.json` / `...-2110.json` | `7d1a6dd19b15250a...` / `99ffd38f47ef9f6b...` |
| retained state | `archive\ftmo-{1,2,3}\retained.json` | `62ef2782544db268...` / `f936503c555c7d68...` / `27fdd065c2b34d0e...` |
| history | `history60\ftmo-{1,2,3}.json` | `37d8b94a834540d9...` / `cd5efbe5f766e22c...` / `4fd3ffb02b3e545e...` |
| connections | `connections\connections.json` | `7457953b1f27ad99...` |

The publisher's *today* folder was not used for the lanes: a rebuild of 25 December reads 25 December's reads and nothing
later. The 16 uploaded files and the 5 publisher files were hashed again on the host before the build
(`C:\live-trading\runtime\.local\tmp\corr-2026-12-25\`), and `node --check` was 0 on all six JavaScript files.

**Proved against the delivered case JSON.** The rebuild's case JSON was compared with the delivered build's
(`trade-review-2026-12-25.json`, 2,695,750 B) field by field: the four periods identical to the cent and the count -
daily 9 closed, `−5.32`, `−0.37R`; week to date 83, `+86.11`, `−3.66R`; month to date 515, `−50.68`, `+4.58R`;
rolling 30 days 575, `−289.98`, `−21.01R` (194W · 380L · 1BE) - and the four accounts identical in every figure, with the
floating values `+4.37` / `null` / `+1.18` / `+4.95` and the evidence totals `18 positions, 9 closed, 9 open`. The only
differences in the comparison are the three wordings above and the fifth period.

**The rebuild, measured.** `.local\tmp\preview-2026-12-25\review6\`: **25 pages** (cover 1, FTMO 1 pages 2-6, FTMO 2
7-11, FTMO 3 12-18, the relay 19, appendix 20-25), PDF 608,016 B sha256 `d02ba6bcd98a9be6...`, page HTML 854,142 B,
case JSON 3,325,800 B, ledger CSV 338,162 B, annotations `ok: true` on 42 charts
(`trade-review-template-3-vertical-leaders`), mail body 76,633 B and 6,483 B of text. The preview was read the only way
it can be: `previews.txt` named **11 files** - the mail at 700 px in 4 sections (1,400 x 7,434 px), the mail at 375 px
in 6 (750 x 9,298 px), and the cover uncut (1,120 x 790 px) - `list_written: true`, `rejected: []`, every cut but the
first on a blank row, the tallest section 1,890 px.

**Tests.** The six review suites (`tests\trade_review_*.test.js`): **184 pass, 0 fail**. The redesign's own pins are the
cover's order (four figures, then the period table, then the pair tables, then the periods, then the accounts), the mail's
absent `Highlights` heading, the compact period lines, the trend comparison's rule that an arrived pair is not an
improved one, and the Lifetime row coming only from a build whose history can date the record's start.

## 2026-12-27, later: the corrected 25 December review sent - `1a2b75f2b76309ba`

The corrected 25 December review went out through the host's own n8n route at **2026-12-27T11:59:57.327Z** (message
`1a2b75f2b76309ba`, 1 attempt, not a duplicate, attachment sha256 confirmed by the workflow, recipient `a17@live.co.uk`)
under its own slot `corrected-2026-12-25`, subject `Corrected: Trade review 2026-12-25: 9 closed, 9 open at cutoff, 0
placed early`. The attachment is `trade-review-2026-12-25-corrected.pdf`, **616,242 bytes**, sha256
`4c6c5803191113c28920551912d0a07252f074f24f148f3200440fec71915462` - not a local rebuild but the file the host built
and sent, pulled back afterwards to
`reports\trade-review\2026-12-25\corrected-2026-12-25\sent-2026-12-27\` with `README.md` and `SHA256SUMS.txt`.

| piece | what it shows |
| --- | --- |
| the message | `1a2b75f2b76309ba`, delivered 2026-12-27T11:59:57.327Z to `a17@live.co.uk`, `attachment_verified: true`, `duplicate: false`, 1 attempt; the workflow's own record is 966 bytes of `deliveries.jsonl` |
| the figures | 9 closed, 9 open at the cutoff, **-5.32 USD**, **-0.37R** after costs (+0.84R before), win rate **44.4% (4/9)**, 4W - 5L - the delivered 25 December message's counts and money |
| the periods | Daily 9 closed -5.32 -0.37R 9 open - WTD 83 +86.11 -3.66R - MTD 515 -50.68 +4.58R - Rolling 30 days 575 -289.98 -21.01R - Lifetime 844 +168.95 -6.68R over 2026-10-25 21:50Z -> 2026-12-25 21:00Z (1463.16 h) |
| the accounts | FTMO 1 2 closed / 2 open, -2.59 realised, +4.37 floating - FTMO 2 3 closed / 1 open, +2.19, floating unavailable - FTMO 3 2 closed / 4 open, -1.43, +1.18 - cTrader relay 2 copies closed / 2 open, -3.49, +4.95 |
| the builder | `build\scripts\build-trade-review-pdf.js` sha256 `b9cabf48cd16cf88be560cda3d2f3d2535e35552366aefbecc03e8ffb93e8f08`, 704,877 B - the committed working file, staged into `.local\tmp\corr-2026-12-25\build\`; template `trade-review-template-3-vertical-leaders`, 42 charts `ok: true`, node v22.19.0 |
| the git identity it recorded | `411d141a3f19`, `matches_repository_head: false` - the runtime checkout the staged copy sat inside, not this branch's `8dfc9c530`; the file's own sha256 is the check that matters and it matches |
| the mail body | `trade-review-2026-12-25-corrected-email.html`, 78,187 B, sha256 `cf586627ca68c893d7f50bc70eb4ca78b78d202e04f81453fb2ff10019918755` - the exact part the message carries, opening on `Revised presentation.` and the note |
| the alert | none: `no failure in this period across 4 accounts (archive walked)`, source history - the day's own evidence |
| the day's delivery | untouched: `daily\trade-review-2026-12-25.pdf` still 604,653 B, `.delivered-2026-12-25` still 2026-12-25T21:01:51Z, that folder's `deliveries.jsonl` unwritten |

**The three wordings the delivered message had differently** - the whole of the difference in what is claimed, the note in
the message's own opening paragraph saying all three:

| figure | delivered 2026-12-25 | this message | why |
| --- | --- | --- | --- |
| win rate | `44% (4/9)`, `33% (1/3)` | `44.4% (4/9)`, `33.3% (1/3)` | one decimal where the rate is not whole; 4 wins, 9 closes in both |
| Net R, accounts together | `-0.38R` after costs, `+0.83R` before; FTMO-only `+0.56R` | `-0.37R`, `+0.84R`; FTMO-only `+0.57R` | the delivered figure added the four accounts' rounded R (`-0.86 + 1.76 - 0.34 - 0.94`); the nine closes sum to `-0.36681R` and are rounded once. Each account's own R is unchanged |
| the open-P/L sentence | `no snapshot among this build's files valued the 9 positions still open at 21:00 (FTMO 1, FTMO 2, FTMO 3, cTrader relay)` | `...valued the 1 position still open at 21:00 (FTMO 2)`, then FTMO 1 `+4.37` (21:00:21Z), FTMO 3 `+1.18` (21:00:21Z), the relay `+4.95` (20:50Z, `its open money as a whole and never one position's share`) | the delivered sentence argued with the relay's own card on the same document |

**How it was run.** The 21 staged files - the builder and its five libraries (`b9cabf48...`, `e9be77d144f9ddd1...`
periods, `54e55819cd1f12e3...` connections, `3f2887632250940e...` strategy, `f7f3a763a54542e1...` mail client,
`c53c896d7464de09...` SMTP) and the frozen reads (5 publisher files at 21:00, 3 FTMO archives, 3 `history60` files, the
2 copier freezes at 21:10, `connections.json`) - were hashed on the host first, 0 problems. The builder was then run
there **directly**, not through the wrapper: `run-trade-review-daily.ps1` has no `--history-dir`, so the nightly would
have recovered the 30 days from the live publisher clone at run time rather than reading the day's frozen rows. Flags:
`--date 2026-12-25`, the frozen lanes/levels/copier/copier-later/state/history-dir/connections, `--out
...\trade-review\corrected-2026-12-25 --name trade-review-2026-12-25-corrected --revised --revision-note ... --mail-key
corrected-2026-12-25 --send`; the webhook, token and recipient came from `secrets\trade-review-mail.json` as the wrapper
hands them (present flags printed, no value logged). Two dry runs first: the first showed the note did not name the
FTMO-only Net R that moves with the rounding (`+0.56R` to `+0.57R`), the note was fixed to say so, and the second dry run
built the same figures and printed the cover, the audit and the body with nothing sent. The builder writes no
`.delivered-` marker (the wrapper does), so `.delivered-corrected-2026-12-25` was written after the send in the
wrapper's own format.

**Proof it is the same day, redrawn.** Against the local rebuild (`preview-2026-12-25\review6\`, reconciled leaf by leaf
against the delivered case JSON) the host build differs in **17 leaves of 77,846**: input and state paths,
`relay.age_seconds`, and the `revision.*` block the flags add - every figure, count, ticket, verdict and sentence equal,
the ledger CSV byte-identical (`2a4af5c3...`, 338,162 B), the annotation audit 965 B in both. Against the delivered case
JSON the deltas are the three wordings, the fifth period and the new cover's fields; `summary.overall` is 9 closed, 9
open, -5.32, 4/9 in both. The PDF is not byte-reproducible between runs - dry run 1 615,899 B (`8d4a5cd1...`), dry run 2
616,242 B (`fe8da92f...`), the sent copy 616,242 B (`4c6c5803...`) - so the attachment's sha256 is the record, and the
document's own stamp inside is 2026-12-27T11:59:49.231Z.

**What was not done.** Nothing was deployed: `C:\live-trading\runtime\scripts\build-trade-review-pdf.js` is still the
26 December file (`5860661684d943e4...`, 676,309 B) with `lib\trade_review_periods.js` `87f8a4a1ecb25756...` and the
26 December connection library, and the `TradeReviewDaily` task is Ready with its action unchanged. Nothing was merged:
`agent/daily-trade-reports` only, `main` untouched. No trade was re-priced, re-timed or re-read from a live file. The
limits of the delivered build stand: the relay's `+4.95` is the account's open money at the destination's 20:50Z read
and never one position's share; FTMO 2's open position carries no value in any file; FTMO 2's and FTMO 3's longer
periods are stated through 22:36Z and 22:40Z and are partial. The three suites re-run in this session
(`trade_review_periods`, `trade_review_pdf`, `trade_review_previews`): **160 pass, 0 fail**.

