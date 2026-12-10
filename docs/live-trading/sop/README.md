# Trading Model SOP &mdash; approved 7 December 2026

This folder holds the owner-facing, illustrated rulebook for the three live models, its editable source, the approved
copy, and the build that turns one into the other.

| file | what it is |
| --- | --- |
| `trade-model-sop.html` | **The editable source of the draft.** Text, page layout and every chart's numbers live here. It now carries version 1.11 (draft, revised 10 December 2026). |
| `Trading_Model_SOP_Draft_for_Approval_v1.11_20261210.pdf` | **The 10 December draft.** 37 pages, 34 charts, 4,269,731 bytes, sha256 `95bddeb31a8024b3e328a5c3ae88383ead830e1adae77cf0fab7da8ad1b36695`, built from `trade-model-sop.html` with the build below. It keeps every page of the 9 December draft and adds one - **page 28, *The first replacement the market gave, and how it ended*** - which illustrates the live FTMO 2 replacement of 10 December 2026 and the pre-fill target invalidation that ended it, whose chart caption labels the candles illustrative and keeps the four recorded instants apart, plus the checklist and sign-off lines that observation needs. **It is a draft: the approved copy of 1.9 is still what is approved.** |
| `Trading_Model_SOP_Draft_for_Approval_v1.10_20261209.pdf` | **The 9 December draft, archived unchanged** as the record of what was shown before the live replacement: 36 pages, 33 charts, 4,067,380 bytes, sha256 `2835009ac8525b98504905b53a7e9b533cd1cc2a86c831a3a80f3b86085d90f1`. Its source is the same `trade-model-sop.html` at commit `bc32fd776`. It keeps the 8 December page (*What a level holds, once the market has left it*, now page 21) and adds **page 22, *An earlier session's level is not today's*** for the owner's two corrections of 9 December 2026 to FTMO 1. |
| `Trading_Model_SOP_Draft_for_Approval_v1.10_20261208.pdf` | The 8 December draft, kept unchanged as the record of what was shown before the two corrections: 35 pages, 33 charts, 4,059,393 bytes, sha256 `5ff630852b781a9d0bfbe8a78ad44e6655453b2b36402256b8569379bb331bfd`. |
| `trade-model-sop-approved-v1.9.html` | **The approved copy's source.** The same document with only its approval and status wording changed (see *What changed for the approval*); every rule, chart and page position is identical to the draft's. |
| `Trading_Model_SOP_Approved_v1.9_20261207.pdf` | **The approved deliverable.** Approved by the owner on 7 December 2026. 34 pages, 33 charts, 4,049,258 bytes. |
| `Trading_Model_SOP_Draft_for_Approval_v1.9_20261207.pdf` | The draft that was reviewed and approved, kept byte for byte as the record of what was shown. 34 pages, 4,051,005 bytes, sha256 `007c14c84ae96747d3d6f9d9cb61ac1b9918734ba34cc276d768e0830380fb02`. |
| `Trading_Model_SOP_Draft_for_Approval_v1.8_20261207.pdf` | Version 1.8, kept unchanged as the record of decision A's answer before decisions B and C were answered. |
| `Trading_Model_SOP_Draft_for_Approval_v1.7_20261206.pdf` | Version 1.7, kept unchanged as the record of the stop-stage split before decision A was answered. |
| `Trading_Model_SOP_Draft_for_Approval_v1.6_20261206.pdf` | Version 1.6, kept unchanged as the record of the blind-direction correction (`../BLIND_DIRECTION_AUDIT_20261206.md`). |
| `Trading_Model_SOP_Draft_for_Approval_v1.5_20261206.pdf` | Version 1.5, kept unchanged as the record of the session change as it was first published; its blind page still carried the older "buys the lower line, sells the upper one" wording, corrected in 1.6 (`../BLIND_DIRECTION_AUDIT_20261206.md`). |
| `Trading_Model_SOP_Draft_for_Approval_v1.4_20261206.pdf` | Version 1.4, kept unchanged as the record of the deployment read-back before the session rule changed. |
| `Trading_Model_SOP_Draft_for_Approval_v1.3_20261206.pdf` | Version 1.3, kept unchanged as the record of what was shown before the deployment was made. |
| `Trading_Model_SOP_Draft_for_Approval_v1.2_20261205.pdf` | Version 1.2, kept unchanged as the record of what was reviewed before decisions A and D were answered. |
| `Trading_Model_SOP_Draft_for_Approval_v1.1_20261205.pdf` | Version 1.1, kept unchanged as the record of what was reviewed before those instructions. |
| `Trading_Model_SOP_Draft_for_Approval_v1.0_20261205.pdf` | Version 1.0, kept unchanged as the record of what was first reviewed. |
| `scripts/build-trade-model-sop-pdf.js` | The reproducible build: HTML &rarr; Chromium &rarr; PDF, with layout guards. |

Both PDFs are committed, so they are served by GitHub Pages from this repository like any other file. Each is labelled
by its status here and in its own cover - the draft carries no approval on any page:

- **Approved v1.9 - approved by the owner on 7 December 2026, and still the copy that is in force:**
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/docs/live-trading/sop/Trading_Model_SOP_Approved_v1.9_20261207.pdf`
- **Latest draft v1.11 - awaiting approval, says "not approved" on its cover, and changes nothing on any account:**
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.11_20261210.pdf`

## What changed for the draft of 10 December 2026, and why

The live FTMO 2 replacement the rule was waiting for arrived on 10 December 2026 at `07:56:35.043Z`, and the same
session took the order back out at `08:16:34.978Z` before it filled - recorded from the lane's own files in
`../STANDING_REPLACEMENT_FIX_20261210.md` §8 and §9. This draft illustrates that observation; **no rule changed**, no
decision was answered and no stop stage moved. Five edits, and no others:

1. **Page 28, new.** *The first replacement the market gave, and how it ended* - one chart of the four recorded instants
   (confirmation 07:50, placement `07:56:35.043Z` on request `3357631286` / order `208606573`, the target `1.08519`
   reached at an ask of `1.08517` on the 08:15 bar, and the cancel at `08:16:34.978Z`), the selected entry and target
   `1.087295` / `1.08519` kept separate from the permitted entry boundaries `1.08519` to `1.09361`, and two notes: what
   the event proves (the live replacement path and the pre-fill target-invalidation path) and what it is not (not an
   executed trade, no evidence of post-fill stop management, and no evidence for or against the rule itself).
2. **Page 35.** One line added under FTMO 2 - the replacement, first seen live on 10 December 2026 - and the two page
   references past the new page moved on (`28`→`29`, `30-31`→`31-32`, `9, 29-31`→`9, 30-32`, `page 36`→`page 37`).
3. **Page 37.** One bullet under *What this document could not verify*: no replacement has yet filled and carried a
   position; the version and date rows read 1.11 and 10 December 2026.
4. **Cover.** Version 1.11 (draft), 10 December 2026, the *This version* line naming the one change, and the *Charts*
   line excepting page 28, which plots one real order's recorded instants.
5. **Contents and every page footer.** Section 5 `20-29`, section 6 `30-34`, section 7 `35-37`; each footer reads
   `version 1.11 · 10 December 2026`.

```bash
node scripts/build-trade-model-sop-pdf.js \
  --source docs/live-trading/sop/trade-model-sop.html \
  --out docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.11_20261210.pdf
```

The build's own guards passed with no problems: 37 pages, 34 charts, every page with a footer, nothing overflowing
sideways or downwards, and nothing running into a footer. The approved copy of 1.9 and its draft are untouched, and
the 9 December draft is kept beside this one rather than rebuilt over.

The dashboard's **Live Trade Logic** tab links the **approved** file under the heading *The written rulebook, as a PDF*
(`LIVE_TRADE_LOGIC_SOP` in `script.js`), and the 10 December draft beside it, labelled as a draft. The card's tag still
reads *Approved 7 December 2026*.

## What changed for the draft of 9 December 2026, and why

The owner reviewed the deployed 2026-12-08 rules on 9 December 2026 and named two mismatches in his own instructions -
both corrections rather than new decisions, and both on FTMO 1 alone. **An earlier session's placement must not own the
instrument in a new session**: at the 05:00 London boundary the pair's set-up is established by the lane's existing
three-leg method and frozen for the session, not moved as price moves, and the same numeric level may be selected again
only when this session's own evidence selects it. And **a reached target locks the instrument, not one set-up**, before
or after the entry filled, whatever line, side, identifier, refreshed call or restart follows. Nothing is force-closed,
no R is reset and no protection is loosened. The code, the lane row and the tests carry it (`../TRADE_MODEL_SOP.md`
§4.14); this draft records it. Four edits, and no others:

1. **Cover.** Version 1.10 (draft), 9 December 2026, and the *This version* line naming both changes.
2. **Page 22, new.** *An earlier session's level is not today's* - the five questions a reader asks (whose level it is,
   whether the same price can be chosen twice, whether price moves it, what ends the pair's turn, what happens to an open
   position), the four live levels the correction retired (EURUSD 1.08098, XAUUSD 3640.15, BTCUSD 43832.17, US100.cash
   26377.49), and the gold example of page 21 carried forward.
3. **Page 35.** A row for the morning-after question and one for the instrument lock, the target row restated, decision E
   extended with the correction, and the old *Recorded from your review of 5 December 2026* note folded away so the page
   still fits. The table and the decision block are otherwise the ones that were there.
4. **Every reference and footer.** `version 1.10 · 9 December 2026`; the contents list, the page-21 pointer, the
   checklist's two new lines, and every "see page N" past the new page renumbered by one.

```bash
node scripts/build-trade-model-sop-pdf.js \
  --source docs/live-trading/sop/trade-model-sop.html \
  --out docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.10_20261209.pdf
```

The build's own guards passed with no problems: 36 pages, 33 charts, every page with a footer, nothing overflowing
sideways or downwards, and nothing running into a footer. The approved copy of 1.9 and its draft are untouched, and the
8 December draft is kept beside this one rather than rebuilt over.

The dashboard's **Live Trade Logic** tab links the **approved** file under the heading *The written rulebook, as a PDF*
(`LIVE_TRADE_LOGIC_SOP` in `script.js`), and the 9 December draft beside it, labelled as a draft. The card's tag still
reads *Approved 7 December 2026*.

## What changed for version 1.10 on 8 December, and why

The owner's instruction of **8 December 2026** settled what a level does to its pair once the market has left it, and
drew the three models apart: FTMO 1 keeps the level a stop-out leaves standing and the session's own stop is its target;
FTMO 2's reservation is not indefinite, and a fully qualifying set-up inside one full spacing either side of the main
line nearest the 05:00 London opening price takes the pair, with that line and its spacing frozen for the session, the
boundary levels included, no forced close and no daily lockout; the blind lane re-selects its own levels. The rule in the
code, the lane rows and lane 2's task landed the same day (`../LEVEL_RULES_DEPLOY_20261208.md`), so this draft records
what the lanes already run. Four edits, and no others:

1. **Cover.** Version 1.10 (draft), 8 December 2026, and a *This version* line naming the one change.
2. **Page 20, new.** *What a level holds, once the market has left it* - the three models in a table, the gold example
   (05:00 open 3775.23, main line 3783.11, spacing 71.48, range 3711.63 to 3854.59, both ends included), and the two
   negatives in the owner's own words: no forced close, no permanent daily lockout.
3. **Page 34.** The *Does a stop-out end a level?* row restated per model, the expiry and cap rows merged into one line,
   and decision **E** added beside A-D. The page had to lose two lines to make room, which is why those two rows are one.
4. **Every footer.** `version 1.10 · 8 December 2026`, and the contents list renumbered past the new page.

```bash
node scripts/build-trade-model-sop-pdf.js \
  --source docs/live-trading/sop/trade-model-sop.html \
  --out docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.10_20261208.pdf
```

The build's own guards passed with no problems: 35 pages, 33 charts, every page with a footer, nothing overflowing
sideways or downwards, and nothing running into a footer. The approved copy of 1.9 and its draft are untouched, and the
build that made them is unchanged - version preservation is by keeping both files, not by rebuilding one over the other.

The dashboard's **Live Trade Logic** tab links the **approved** file under the heading *The written rulebook, as a PDF*
(`LIVE_TRADE_LOGIC_SOP` in `script.js`), and - since 8 December 2026 - the 1.10 draft beside it, labelled as a draft.
The card's tag reads *Approved 7 December 2026*, and the footnote names all four answers: A at 1.5R of FTMO 2's own risk,
B and C as no timed expiry and no daily cap, and D as the invalid fill closed at the market - A, B and C answered on 7
December 2026 - then points at the 8 December draft for decision E, saying in as many words that nothing in it is
approved yet and that the lanes already run what it describes. Like the rest of that tab it is copy and a link to a file
in this repository: it reaches no order path and cannot trade.

## What changed for the approval, and why

The owner approved version 1.9 on **7 December 2026**. The approved copy is the reviewed draft with only its approval
and status wording changed; the draft itself is kept byte for byte as the record of what was shown. Both are built by
the same script, from the same guards:

```bash
node scripts/build-trade-model-sop-pdf.js \
  --source docs/live-trading/sop/trade-model-sop-approved-v1.9.html \
  --out docs/live-trading/sop/Trading_Model_SOP_Approved_v1.9_20261207.pdf
```

1. **Page 1 (cover).** The *Draft for approval* badge becomes *Approved* (green, with a tick) and *Version 1.9 (draft)*
   becomes *Version 1.9 (approved)*; `Status` reads *Approved by the account owner on 7 December 2026*, and *This
   version* says 1.9 was approved on that date, one change from 1.8. The *What it is not* paragraph stops saying the
   document approves nothing and instead says what approval makes it: the reference the code is checked against.
2. **Page 34 (sign-off).** *Approved by* and *Date approved* are no longer blank - the account owner, by instruction of
   7 December 2026, dated 7 December 2026 - the *Document* and *Version* rows read *Approved*, the lead says the
   approval is in force, the heading becomes *What the approval puts in force* with the first step in the past tense,
   and the closing note says how a correction is recorded now. The table of what the document could not verify is
   unchanged: none of it became true by being approved.
3. **Page 33.** The lead, the table's third column (*Status of the intent* becomes *Status after approval*) and the
   closing line say approved rather than awaiting a signature. Every row and every decision paragraph is unchanged.
4. **Page 26, one wording correction.** The page still said, from v1.0, that FTMO 2's session-wide re-entry window was
   *not yet deployed*. It has been since 6 December 2026 (`--reentry-sequence` on the lane's task, its ticks reading
   `reentry: sequence`), so the approved copy states the deployment. This is a correction to a stale sentence, not a
   rule change - the rule on the page is exactly the rule the lane runs.
5. **Page 29's column header and every page footer.** *FTMO 2 - this draft* becomes *FTMO 2 - the half grid*, and each
   footer reads *Trading Model SOP | Approved 7 December 2026 - version 1.9 - 7 December 2026*.

Nothing else moved: the same 34 pages, the same 33 charts, the same chart numbers, the same Contents ranges. No trading
code, configuration, task or account was touched, and nothing was deployed. The build's own report is
`{"pages": 34, "charts": 33, "problems": [], "status": "ok"}`.

## What changed in 1.9, and why

The owner's instruction of 7 December 2026 closed the last two questions, and closed them in the direction the lanes
already run. **B, order expiry:** no lane sets a timer, `DEFAULT_EXPIRE_MINUTES` is `null`, `--expire-minutes` exists
only for a deliberate hand run and `--blind` refuses it, and every lane's heartbeat reports `expire_minutes: null`.
The 30-minute lifetime that appears in the setup record of 5 October 2026 is an old record and stays history. **C,
daily cap:** FTMO 2's four-placed-trades count was removed on 14 November 2026 and is confirmed as gone;
`DEFAULT_MAX_PER_DAY` is `null`, `--max-per-day` is a hand cap only, and lane 3's heartbeat reported `entries_today: 4`
with `capped: false` on the morning this was written - four entries in the London day and no gate closed. Neither
decision changed a line of code: both corrected what the document said about the code, not the other way round.

1. **Page 33 (the checklist and the decisions).** The Order expiry and Daily cap rows of the table now read *Answered
   7 December 2026* instead of naming an open decision, the B and C paragraphs of the decision box record the answers
   (including that the 30-minute setting and the four-a-day count are superseded rather than restored), the closing
   line says no decision is open, and the heading and lead no longer ask for one.
2. **Page 34 (sign-off).** The version reads 1.9, the two blank decision rows become one *Decisions* row carrying all
   four answers, and *Approved by* and *Date approved* are left blank - the owner has not signed this.
3. **Page 1 (cover), page 1's Contents line and every page footer.** The version reads 1.9, the *This version* line
   states the change, and section 7's Contents line reads *your decisions on it* rather than *the decisions I need
   from you*.
4. **Page 15 (the endings table's footnote) and page 32 (the checklist's lead).** Two sentences still pointed at
   decisions by their old letters: the endings footnote now states the deliberate asymmetry (a stop-out ends nothing
   on the called lanes, the blind lane re-chooses its lines) and the checklist lead points at the signature rather
   than at page 33.

No trading code changed and nothing was deployed for this version: the two answers confirmed what all three lanes
report on every tick. `node --test tests/live_trade_logic_tab.browser.test.js` holds the card's wording and the link,
and the trader and lane-rungs suites pin the `null` caps and the rungs the pages describe.

## What changed in 1.8, and why

Decision A was answered on 2026-12-07: FTMO 2's trailing distance is **1.5R of its own R** (0.00063 on the worked
example), which is the reading the lane's own row has carried since 2026-12-06 - `trail_behind_r: 1.5`, written to
`C:\ftmo2` at 15:53:06Z that evening - and not half of FTMO 1's 0.00150 in price (0.00075, which would put the
trail's first move exactly at the target). Nothing in the rulebook changed: what changed is that one figure stopped
being *in force without being approved* and became the owner's instruction. The same morning's read of the three
lanes and the cTrader copier found no rule running differently; it is
[`../LIVE_LANES_AND_RELAY_VERIFY_20261207.md`](../LIVE_LANES_AND_RELAY_VERIFY_20261207.md).

1. **Page 29 (the two models compared), decision A.** The note that read *in force, not yet your instruction* becomes a
   record headed *Settled 7 December 2026*: the distance is 1.5R in FTMO 2's own R (0.00063), and the reading that
   was set aside - 0.00075, half of FTMO 1's 0.00150 of price - is kept on the page as the reason the number is what
   it is. The trail row of the comparison table reads *your instruction of 7 December 2026* instead of leaving the
   figure open.
2. **Page 28 (FTMO 2's stop movement).** The lead, the paragraph that separates activation from distance and the
   "both numbers are now yours" note stop pointing at an open decision and state the settled figure.
3. **Page 13 (FTMO 2, step by step), page 10 (the stop's stages in the concepts section) and page 4 (the model
   comparison table).** The same one-line change on each - the distance runs at 1.5R of its own R - so a reader who
   opens only one of them is not left with the old status. Page 4's Target row for FTMO 2 also stopped saying the
   half grid's target is "often a midpoint" and now reads "a level or a midpoint", which is what the grid produces
   (`halfGrid` in `lib/l2l_strategy.js`: any line, original or inserted, can be the target).
4. **Page 32 (the checklist, model by model) and page 33 (the decisions).** The stop bullet and the FTMO 2 stop-steps
   row now read *settled and deployed*, decision A's paragraph is a record rather than a question, and the closing
   line says A and D are answered with B and C open.
5. **Page 1 (cover), page 34 (sign-off) and every page footer.** The version reads 1.8, 7 December 2026.

No trading code changed and nothing was deployed for this version: the lane was already running the answered figure,
and `node --test tests/live_trade_logic_tab.browser.test.js` plus the trader and lane-rungs suites are what pin it.
The one thing still owed is an observation and not a decision - an FTMO 2 fill that travels far enough for the trail
to move its stop.

## What changed in 1.7, and why

The stop pages were saying two different things with the same number. "Trail from 3R" is when the trail
switches on; "3R behind the best price" is how far the stop then stands below the highest price since the
fill. On FTMO 1 they are both 3R because that is what the owner instructed on 2026-11-04 - *"turn the stop to
a trailing stop from when it hits 3R"*, and not one R behind the highest price - and on FTMO 2 the activation
(1.5R in its own R) is equally his. Nothing about the FTMO 2 *distance* was ever his word: the row runs
1.5R = 0.00063 because R2 said the distance was "halved" and the halving was applied to the 3R trail. The
trace is [`../SESSION_BOUNDARY_TRACE_20261206.md`](../SESSION_BOUNDARY_TRACE_20261206.md) §6 and
[`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md) R2c.

1. **Pages 27 and 28 (stop movement, FTMO 1 and FTMO 3; then FTMO 2).** Each table is rebuilt as *Price
   reaches | Stage | Stop moves to | Reason*, with one row per event: nothing yet, the breakeven floor, the
   trail switching on, the trail following price. The row for the activation says in so many words that
   nothing is sent yet, because the trail's own level at 2R, 3R or 1.5R is still behind the floor.
2. **Page 28 (FTMO 2).** The note separates what the review of 5 December 2026 fixed (the two thresholds)
   from what it did not (the distance), with the worked numbers: entry 1.25000, R = 0.00042, floor 1.25050,
   trail on at 1.25063, first effective step just above 1.25113, target 1.25125.
3. **Page 10 (moving the stop), page 13 (FTMO 2 step by step), page 4 (model summary), page 32 (model by
   model) and page 33 (checklist).** The same split in one line each, so "1.5R behind the best price" is
   never presented as approved.
4. **Page 33, decision A.** Now one number only - 0.00063 (in force) against 0.00075 (half of FTMO 1's
   0.00150, which lands the trail's first move exactly on the target) - and the status row says
   thresholds settled, distance unsettled.
5. **Page 1 (cover), the sign-off table and every footer.** The version reads 1.7.

No trading code changed and nothing was deployed: `node --test tests/live_trading_lane_rungs.test.js
tests/live_trading_post_fill.test.js` reads 27/27, and the rungs it pins are the ones the pages now
describe.

## What changed in 1.6, and why

The blind model's page contradicted its own model. Page 14 read "the lower line is a buy, the upper line is a sell",
and two other pages repeated it: the model table on page 3 ("it buys the lower line and sells the upper one") and the
checklist on page 32 ("buy the lower, sell the upper"). The lane has never run that way. `blindPlan` asks **four**
readings on every run — both sides of both watched lines (`lib/l2l_strategy.js`) — and the direction is whichever
three-leg pattern completes first. A live ticket says the same thing: on 2026-11-19 lane 3 placed a **sell** limit at
1.09782, which was the pair's *lower* line (`../BLIND_STOP_OUT_DEPLOY_20261119.md`). The audit, the four readings and
the evidence are in [`../BLIND_DIRECTION_AUDIT_20261206.md`](../BLIND_DIRECTION_AUDIT_20261206.md).

1. **Page 14 (FTMO 3, step by step).** Step 2 now reads "the pattern sets the side, not the line", with both deviations
   in one sentence, and the lead says the order rests back at the line the pattern completed at. The chart's own labels
   changed from "Lower line 100.00: buy here" / "Upper line 101.00: sell here" to "Bought at 100.00 (three legs)" /
   "Other watched line 101.00", so the picture shows one reading rather than a permanent side per line.
2. **Page 3 (model table) and page 32 (checklist).** The same correction in one line each, so a reader who reads only
   the summary is not left with the old rule.
3. **Page 24 (blind re-entry).** The chart labels name the new lines without a side, and the step says the *line* at
   101.00 needs its own pattern rather than "the buy limit at 101.00", an order the rule had not yet stated.
4. **Page 1 (cover), page 34 (sign-off) and every footer.** The version reads 1.6. The sign-off table had still said
   1.4 in the 1.5 build; that is fixed here.

No trading code changed, no lane was touched and nothing was deployed: the only change under `tests/` pins the four
readings (a buy at the upper line, a sell at the lower one) and restores a `sessionExpiry` flag a fixture had omitted,
after which `tests/live_trading_blind_lane.test.js` reads 17/17.

## What changed in 1.5, and why

Exactly one rule changed. On 2026-12-06 the owner answered the session question - **05:00 to 05:00 London**, for both the
target-already-hit check and the session the levels are judged in - and the code, the trader and the page that explains
the rule were brought to that window the same evening. Until then the pages said `Europe/Prague`, the broker server's
calendar day, which was a reading of that clock in the first session code (2026-11-13) rather than an instruction. The
trace is [`../SESSION_BOUNDARY_TRACE_20261206.md`](../SESSION_BOUNDARY_TRACE_20261206.md) §1 and §2.

1. **Page 23 (a target already reached in the session).** The session clause now states the London window: 05:00 to 05:00
   on the next local date, 05:00 UTC in winter and 04:00 in summer, resolved from the calendar so a run that starts late
   still reads the opening bar. The same paragraph says why earlier pages said Prague, in one sentence, so a reader
   holding 1.4 is not left guessing.
2. **Page 1 (cover) and every footer.** The version reads 1.5, and the *This version* line states the session change and
   nothing else.
3. **Nothing else moved.** The closure, the rungs, the gates and Decision A are as 1.4 recorded them, including the
   *in force, not yet your instruction* badge on page 29 (see §6 of the trace).

## What changed in 1.4, and why

Nothing in the rulebook changed. What changed is the tense: the four rule rows on page 33 said *settled and prepared
on the branch, not deployed*, and the line under the decision box said *no lane runs them yet*. Both were true when
1.3 was written and were not true by 16:29Z on 6 December 2026, when the deployment recorded in
[`../INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md`](../INVALID_FILL_AND_LANE_RUNGS_DEPLOY_20261206.md) put the same
build on all three lanes.

1. **Page 1 (cover).** The badge and the version line said 1.1 while the sign-off page said 1.3 and the running footer
   said 1.2. All three now say 1.4, 6 December 2026.
2. **Page 23 (a target already reached in the session).** The closure is marked deployed on all three lanes, and the
   page says what is still owed: no fill has yet had to be closed that way on an account, so the terminal's acceptance
   of it is unobserved.
3. **Page 29 (Decision A, the trailing distance).** The *Decision required* badge becomes *In force 6 December 2026*:
   1.5R in FTMO 2's own R is stated in the lane's own row and has run since that day, with the reading that was set
   aside kept on the page, because it is the reason the number is what it is. The page does **not** say the distance
   was settled: no instruction choosing between 0.00063 and 0.00075 exists (see
   [`../SESSION_BOUNDARY_TRACE_20261206.md`](../SESSION_BOUNDARY_TRACE_20261206.md) §6), so it asks for the one line
   that would make it the owner's word.
4. **Page 33 (implemented today, and the decisions).** The four rows now say what each lane reads back: lane 2's task
   re-registered to carry the sequence gate, its ticks reading `sequence` and `1 / 1.5 / 1.5`, and the fill-based rungs
   and the session retirement deployed on all three lanes. The note and the closing line say the same thing.
5. **Page 34 (sign-off), and every page footer.** Version 1.4, 6 December 2026.

No page was added or removed: 34 pages, the same chart set, the same Contents. **Nothing in this folder changes a
strategy, a configuration or a running process.** The deployment it describes had already been made, lane by lane,
from `origin/main`.

The build is not byte-reproducible: Chromium stamps the PDF with its own creation time, so a rebuild of the same
source produces the same 34 pages, the same 33 charts and the same byte length, and a different sha256. The committed
file is the record, and its own hash is `0ac9a04500a316891d2e274906380fce6260cbbbddcd5a9467134029f98fa100`
(4,051,155 bytes), re-issued on the evening of 2026-12-06 when page 29's Decision A wording was corrected from
*settled* to *in force*. The earlier build of the same day was 4,050,815 bytes, sha256
`919e1705f38e58a766c873c442fb7d5f92b1957b548f7636d5ab85ad56c6e247`, and it is the copy the live Pages URL served
before the correction. Read the build's report for the checks it made, not the hash for a match. After the re-issued file
was pushed (`543745ef` on `origin/main`), the Pages URL was downloaded again and hashed: 4,051,155 bytes, sha256
`0ac9a04500a316891d2e274906380fce6260cbbbddcd5a9467134029f98fa100`, byte-identical to the committed file - so the link
above serves the corrected copy.

## What changed in 1.3, and why

One instruction, 6 December 2026, which settled the last open rule question (decision D) and answered the trailing
distance (decision A). Recorded in [`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md) §4.7 S7 and §4.10.

1. **Page 23 (a target already reached in the session).** The note that said such a fill is only *reported* now says
   what the owner ruled: a fill inside the gap between the target check and its cancellation is **closed at the
   market**, and only when the loop can show the target was reached *before* the fill. A target reached after a valid
   fill is an ordinary win and is left alone; an order whose event order cannot be established is reported, not closed.
2. **Page 33 (implemented today, and the decisions).** The four rule rows now read *settled and prepared on the
   branch, not deployed* rather than "the code is not yet that". Decision **A** is marked answered at 1.5R in FTMO 2's
   own R, and decision **D** answered as the closure above; **B** (no timed expiry) and **C** (no daily cap) are the two
   still open.
3. **Page 34 (sign-off).** Version 1.3, 6 December 2026; A and D answered and recorded, B and C left for signature.

No page was added or removed: 34 pages, the same chart set, the same Contents. **Nothing in this folder changes a
strategy, a configuration or a running process** - what the ruling changes is code on a branch, and each lane is
deployed from that branch separately.

## What changed in 1.2, and why

The owner's two instructions of 5 December 2026, recorded as dated intended rules in
[`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md) Â§4.6 and Â§4.7. Both were raised from the daily reports: stops that
moved before price had travelled the distance, and a BTCUSD long entered after its target had already been reached.

1. **Tracking starts at the actual fill** (new page 9, section 2). R is the fill against the original initial stop;
   only prices printed after that position filled are evidence; the candle a fill landed in is excluded and labelled
   uncertain; every position, including a re-entry, starts its own tracking; a fill the snapshot cannot date moves
   nothing. The chart shades the pre-fill stretch that is no longer counted.
2. **A target already reached in the session retires the set-up** (new page 23, section 5). The session is
   Europe/Prague, not midnight; another level, the opposite direction and the other side of the same line are not
   retired; a stop-out retires nothing; a restart reads the retirement back; and the five-minute check means an order
   can still fill in the gap, which is stated rather than denied. *(1.5 supersedes the boundary: the session is 05:00 to
   05:00 London, on the same page.)*
3. **The R definition and the comparison page say "from the fill"** (pages 4 and 8), and the approval page carries the
   two new rules in the "settled" rows. The decisions are renumbered **A&ndash;D**: A is still FTMO 2's trailing
   distance, B no timed expiry, C no daily cap, and D is new &mdash; whether a position filled between a target check
   and its cancellation is closed at market.

Pages 10&ndash;34 are the same pages they were, moved down by one after each insertion. Cross-references were updated
with them, and the Contents ranges are 6&ndash;10, 11&ndash;15, 16&ndash;19, 20&ndash;26, 27&ndash;31, 32&ndash;34.

## What changed in 1.1, and why

The owner reviewed 1.0 on 5 December 2026 and accepted it apart from the changes below. Each one is recorded, dated, in
[`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md) §4.5, marked as intent rather than deployment.

1. **FTMO 1 is named the reference model.** FTMO 2 uses the same entry and re-entry rule on its half grid, with no
   separate crossing-after-exit window. Page 24, which used to show the two lanes reading one morning differently, now
   shows the single rule; the lane-1-versus-lane-2 decision is withdrawn.
2. **FTMO 2's stop steps are 1R and 1.5R** in its own R, with the trailing distance halved to match. Two pages were
   added to section 6: page 26 for those rungs and their chart, page 27 for the FTMO 1 / FTMO 2 price comparison and the
   one question the word "half" still leaves open (decision A, the trailing distance).
3. **The numbered chart markers are lighter**: the numerals inside the gold circles are drawn at normal weight with no
   white outline, so they read at viewing size instead of thickening into blobs. Nothing else about the style moved.

Pages 30&ndash;32 carry the revised checklist and decisions: A (FTMO 2's trailing distance), B (does a stop-out end a
level), C (trigger from the order price, floor from the fill), D (no timed expiry), E (no daily cap).

## Rebuilding

```bash
npm run playwright:install   # once, if Chromium is not already on the machine
npm run sop:pdf              # writes the PDF beside the source
```

Optional flags, for reviewing rather than shipping:

```bash
node scripts/build-trade-model-sop-pdf.js --png .local/sop-preview --report .local/sop-build.json
```

`--png <dir>` writes one PNG per page, which is how the pages were inspected; `--report <file>`
writes the build's own JSON. Keep both under `.local/`, which is ignored. `--source <html>` and
`--out <pdf>` build a document other than the default pair; that is how the approved copy is
produced from `trade-model-sop-approved-v1.9.html`, through the same guards as the draft.

**The rebuild is content-identical, not byte-identical.** Chromium stamps a creation instant and a
document id into the file, so two builds of the same source differ in their sha256 while every page
stays the same. The hash below therefore identifies *the committed file*, and a published copy is
checked by comparing it with that committed file rather than with a fresh build:

```text
Trading_Model_SOP_Approved_v1.9_20261207.pdf
34 pages, 33 charts, 4,049,258 bytes, sha256 2b43b6d03aa1aa7dd73c4e8bbcecc254cdf9e6e5e4397deae45b8b0778f37d04
```

That build's own report is `{"pages": 34, "charts": 33, "problems": [], "status": "ok"}`. Two attempts were refused
before anything was written: page 33's lead and then its closing line each wrapped onto an extra line and ran 16 px
into the footer, until both were brought back to the length the draft carries. Every page was then rendered to PNG and
inspected, with pages 1, 26, 29, 33 and 34 read closely because they carry the changed wording.

```text
Trading_Model_SOP_Draft_for_Approval_v1.9_20261207.pdf
34 pages, 33 charts, 4,051,005 bytes, sha256 007c14c84ae96747d3d6f9d9cb61ac1b9918734ba34cc276d768e0830380fb02
```

That build's own report is `{"pages": 34, "charts": 33, "problems": [], "status": "ok"}`. Its first attempt at 1.9
overflowed page 33 by 64 px and the second by 16 px - the B and C paragraphs are longer than the two question lines
they replace - so the sentences and the closing line were shortened until the guard passed with nothing clipped. The
1.8 build needed the same treatment on six pages.

```text
Trading_Model_SOP_Draft_for_Approval_v1.8_20261207.pdf
34 pages, 33 charts, 4,050,938 bytes, sha256 22e34bc063c3222f4b5bc413bffd9de42b722630955de95de7c78f4675e28bc6
```

```text
Trading_Model_SOP_Draft_for_Approval_v1.6_20261206.pdf
34 pages, 4,048,494 bytes, sha256 97947cdad87efccb10cbc6da0a68b5d063397ca33d79ce6d5a660b07b71d42a6
```

```text
Trading_Model_SOP_Draft_for_Approval_v1.5_20261206.pdf
34 pages, 4,052,686 bytes, sha256 0aea89d284c9ea76c5ee6b5db67cd5cc9b5649cdb778ae75fd44d78dede0ea4f
```

```text
Trading_Model_SOP_Draft_for_Approval_v1.3_20261206.pdf
34 pages, 4,049,834 bytes, sha256 7f2c7f934f97e05e1c5e99f776f9af386133ae2f74f723688a867cb44bf1b4d9
```

```text
Trading_Model_SOP_Draft_for_Approval_v1.2_20261205.pdf
34 pages, 4,049,219 bytes, sha256 e7dde52a447a31e4288e41a8aace0e8ac45883c8eb1b0fa7a4c3e58c96dbffd4
```

The committed copy is the identity a published page is checked against; a fresh build of the same source carries the
same pages and a different hash. (The v1.1 line below is kept as the record of that version.)

```text
Trading_Model_SOP_Draft_for_Approval_v1.1_20261205.pdf
32 pages, 3,712,458 bytes, sha256 2087c94537f5426aeb20ab7d2cea20767a2bea97566a4595d2a1547c616e64ca
```

## What the build refuses to do

The build fails, and writes no PDF, if:

- any page's content is taller or wider than its A4 box;
- any page's content runs into the footer band;
- any chart failed to draw, or drew smaller than 100&times;100 px;
- the file it wrote does not begin with `%PDF-`.

That is deliberate: a clipped page or a half-drawn chart is a defect the owner should never
have to find.

## How to edit it

- **Text and layout.** Each `<section class="page">` is exactly one A4 page. Adding a page means
  adding a section; the footer's "Page _n_ of _m_" is computed at render time, so nothing needs
  renumbering by hand. The Contents page holds the section page ranges &mdash; update those if
  pages move.
- **Charts.** Every chart is inline SVG drawn from the `SCENES` object near the end of the file:
  candles as `[open, high, low, close]`, the level, the straight lines (entry, stop, target),
  numbered events, markers and a stepped stop path. There are no images and no randomness, so
  the same numbers always produce the same chart. The renderer is `candleChart()` in the same
  block. A chart's caption defaults to the "Illustrative example" line.
- **Consistency.** Prices are round by design: a made-up two-decimal instrument at a 100.00 level
  in the entry examples, and a five-decimal currency-style instrument in the money example.

## What this document is, and is not

It is the owner-facing rulebook, approved on 7 December 2026. It is **not** the normative technical
reference for implementation detail: that is [`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md), which records each rule
against the code, the tests and the deployment that carries it, and the two must state the same thing (§4.11 of that
file is the approval record and the comparison behind it). Nothing in this folder changes a strategy, a configuration
or a running process.

Section 7 no longer lists a decision that needs the owner's word. All four are answered:

- **A.** FTMO 2's trailing *distance* is **1.5R of its own R** (0.00063 on the worked example), the owner's
  instruction of 7 December 2026 - the figure the lane's row has run since 6 December 2026, not the 0.00075 that
  would put the trail's first move exactly on the target (page 29).
- **B.** No order carries a **timed expiry**, on any lane, answered 7 December 2026. The 30-minute lifetime in the
  setup record of 5 October 2026 is superseded; an invalid order is still cancelled, which is a rule about the
  set-up rather than a clock (page 33).
- **C.** No lane caps its **entries in a day**, answered 7 December 2026. FTMO 2's four-placed-trades count was
  removed on 14 November 2026 and stays removed; the count each tick prints is a record, not a gate (page 33).
- **D.** A position filled between a target check and its cancellation is **closed at the market** when the target
  was reached before the fill (page 23), and left alone when it was reached after it or the order of events cannot
  be established.

Page 34 now carries the approval, and what the record still owes is observation rather than a decision: no live trade
has yet been stopped at the small-profit floor, no lane's stop has yet been moved by its trail, and no exit deal's own
reason is published. Those are listed, with the same boundaries, in
[`../LIVE_LANES_AND_RELAY_VERIFY_20261207.md`](../LIVE_LANES_AND_RELAY_VERIFY_20261207.md) §8.4.

Settled at the review of 5 December 2026 and no longer asked: the lane 1 versus lane 2 re-entry window (FTMO 1 is the
reference and both called lanes follow it), whether FTMO 2's trail is reachable at all (its activation is now 1.5R,
below the 3R target), and where a stop's rungs are measured (from the fill, page 9). Settled by the two instructions of
the same day and no longer asked: whether a stop-out ends a level on the called lanes (it does not), and what happens
to a set-up whose target the session has already reached (it is retired for that session, page 23).

## Known limits of the evidence

The document says so on its last page, and it is worth repeating here: no live trade has yet
been stopped at the small-profit floor, so the broker's acceptance of such a move and the
realised net after costs are not yet observed facts.
