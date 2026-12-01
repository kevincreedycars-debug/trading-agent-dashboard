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

## Answer to the question that was asked

Of the three post-exit stop-outs on 30 November, **one had no valid leave-and-reclaim at all** (311628131, invalid
entry), and **two had a completed three-leg sequence whose reclaim and excursion closes were fresh but whose leave
began before the previous exit**. If the rule the lane is meant to obey is "leave, then reclaim, and the leave must
follow the previous exit", the lane as it ran on 30 November would have taken none of the three the way it did: it
took all three because nothing in the code asks the question.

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

## The PDF and the 09:00 email do not exist

The stated deliverable is one daily PDF emailed by 09:00 UK time. Nothing in this repository builds a PDF, and
nothing emails anything:

- no `pdfkit`, `pdf-lib`, `jspdf`, or `page.pdf()` call anywhere in the tree (4,255 files searched);
- no `nodemailer`, `smtplib`, `sendmail` or any SMTP configuration or credential reference;
- `package.json` has no `report:pdf`/`mail` style script; its render dependency is `playwright` (dev) only, which
  is enough to print a page to PDF but has no caller;
- no scheduled task for a review: the monitor's `start.ps1` is a foreground dashboard, and the n8n Cloud workflows
  that are scheduled are the market-matrix/USD-lane pair, not trade reviews.

What has to be built before that deliverable is real:

1. **Selection** - read the closed rows for the previous UK day from `data/live-trading.json`, pick the trades to
   review (the 30 November set was "stop-outs whose fill followed an exit"), and refuse loudly when a field the
   prose needs is missing rather than printing a blank.
2. **Assembly** - one PDF per day from the rendered pages. `playwright` is already a dev dependency, so
   `page.pdf({format: 'A4', printBackground: true})` over the same HTML the PNGs come from is the shortest path;
   the PNG path can stay as the check.
3. **Schedule** - a 09:00 `Europe/London` trigger. Late November is GMT, so 09:00 UK = `09:00Z`, while the run
   itself timestamps server time (UTC+2); the scheduler must not inherit that offset. Windows Task Scheduler on
   this host, or the existing n8n Cloud schedule, are the two candidates - neither is wired to a review today.
4. **Delivery** - SMTP host, port, user and app password kept in host configuration or environment, never in the
   repository, plus a dry-run mode that writes the PDF and logs the send without a recipient. Until that exists,
   the honest statement is "the cards are built and reviewed locally; no PDF was produced and no email was sent".

Nothing live was touched for this review: no workflow was published, no scheduler enabled, no order or stop
changed, and the lane-1 snapshot was read from disk.

