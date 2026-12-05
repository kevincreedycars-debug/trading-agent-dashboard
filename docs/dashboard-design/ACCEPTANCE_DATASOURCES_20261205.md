# Acceptance check: the Historical data checklist, as served

Date: 2026-12-05. Page: `backtesting.html#datasources`, read over HTTPS at
`https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtesting.html#datasources`, which is the blob
committed in `74dbb7e5` (175,799 bytes, sha256 `a5054cd3…fc167`).

Re-read after this note's own commit: unchanged — status 200, 175,799 bytes, the same digest, the checklist and the
diagnostics section both present, so the note-only commits moved no page.

Method: headless Chromium at a desktop width and a phone width, driven by two read-only probes kept beside this note's
lane in `tmp/` (`acceptance.js`, `acceptance-view.js`; results in `tmp/acceptance.json` and `tmp/acceptance-layout.json`),
together with the committed diff. No repository file was written by the probes, and nothing on the page was changed for
this check.

## Marks

| # | Requirement | Mark |
|---|---|---|
| 1 | Shared dashboard header, sidebar and navigation order | Pass |
| 2 | One simple checklist from existing requirements and evidence, keeping every registered factor including unresolved ones | Pass |
| 3 | Clear distinction between the source identified and the data available to the selected test, with unknown and undefined states labelled honestly | Pass |
| 4 | Factor details limited to what is missing, the next action and the responsible agent, with technical evidence behind a separate diagnostics link | **Fail (partial)** |
| 5 | Asset, model, dataset and period preserved arriving from and returning to Backtest Engine v2, with missing or unsupported context made explicit | **Fail** |
| 6 | A working `#datasources` link, on a desktop and on a phone | Pass |

## 1. Header, sidebar, navigation order — Pass

The served page carries the shared header: brand "Asset Directional Movement Dashboard", and the top-bar links
Dashboard → `index.html`, Backtesting, Screen payload → the screen payload JSON. The same brand string and the same
top-bar links are on `backtest-engine-v2.html` as served, read in the same pass. The side rail is present with its
eleven entries in their published order, in its two groups (OPERATE: Dashboard, Layer 1 map; EVIDENCE: Input path,
Overview, Architecture, Tests, Morning run, Decision ledger, Run audit, Decisions, H1 candidate), and the in-page tab
strip carries its twelve entries in the `tabGroups` order.

The commit does not touch any of it: the only lines the page diff removes are the old `<h2>`, its caption, the old
diagnostics summary and the state object; the added lines are the checklist's stylesheet rules, one script constant
(`contractUrl`, an existing published file), three state fields and the checklist renderer. The header markup and the
rail markup appear in the diff as unchanged context.

Observation, not a fault of this change: the rail lists fewer entries than the tab strip — Historical data and Candidate
spec appear in the tab strip only — and its order differs from the tab strip's (Layer 1 map sits second in the rail,
eleventh in the strip). Both were like that before this work and are untouched.

## 2. One checklist, existing requirements, every factor kept — Pass

One checklist, one row per factor, and the rows are the registered factors of the input contract in contract order, not
a hand-written list: 25 of 25. The served tally is 8 partly collected, 11 not yet reported, 2 not required, 2 requirement
not defined, 2 missing.

Unresolved rows are kept and say so. Two factors name no source: "Economic surprise / release surprise" and "Release
surprise at first print", each shown as Source "None named", Available "Requirement not defined / no source named",
Owner "Not assigned"; opening one gives the reason and the open decision — U7, no source reaching the 05:00 cutoff, and
the next action to either find a first-print archive or record those rows as permanently unmeasurable.

Nothing on the page is invented: the factor list is fetched from `data/usd-layer1-inputs/contract-v1.json` and the
coverage from the screen payload's own rows. The commit adds a fetch of that already-published contract file; it adds no
data file and changes none.

## 3. Source identified against data available — Pass

Four column names: Factor, Source identified, Data available for this test, Owner. They are separate columns, and on a
phone each value carries its column name beside it, so the distinction survives the narrow layout.

The two answers are visibly different questions, e.g. Source "US minus Germany 2-year spread +2 more" against Available
"Not yet reported · no count reported · weakest of 3 sources", and Source "VIX official close" against Available
"Partly collected · 486 of 521 sessions".

Unknown and undefined states are labelled in words, not colour alone: "Not yet reported", "Requirement not defined",
"Not required", "Missing", "Partly collected", "Awaiting checks", "Ready". A row whose count is complete but whose
receipt is absent is "Awaiting checks", never "Ready".

## 4. What a row says when it is open — Fail (partial)

The brief asks the open row for three things (what is missing, the next action, the responsible agent) and puts the
technical evidence behind a separate diagnostics link. What the page does:

An open multi-source row reads, per source: "Measured: 467 of 521 sessions · receipt: clock known, no receipt";
"What is missing: 467 of 521 requested sessions carry a value; 54 session-inputs are blocked (partial_evidence)";
"Next action: close the blocking sessions named in the input status artefact, then re-measure; do not shorten the
period". So the row carries the measured count and the receipt as well as the two items asked for, and the responsible
agent ("Backtest controller") is only in the summary column, not in the open row.

The technical evidence is not behind a link. It is a closed `<details>` at the foot of the same view, "Technical
diagnostics: every source, its approval, access, measured coverage and connection", with no id and no link to it from
any row — the probe found no anchors at all inside the checklist. It is one page and one disclosure, not a separate
diagnostics link.

Smallest correction, additive and inside the page: give the disclosure `id="technical-diagnostics"`, and in an open row
replace the "Measured · receipt" sentence with a short link, "Technical evidence", that jumps to it, and name the owner
in the row body ("Owner: Backtest controller"). Every count stays visible in the Available column, so no measured value
leaves the page; no data, route, label or hash changes.

## 5. Context carried both ways — Fail

Neither direction carries the context. The engine's step link, read from the inspector as served, is
`backtesting.html#datasources`; the page's own back link, read as served, is `backtest-engine-v2.html`. Neither has a
query string, the page has no URL reading at all (no `URLSearchParams`, no `location.search`), and neither page stores a
selection (no `localStorage`, no `sessionStorage`). So the round trip works as navigation — the diagram's step link
lands on the checklist with all rows, and the back link returns to the engine diagram — but the asset, model, dataset
and period the reader arrived with are not passed, not read and not restored.

Proof by arrival: loading `backtesting.html?asset=BTCUSD&model=gold&dataset=x#datasources` serves exactly the same three
tiles as the plain link — asset USD with the session contract, backtest `usd_l1_25f_h1` with model
USD-L1-25F-H1-v0.1.0 and "run subject UNRESOLVED (proposed)", period 2024-12-01 → 2026-11-30 with 521 sessions and the
evidence date. No line names the arriving asset or model, so an unsupported arrival is silent rather than explicit.

The identities also disagree at the seam: the engine's backtest selector reads `usd-25-factor-research` while the page's
context tile reads `usd_l1_25f_h1`. And of the four things the brief names, the strip has three tiles — Asset (with the
session contract as its caption), Backtest (with the model as its caption) and Period; the dataset in hand is named per
row, not in the strip.

Smallest correction: read `asset`, `model`, `dataset` and `period` from the query string on load; when one is present
and differs from what the page carries, print one line above the checklist naming both sides ("You arrived from
BTCUSD / gold; this page carries the USD session contract and model USD-L1-25F-H1-v0.1.0"), and carry the current
values on the back link as parameters. The engine's half — reading those parameters back into its selectors — is the
coordinator's lane, so this is a two-lane handshake: the page's half is small, and the explicit line alone closes the
"unsupported context must be explicit" half.



## 6. The link, and both layouts — Pass

The deep link lands on the Historical data view directly, both by URL and by the engine's step link: 25 rows, no
intermediate view, and the tab strip marks it current.

Desktop, 1440 wide: the view sits beside the rail, four columns per row, no sideways scroll (scroll width 1440 of 1440),
and no measured count splits across two lines — all 25 count cells measure as one line each. The browser suite pins the
same at 900 and 768.

Phone, 390 wide: the column-name row is hidden, each row keeps its factor name on one line and puts Source, Available
and Owner beneath it with a small column name beside each value, the status word and its count share a line, and there
is no sideways scroll (390 of 390).

## The two confirmations asked for

The coordinator's diagram interaction is untouched. The commit touches three files and no engine file: not
`backtest-engine-v2.html`, not `backtester/assets/backtest-engine-v2.js`, not its manifest. Live, the diagram still
works: before a click the inspector says "Choose a step"; clicking the historical data step fills it with the title
"Historical data", the current-status and receipted-mornings text, and the link `backtesting.html#datasources`; taking
that link lands on the checklist, and the back link returns to the engine with its ten diagram steps intact and its
selectors still reading USD and `usd-25-factor-research`.

The separate checklist preview is untouched. No preview artefact is tracked in the repository and none was added; the
only files this work published are the page, its test and its notes. The preview server and test runner used before
publishing (`scripts/research-library-server.js`, `scripts/test-local.js`) are unmodified. The screenshots taken for this
check are local files under `tmp/shots/`, part of no commit.

## Changed files, exactly

In `74dbb7e5` (the page change): `backtesting.html`, `tests/historical_data_checklist.browser.test.js`,
`docs/dashboard-design/HISTORICAL_DATA_CHECKLIST_20261205.md`.
In `fed69c16` (served figures and drift guard): `docs/dashboard-design/HISTORICAL_DATA_CHECKLIST_20261205.md`.
In this acceptance note: `docs/dashboard-design/ACCEPTANCE_DATASOURCES_20261205.md`.
No data file, dataset, collector, workflow, weight, rule, schedule, or other lane's folder.

## Screenshots

`tmp/shots/acc-desktop-viewport.png` — desktop, the checklist under the shared header and rail.
`tmp/shots/acc-desktop-rows.png` — desktop, the checklist alone.
`tmp/shots/acc-desktop-open.png` — desktop, rows open, one of them the multi-source row.
`tmp/shots/acc-mobile-viewport.png` — phone, the same checklist.
`tmp/shots/acc-mobile-open-viewport.png` — phone, the unresolved row open.
`tmp/shots/acc-engine.png` — the engine diagram with its inspector open, for the confirmation above.
