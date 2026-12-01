# The daily trade review: one PDF per day, at 21:00 Europe/London

What it is: every trade a lane closed on a review day, as one A4-landscape page each, plus a cover that states the day,
the lane, the closed trades and the rule each page is judged by. The PDF is built from the published snapshot only -
the account's own closed trades, the M5 candles beside them, the marked ladder and, when it is supplied, the trader's
own state file for placements and stop moves.

What it is not: proof that a trade was live, that a fill was causal, or that the lane has an edge. Nothing in the build
reads the terminal, places an order, moves a stop or asks the broker anything.

## What a page states

- **Entry reason** - the line the trade was triggered on, how the line was identified, and the three legs the owner's
  rule reads, each with its close: held, left, reclaimed, ticked or crossed. The sequence is measured *at the fill*, on
  the closes that had finished before it, by `reclaimSequence()` in `lib/l2l_strategy.js` - the same function the lane's
  own put-back gate calls under `--reentry-sequence`. A page therefore states the verdict the loop would state, and a
  disagreement between the page and the log is a bug in one of them.
- **Stop movements** - the lane's own move rows for that ticket. When none were delivered the page says so and states
  the stop the entry was placed with; it never infers a trail from an exit price.
- **Exit reason** - which of the two placed prices the exit sits nearer, in the instrument's own points, with the fill
  and exit instants and the holding time.
- **Result** - net, profit, commission and swap, with the risk on the record in points. No R multiple is stated: an R
  needs the money risk and the account's record carries the risk as a price distance only.
- **Validity flag** - `SEQUENCE COMPLETE`, `SEQUENCE INCOMPLETE`, or `NOT ASSESSED`, with `· LINE INFERRED` when the
  ladder's marks are closer together than twenty grid points and a fill cannot be tied to one line.

## Two things the page states as limits rather than guesses

The published record does not carry the level a trade was triggered on, so the page uses the marked line the fill sits
nearest - and only when the fill is nearer that line than half the ladder's step. Where the marks are dense the line is
reported as provisional. The record also carries no money risk, so no R is computed.

## Running it

```
node scripts/build-trade-review-pdf.js                         # yesterday in Europe/London, lane 1's magic
node scripts/build-trade-review-pdf.js --date 2026-11-30       # a named day
node scripts/build-trade-review-pdf.js --send                  # build it and email it
node scripts/build-trade-review-pdf.js --send --dry-run        # run the relay's conversation to DATA, send nothing
node scripts/build-trade-review-pdf.js --state <trader state>  # add placements and stop moves
```

Outputs, in `.local/tmp/trade-review/daily/` unless `--out` says otherwise (ignored by git):

- `trade-review-<day>.pdf` - the document;
- `trade-review-<day>.html` - the same pages as HTML, which is what the PDF is printed from;
- `trade-review-<day>.json` - every measured value the pages state, for a reader who wants the numbers;
- `trade-review-<day>.eml` - the assembled message, written whenever the mail is not configured or a dry run was asked
  for.

The wrapper and the scheduler both call the script directly; there is no npm shortcut, because `package.json` in this
tree is carrying another line of work's edits.

## The schedule: 21:00 UK, through the daylight-saving change

Windows Task Scheduler triggers on the host's clock, and the trading host is not on Europe/London. A task set for
"21:00" local therefore drifts by an hour twice a year. So the task fires **every fifteen minutes** and the wrapper
decides:

- `scripts/run-trade-review-daily.ps1` converts the host's clock to `Europe/London` and acts only when that clock reads
  21:00-21:14 and the day's marker does not exist, so the run happens exactly once a day at 21:00 London in both GMT and
  BST, whatever the host's zone is;
- the review day is the day before the London day, because at 21:00 the current London day is still trading;
- `.delivered-<day>` marks a day already sent, and `-Force` overrides both the window and the marker for a hand run;
- the log is `.local/logs/trade-review.log`.

Registration, run by hand on the machine that should send the mail:

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Send
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Unregister
```

Without `-Send` the task builds the PDF and sends nothing. The task has not been registered on any host.


## The relay, and what is missing today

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

**Missing on this host: all of them.** A `--send` today builds the PDF, writes `trade-review-<day>.eml` beside it and
reports `TRADE_REVIEW_SMTP_HOST, TRADE_REVIEW_SMTP_FROM, TRADE_REVIEW_MAIL_TO` as missing, with the file and the missing
names in the log. No email has been sent, and no recipient address exists anywhere in this repository.

A credential belongs in the environment the scheduled task runs in, or in the host's own configuration - never in the
tree. `--send --dry-run` is the acceptance test for a new relay: it opens the connection, says EHLO, upgrades and
authenticates where asked, states `DATA reached ... nothing was sent`, and writes the assembled message for inspection.

## What the tests hold

`tests/trade_review_pdf.test.js`: which trades a day holds (magic, comment prefix, the London day), which marked line a
fill can be tied to and when the line is provisional, a fill with no completed reclaim behind it being incomplete, a
fill after a completed sequence being valid even when the dip began before the previous exit, how an exit is named, that
a ticket with no move row is stated that way, that the document carries the five blocks and no page it cannot fill, that
a run with no relay builds the files and sends nothing, that a dry run without a send is a usage error, and the message
and dot-stuffing rules. The PDF itself is printed by a browser and is not asserted in the unit suite.

## Provenance

Built from the same reading as `docs/live-trading/TRADE_REVIEW_20261130.md`, whose sample is
`.local/tmp/trade-review/daily/trade-review-2026-11-30.pdf` - six pages, five trades, the three gold stop-outs flagged
invalid, valid, valid. The snapshot it was built from is a copy of the published lane file taken for that review; on the
host, the job reads `data/live-trading.json` as published.

