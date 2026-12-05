# Historical data as a checklist a non-technical reader can work through

Measured and built 2026-12-05 on the live tip of `origin/main` in the `dashboard-design` worktree. Page: the
Historical data view of `backtesting.html`, reached at `#datasources` from the tab group "Configurable inputs", from the
Input path view, and from the "View required data and progress" link on the Backtest Engine v2 diagram.

## What the page was

Before this change the view was three things stacked: a heading, one caption line, and the five-card progress block
("What this backtest needs, and what we have"), then a collapsed "Technical detail" disclosure holding the cross-model
inventory table of 17 sources with columns for approval, access, measured coverage and connection. Nothing on the page
named the 25 registered factors of the selected model in one place, so the reader could not answer "is this factor
covered, and if not, who is on it" without reading the inventory row by row and knowing which series each factor
joins to.

## What it is now, in reading order

1. **Context strip** - three cards: the asset and its session contract, the backtest (model key, version, run subject
   state, with "proposed" when the subject is provisional), and the period (start, end, session count, evidence date).
   Every value is read from the payload; a field the payload does not carry prints as "not reported" rather than a
   blank or a guess.
2. **Requirements checklist** - one row for each of the 25 factors in `data/usd-layer1-inputs/contract-v1.json`, in the
   contract's own order, with four columns: the factor, the source identified for it, the data available for this test,
   and the owner. Each row expands to the detail a reader needs to act: what was measured, what is missing, the next
   action, and the open decision id when one exists.
3. **The five-card progress block** - unchanged, still the same block the diagram reads.
4. **Technical diagnostics** - the previous inventory table, collapsed, retitled from "Technical detail" to "Technical
   diagnostics" so its role is obvious from the closed state.

## How a row's status is derived

The weakest answer among the sources the row names decides it, in this order: not required, requirement not defined,
missing, not yet reported, partly collected, awaiting checks, ready. A source is *ready* only when its collected
session count equals the requested count *and* it carries a verified receipt; a full count without the receipt is
*awaiting checks*. A factor that names no source is *requirement not defined* unless the contract marks it excluded, in
which case it is *not required* and the row stays on the page. No factor row is dropped, and no status is printed that
the row's own fields do not support. The owner and the next action come from the limiting source's blocker, so the row
tells the reader who holds it rather than an average across sources.

The factor list is read from the input contract at page load, not restated in the page. If the contract cannot be read
the checklist says so in one line and the rest of the view is untouched; it never invents a row.

## Design decisions

- One card per fact rather than a table for the context strip: it reads as three sentences at phone width with no
  sideways scroll, and the label/value/caption rhythm matches the existing cards on the page.
- The checklist is a `details`/`summary` list, not a table. Rows stay one line at desktop width and stack to
  label-above-value at 390px, and a row's detail is one tap away without a hover state that a touch reader cannot reach.
- The status word and its measured count are two stacked pieces in the "Available" column, never one run of text. The
  column is 179px wide at 1600px, and as inline text the run broke as "486 of" / "521 sessions" at 1100px, 900px and
  768px - 8 of the 10 counted rows at 900px - which reads as two facts when it is one. As a flex column the badge sits
  over the count on desktop, and below 760px the pair sits inline beside the column name where the row has width to
  spare. In both layouts each piece wraps whole, so a count is never split and the badge never runs into the number.
- Column names are in a header row that is hidden from assistive technology (the value cells carry their own visually
  hidden label), so a screen reader hears "Factor VIX level and risk regime ... Available Partly collected 486 of 521
  sessions" and never loses the column name at either width.
- Status is carried three ways: a word (ready, partly collected, ...), a badge, and a 3px inset bar on the row's left
  edge in the same colour. Colour is never the only signal.
- The chevron is drawn with a pseudo-element and is marked `aria-hidden`; the disclosure's own state is the accessible
  signal.
- Existing tokens are reused: same panel background `#101e27`, borders `#2f434e`/`#344c58`, muted label `#8fa9b4`,
  body `#c3d4d8`, the page's `#f4cb79` focus ring. Nothing on the page's palette was redefined for this view.

## What is pinned so it cannot drift back

`tests/historical_data_checklist.browser.test.js` opens the view over a local repo server and asserts: the context strip
carries the payload's own period and selected model; there is exactly one row per registered factor in contract order,
with the contract's names; every row's badge equals the status recomputed from the payload's `collection` and
`verification` fields; a factor with no source stays and prints the contract's own next action; a partly covered source
prints its own sessions-of-requested; a multi-source row says which source limits it; the technical inventory is
present, closed, and below the checklist; at 390px the page does not scroll sideways and no row name is lost; and at
900px and 768px no measured count is split over two lines, counted from the count's own client rects, which is the
assertion that fails if the status and the count ever drift back into one run of inline text.

## Found on this tip, not caused by this change

The browser suite is not green on the tip this work was built on: `node scripts/test-local.js browser` reports 159 tests,
153 passing and six failing. All six fail in pages this window does not own, and none of those pages reads
`backtesting.html`, so they are recorded rather than touched:

- `backtester/tests/backtest_engine_v2.build_tree.browser.test.js` at 1440px and 390px: the Historical data card reports
  one in-progress dependency where the test expects none, which follows the series status the engine page is fed, not
  the dashboard line.
- `tests/dashboard_globe_landmasses.browser.test.js` twice: the sphere is drawn 135x135 where the markup and stylesheet
  say 290x290, which is the headless canvas size rather than the page's own box.
- `tests/live_trading_chart_zoom.browser.test.js`: the M5 pane's zoom step count.
- `tests/research_library.browser.test.js`: the private store now reports slug document names at version 2 where the test
  still expects the earlier identifiers, so this is a data-lane change on the tip rather than a page fault.

This window's own page is green: the checklist assertion file is discovered by `scripts/test-local.js browser` (test 42
of the run above) and `tests/backtesting_native.browser.test.js` passes 8 of 8.

These are reported to the coordinator rather than fixed here: they are other lanes' pages, and the assignment keeps this
window on its own line.

## Reporting

The assignment's step 6 names `node scripts/monitor-state.js activity dashboard-design <state> "<line>"`, and its first
instruction names `docs/orchestration/assignments/dashboard-design.md`. That script is not in this checkout, but
`scripts/report_design_state.js` is: it writes the same record, in the same shape, to
`.local/orchestration/activity/dashboard-design.json`, which is the file the monitor already reads for every worker
(this worker's record there was last written on 2026-11-14). State is reported through it, and its `--check` mode prints
the record back. There is still no `docs/orchestration` folder, so there is no assignment file and no
`docs/orchestration/projects.json` registry for `scripts/coordination.js` to build a review envelope from; publishing
therefore went through the lane's own order in the assignment (preview from this checkout, his go-ahead, rebase onto the
live tip, browser suite, push to main) rather than a mailbox submission this window is forbidden to write.

## Served, at publish

- Commit `74dbb7e5`, "dashboard-design: the Historical data view as one checklist a reader can work through, page and
  test only", fast-forwarded onto `ce55dcfa` (the live tip at the time) and pushed to `main` on his go-ahead. The commit
  carries three files: this page, its browser test and this note. No data file, no other lane's folder.
- Page as served, read over HTTPS on 2026-12-05 after the Pages build:
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtesting.html`, status 200, 175,799 bytes,
  sha256 `a5054cd3abc83bf1b99580be55c3860f13bae7103e4a823938b46e4dfcefc167`. That is byte-for-byte the blob committed in
  `74dbb7e5` (same length, same digest), so what is served is what was tested, not a later build of something else.
- The served bytes carry the new view: `ds-check-list` twice, the heading "Technical diagnostics" once, `ds-avail` three
  times, and none of the pre-change markers that a rollback would bring back.
- Browser suite at the rebased tip, `node scripts/test-local.js browser`: 161 tests, 154 pass, 7 fail, and the 7 are the
  six faults listed above plus the same research-library file counted a second time as its own failing subtest. This
  window's page is green in that run: the checklist assertion is subtest 44, "the Historical data view leads with the
  test's context and one row per registered factor", and `tests/backtesting_native.browser.test.js` passes 8 of 8.
- Drift guard: the same assertion file fails if the page goes back. Its first assertion requires the checklist section,
  the context strip's period and model, and exactly one row per factor registered in the input contract, so removing the
  rows, renaming the section back to a bare table or hardcoding a partial factor list is a failure rather than a silent
  regression; its last assertion requires the measured count to stay on one line at 900px and 768px, so the status word
  and its count drifting back into one inline run is a failure too.

State: published and verified live. Nothing further is queued in this window.

## Still open

- The context strip names the asset in words ("USD · the 05:00 London directional call") because the payload carries no
  asset label field; if one is ever published this should read it instead.
- The row detail repeats the source's `collection.detail` sentence, which the diagnostics table also shows. That
  duplication is deliberate while the diagnostics stay collapsed, but if the payload's detail sentence gets very long
  the row should show a shorter field instead.
