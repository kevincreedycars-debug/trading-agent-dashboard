# Three gold stop-outs reviewed: 311628131, 311894851, 311970101, 2026-11-30

On 30 November lane 1 bought `XAUUSD` at its full grid line `3 640.15` four times and paid the stop on three of
them. The question asked of the three was the same for each: **did the fill have a fresh, valid leave-and-reclaim
behind it at the moment it filled?** One did not (invalid entry), two did only on a loose reading of "fresh". Each
trade now has a one-page card - annotated candles, the three legs, the stop, the exit and the result - and the
figures below are the same rows those cards are drawn from.

## The day at that level

| # | filled | filled at | exit | exit at | net | R | how |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | earlier in the session | - | 02:02:44 | - | **+20.92** | +1.45 | closed at its target, before the first stop-out |
| 2 | 13:24:57 | `3 639.72` | 13:34:24 | `3 625.85` | **−13.94** | −0.97 | stop hit, 9 m 27 s |
| 3 | 15:10:32 | `3 640.14` | 16:30:05 | `3 625.68` | **−14.52** | −1.01 | stop hit, 1 h 19 m 33 s |
| 4 | 18:01:18 | `3 640.15` | 20:08:38 | `3 625.81` | **−14.40** | −1.00 | stop hit, 2 h 07 m 20 s |

Four fills, `−21.94` net across the day at this one level. None of the three stop-outs moved its stop: the move log
has no row for any of them, so every one carried the `3 625.85` it was placed with to the exit.

## The measure the review uses

Three legs, read on the lane's own recorded M5 closes inside the trading session (`2026-11-30`, Europe/Prague key):

1. **held** - a close above the level, and it is the last such close before the dip;
2. **left** - a close at least one grid step past the level (`≤ level − 0.01` on this symbol), which is exactly the
   margin `levelWasLeft` applies; the excursion close is the *newest* qualifying close before the fill;
3. **back** - the newest close back above the level, the reclaim.

The lane's put-back rule is `reentry: level` with `deviation_guard` false, and the placements carry no `crossing`
field, so **nothing in the running lane gates a put-back on freshness**: a new limit simply rests on the line after
an exit and fills whenever price reaches it. Any "fresh leave" discipline is an audit reading, not an execution
rule - which is the reason this review exists.

## 311628131 - no leave at all, so the entry is invalid

| | |
| --- | --- |
| placed | 02:06:33Z, limit `3 640.15`, 0.01 lot, stop `3 625.85` |
| filled | 13:24:57Z at `3 639.72`, 0.43 better than the limit |
| exited | 13:34:24Z at `3 625.84`, stop hit (0.01 under), 9 m 27 s, `−13.94` net, `−0.97R` |

- **held** - yes, `13:15` closed `3 647.38`, 7.23 above the level.
- **left** - **no.** No completed close before the fill finished under `3 640.15` at all. The first close under it
  is the fill candle's own: `13:20` finished `3 639.18`, 0.97 under, but that close printed `13:25:00Z`, three
  seconds *after* the fill.
- **back** - nothing to reclaim, because there was no leave.

The module's own reading agrees and refuses the entry: `left: false`, `missing: "excursion"`. So the fill is a
resting limit that price fell through the level into, not a leave and a reclaim. The card carries the amber
`no excursion · entry invalid` stamp, an amber `②` at the closest a close came, and `③` marked "no reclaim".

## 311894851 - three legs, fresh reclaim, leave that began before the previous exit

| | |
| --- | --- |
| placed | 15:01:33Z, limit `3 640.15`, 0.01 lot, stop `3 625.85` |
| filled | 15:10:32Z at `3 640.14` |
| exited | 16:30:05Z at `3 625.68` (0.17 under the stop), 1 h 19 m 33 s, `−14.52` net, `−1.01R` |

- **held** - `13:15` closed `3 647.38`, 7.23 above, the last close above the line before the dip.
- **left** - `14:50` closed `3 637.99`, 2.16 under; 19 straight closes sat under the level from `13:20` to `14:50`.
- **back** - `15:05` closed `3 641.91`, 1.76 above; that candle finished `15:10:00Z` and the limit filled 32 s
  later, 0.01 better than its own price.

Highest print from the fill candle to the exit candle `3 646.05`. **Freshness:** the reclaim close and the
excursion close both land after the previous exit (`13:34:24`), 96 minutes later - but the leave's first close
printed `13:25:00Z`, **9 minutes before** that exit. On a stricter "the leave itself must follow the exit" reading,
this put-back would be refused.

## 311970101 - three legs on the thinnest hold of the three

| | |
| --- | --- |
| placed | 17:56:33Z, limit `3 640.15`, 0.01 lot, stop `3 625.85` |
| filled | 18:01:18Z at `3 640.15`, its own price |
| exited | 20:08:38Z at `3 625.81` (0.04 under the stop), 2 h 07 m 20 s, `−14.40` net, `−1.00R` |

- **held** - `16:15` closed `3 641.12`, **0.97 above** - one grid step of hold, the thinnest of the three.
- **left** - `17:45` closed `3 635.83`, 4.32 under; 18 straight closes under from `16:20` to `17:45`.
- **back** - `17:55` closed `3 642.46`, 2.31 above; that candle finished `18:00:00Z` and the limit filled 78 s
  later at its own price.

Highest print from fill to exit `3 642.97`. **Freshness:** the reclaim close is 90 minutes after the previous exit
(`16:30:05`), but again the leave began before it - first close under the level `16:20`, printed `16:25:00Z`,
**5 minutes before** that exit. Same verdict as the second trade: the reclaim is fresh, the leave is not.

## Answer to the question that was asked, and the ruling that followed

Of the three post-exit stop-outs on 30 November, **one had no valid leave-and-reclaim at all** (311628131, invalid
entry), and **two had a completed three-leg sequence whose reclaim and excursion closes were fresh but whose leave
began before the previous exit**.

The owner ruled on 2026-12-01, in his own words: "Keep 'leave after previous exit' audit-only. Do not introduce that
additional restriction into the live lane. The full M5 leave-and-reclaim sequence must be complete before entry, but
its dip need not start after the previous exit." So:

- **311628131 is invalid.** No close under `3 640.15` had finished before its fill at `13:24:57`, so the sequence had
  no second leg when the account filled.
- **311894851 and 311970101 are valid.** Their sequences were complete before their fills - 15:05's close finished at
  15:10:00, thirty-two seconds before the 15:10:32 fill, and 17:55's closed at 18:00:00, seventy-eight seconds before
  the 18:01:18 fill - even though the dips that set them up began nine and five minutes before the previous exits.
- The freshness-of-the-dip question stays an audit reading and does not gate the lane.

## The cards

Each ticket has a JSON fact sheet and a rendered card in `.local/tmp/trade-review/` (ignored local folder - raw
evidence and renders are not committed): `case-loss-<ticket>.json`, `trade-review-loss-<ticket>.png`, 2040×2040,
one page each, 340-347 KB. The card holds the pane (M5 candles, the `FULL`/`HALF` ladder, the traded line, the
initial stop, the shaded run, markers ①-⑤), the event row, the three leg rows with a tick or a cross each, the
verdict box (amber when the entry is invalid), four boundary rows and two footnotes.

Every sentence on a card is assembled from the same measured rows as the JSON - the prose derives its prices from
`measure()`, not from the trader's report - and the two valid cases carry an invariant: the builder throws if the
module's own `excursion.time_utc` disagrees with the independent bar scan that produced the card. Layout is logged
on every render (`layout: … footnotes end 1939 | card bottom 1972`), so an overlong caption fails visibly instead
of running off the page.

```
cd .local/tmp/trade-review
node build-cases-1130.js                     # writes the three case-loss-<ticket>.json
node render-case.js case-loss-311894851.json # writes trade-review-loss-311894851.png
```

## Why 311628131 filled before candle confirmation, and the fix prepared for it

The put-back path asks no candle question. `tradeCycle()` in `scripts/run-live-trading-trader.js` builds the ticket
that goes back on a standing trade's level, and whether the candles are read there is decided by one line:

```js
const crossingRequired = reentryCrossing === true || requireDeviation === true;
```

Lane 1 runs with `reentry: "level"` and `require_deviation: false`, so `crossing` is `null`, `crossingRequired` is
false and the limit is stated at `3 640.15` on every run whatever the M5 closes are doing. That is the code's own
comment, not an inference: "None of the reading's own gates are asked: the crossing that opened this trade has already
happened". The `resting` check is the only thing between that ticket and the account, and it asks only whether a buy
limit at the level would be a buy now. At `02:06:33` the market was above `3 640.15`, so the limit rested; at
`13:24:57` the price fell through it and filled. The excursion close (`13:20`, `3 639.18`) finished three seconds
after the fill, so the entry had no completed leave-and-reclaim behind it at all.

Prepared, tested, **not deployed**: `--reentry-sequence` on the trader.

- `lib/l2l_strategy.js` gains `reclaimSequence()` - the three legs in order inside one session, with the reclaim as the
  newest completed close, and the sequence's own words for each missing leg. It is deliberately *not*
  `crossedSince()`: that gate arms only on the candle that comes back across the line (two closes in a row beyond the
  level have "crossed nothing" on its reading), which would have refused the 15:10 and 18:01 fills the owner keeps as
  valid. `sessionStartMs()` states where a session begins so the gate's window can be the session rather than the exit.
- `scripts/run-live-trading-trader.js` gains the flag: `--reentry-sequence` puts the level back only once the whole
  sequence has finished, with the window opened at the session's first candle, so a dip that began before the previous
  exit still counts. The heartbeat states `reentry: "sequence"`, `deviation_guard: true` and
  `deviation_guard_window: "session"` so the page and the log can tell which rule ran.
- `tests/live_trading_trader.test.js` holds it: a put-back with no completed close on the far side is refused and the
  gate's own sentence is asserted; a sequence whose dip began before the previous exit is placed where the exit-window
  gate refuses the same fixture; a reclaim reached by a walk-up over several closes is placed (the case that keeps the
  two valid fills valid); with the flag off the level is still put back whatever the candles are doing, which is the
  reading that filled at 13:24; `--blind --reentry-sequence` is a usage error; and `sessionStartMs` names the first
  candle of the Prague session.

Read against the real 30 November bars, the new gate states exactly this review's verdicts: 311628131 refused with
"the level was approached and touched but never left"; 311894851 and 311970101 complete, with held/excursion/reclaim at
13:15/14:50/15:05 and 16:15/17:45/17:55.

**Deployment is a separate act and has not happened.** Putting the flag on the lane means editing the
`LiveTradingTraderTick019` task's command line on the trading host, restarting that loop and watching a session; it is
not a repository change, no task was edited here, and no lane was published. Until that is done the lane still runs
the reading that produced the 13:24 fill.

## The daily PDF and the 21:00 UK email

The audit as it stood: no `pdfkit`/`pdf-lib`/`jspdf`/`page.pdf()` call, no `nodemailer` or SMTP configuration, no
`report:pdf` script, and no scheduled review task - the monitor's `start.ps1` is a foreground dashboard and the n8n
Cloud schedules are the market-matrix/USD-lane pair. The owner's instruction of 2026-12-01 moved the delivery time to
**21:00 Europe/London** and asked for the daylight-saving change to be handled. That path now exists:

- `scripts/build-trade-review-pdf.js` selects the lane's closed trades on a review day from the published snapshot,
  reads each fill against the marked ladder, measures the three legs at the fill with the module's own
  `reclaimSequence()`, draws the annotated chart (candles, level, stop, target, fill, exit, the three leg markers) and
  writes one A4-landscape page per trade plus a cover: entry reason, stop movements, exit reason, result and the
  validity flag. `playwright`'s `page.pdf()` prints it; the HTML and a case JSON are written beside it.
- `lib/smtp_client.js` is a standard-library SMTP client (STARTTLS or implicit TLS, AUTH LOGIN, dot-stuffed DATA) so
  the send needs no new dependency. `--send` sends; `--send --dry-run` runs the relay's conversation as far as DATA
  and sends nothing; with no relay configured the message is written as `.eml` beside the PDF and the missing
  variables are named.
- `scripts/run-trade-review-daily.ps1` is the 21:00 gate: the scheduled task fires every fifteen minutes and the
  wrapper converts the host's clock to `Europe/London`, acting only in the 21:00-21:14 window and once per day. That
  is what makes the run exact at 21:00 UK in both GMT and BST whatever the host's zone is.
- `scripts/register-trade-review-task.ps1` registers that task. It has not been run.

**Email configuration is not present and was not invented.** The variables are `TRADE_REVIEW_SMTP_HOST`,
`TRADE_REVIEW_SMTP_PORT` (or `TRADE_REVIEW_SMTP_SECURE` = `starttls`/`implicit`/`none`), `TRADE_REVIEW_SMTP_FROM`,
`TRADE_REVIEW_MAIL_TO`, and `TRADE_REVIEW_SMTP_USER`/`TRADE_REVIEW_SMTP_PASSWORD` when the relay wants a credential.
None is set on this host, so a `--send` today builds the PDF, writes the message to `trade-review-<day>.eml` and
reports `TRADE_REVIEW_SMTP_HOST, TRADE_REVIEW_SMTP_FROM, TRADE_REVIEW_MAIL_TO` as missing. Nothing has been emailed,
and no recipient address exists in the repository or its configuration.

The sample produced from the real 30 November snapshot is `.local/tmp/trade-review/daily/trade-review-2026-11-30.pdf`
(ignored local folder): six pages, five trades, and the three stop-outs flagged exactly as this review flags them.

```
node scripts/build-trade-review-pdf.js --date 2026-11-30 \
  --feed .local/tmp/trade-review/lane1-latest.json \
  --levels .local/tmp/trade-review/l2l-levels-20261125.json
```

Two limits of the page are stated on it rather than papered over: the level a trade was triggered on is the nearest
marked line to its fill (the published record does not carry it), and where the ladder's marks are closer together
than twenty grid points the line is marked provisional because the fill cannot be tied to one line.

Nothing live was touched for this review: no workflow was published, no scheduler registered, no order or stop
changed, and the lane-1 snapshot was read from disk.

