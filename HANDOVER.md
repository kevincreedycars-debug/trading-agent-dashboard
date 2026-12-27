# This workspace: the daily trade review, ready to work on

`D:\trading-agent-trade-reports` is an independent git worktree of the trading-agent repository, cut for work on how
the daily trade review *presents* itself. It is not a copy: it shares one object store with
`D:\trading-agent-dashboard-codex` and its own branch, so nothing done here touches that checkout or any of its other
worktrees.

| fact | value |
| --- | --- |
| worktree | `D:\trading-agent-trade-reports` |
| branch | `agent/daily-trade-reports` - local, and pushed to `origin`; `main` is untouched and nothing is merged into it |
| base commit | `49b6c6cb` - *trade-review: record the three page fixes and their deploy on the host*, 2026-12-03 20:43:11 +0000 |
| parent repository | `D:\trading-agent-dashboard-codex` |
| toolchain | node v22.19.0, npm 10.9.3, `playwright ^1.62.1`, `core.autocrlf=true` |

## Why it is based on `49b6c6cb` and not on `main`

`main` (`8322b4c1`, 2026-12-05) does not contain the reporting line at all. Six commits sit on
`fix/trade-review-system-principal` and on this branch's base, and none of them is in `main`:

```text
49b6c6cb trade-review: record the three page fixes and their deploy on the host
ead378e5 trade-review: a five-digit axis that reads its own prices, times that fit the box, and the relay's open money
7664698e trade-review: the 2 December numbers, and the 50 failures that are not this task
4c64758f trade-review: the relay's copies, thirty candles before the fill, and a chart that stops at 21:00
b1606dea trade-review: three lanes, a fixed 21:00 window and two sequence checks
a74a20ae trade-review: the SYSTEM task prints from a chromium folder it can name
```

`main` is two days *later* than this base but knows nothing about the review, so basing here keeps every reporting
commit and mixes in none of the unrelated work that landed on `main` since. `git merge-base --is-ancestor main HEAD`
exits `1`: `main` is not an ancestor, and merging it in is a later decision rather than something this workspace did.

## The reporting source, as it stands at this base

| file | on disk | what it is |
| --- | --- | --- |
| `scripts/build-trade-review-pdf.js` | 272,020 bytes (CRLF working tree) | the builder: one annotated page per trade, printed to PDF by a browser. Reads fifty candles before the fill, draws the stop's own path in red, marks a verified later re-entry, keeps every label in a margin band outside the candles, draws two detail windows under each chart, reads the half-grid lane on its own ladder, and orders the pages model -> instrument -> entry time |
| `tests/trade_review_pdf.test.js` | 98,391 bytes | 42 unit tests over the window, the level pairing, the grid each lane trades, the two sequence checks, the chart window, the stop's path, the re-entry markers, the label-in-a-band rule and the chart's own audit, the two detail windows, the report's order, the index's page references and the two mail routes |
| `docs/live-trading/TRADE_REVIEW_DAILY.md` | 55,514 bytes | the record: what each day's review said, what was fixed, what was deployed and what is still open |
| `scripts/run-trade-review-daily.ps1` | | the scheduled wrapper: 21:00 Europe/London through the clock changes, with a same-evening catch-up and a missed-day sweep |
| `scripts/register-trade-review-task.ps1` | | registers/refreshes `TradeReviewDaily` on the host |
| `docs/live-trading/TRADE_REVIEW_20261103_GOLD.md` | | the first review, kept as provenance |

There is no `npm` script for the review: `package.json` carries none, and the suite is run by path.

## Ready to run on this PC - measured 2026-12-05

| step | command | result |
| --- | --- | --- |
| install | `npm install --no-audit --no-fund` | `added 2 packages in 6s`, exit 0 |
| browsers | (already present) | `%LOCALAPPDATA%\ms-playwright` holds `chromium-1228`, `chromium-1234`, `chromium-1255` - no download needed |
| tests | `node --test tests/trade_review_pdf.test.js` | **42 tests, 42 pass, 0 fail** (26 at the base commit, in 495 ms; 35 after the revision, 37 after the marker fix, 42 after the redesign) |
| a real build, no send | `node scripts/build-trade-review-pdf.js --date 2026-11-22 --out .local/tmp/trade-review/local-check` | exit 0: PDF 282,698 bytes, HTML 206,132, case JSON 244,058; cover read 7 closed / 1 open at the cutoff, realised −17.65; all three lanes and the relay block rendered |

So local report generation is ready end to end, including the browser print. What it cannot do here is **send** (below),
and it cannot fill the placement check without a trader state file (below).

## How a review is built

```powershell
# today's window: the 24 hours to 21:00 Europe/London, every lane in config/live-trading-lanes.json
node scripts/build-trade-review-pdf.js

# a named day, to a scratch folder, and nothing sent
node scripts/build-trade-review-pdf.js --date 2026-12-02 --out .local/tmp/trade-review/check

# build and email (host only - see the next section)
node scripts/build-trade-review-pdf.js --date 2026-12-02 --send
```

| flag | meaning |
| --- | --- |
| `--date <YYYY-MM-DD>` | the day whose 21:00 London cutoff ends the window (default: today there) |
| `--out <dir>` | where the PDF, HTML and case JSON go (default `.local/tmp/trade-review/daily`) |
| `--lanes`, `--lane-root` | the lanes file, and where each lane's published snapshot is resolved from |
| `--feed`, `--magic`, `--lane` | one lane's snapshot, magic and label, for a single-lane run outside the lanes file |
| `--levels` | the marked L2L ladder (default `data/l2l-levels.json`) |
| `--state <path>` / `--state <lane>=<path>` | a trader state file: placement instants and stop moves |
| `--copier <path>` | the cTrader relay's document, for each page's destination position |
| `--send`, `--dry-run`, `--mail-key` | email it; open the route without delivering; the duplicate-protection slot |
| `--missed-days <list>` | days whose review was never delivered, stated on the cover |
| `--connections <path>` | the sampled publication archive `scripts/recover-connection-history.js` writes: one read per published commit, from which the cover states every stretch an account was disconnected, its record dark or the relay stalled (default: none, so no stretch is dated) |

Exit codes: `0` built (and sent, if asked), `1` could not be built or sent, `2` the command line was wrong. A window with
no trade is still a review - the PDF states the window, every lane and what each account did or did not publish.

The scheduled path is `scripts/run-trade-review-daily.ps1`, which the `TradeReviewDaily` task runs every quarter hour
and which does the work on the first run after 21:00 London (catch-up until 23:59). It writes `.delivered-<slot>` /
`.built-<slot>` markers beside the PDF and states any day it never delivered on the next cover.

The wrapper also reads the connection record before it builds: `scripts/recover-connection-history.js` walks the archive's
published commits back over the period and writes one read per commit, which reaches the builder as `--connections`.
Where an account was disconnected, its record went unpublished or the relay stalled inside the period, the review says so
three times - a red banner as the first block of page 1, the same sentences at the top of the mail, and `[CONNECTION
ALERT]` in front of the subject - and says nothing at all on a night the record calls healthy. `-NoHistoryRecovery` skips
that history and the recovered snapshot rows together: every terminal is then stated as the snapshot in hand has it and
no stretch is dated.


## The inputs, and where they are

| input | in this worktree | note |
| --- | --- | --- |
| `config/live-trading-lanes.json` | tracked | three lanes: `ftmo-1` (root `.`), `ftmo-2` (`../ftmo2`), `ftmo-3` (`../ftmo3`); magics 20261004 / 20261005 / 20261006 |
| `data/live-trading.json` | tracked, `generated_at_utc` **2026-11-22T18:00:20Z** | lane 1's published snapshot - thirteen days old as committed |
| `data/live-trading.account2.json`, `data/live-trading.blind.json` | tracked | lanes 2 and 3's published snapshots (2026-11-22T17:56Z) |
| `data/l2l-levels.json` | tracked, marked 2026-11-22T02:40Z | the ladder a fill is tied to |
| `data/live-ctrader-copier.json` | tracked | the cTrader relay's own document - the relay block on each page |
| a trader state file | **absent** | `tmp/live-trading-trader-state.json` does not exist here, so every `before placing` check reads `NOT STATED`, and so does every stop-move column |
| the host's copies | not on this PC | the task passes `-Feed C:\live-trading\publisher\data\live-trading.json -Levels C:\live-trading\publisher\data\l2l-levels.json` |

The committed snapshots are from 22 November, so a build dated today reads a stale snapshot and says so on the page
("the snapshot was written *N* minutes before the cutoff"). That is fine for working on how a page looks; it is not a
report of today's trading, and it cannot be made one without fresh published files.

## The mail route, and the credentials that feed it

**Nothing here needs a secret, and none was read, printed or written.** No mail variable is set in this shell
(`TRADE_REVIEW_N8N_WEBHOOK` and every `TRADE_REVIEW_SMTP_*` are unset), so `--send` from this PC has no route and
nothing has been sent.

| piece | where it lives |
| --- | --- |
| the mail route | `C:\live-trading\secrets\trade-review-mail.json` **on the host**: `{ "webhook": ..., "token": ..., "to": ... }`, ACL `SYSTEM` + `Administrators` with inheritance removed |
| how it reaches the builder | `run-trade-review-daily.ps1 -MailConfig <that file>` reads it and hands it to node as environment variables, so neither the token nor the webhook path reaches a log or a command line |
| the browser for the print | `-BrowsersPath C:\live-trading\ms-playwright` on the host (a SYSTEM task has no profile of its own to resolve one from); on this PC Playwright's own folder already resolves to a cached chromium |
| the credential mechanism, should a secret ever be needed here | per-user DPAPI store `%USERPROFILE%\.trading-agent-dashboard\secrets\credentials.clixml`, written by `set-credential.ps1`, names approved in `config/credential-manifest.json`, checked by `validate-credentials.ps1` - **present on this PC** |
| host access | `D:\trading-agent-dashboard-codex\.local\vps-access\id_ed25519` (present), host `158.220.87.240`; the operator's page is `docs/live-trading/VPS_ACCESS_HANDOFF.md` |

## Private artifacts: where they land, and what keeps them out of Git

A review names real accounts, real ticket numbers and real fills, so none of it is source.

| artifact | folder | rule |
| --- | --- | --- |
| a build | `.local/tmp/trade-review/` | `.gitignore:31` - `.local/` |
| a delivery, kept for the reader | `reports/trade-review/<day>/` | `/reports/` - **added by this workspace**; `main` carries the same rule, this base predates it |
| a night's frozen inputs, the baseline render, and the case-document comparison | `reports/trade-review/<day>/inputs/`, `.../baseline/`, `.../after/`, `reports/trade-review/_tools/` | the same `/reports/` rule; the manifest beside the inputs carries every hash and every gap |
| a PDF, HTML, case JSON, audit line or page render saved by hand | anywhere | `trade-review-[0-9]*.{pdf,html,json,jsonl,png}`, matched on the builder's own naming so no source file can be hidden by them |
| the mail route or a credential store copied in | anywhere | `trade-review-mail*.json`, `*.clixml` |
| scratch notes at the root | `/_*.txt` | |

Checked with `git check-ignore`, and `git ls-files '*.pdf'` is empty: **no report artifact has ever been tracked.**

## The latest complete report that exists

| report | full local path | measured |
| --- | --- | --- |
| **the 8 December report, as delivered at 21:01** | `.local\tmp\host\trade-review-2026-12-08.pdf` | 534,462 bytes, sha256 `9A19895D...`, built and mailed by the 21:00 run (message `1a25775eb61d0133`, delivered `2026-12-08T21:01:15Z`). 11 closed, 2 open at the cutoff, realised **-40.50 USD**, Net R **-8.49R** - and its event labels stacked at the side of their charts on elbows, because the host was still running the builder deployed on 2026-12-05. The last section is why, and what stops it now |
| **the corrected 8 December report, as sent** | `.local\tmp\corrected\sent-trade-review-2026-12-08-corrected.pdf` | 502,453 bytes, sha256 `58B5EBC6...`, built at 21:42:47 by `571ceecf...` and mailed as `1a2579c0a2a8dd3e` under slot `corrected-2026-12-08`; the same 11 closed / 2 open and the same -40.50 / -8.49R, with every event label on a vertical leader at its own instant and `39 charts, ok: true` in the audit beside it. Pulled back here and hashed again: identical |
| the day's own files, on the host | `C:\live-trading\runtime\.local\tmp\trade-review\daily\trade-review-2026-12-08.{pdf,html,json}` | untouched by the correction: `9A19895DEF7E` / `3F134089D264` / `17EF55FB58D3`, and `.delivered-2026-12-08` `64FFE543EE5D`, identical before and after the correction was sent |
| **the redesigned presentation, on this PC** | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-04\after\trade-review-2026-12-04-redesign.pdf` | **64 pages**, 1,834,718 bytes, sha256 `94d4d26d...`, printed here from the frozen inputs by this branch's builder. The same 58 closed / 2 open and realised **+8.98**; the numbers explained in the right-hand column, two detail windows under every chart, every label in a margin, the stop in red, both grids on FTMO 2, and the pages ordered model -> instrument -> entry time. Seven FTMO 2 tickets now read on the halfway line they were triggered on - see `reports\trade-review\2026-12-04\inputs\MANIFEST.md` §10 |
| **the revised presentation, on this PC** | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-04\after\trade-review-2026-12-04-revised.pdf` | 63 pages, printed here from the frozen inputs by this branch's builder with `--revised`; the same 58 closed / 2 open and realised **+8.98** as the delivered report, with the pages laid out for reading. The case document differs from the delivered one in the 8 provenance fields and the fields the revision adds, and in nothing else (guard exit 0). See `reports\trade-review\2026-12-04\inputs\MANIFEST.md` §8 |
| **latest complete, on this PC** | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-04\trade-review-2026-12-04.pdf` | 1,319,007 bytes, **62 pages**, sha256 `c5a770ac...`, built `2026-12-04T21:01:20Z` by the automatic 21:00 London run and delivered the same minute (message id `1a242dcb9661458c`). 58 closed, 2 open, realised **+8.98**; relay 15 copies, -27.97, `record not whole for this window`. Pulled from the host on 2026-12-05 |
| **its inputs, frozen** | `D:\trading-agent-trade-reports\reports\trade-review\2026-12-04\inputs\` | the three snapshots, the ladder, the lanes file, the copier document and all three trader state files, each with the publisher commit it was recovered from; `MANIFEST.md` there states every hash and every gap |
| **the baseline to judge cosmetics against** | `...\2026-12-04\baseline\trade-review-2026-12-04.pdf` | 1,319,267 bytes, printed by this branch's builder from the frozen inputs; its case document differs from the delivered one in 23 places, all of them paths, timestamps and `relay.age_seconds` |
| superseded - host only | `C:\live-trading\runtime\.local\tmp\trade-review\daily\trade-review-2026-12-03.pdf` | 31 pages, 696,265 bytes, sha256 `831def3f...`, the 2026-12-03 run. `C:\live-trading` does not exist on this PC |
| superseded | `D:\trading-agent-dashboard-codex\reports\trade-review\2026-12-02\trade-review-2026-12-02-corrected.pdf` | 613,586 bytes, 28 pages, sha256 `B202E5D9...`, printed by `ead378e5` on 2026-12-03 20:32; a byte-identical copy sits in the ignored `reports\trade-review\2026-12-02\` |
| the proof build made here on the first day | `.local\tmp\trade-review\local-check\trade-review-2026-11-22.pdf` | 282,698 bytes, the 2026-11-22 window - a layout proof, never a review of a current day |

Read-only throughout: the pull used the key-only SSH door and wrote nothing on the host, and nothing was sent,
deployed, scheduled or pushed.


## Known gaps

1. **`ftmo-2` and `ftmo-3` placement checks read `NOT STATED`** in the delivered report, because the host's run
   passed one `--state` and the builders' log says so for both lanes. Real state files for all three lanes are now
   frozen under `reports\trade-review\2026-12-04\inputs\state\`, but they are the **2026-12-05 13:0x Z** files, not
   the 12-04 21:01 ones (the runtime `tmp/` file is untracked and rewritten every tick, so that instant no longer
   exists). Passing the two extra files to a 12-04 build would turn 45 `before placing not stated` labels into
   stated ones: that is a change of evidence, so the baseline passes `--state` once, exactly as the host did.
2. **The snapshots committed in `data/` are 22 November.** A local build from them is layout work, not a review of
   a current day. Use the frozen 2026-12-04 inputs instead: the manifest proves, field by field, that they are what
   the delivered report read.

3. **No mail route on this PC**, so nothing can be sent from here; delivery is the host's job.
4. **The PDF itself is not asserted byte for byte by the suite** - it is printed by a browser. What *is* asserted now is
   the chart's own layout: `chartAudit` runs over every chart the tests build, and the scratch scans in `.local/tmp/`
   (`rv2_measure.js`: page overflow and the chart audit over all 180 charts of a real build; `rv2_index.js`: every index
   page reference; `rv2_drops.js`: any label a chart could not place) were run over this build. There is no committed
   layout suite beyond the chart audit.
5. **`package-lock.json` is untracked** - `npm install` wrote one, and this base commits no lockfile. Left as it was: a
   lockfile is a repository-wide decision, not a reporting one.
6. **The host's review pipeline is four of this branch's files, laid over a checkout that knows an older review.** The runtime
   checkout is at `411d141a` (2026-12-01) and its own tree carries a 67,113-byte builder and an 11,281-byte wrapper; what
   actually runs is four files laid over it, each byte-identical to `f767ec40`'s - `scripts/build-trade-review-pdf.js`
   `571CEECF6DED` (560,083 bytes), `scripts/run-trade-review-daily.ps1` `38E6BAC0E02D` (18,655), `lib/n8n_mail_client.js`
   `F7F3A763A545` (9,289) and `lib/trade_review_periods.js` `B111C69061DA` (32,119). So a change here reaches the host by
   copying files, and `git status` in that checkout will always show them as modifications. The deployment record is in the
   last section, including the guard that stops the host's own build stage, pinned at `9bbae55a` (2026-11-02, where neither
   review path exists in the tree), from deleting them.

## What was done here, and what was not

Done: the worktree and branch were created; dependencies installed; the 26-test suite run clean; a real render made
into `.local/`; the ignore rules above added; this page; one reference PDF copied into the ignored `reports/` folder.
Then, on 2026-12-05, the **2026-12-04 report, its inputs and a baseline render were pulled from the host** into
`reports\trade-review\2026-12-04\` and proved against each other - the case documents differ in 8 provenance fields
and the HTML in nothing but build timestamps.

On the same day the trade pages were redesigned and the day re-rendered as a **revised presentation**: direction in
words and in a symbol, fifty candles before the fill and the whole trade after it, the three legs explained once in a
numbered key, the stop as the stepped line it actually held, one small R for a verified later re-entry, and the facts
cut to six short blocks with the provenance moved into the case JSON. The index paginates (60 rows never fitted a page),
and the page-10 overflow the baseline recorded is gone. The guard allows only the provenance fields and the blocks the
revision adds: 0 failures against the delivered document and against the baseline. `node --test
tests/trade_review_pdf.test.js` gives **35 pass, 0 fail**.

Not done, on purpose: no change to any ticket, count, result or evidence verdict; no merge or rebase onto `main`; no
change to any other worktree or checkout; no new schedule and no change to the existing one; nothing sent or deployed
except the revision recorded in the next section, and the marker fix recorded in the section after it.

## The revision: where it went, and what it left behind

| step | what | proof |
| --- | --- | --- |
| committed | `97d7fcb1` - *trade-review: fifty candles of lead-in, the stop as the path it held, and one R for a re-entry* | `git status` clean except the untracked `package-lock.json` |
| tested | `node --test tests/trade_review_pdf.test.js` | 35 pass, 0 fail |
| guarded | `_tools/compare-cases.js` against the delivered document and against the baseline | 0 failures on both: only the 8 provenance fields and the blocks the revision adds |
| deployed | `scripts/build-trade-review-pdf.js` copied to `C:\live-trading\runtime\` | host blob `db6cea21` = this branch's blob; sha256 `bc3ddceb...`; `node --check` exit 0; the previous file kept as `build-trade-review-pdf.pre-97d7fcb1.js` (sha256 `07063828...`) |
| inputs | the seven frozen files copied to `C:\live-trading\revision-2026-12-04\inputs\` | every sha256 re-verified on the host before the run: 7 OK |
| built and sent | the revision, from those inputs, with `--revised --name trade-review-2026-12-04-revised --mail-key 2026-12-04-rev1 --subject "Revised daily trade review: 4 December 2026" --send` | message id `1a247385a9393628`, delivered `2026-12-05T17:20:05.565Z` to a17@live.co.uk after one attempt, attachment sha256 confirmed by the workflow |
| the artefact | `C:\live-trading\revision-2026-12-04\out\trade-review-2026-12-04-revised.pdf`, 1,397,422 bytes, sha256 `6a0f3b2e587747a5c358f891aeaa14d3cb55dcd4d85e2be2c6a8d31be73ff89f` | pulled back to `reports\trade-review\2026-12-04\delivered-revision\` and hashed again here: identical |
| the day's own record | untouched | the revision posted under its own slot and wrote its own `deliveries.jsonl` beside its PDF; `.delivered-2026-12-04` and the daily folder were not written to |
| tonight's run | unchanged | the `TradeReviewDaily` task still runs `run-trade-review-daily.ps1` at the same quarter-hourly cadence and the same arguments; it will use the deployed builder on the 2026-12-05 window |

The revised PDF is open on this PC at
`D:\trading-agent-trade-reports\reports\trade-review\2026-12-04\delivered-revision\trade-review-2026-12-04-revised.pdf`,
and `reports\trade-review\2026-12-04\inputs\MANIFEST.md` §8 carries the full record: the commands, the hashes, the guard
output, the evidence the revision draws and the layout checks.


## The marker fix (2026-12-05), and where this branch stands

The revised presentation left two collisions between marks: on one page a leg's number printed into the neighbouring
leg's circle (1 x 11 px), and on another a stop label printed over a later re-entry's dot (6 x 6 px). Both are fixed in
the builder on this branch, and the fix **is deployed to the host but is not merged into `main`**.

| step | what | proof |
| --- | --- | --- |
| the defect | held and left close on consecutive candles, so their numbered circles overlapped; and a re-entry's dot was reserved only after the stop's labels had been placed | mark-aware scan of the delivered revision: 7 text/mark overlaps and dozens of overlapping leg circles |
| the fix | every mark is reserved before the first label is placed, and a leg's numbered circle is placed as a label - on its own close while that spot is free, beside it with a dot and a hairline when it is not | no price, instant, bar, verdict, count or case field moved |
| committed | `ce0d96c2` - *trade-review: keep a label off every mark, and give a crowded leg badge a hairline to its close* | `git status` clean except the untracked `package-lock.json` |
| tested | `node --test tests/trade_review_pdf.test.js` | **37 pass, 0 fail**; both new tests fail against the pre-fix builder |
| guarded | `_tools/compare-cases.js` against the delivered revision | 9 differences - 8 provenance, 1 presentation (`revision.send_key`) - **0 FAILED** |
| rebuilt | the 4 December revision again, from the same seven frozen inputs | 63 pages, 1,424,465 bytes, sha256 `cc1339d1...`; pages 6 and 10 rendered and inspected at print scale |
| pushed | `agent/daily-trade-reports` -> `origin` | the fix as `ce0d96c2`, this record after it; `git ls-remote` agrees with the local tip |
| deployed | `scripts\build-trade-review-pdf.js` copied to `C:\live-trading\runtime\scripts\` | host sha256 **`9861098c340fc3e86a250378c6132f81933166ec473a1df11cf7fafb36b1d9b5`**, identical to this commit's file; `node --check` exit 0; the file it replaced (the revised builder, `bc3ddceb...`) kept beside it as `build-trade-review-pdf.pre-ce0d96c2.js`, and the older one as `build-trade-review-pdf.pre-97d7fcb1.js` |
| not sent | no mail, no new delivery record | `reports\trade-review\2026-12-04\delivered-revision\` and the day's own `deliveries.jsonl` are as they were; the PDF a reader was sent is not this rebuild |
| not merged | `agent/daily-trade-reports` is pushed; `main` (`7e2a8992`) is untouched | `git merge-base --is-ancestor main agent/daily-trade-reports` exits 1 |
| tonight's run | unchanged | `TradeReviewDaily` still runs the same wrapper, the same quarter-hourly cadence and the same arguments (last run 2026-12-05 17:46, result 0; next 18:01 host time), and will print with the deployed builder |

Two things a reader should not have to infer:

1. **The branch is deployed but not merged.** The host runs `agent/daily-trade-reports`' file as a plain copy, so the
   reporting line reaches the host without any merge into `main`, and `main` still does not contain the reporting line
   at all.
2. **The delivered revision was not re-sent.** The fix reaches a reader for the first time in the 2026-12-05 review at
   21:00 London; the 4 December revised PDF that was emailed keeps the two collisions it was sent with.

`reports\trade-review\2026-12-04\inputs\MANIFEST.md` §9 carries the long form: what was wrong, what changed, the
counts (172 leg badges, 68 of them callouts), every scan and the PDF's own hash. `/reports/` is gitignored by design,
so that record lives on this PC rather than in a commit.



## The redesign (2026-12-05): the numbers on the right, two windows under each chart, labels in the margins

The trade pages were rebuilt to the owner's design brief, on the same frozen 4 December inputs, and printed
again as a **separate file** - `after/trade-review-2026-12-04-redesign.*`. The delivered report and the emailed revision
are untouched, and nothing was sent.

| what was asked | what the page now does |
| --- | --- |
| numbered explanations on the right | 1, 2 and 3 are explained in the facts column as ringed badges matching the chart, each naming the bar and close it marks, and a separate block states what established the setup, what triggered the signal, and when the limit was placed and the trade filled. The three numbers keep their true meaning (held, left, reclaimed); placement and fill are their own events. |
| two detail charts under the main one | every trade carries an **entry detail** centred on the fill and a **stop/exit detail** centred on the exit, ten M5 candles either side of the event, drawn from the same published series, with the trigger level, the stop levels in force, the changes recorded in that window and the signal where it falls. A position the cutoff caught gets the last ten candles under its stop, labelled "Still open at cutoff". |
| labels in white space | every label sits in a reserved margin band outside the candles, joined to its exact point by a short leader and a dot; nothing is printed over a candle or over another label. The coordinates did not move - only the labels did. |
| the stop in red | the stepped stop is red and dashed (`9 4`) on the main chart and in both windows, with its recorded prices and instants unchanged. No long stop-movement log; the facts state the count, the first level and the last. |
| FTMO 2 halfway levels | both grids are drawn and named - marked lines solid, halfway lines dashed, the trade's own line heavier - and the trade is read on the grid its lane actually trades. |
| order | model -> instrument -> entry time -> ticket, with the index in the same order, an instrument heading per group and each trade's own page number. |

**Seven FTMO 2 tickets are read on the halfway line they were triggered on**, where the previous presentation tied them to
a marked line 700+ points away; two of them therefore change from `NOT COMPLETE` to `COMPLETE`. Every one is listed in
`reports\trade-review\2026-12-04\inputs\MANIFEST.md` §10.2, and no ticket, count, price or net moves anywhere.

| step | what | proof |
| --- | --- | --- |
| the fix | the builder reads each lane on its own grid (`lib/l2l_strategy.gridLevels`), keeps every label in a margin band, draws the two windows, and orders the pages | presentation only, apart from the seven levels in 10.2 |
| tested | `node --test tests/trade_review_pdf.test.js` | **42 pass, 0 fail** (5 added: the grid, the two windows, the tail window, the ordering, the index references) |
| guarded | `_tools/compare-cases.js` against the delivered revision, ticket by ticket | 698 differences - 8 provenance, 525 presentation, **165 restated fields on 7 named tickets** - **0 FAILED** |
| rebuilt | the 4 December window, from the same seven frozen inputs, into `after/` | **64 pages**, 1,834,718 bytes, sha256 `94d4d26d...` (HTML `b60e9d01...`, JSON `cc3c093e...`) |
| scanned | 180 charts, every index row, every page | chart audit 0 problems, 0 labels dropped, 0 pages over the sheet, 60/60 index page references correct, ordering 0 problems |
| deployed | `scripts\build-trade-review-pdf.js` copied to `C:\live-trading\runtime\scripts\` | host sha256 **`398ed6eced23f59277dfb5a36415b30e141cc0e8526e1dc09bb2fed6863ee4d9`** (272,020 bytes), byte-identical to the file reviewed here; `git hash-object` of that file is blob `8ecbeead5343e0a563755c6d94533ea9e0032255`, which is what the commit stores (git normalises this repository's CRLF working tree on the way in, for every file). `node --check` on the host exits 0. The file it replaced (the marker-fix builder, `9861098c...`) is kept as `build-trade-review-pdf.pre-398ed6ec.js` |
| not sent | no mail, no new delivery record | both `deliveries.jsonl` files and `delivered-revision/` are as they were; the 4 December PDFs a reader already has are not replaced |
| not merged | `agent/daily-trade-reports` is pushed; `main` is untouched by this work | `git merge-base --is-ancestor main agent/daily-trade-reports` exits 1 - **deployed, not merged**. `main` has moved on its own since this branch was cut (another agent's live-trading commit, `32930a43` when this was written); nothing of it was merged here, and nothing of this was merged there |
| the schedule | untouched | `TradeReviewDaily` still runs the same wrapper at the same quarter-hourly cadence (next run 19:46 host time), and will print with the deployed builder from the 2026-12-05 window on |

The redesigned 4 December PDF is open on this PC at
`D:\trading-agent-trade-reports\reports\trade-review\2026-12-04\after\trade-review-2026-12-04-redesign.pdf`.

## The 8 December night: the leaders that came back sideways, and what holds them now

The 8 December review was mailed at 21:01 with some event labels stacked at the side of their chart on two-segment elbows,
not on the vertical leaders the pages were redesigned around. **The renderer had not regressed.** The builder on the host
was `398ED6EC` - 272,020 bytes - and those bytes are commit `327c1840`'s builder (2026-12-05) with CRLF endings: the blob is
267,625 bytes, and one CR per LF gives 272,020 and that sha256. The wrapper beside it, `4E5BE47D` at 14,611 bytes, is
`b1606dea`'s (2026-12-02) by the same arithmetic. So the host held the files last copied to it on 5 and 2 December, and its
own comment describes the elbow that builder draws; the vertical-leader renderer, the marks and the audit were written here
after that, and the marks, audit and template stamp were still working-tree changes at 21:01. Nothing compared what ran with
what this branch reviewed. Deployment drift, presenting as a drawing bug - so the fix is three gates and a correction, not a
renderer change.

**Registering a review is now a claim that can fail.** `data-kind="callout"/"leader"` marks every event label and leader,
`auditAnnotations(html)` audits each chart for stacked labels, non-vertical leaders, a leader off its event's x, an
unmatched label or leader, an event word inside the plot, and a dropped label, and `BUILD_TEMPLATE_VERSION` is stamped on
every page and into `<base>-annotations.json`. The builder refuses to print a document that fails; the wrapper refuses to
write `.delivered-<slot>` unless that record says `ok` and names the approved template. `TRADE_REVIEW_SELFTEST_SIDE_STACK=1`
injects the fault on purpose so the refusal itself is tested.

| step | what | proof |
| --- | --- | --- |
| the fault | the host ran the files last copied to it, on 5 and 2 December | host builder `398ED6ECED23`, 272,020 bytes, 4,395 lines = commit `327c1840`'s builder (blob `8ecbeead`, 267,625) with CRLF endings; wrapper `4E5BE47D6E09`, 14,611 = `b1606dea`'s (blob `1c58cb21`, 14,381); in both, `data-kind` 0, `auditAnnotations` 0, `BUILD_TEMPLATE_VERSION` 0, and the builder's own comment: *"A label is joined to its own point by an elbow"* |
| fixed | marks, `auditAnnotations`, template version, the builder and wrapper gates, `readGitHead` | `tests/trade_review_pdf.test.js` |
| committed | `f767ec40` - *trade-review: an event label on its own vertical leader, and a build that audits before it prints* | 5 files, +695/-40; builder blob `31497930` and wrapper blob `a0d579c4`, the same bytes the host now holds |
| pushed | `agent/daily-trade-reports` -> `origin` | `git ls-remote` reads `f767ec40...` for the branch; `main` still does not carry the review |
| tested | `node --test tests/trade_review_pdf.test.js tests/trade_review_periods.test.js tests/recover_trade_history.test.js` | **115 pass, 0 fail** |
| deployed | builder and wrapper to `C:\live-trading\runtime\scripts\` | `571ceecf6ded...` (560,083 bytes) and `38e6bac0e02d...` (18,655 bytes); what they replaced is kept in `.local\tmp\backup-trade-review-20261208-213335\` - builder `398ED6ECED23` (272,020), wrapper `4E5BE47D6E09` (14,611) and mail client `40D046EF3ED1` (8,796) - the 21:33 pair in `backup-trade-review-20261208T2140Z\`, and the builder also pulled here to `.local\tmp\host\build-trade-review-pdf.js` |
| the host build guard | `C:\live-trading\logs\build-host.ps1` holds the four deployed review files across its `9bbae55a` checkout and restores them | `DC994D8B800A2372...`; previous kept as `build-host.ps1.20261208T2145Z.bak`; dry run reports `review pipeline intact: builder 571CEECF6DED, wrapper 38E6BAC0E02D` |
| rebuilt | the 8 December window, as SYSTEM, no `-Send` | exit 0; `39 charts, 0 problems`; every page's labels and leaders counted equal; four pages rendered and inspected |
| corrected and sent | `trade-review-2026-12-08-corrected.pdf` under key `corrected-2026-12-08` | 502,453 bytes, sha256 `58b5ebc6...`, message `1a2579c0a2a8dd3e`, delivered `2026-12-08T21:42:54Z` to a17@live.co.uk; pulled back and hashed again here - identical - with its `-annotations.json` (`39 charts, ok: true`, builder `571ceecf...`, commit `411d141a3f19`) and its own line in `deliveries.jsonl` |
| not touched | the day's own delivery | `trade-review-2026-12-08.pdf` / `.html` / `.json` and `.delivered-2026-12-08` are byte-identical before and after; the correction has its own marker and its own `deliveries.jsonl` line |
| not re-assessed | every ticket, count and closed figure | 11 closed, 2 open at the cutoff, -40.50 USD, -8.49R; the only moved figure is the open pair - `Unavailable` in the rebuild against `+23.06` in the 21:01 copy - and the cover says so |
| not merged | `agent/daily-trade-reports` only | `main` untouched; the host runs a copy, as before |
| the schedule | unchanged | `TradeReviewDaily` still runs the same wrapper, cadence and arguments - every quarter hour, doing the work after 21:00 only on a day with no delivered marker, so its 21:46 run after the correction wrote nothing; tonight's window runs on the deployed builder |
| the host's own build task | `LiveTradingHostBuild`, untouched, now guarded | SYSTEM at highest, one time boundary `2026-11-02T00:00:00` with **no repetition**: last run 2026-11-02 18:00:15 result 0, no next run, so it only fires by hand - and if it does, the guard holds and restores the four files |

Two things a reader should not have to infer. **A pinned checkout can delete the pipeline:** `9bbae55a` predates the review
entirely, so the build stage's own checkout removes the builder and the wrapper from the tree it just checked out - the new
guard holds the four files outside it and refuses to report success unless they come back and still carry the gates.
**And the correction is a second copy, not a replacement:** the file the reader received at 21:01 is still the file on disk
beside its marker, and the corrected one is distinguishable by name, subject, slot and note.

A third, because it is the one claim worth being able to re-make: **what now runs on the host is this branch's own bytes.**
The same arithmetic that identified the stale pair identifies the fresh one - `f767ec40`'s builder blob is 551,686 bytes and
renders to 560,083 with one CR per LF (8,397 of them), sha256 `571CEECF6DED`, and its wrapper blob 18,375 renders to 18,655
(280), `38E6BAC0E02D` - so the deployed files and the reviewable commit are the same bytes, and the guard's report, the
nightly log's `sha256` and `git cat-file blob` all name one thing.


## The 9 December rebuild, on 2026-12-10: the periods the rule withheld, and the record they now count

The 9 December review went out with the day stated and **R withheld for the week, the month and the rolling 30 days**,
naming 31 earlier copies. Two causes, both fixed here: a relay gap was counted against every period at once, and the
pipeline read no recovered history, so the rolling 30 days was a snapshot's fourteen days counted as thirty. The review
was then rebuilt on the host from the publisher's own record and **not sent**.

| step | what | proof |
| --- | --- | --- |
| the rule | a gap belongs to the period its copy **closed** in, not to every period | `relayHistoryRows` writes `closed_ms` beside each gap and `relayGapsInPeriod` asks a period which holes are its own, keeping every hole whose close has no instant (conservative); a period states R where its own holes are zero |
| verified on real data | the 6 December record, whose page had stated the same reason | the deployed rule reads 29 holes for the week, 29 for the month and 29 for the rolling 30 days; the new build reads **12**, **11** and **29** - unchanged where every hole closed inside the window, which is the point |
| the pipeline | `run-trade-review-daily.ps1` recovers each lane's 30 days from the publisher's commits, then passes `--history-dir` | `recovered history: reading …`, `recovered history: 3 lane records`, the builder's line carrying `--history-dir`, `exit 0` - all from the SYSTEM run of the 9 December window |
| two bugs the smoke test caught | a run before the cutoff passed `--cutoff` later than `--until`, which node refused and `$ErrorActionPreference=Stop` turned into a dead run before the build; and one lane's stderr ended the whole review | the pre-cutoff run now writes a stated note and passes no `--history-dir`; each lane's recovery is inside its own `try`/`catch`, and a lane that fails is logged as `FAIL recovered history for <lane>` while the rest continue; nothing written means `$historyDir = $null` |
| the state is an input | a relay copy is rated against the stop its source ticket was accepted with, and the trader's placement rows are the evidence | the same nine files **without** `--state`: the relay withholds the week (1 copy untied), the month (13) and the rolling 30 days (31), and the four-account table states R for the day alone. **With** it: the relay states −1.01R day, −1.15R week, −7.66R month, and only the rolling 30 days withholds, naming **6** |
| the freeze | the publisher's git, each file as the last commit at or before **2026-12-09T21:02:00Z** - the instant the delivered run's own log records it reading the 21:00:21Z publish | six files with their commits and hashes, plus the state file, in `reports/trade-review/2026-12-09/inputs/MANIFEST.md`; frozen at 21:00:00Z exactly, the freeze picks the 20:30 publish instead |
| the recovered history | 30 days per lane, reads carried past the cutoff while executions stop at it | `ftmo-1` 123 closes, `ftmo-2` 157, `ftmo-3` 194; 34 reads each; coverage to 2026-12-09T22:40Z with no hole between the reads |
| the rebuild | run on the host, no mail | day unchanged at 16 closed / −28.61 / −0.28R / 50%; **week −18.72R**, **month −24.45R** (both withheld before); rolling 30 days now counts **552 closes, −161.58** instead of 318 closes, −467.23, and still withholds R with 6 copies untied |
| reproducible | the same inputs, here, from the manifest's own command | the local build's period rows are identical to the host build's, compared row for row; the PDF is 25 pages, with the HTML, JSON, CSV and annotation audit beside it |
| deployed | builder, wrapper and recovery script in `C:\live-trading\runtime\scripts\` | `7FA8B80669A6…` (561,761), `3079D5B1FEE1…` (26,710) and `B6AF2660…` (33,511) - byte-identical to this branch; the files they replaced are in `.local\tmp\backup-trade-review-20261210T2115Z` |
| committed | `5f5bb6c1` - *trade-review: a relay's gap belongs to the period the copy closed in, and the wrapper recovers before it builds* | `git rev-parse HEAD:scripts/…` equals `git hash-object scripts/…` for all three files, so the deployed bytes and the commit are one thing; pushed to `origin`, `git ls-remote` reads `5f5bb6c1bbfc…` |
| tested | the three review suites | **116 pass, 0 fail**; `node --check` exit 0 on both JS files, `Parser::ParseFile` 0 errors on the wrapper |
| the host's own fault | `fatal: detected dubious ownership in repository at 'C:/live-trading/publisher'` | the clone is Administrator's and the task runs as SYSTEM, so Git refused it and no lane could be recovered; fixed in SYSTEM's config, not the repository's: `git config --system --add safe.directory C:/live-trading/publisher` |
| not sent | no mail from any run | the delivered folder's newest write is still 2026-12-09T21:01:19Z, `deliveries.jsonl` has no new line, and no `.eml` exists under `C:\live-trading` from the last 36 hours; the PDF the reader received is unchanged beside its marker |
| not merged | `agent/daily-trade-reports` only | `main` untouched; the host runs a copy, as before |
| the schedule | unchanged | `TradeReviewDaily` runs the same wrapper at the same cadence, so from tonight's 21:00 run the week, the month and the rolling 30 days are counted from recovered history, and a run before 21:00 says in its log why it did not |
| left alone | `package-lock.json` | untracked before this work and untracked after it; no other agent's file was staged |

Two facts worth keeping. **The six copies are not a defect to be closed by inference:** they were placed on the
destination before the copier started mapping, so no source ticket exists to carry their stop - they keep their cash,
their count and their win rate, state no R, and the page names them, which is the same rule the period table applies to
everything else. **And the rolling 30 days did not grow because the rule loosened:** it grew because the period is 30
days and a snapshot holds 14 - 552 closes against the delivered 318, with R still withheld for the six.




## The rows between the reviews: a five-minute capture, an archive outside the temporary tree, and the builder's provenance corrected

The evening snapshot was the only retention there was, and it cannot keep what a ring buffer rolls away at 09:00. Three
things changed on 2026-12-10, and one earlier claim was withdrawn.

| question | answer | proof |
| --- | --- | --- |
| the cadence, and why it is enough | `scripts/capture-trade-review-state.js` runs every **five minutes**, the producers' own tick (`LiveTradingLane-*`, `LiveTradingTraderTick-*`: PT5M), from its own task `TradeReviewCapture` - beside the evening build, never inside it | measured on the host at 19:09Z: the busiest slice is FTMO 3's `placements`, 200 distinct over 362 hours (about 13 events a day, one every 108 minutes), so a 200-row buffer turns over in roughly a fortnight and a five-minute read sees 0-2 rows. An event could only be rolled away unseen if 200 arrived inside one interval - some forty times that slice's whole daily rate - and the journal check would name it if they did |
| the durable half | each lane's trader already appends one JSON line per action to `tmp\live-trading-orders.log` and never rewrites it; the capture copies its new bytes by offset and records every chunk's range and sha256 | whole files copied from byte 0 at 19:25-19:27Z: ftmo-1 7,955,319 B (249 open / 242 modify / 521 cancel / 486 close), ftmo-2 6,243,545 B, ftmo-3 6,493,931 B; re-read chunk by chunk: 0 holes, 0 hash mismatches, ranges adding up to each file's length |
| where the archive is | `C:\live-trading\trade-review-archive` - outside the checkout's `.local\tmp`, ACL `SYSTEM` and `Administrators` full control only, inheritance removed; the evening wrapper defaults to it and logs `retention archive: C:\live-trading\trade-review-archive` | 12 existing snapshots (4 per lane) copied in byte for byte with each source sha256 recomputed: 12/12 identical, source folder untouched; 29.4 MB after the first captures |
| off-host protection | **absent, stated** - no backup destination exists on this host (`C:\live-trading\backups` was created for the code backups only), so a host loss takes the archive with it | checked for a backup/archive/restic/borg folder and for a backup task: none |
| per-account capture | all three lanes, each from its own tree: ftmo-1 `C:\live-trading\runtime\tmp`, ftmo-2 `C:\ftmo2\tmp`, ftmo-3 `C:\ftmo3\tmp` | run 1 (19:25:54Z) reported ftmo-1 "no state file" because the lanes file's `.` resolves to the *publisher* checkout; fixed by naming the own lane's files on the task, and run 3 (19:27:38Z) captured ftmo-1 placements 200 rows / 194 events, moves 200 / 200, cancellations 200 / 15, closes 200 / 2 |
| restart, and no duplicate | a second process eight seconds later added **0 events and 0 journal bytes**; run again with its index deleted, it rebuilt from the log instead of duplicating into it | per lane, `events.jsonl` lines = distinct identities = `status.events_archived` (ftmo-1 411, ftmo-2 314, ftmo-3 429), and the five capture records' `new_events` sum to the same numbers |
| what it reports | `buffer_rollover`, `buffer_lost_overlap` (a journalled action with no state row), `timestamp_regression`, `producer_reset`, `state_reverted`, `stale_input`, `state_idle`, `capture_gap`, `state_absent`/`state_unreadable`/`state_malformed`, `journal_absent`/`journal_reset`/`journal_unreadable`, `lane_folder_missing`, `relay_unreadable`/`relay_malformed` | across five host runs the only finding was `state_idle` (info): the traders journal every tick but rewrite the state file only when their state changes, so the first version's "stale" verdict on a 26-minute-old state file was wrong and was replaced - staleness is now the journal's last line |
| completeness is not inferred from silence | `status.json` carries `completeness.per_lane`: the instant each lane's evidence begins, the journal bytes archived, and what it cannot cover | the block says, per lane, that rows already rolled away before the first capture and journal bytes the trader's file no longer holds are outside the evidence |
| the relay's own evidence | its document is copied whole when its bytes change (174,083 B, sha256 `1886d35591ac...`, with the publisher's commit read from its checkout), and each copy's original-risk inputs are written once: 101 rows, **18 stating no stop**, 3 closed trades with no mapping | absent fields are recorded as absent (`fields_absent`), no amendment history is written for any copy, and the 101 rows are unchanged on a re-read of the same document |
| the builder that drew the delivered 9 December review | `f767ec40`'s blob `31497930` (551,686 B, LF) stored with CRLF: 560,083 B, 8,397 CRs, sha256 `571CEECF6DED...` - **a commit, one revision back** | the content comparison in `reports/trade-review/2026-12-09/rebuild-r4/evidence/builder-provenance.txt`; "uncommitted/unknown builder" and "r4 is the first committed renderer" are both withdrawn there, and the raw sha256 and the blob ids are labelled separately |
| what the send gate really enforces | the approved template name plus the builder's own audit - **not** a pinned builder hash | `...\rebuild-r4\evidence\send-guard.txt`: the gate reads `<stem>-annotations.json`, requires `ok` and `template_version`, logs the builder's digest, and compares it with nothing |
| the evening schedule | unchanged | `TradeReviewDaily` still PT15M, SYSTEM, Highest, `-Send`, next run 19:31Z; the build-only verification run passed `-Force` and sent nothing |
| the files deployed | capture script, capture wrapper, retention script and the daily wrapper to `C:\live-trading\runtime\scripts\` | `654ED2322111...` (56,211 B), `27E5D7BF3186...` (5,563 B), `3E0BBE20FF5E...` (17,540 B), `15955647A89F...` (34,946 B); `node --check` 0 on both JS files, `Parser::ParseFile` 0 errors on both wrappers; the files they replaced are in `C:\live-trading\backups\trade-review-20261210T192459Z` |
| the build guard | now holds **seven** review files, the capture script and its wrapper added | `C:\live-trading\logs\build-host.ps1` sha256 `7a2a195d35ec...`, backup `build-host.ps1.20261210T192531Z.bak`, 7 entries and all 7 present |
| committed and pushed | `01743f4be` - *trade-review: capture the reporting rows every five minutes, and keep them outside the temporary tree* (6 files, +1,759/-3) | the deployed files are this commit's bytes (`654ED2322111`, `27E5D7BF3186`, `3E0BBE20FF5E`, `15955647A89F`); `git ls-remote origin agent/daily-trade-reports` read `01743f4becf0...`; this note is a later commit on the same branch |
| where the corrected notes live | `reports/` is gitignored (`/reports/`), so `rebuild-r4`'s corrected README and its three new evidence files are in the folder, not in the repository | the folder's own `SHA256SUMS.txt` covers 28 files and every sum was re-verified; the repository carries the capture script, its wrapper, the retention change, the tests and this table |
| nothing sent | no mail and no delivery marker from any run | `deliveries.jsonl`'s last line was still 2026-12-09T21:01:19Z at 19:31Z, no `.delivered-2026-12-10` existed, no new `.eml` |
| committed and pushed (the chart fix) | `65a427269` - *trade-review: place a guide's multiple after every mark, so it cannot be printed over one*, then `51da358b1` - *trade-review: a guide's multiple is never dropped for want of room in a short span* | the deployed builder is the second commit's bytes: host sha256 `AF38F2E2D77A...`, 627,591 B, `node --check` 0; `git ls-remote origin agent/daily-trade-reports` reads `51da358b1cdb...` |
| and then the evening delivered | the 21:16Z catch-up, running as SYSTEM with its own `-Send`, drew the day's 126 charts clean and posted it | PDF 1,384,735 B `382A6A587BFE...`, one attempt, message id `1a261d0fdcc1f7d9` to a17@live.co.uk, `.delivered-2026-12-10` at 21:16:56Z; the no-send SYSTEM proof runs wrote only their own `.built-` markers and no mail |
| what the delivered PDF is short of | 19 guide multiples on 7 of its 126 charts (10, 37, 40, 43, 52, 55, 91): it was rendered at 21:16:43Z by the intermediate `87435103C50E...`, before the narrow-span half of the fix | measured label by label against the refused build: the delivered document is missing exactly those 19 and nothing else; the deployed `AF38F2E2D77A...` draws 172 guide lines with 172 multiples, so no later night is short. It was **not** re-sent - one report an evening and no duplicates - and the documented `-Revised -Name ... -MailKey ...` route is written out in `docs/live-trading/TRADE_REVIEW_DAILY.md` for the owner to choose |

**The defect found while verifying, fixed the same evening.** The 19:31Z build-only SYSTEM run resolved all three lanes from the
new archive and read their retained state, then the builder's own chart audit refused today's window: `chart 94: "1R" is
printed over a mark at 443,295`, 123 charts, exit 1, no marker, no mail. The same build with the live state files alone and no
archive reproduced it (the 21:01Z catch-up failed again, at 376,278), so it was a pre-existing layout defect on a dense day and
not a consequence of the retained rows: a guide's multiple was placed while its line was drawn, before the callouts that draw
the dots it must not cover. It was fixed the same evening - the multiple is now queued and placed after every mark, along its
own line inside the beige span and, where the span is narrower than the word, past the end of that line - in two commits,
`65a427269` and `51da358b1`, and the deployed builder is now `AF38F2E2D77A...` (627,591 B), with the pre-fix and intermediate
bytes kept in `C:\live-trading\backups\trade-review-20261210T211406Z`. The 21:16Z catch-up then drew the day's 126 charts
clean and delivered it (PDF `382A6A587BFE...`, 1,384,735 B, message id `1a261d0fdcc1f7d9`, `.delivered-2026-12-10` written), and
two SYSTEM no-send runs of the same route proved the build without writing a delivery marker or mailing anything. The fix, the
affected position, the before/after drawings and the one thing the delivered PDF is short of are in
`docs/live-trading/TRADE_REVIEW_DAILY.md` (*The 10 December failure*) and in `reports\trade-review\2026-12-10\evidence\`
(`chart-94.txt`, `system-verify.txt`, `delivery.txt`, `preserve-guard.txt`, `shots\`). Nothing about `rebuild-r4` changes because
of it.



## The 9 December revision r5, on 2026-12-23: the per-pair win rate, model by model, and one rate worded one way

The owner read the revised 9 December presentation and asked for the per-pair win rate, over every period, for the
accounts together and each alone. `rebuild-r5` adds that as the last page and settles a second thing while it does:
the rate had been printed two ways in one document - to a decimal in the appendix and the mail, to the whole percent on
the cover, the model pages, the instrument tables and the account cards. Nothing was re-assessed: the ledger CSV is r4's
own bytes.

| step | what | proof |
| --- | --- | --- |
| the page | page 26 is the appendix, headed `Appendix` and subtitled `the per-pair win rate, model by model` | five tables - the accounts together, then FTMO 1, FTMO 2, FTMO 3 and the cTrader relay - four pairs each (EURUSD, NASDAQ / US100, Gold / XAUUSD, Bitcoin / BTCUSD) across Daily / WTD / MTD / Rolling 30 days / Lifetime; every cell is the rate **with the counts it was counted over** (`37.3% (19/51)`), a dash is a pair that closed nothing, and the foot of each table, `All closed trades`, is the period's own rate - the figure the cover and the model pages print |
| one rate, one wording | `lib/trade_review_periods.js` now splits the shared formatter in two: `winRatePercent(wins, closed)` for a cell whose own columns already print the counts, `winRateText(wins, closed)` for the rate with them | the four sites that rounded to the whole percent (the cover's period table, the account cards, the mail's account line and account block) are set from `winRatePercent`; the document reads 37.3%, 31.3% and 28.4% on the cover, each model's page, the instrument rate column, the account cards, the appendix and the mail alike, and a whole rate carries no `.0` (50%, 100%, 25%); `50% (8/16)` on the cover as before |
| lifetime a fifth period | in the cover's table, every account's and every model's own table, the appendix and the mail | 552 closes from 2026-11-09 05:36Z to the cutoff, -161.58 USD, Net R Unavailable (the six relay copies), 28.4% (157/552) - the same 552 the rolling 30 days counts on this window, which the page dates so the two cannot be read as two periods |
| machine-readable | `summary.pair_tables` in the case JSON | the appendix's own object: five scopes x four pairs plus the five periods, each cell carrying `closed`, `wins`, `losses`, `breakevens`, `stated`, `rated` and `text`; verified present for every scope, with no unstated cell on this window |
| nothing re-assessed | every ticket, count and sum | `trade-review-2026-12-09-ledger.csv` is r4's own bytes, `b276aca81379...` 218,989 B; 16 closed, 1 open at the cutoff, 0 placed early, 1 incomplete, -28.61 USD, -0.28R, 50% (8/16) |
| the page fits | the lifetime row and the wider decimal cells made a model's stacked panel taller | the style was trimmed (stacked panel margin, instrument row padding), not the content; inspected page by page, the settled build reads `pages: 26`, its last page is the appendix's and its fit check is `'taller than the page': false`; against r4's 25 pages, the appendix bound last |
| built | `node scripts/build-trade-review-pdf.js --date 2026-12-09 ... --revised --revision-note "<note>" --subject "Corrected: Trade review 2026-12-09: 16 closed, 1 open at cutoff, 0 placed early, 1 incomplete" --mail-key rebuild-r5 --out reports/trade-review/2026-12-09/rebuild-r5` | exit 0; `annotations: 48 charts, 0 problems`; builder `921635a83d57...` (665,446 B) against head `f536ee7404ff` with the working blob `b3a441aabc2a...` against the commit's `77bafd2353d2...`, both recorded in the annotations file - the builder that drew r5 is the working tree's |
| tested | the three review suites | `node --test tests/trade_review_periods.test.js tests/trade_review_connections.test.js tests/trade_review_pdf.test.js` **143 pass, 0 fail**; `node -c` exit 0; the new assertions are the two formatters agreeing, the cover's rate equalling the appendix's total row for the same period, the appendix's columns, cells, totals and notes, and the mail's per-pair lines |
| hashed | `reports\trade-review\2026-12-09\rebuild-r5\SHA256SUMS.txt`, six files with the README | pdf `78e54771127a62bf...` 674,417 B, html `cf1d5916b814...` 973,615 B, json `9bbb25918f18...` 2,839,790 B, ledger `b276aca81379...` 218,989 B, annotations `810760dcc482...` 965 B, README `e03131d73db5...` 13,191 B; all six sums re-read against the files and agreeing |
| not sent | no mail left this host, from any run | no `TRADE_REVIEW_SMTP_*` and no `TRADE_REVIEW_N8N_*` here, so the send path answers `mail is not configured ... nothing was sent`; `--send --dry-run --out .local\tmp\r5-mail` wrote the exact message it would have carried - `.eml` 979,315 B, `email.html` 34,574 B, the `Corrected:` subject, the revision sentence at its head and the five `Per-pair win rate` blocks (one per scope, a line per period) - and sent nothing |
| the host must send it, and it cannot yet draw it | the deployed builder is `AF38F2E2D77A...` (627,591 B, 2026-12-10) and `C:\live-trading\runtime\lib\trade_review_periods.js` is `b111c690...`; both predate this revision, and r5's builder also requires `lib/trade_review_connections.js`, which is new and untracked | **nothing was deployed tonight**: a `-Send` run on the host as it stands would rebuild the r4-era document. Two ways, both the owner's: copy the working tree's `scripts/build-trade-review-pdf.js` (`921635a83d57...`, 665,446 B), `lib/trade_review_periods.js` (`87f8a4a1ecb2...`, 44,981 B) and `lib/trade_review_connections.js` (`54e55819cd1f...`, 25,501 B) - and `scripts/run-trade-review-daily.ps1` (`520b412c8f87...`, 40,701 B) unless the host's wrapper already takes `-Revised -Subject -MailKey -Note` - to `C:\live-trading\runtime\`, then `run-trade-review-daily.ps1 -Date 2026-12-09 -Force -Send -Revised -Subject "Corrected: Trade review 2026-12-09: 16 closed, 1 open at cutoff, 0 placed early, 1 incomplete" -MailKey rebuild-r5 -Note "<the r5 note>" -Out <a folder of its own>`; or pull this folder's PDF and mail it under the same subject and slot |
| what the PDF cannot be | byte-reproducible between runs | four identical builds gave pdf 674,396 / 674,407 / 674,417 / 674,419 B and json 2,801,537 / 2,801,636 / 2,839,790 B; one settled build is the one hashed and recorded above, and it was not re-hashed after a later dry run |
| where the notes live | `reports\trade-review\2026-12-09\rebuild-r5\README.md` and `SHA256SUMS.txt`; `rebuild-r4` and its evidence untouched | `/reports/` is gitignored, so the folder is the record; the working-tree changes are `lib/trade_review_periods.js`, `scripts/build-trade-review-pdf.js`, `tests/trade_review_periods.test.js`, `tests/trade_review_pdf.test.js`, `scripts/run-trade-review-daily.ps1` and this note - nothing committed, nothing stashed, `package-lock.json` left as it was |
| still unresolved | the limits are r4's and none is closed by this revision | the six relay copies that state no original risk (no `mappings[].stop_price`, no `source_ticket`), the relay's rolling 30 days 0.06 away for position 61743714 (`coverage.verified` false, commission revised at 21:10), and one FTMO 3 placement the ring buffer rolled away (201 events against 200 rows) with no fill of its own |

Two things a reader should not have to infer. **The last page cannot disagree with the pages before it, because it is
the same arithmetic:** every cell is built once, in `lib/trade_review_periods.js`, from the instrument tallies the
model pages already print, the foot of each table is its own rows added up, and a test asserts the cover's rate equals
the appendix's total row for the same period, word for word - `50% (8/16)`, `37.3% (19/51)`, `31.3% (72/230)`,
`28.4% (157/552)`, lifetime the same `28.4% (157/552)`. **And a corrected copy is a second copy:** the file delivered on
9 December, its marker and its line in `deliveries.jsonl` are untouched, r4 is untouched beside r5, and the corrected
message is distinguishable by name, subject, slot `rebuild-r5` and its own note.

A third, because it is the one thing left for a hand: **the message is assembled and not sent, and the host cannot yet
draw it.** r5 was built here from the working tree, nothing has been deployed to `C:\live-trading\runtime`, and the
builder deployed there (`AF38F2E2D77A...`, 2026-12-10) knows nothing of the appendix, the lifetime row or the unified
rate. Sending is the owner's call and needs either the three files copied to the host first or this folder's PDF
mailed under the same `Corrected:` subject and slot.


## 2026-12-26: the mail the owner asked for, deployed, and the corrected 9 December review sent once

The owner read the nightly's mail (the 2026-12-25 message) and asked for four things: underlined larger section headings,
bold key figures, short bullets for the highlights, and `Win rate by pair` immediately below the four figures and before
the account cards - one row per pair, columns WTD / MTD / rolling 30 days / lifetime, each cell the rate with the wins and
closes it was counted over, the combined rate from pooled counts. He also asked for the corrected 9 December review to be
rebuilt and re-sent once if it had never gone out. It had never gone out.

| step | what | proof |
| --- | --- | --- |
| the mail body | `emailHtml()`/`emailText()` re-ordered: connection alert first (above the kicker), the four figures, `Highlights`, `Win rate by pair`, the period blocks, `By account`, the cards | `scripts\build-trade-review-pdf.js`; the order is asserted by `indexOf` in the tests |
| headings and bullets | one `sectionHeading()` at `font:700 13px/1.45`, `text-decoration:underline`, `text-underline-offset:4px` (was a 10 px, 400-weight kicker); six `&bull;` highlights from `emailHighlightItems()` with key figures in `<b style="color:#171612;">` | 4 `text-decoration:underline` in the body, one per heading |
| the per-pair table | `emailPairScopes()` returns rows of pairs: five scopes in the cover's order, `WTD`, `MTD`, `Rolling 30 days`, `Lifetime`, the rate bold over its counts (`29.6%` / `(8/27)`), `All closed trades` as the foot, an unstated period as a sentence under its table. The day is not a column - it is the `Pairs today:` bullet | `table-layout:fixed`, 31% + 4 x 17.25%; 375 px: `scrollWidth` 375 = 375, 0 clipped cells |
| the combined rate | the foot of the combined table is the accounts' wins over the accounts' closes (9 Dec: 37.3% (19/51), 31.3% (72/230), 28.4% (157/552)); averaging the four accounts' rates would print 31.1% / 30.4% / 27.9% | a test on a two-account fixture asserts 75% (3/4) pooled against 83.4% averaged |
| tested | the six review suites | **167 pass, 0 fail**; three mail tests replace the one that asserted the turned table |
| committed | `cfa18d8af` - *trade-review: r5, the connection alert, and the mail the owner asked for - deployed, and the corrected 9 December review sent* | 10 files, +6,163/-3,398; `git rev-parse HEAD:<file>` equals `git hash-object <file>` for all five deployed files, so the commit and the host's bytes are one thing; pushed to `origin`, `git ls-remote` reads `cfa18d8af7db6` |
| deployed | five files to `C:\live-trading\runtime\`, hashes checked there | builder `5860661684d9...` (676,309 B), wrapper `520b412c8f87...` (40,701), `scripts\recover-connection-history.js` `5023938c738b...` (15,124), `lib\trade_review_periods.js` `87f8a4a1ecb2...` (44,981), `lib\trade_review_connections.js` `54e55819cd1f...` (25,501); replaced files in `.local\tmp\backup-trade-review-20261226T1200Z\`; `node --check` 0, wrapper parses clean |
| the nightly | unchanged action, new bytes | `TradeReviewDaily` still runs `run-trade-review-daily.ps1 -Send -Levels ... -Lanes ... -LaneRoot C:\live-trading\publisher -State ... -MailConfig ... -BrowsersPath ...`; a dry-run smoke of that path for the 12-25 window exited 0 at 12:00Z (history recovered, connection history `source history`, 42 charts clean, 67,718-byte body, nothing sent, no marker) |
| before the change | the latest delivery was 2026-12-25 21:01:51Z, message `1a2af02920e309cb`, builder `af38f2e2...` | its 24,435-byte body: 0 `Per-pair`, 0 `Win rate by pair`, 0 `Highlights`, 0 `text-decoration:underline` |
| had r5 been sent? | **no** | no `.delivered-rebuild-r5` marker anywhere on the host; `deliveries.jsonl` (25 lines) names no r5 or 9 December correction; the 23 December nightly itself went out once (message `1a2a4b6626b24273`, 21:02:26Z) and was never re-sent |
| rebuilt and sent | the 9 December review from r5's frozen inputs, on the host, `--send`, slot `rebuild-r5` | message `1a2b23b8c9877f99`, delivered 2026-12-26T12:02:57Z to a17@live.co.uk, PDF 674,956 B sha256 `d029fa6029a7...`, 48 charts `ok: true`, attachment confirmed; 13 input hashes re-verified on the host first (0 problems); figures r5's own - 16 closed, -28.61 USD, -0.28R, 50% (8/16) |
| the correction's own record | `C:\live-trading\runtime\.local\tmp\trade-review\r5\out\` - files, `deliveries.jsonl` (1 line), `.delivered-rebuild-r5` | pulled back to `reports\trade-review\2026-12-09\rebuild-r5\sent-2026-12-26\` and hashed again: PDF `d029fa6029a7...`, mail body `047319b5c5ff...` (69,780 B - the new layout) |
| the day's delivery, untouched | `daily\trade-review-2026-12-09.pdf` still 593,830 B (`4e681a003f69555c...`), marker still the 21:01:19Z one, `deliveries.jsonl` still 25 lines | the correction is a second copy under its own folder, slot, subject and note |
| not added to the correction | a connection alert | r5's inputs carried no connections file; the publisher's archive for that window does show three stretches (`.local\scratch\connections-2026-12-09-failing.json`) - a new claim inside a presentation correction, so not made |
| screenshots | `reports\trade-review\email-layout-check-2026-12-26\` - desktop 700 px and phone 375 px, with and without the alert | `email-v2-*.png`; the sent body's own bytes are `trade-review-2026-12-09-email-sent-r5.html` (sha256 `047319b5c5ff8557...`, identical to the host's) |
| not merged | `agent/daily-trade-reports` only | `main` untouched; the host runs copies of this branch's files, as before |

What changed in the builder, for a reader of the diff: `emailHighlightItems()` and `emailHighlightLines()` are new,
`emailPairScopes()` now returns `columns`/`rows`/`total`/`outs` instead of turned lines, `emailPairLines()` prints the
same table as padded text columns, `MAIL_PAIR_KEYS` (`wtd`, `mtd`, `roll30`, `lifetime`) and `MAIL_PAIR_NOTE` are new,
`emailHtml()` gains `sectionHeading()`, `pairCellHtml()`, `pairScopeHtml()`, `highlightsHtml` and the `By account`
heading, and the child `mailPeriodsHtml` keeps its content under the new heading style. No figure, count, ticket or
verdict changed.


## 2026-12-26, later: reading a preview - one list of files, each inside the reader's limits

The cover redesign's screenshots could not be opened: the mail at 375 px is one PNG 750 x 10,638 px, a reader refuses an
image over 4,000 px on either side, and the crops meant to fix that had themselves gone over the cap (1400 x 2052 and
750 x 2268 in the review4 build's `mail\.probe\`). Nothing about the mail was wrong; the preview was.

| piece | what it does |
| --- | --- |
| `scripts\crop-trade-review-previews.js` | cuts a tall image into full-width `-partNofM.png` sections, each at most `--max-height` 2,000 px, on a row that holds no ink, and nothing shorter than 500 px; reads every written section's own header back and rejects anything over `--max-side` 4,000 px; trims only blank margins; never writes to its sources; lists what fits as it is |
| `scripts\shoot-trade-review-previews.js` | the whole preview in one command - the mail at 700 and 375 px (2x, full height), then the pages named (1120 x 790) - and it always ends in the cutter, so a build that cannot list its shots fails (exit 1) and any old list is removed |
| the list | `previews\previews.txt`: absolute paths in reading order and nothing else; `previews.json` beside it records sizes, ink rows, each cut's rows, `cut_on_blank_row` and anything rejected |
| `.clinerules` | never open a full-page screenshot; open only the files on `previews.txt`, in order; a preview with no list has failed - run the tool. `CODEX.md` points at it |
| the build | `.local\tmp\preview-2026-12-25\build.ps1` runs the shooter after the builder and exits with its code |

Measured: the layout-check originals cut to **19 files** (7 sections of `email-v2-mobile-full.png`, tallest 1,783; 5 of
`email-desktop.png`; 6 of `email-mobile.png`; `p1.png` as it is), `rejected: []`, every section verified. The 2026-12-25
rebuild cut to **12 files** - mail at 700 px in 5, mail at 375 px in 6, then the cover; the first section begins at the
masthead and the last ends at the mail's own footer. A tail-sliver defect in `planSections` was found and fixed on the
way: the cut window is now bounded on both sides and the planner throws if any section of a multi-section plan is under
`minSection`. `tests\trade_review_previews.test.js` is new (14 tests); the six `tests\trade_review_*.test.js` suites are
**184 pass, 0 fail** -
one stale page-count expectation in `tests\trade_review_pdf.test.js` (nine pages, four appendix sections) was corrected
for the working tree's rolling-30-days appendix page (ten and five, `page 5 of 10`).

Not done: nothing was sent. This machine has no `TRADE_REVIEW_N8N_WEBHOOK`, no token file and no `C:\live-trading`, so
the rebuilt 2026-12-25 review exists as files only; the webhook and token have to come from the owner. The two preview
scripts are preview-time tools and are not on the host; the nightly's path is unchanged. The record is in
`docs\live-trading\TRADE_REVIEW_DAILY.md`, *2026-12-26, later: the preview that could not be opened*.


## 2026-12-27: the cover redrawn - four figures, the period table under them, the 30 days before beside the 30 days

The cover was a page of the day's own figures and nothing behind it. It now reads: the masthead and the window; four
figures (net realised, Net R after costs with the before-costs figure in its note, win rate with wins and losses, open
positions with the open P/L as the record states it); the **reporting-period table** - `Daily`, `WTD`, `MTD`,
`Rolling 30 days`, and `Lifetime` where the recovered history can date the record's start, each row the accounts added
together, with the window, closes, `W / L / BE`, net P/L, Net R and win rate; the day account by account; the day
instrument by instrument; the **rolling 30 days against the 30 days before** as bars; the evidence sentence; the
pointers to the appendix.

| piece | what it does |
| --- | --- |
| `scripts\build-trade-review-pdf.js` | new `dashboardHtml()` (the cover), `accountDayTableHtml()`, `trendPanelHtml()` (the bars), `trendAppendixHtml()` (appendix page 24), `periodRCoverageShort()`; the mail's `emailHighlightItems()`/`emailHighlightLines()` are gone and `emailPeriodLines()` prints the period lines where the list was; the open-P/L evidence sentence now names only the positions no file valued, and states the accounts that do carry a figure on their own reads |
| `lib\trade_review_periods.js` | new `priorWindowOf()` (the thirty days before the rolling thirty) and `trendComparison()` (both windows as one row's changes in money, in R and in points of the rate; a pair that traded nothing in the earlier window has *arrived*, not improved; a comparison is stated only where every account states both windows) |
| `tests\trade_review_pdf.test.js`, `tests\trade_review_periods.test.js` | the cover's order, the mail's absent `Highlights` heading, the compact period lines, the trend comparison's rules, the Lifetime row's condition |

**Three wordings the delivered 25 December message (`1a2af02920e309cb`, builder `af38f2e2...`) had differently**, its
counts and money unchanged: the day's win rate is one decimal (`44.4% (4/9)`, `33.3% (1/3)` where it printed `44% (4/9)`
and `33% (1/3)`); the accounts-together Net R is the nine closes' exact sum rounded once (`−0.37R`, before costs
`+0.84R`) where the delivered message added the four accounts' rounded R (`−0.86 + 1.76 − 0.34 − 0.94 = −0.38R`);
and the open-P/L sentence names the one unvalued position (FTMO 2) and the three accounts that state a figure, where the
delivered sentence said no file valued the nine - arguing with the relay's own `+4.95` on the same page.

Rebuilt on the host from the frozen 25 December reads (`C:\live-trading\runtime\.local\tmp\corr-2026-12-25\`, 16
uploaded files and 5 publisher files hashed again there): **25 pages**, PDF 608,016 B sha256 `d02ba6bcd98a9be6...`, case
JSON 3,325,800 B, annotations `ok: true` on 42 charts, mail body 76,633 B; the preview list named 11 files, `rejected:
[]`. The six `tests\trade_review_*.test.js` suites: **184 pass, 0 fail**. The record is in
`docs\live-trading\TRADE_REVIEW_DAILY.md`, *2026-12-27: the cover redrawn*.

## 2026-12-27, later: the corrected 25 December review sent - message `1a2b75f2b76309ba`

The review the redesign drew was sent from the host, from the day's frozen reads, under its own slot - the delivered
25 December message (`1a2af02920e309cb`) is untouched.

| piece | what it says |
| --- | --- |
| the send | message `1a2b75f2b76309ba`, delivered **2026-12-27T11:59:57.327Z** to `a17@live.co.uk`, 1 attempt, `duplicate: false`, `attachment_verified: true`; slot `corrected-2026-12-25`; subject `Corrected: Trade review 2026-12-25: 9 closed, 9 open at cutoff, 0 placed early` |
| the attachment | `trade-review-2026-12-25-corrected.pdf`, 616,242 B, sha256 `4c6c5803191113c28920551912d0a07252f074f24f148f3200440fec71915462`; 42 charts audited `ok: true`; mail body 78,187 B sha256 `cf586627ca68c893...` |
| the figures | 9 closed, 9 open, **-5.32 USD**, **-0.37R** after costs (+0.84R before), **44.4% (4/9)**; five reporting periods; no connection failure in the period |
| the builder | staged `build\scripts\build-trade-review-pdf.js` sha256 `b9cabf48cd16cf88...` (704,877 B), run directly there - the wrapper has no `--history-dir`, so the nightly's path would not have read the frozen 30 days |
| the record | `reports\trade-review\2026-12-25\corrected-2026-12-25\sent-2026-12-27\` - PDF, HTML, case JSON, ledger, annotations, mail body, `deliveries.jsonl`, the hand-written `.delivered-corrected-2026-12-25` marker, `README.md`, `SHA256SUMS.txt` |
| the day's delivery | untouched: `daily\trade-review-2026-12-25.pdf` 604,653 B, marker 2026-12-25T21:01:51Z, that folder's `deliveries.jsonl` unwritten |
| not done | nothing deployed (`runtime\scripts\build-trade-review-pdf.js` still the 26 December `5860661684d943e4...`, `TradeReviewDaily` action unchanged); nothing merged; no trade re-read |

What changed in the claims, and only this: win rates to one decimal (`44.4%`, FTMO 2's day `33.3%`), Net R summed exact
and rounded once (`-0.37R`, `+0.84R`, FTMO-only `+0.57R` where the delivered message added rounded accounts' R), and the
open-P/L sentence now naming the one unvalued position (FTMO 2) and the three accounts that do state a figure. The
message's own note states all three. The record is in `docs\live-trading\TRADE_REVIEW_DAILY.md`, *2026-12-27, later: the
corrected 25 December review sent*.
