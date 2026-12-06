# The four corrections to the Historical data view, and what is still owed by the coordinator

Date: 2026-12-05. Page: `backtesting.html`, view `#datasources`. Window: dashboard-design. Files touched:
`backtesting.html`, `tests/historical_data_checklist.browser.test.js`, this note. No engine page, no data file, no
other lane.

This note supersedes the two Fail findings in `ACCEPTANCE_DATASOURCES_20261205.md` (§4 open rows, §5 context both
ways) and the one receipt sentence in its §2 ("A row whose count is complete but whose receipt is absent is Awaiting
checks, never Ready"), which was my reading of the rule and not the payload's rule.

## 1. An open row is three answers and one link

Before: an open row printed, per source, "Measured: 467 of 521 sessions · receipt: clock known, no receipt", then
what is missing and the next action; the owner appeared only in the summary column; the diagnostics disclosure had no
id and no link to it from any row.

Now, per source, an open row prints exactly three things:

- **What is missing** — the series' own `collection.detail`.
- **Next action** — the series' own blocker `next_action`.
- **Responsible** — the blocker's `owner`; when a row has no blocker the row says so in words ("not assigned: no
  blocker is recorded for this source") rather than leaving the line out. A row with no source at all, and a row kept
  but not required by either contract, both carry a Responsible line too.

The count and the receipt are one link away: "Counts, receipts and the source's own evidence: Technical diagnostics".
The link opens the disclosure in place (`details#technical-diagnostics`), scrolls it into view and focuses its summary.
It deliberately does not follow its own hash: `render()` re-runs on `hashchange`, and a hash the page does not route
falls back to `overview`, so following it would have thrown the reader out of the view. The link's `href` stays
`#technical-diagnostics` so it is still a real anchor, and the click handler is what keeps the view.

The receipt is not lost: the diagnostics table now prints, per row, `verification: <label> — receipt: <id>` in the
coverage cell, beside the count already there. The Available column is unchanged: it still carries the status word and
the count, and no measured value left the page.

## 2. Asset, model, dataset, period — read, shown, and carried back

The page now reads four query parameters: `asset`, `model`, `dataset`, `period`, the whole contract with the engine
page. `period` accepts `2024-12-01..2026-11-30` or the two dates in any punctuation.

The strip has four tiles, one per value, each with a tag that says where the value came from:

- `from your link` — the link named it and it agrees with what this page publishes.
- `from your link, not compared` — the link named it and this page publishes nothing of its own of that kind. Today
  that is `dataset`: no run of the selected model has consumed a dataset version, so the page has no identity to
  compare against and says so in the tile rather than inventing one.
- `this page's default` — the link did not name it.

A value is never shown as two of these at once. Below the tiles one line states the same thing in words, written for a
link that names nothing: "No selection came with this link, so the four values above are this page's own defaults:
USD, model usd_l1_25f_h1, no dataset identity published for that model, and the period it was measured over. A link
that names its selection replaces them." With a link it reads "Your link named asset, model and period. Also shown:
this page's own default for dataset."

The return link carries back exactly the values that arrived on the way in, and nothing this page supplied itself. A
link that names nothing therefore returns a plain `backtest-engine-v2.html`: there is nothing to restore, the diagram's
own selectors already default to USD and to the one registered research backtest, and the diagram's test pins that plain
href as the way back. A link that names a selection returns that selection verbatim — including in the mismatch state,
where this page's own period must never be attached to somebody else's asset. The rule is one line: hand back what the
reader arrived with, never what this page happened to be showing.


## 3. A selection this page cannot answer is answered with nothing

Before: any arrival rendered the USD checklist under whatever heading had arrived. Now `readArrival()` compares what
arrived with what the page publishes, and a disagreement withholds the view instead of warning above it:

- The withheld bytes are the checklist, the five answers (progress summary) and the diagnostics.
- What is printed instead is one panel: the test this page carries, named in full; a three-column table of the
  selection, "Your link" against "This page"; a link to the diagram saying this page cannot answer that selection; and
  one sentence on what a link should name.
- No measured number appears anywhere in that state. The test asserts this in words — no `\d+ of \d+ sessions`
  anywhere in the view — rather than trusting the markup to look different.

A value this page publishes nothing for is **not** a mismatch: it is labelled "not compared", because nothing can be
shown to differ from a value that does not exist. Absent is not a mismatch either; it is the default, and the tile
says so. That is the difference between "unsupported" and "unconfirmed", and the page keeps them apart.

## 4. Readiness is the payload's own rule, and a reconstruction is evidence

Before: `checkReading()` painted a fully covered series "Awaiting checks" unless its `verification.state` was exactly
`verified`, i.e. it required a receipt on top of a full count. That was my invention, not the payload's rule.

Now a series with every requested session carrying a value is "Ready" when its verification state is one of the states
the payload uses for evidence in hand — `verified` or `reconstructed` — and "Awaiting checks" only when the payload
reports neither. Historical reconstruction is admissible under the session contract, so a reconstructed clock is never
demoted for want of a receipt. States counted in the served payload: `reconstructed` 9, `verified` 4, `not_reported`
4.

Nothing visible changes today: no series in `data/usd-layer1-backtester/backtesting-screen-v1.json` has a full count
(`collection.sessions === collection.requested` is false for all 17), so every served verdict is the same before and
after. The change removes the wrong rule, which would have mis-painted the first reconstructed series to reach full
coverage. The browser suite pins the four cases directly: verified → ready, reconstructed → ready, not reported →
awaiting checks, short → partial.

## 5. Two corrections I made while checking my own work

- The tag words were read back in upper case because the tile label is upper-cased in CSS; the test now reads
  `textContent`, so it pins the words rather than the presentation.
- The mismatch state's return link first carried this page's period alongside the arriving asset and model. Caught by
  reading the rendered `href`, not the code.
- The return link then still attached this page's own defaults in the plain case, which contradicted §2's own rule and
  broke another lane's assertion that the way back from a bare `#datasources` is exactly `backtest-engine-v2.html` — the
  one case where the engine's link names nothing and there is nothing to restore. The suite found it; the link now hands
  back only values that arrived, so both readings hold at once: verbatim pass-through when a selection arrives, no
  invented query string when none does.

## 6. Publication, 2026-12-05

- Commit `9c40cc20` — "dashboard-design: the four corrections to the Historical data view, page and test only" — rebased
  onto live tip `44d1e1fc` and pushed to `main`. Three files: `backtesting.html`,
  `tests/historical_data_checklist.browser.test.js`, this note. No data file, no engine page, no other lane.
- The served page was read back over HTTPS after the push: 185,787 bytes, SHA-256
  `f22017bc8094095e750f1364b994643c028ca19548acff95aa853cf102b21ac9`, identical to the committed blob once the
  worktree's CRLF checkout is normalised to the LF blob.
- Live probe (`tmp/live-corrections-probe.js`, output in `tmp/live-corrections-probe.json`) read four states off the
  served page at 1440 and 390: bare link = four `this page's default` tags and `href="backtest-engine-v2.html"`;
  USD + model + period = three `from your link` and one default, with those three values carried back; USD + model only
  = two and two, carried back; BTCUSD + `btc_l1_1f_h4` = no checklist, no `\d+ of \d+ sessions` anywhere in the view,
  zero diagnostics rows, the mismatch panel, and only the arriving pair on the return link. Every state: hash stays
  `#datasources`, no sideways scroll, no page errors; an open row shows the three answers and no count, no receipt, no
  `Measured:` line; the Technical diagnostics link opens the disclosure in place with all 25 rows still on the page and
  `verification: … — receipt: …` in the inventory.
- Suite: `node scripts/test-local.js browser` — 161 tests, 155 pass, 6 fail, none of them this view. The six are
  pre-existing and outside this window: the globe's two landmass cases and the M5 zoom case fail identically on the
  pristine `origin/main` baseline in `tmp/main-baseline`; the research-library file-level failure is the one the
  live-trading lane already records; the two build-tree cases read `backtest-engine-v2.html` only (they never load
  `backtesting.html`) and count a dependency card that the engine's own data now reports as in progress. The re-run
  after the return-link correction also passed the engine's round-trip case, "the Historical data inspector reaches the
  required-data panel and back", which the first run caught.

## 7. What the coordinator still owes for end-to-end acceptance

The page now accepts a selection, but nothing hands it one, so correction 2 cannot be accepted end to end until the
engine lane does three things, in this order:

1. Add the four parameters to the inspector's link: `#crInspectorBody a[data-target="historical-data-panel"]` should
   reach `backtesting.html?asset=…&model=…&dataset=…&period=…&hash #datasources`, and the engine's own test that pins
   `backtesting.html#datasources$` needs the query string allowed in front of the hash.
2. Read them back when the diagram loads, so the reader who returns from a mismatch sees the selection they left with
   rather than the diagram's default. Today the engine's selectors ignore the query string entirely, so the return link
   is a correct link that changes nothing.
3. Pick the canonical model string. This page publishes `usd_l1_25f_h1`; the engine's research backtest is registered as
   `usd-25-factor-research`. The comparison is deliberately tolerant (prefix, after lower-casing and dropping separators),
   so `usd-25-factor-research` is accepted as agreeing with `usd_l1_25f_h1`; it is not accepted as a different model.
   The loose match is a courtesy to a string mismatch, not a licence: whichever string the coordinator registers becomes
   the one this page compares exactly, and the other lane should adopt it.

## 8. Re-checked 2026-12-06: the contract is still absent, and this is exactly what is missing

Re-read before writing this: this window's handoff (`ws-b-dashboard-interface`, latest item 2026-10-25), its dispatch
(2026-10-14) and the replies addressed to it (latest 2026-11-18, another lane) carry nothing about a registration or a
navigation contract for these four values. No separate registration was created from here, and the coordinator was not
interrupted. The live tree read for this check is `origin/main` at `543745ef`.

Each of §7's three items is still missing, with the evidence that shows it:

1. **The inspector's link names no selection.** `backtester/assets/backtest-engine-v2.manifest.json#build.progress.link`
   and the copy of it under `#build.progress.table.link` both still read `"href": "backtesting.html#datasources"`, and
   `backtester/assets/backtest-engine-v2.js` falls back to the same plain href when the manifest has no link. The
   engine's own test that pins the way back (`backtest_engine_v2.browser.test.js`, the `backtesting.html#datasources`
   navigation) must be widened by the engine lane in the same change that adds the parameters, or its pin and the new
   link contradict each other.
2. **The engine does not read a query string.** There is no `location.search`, `URLSearchParams` or `searchParams` use
   anywhere in `backtester/assets/backtest-engine-v2.js`, so a reader returning from a mismatch would still land on the
   diagram's defaults. This page's return link is correct and changes nothing, which is the state §7.2 records.
3. **No lane has registered the canonical model string.** Three strings are in play: this page publishes
   `usd_l1_25f_h1`; the engine registers its research backtest as `usd-25-factor-research` (manifest `id`, and again in
   the requirements binding); and the research lane's own identity note
   (`docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md`) records that neither of those is the target model,
   which it gives as `usd-layer1-challenger-v1`. The tolerant prefix comparison in `readArrival()` is therefore still a
   courtesy to a string mismatch, not a registered identity, and it stays that way until one lane names the string.

Nothing anywhere in the repository builds a link carrying the four parameters: a search of every page, script and
manifest for `asset=…&model=` and `model=…&dataset=` returns nothing outside this page's own comment describing the
shape it accepts. So correction 2 still has no counterpart on the way in.

## 9. What the re-check showed about the page itself

- The served page is intact: `backtesting.html` read back over HTTPS as 185,787 bytes, sha256
  `f22017bc8094095e750f1364b994643c028ca19548acff95aa853cf102b21ac9`, byte for byte the blob published on 2026-12-05.
  No drift while the lane waited.
- The view still holds at today's data. Another lane has since republished `data/usd-layer1-backtester/backtesting-screen-v1.json`
  (a data-only commit, `d8069be1`, engine consumer work), so the view was re-run against it:
  `node --test tests/historical_data_checklist.browser.test.js tests/input_path.browser.test.js` — 3 tests, 3 pass.
- **Not accepted.** The publication hold stands in full: no page-owned alias, no H1 substitution and no fallback model
  has been introduced, the page still publishes its own default identity, and it still says "not compared" where it
  publishes nothing of that kind. Acceptance waits until the navigation, the missing/mismatched selection and the
  delayed-response checks pass end to end; the delayed-response case and the missing/mismatched selection case both
  need a link that names a selection, which is item 1 above.

What would lift it: one engine-lane commit that adds the four parameters to the inspector's link and reads them back on
load, and one registration sentence naming the canonical model string. Local work is preserved as it stands — the page,
its test and these notes — and nothing further will be written to `backtesting.html` until those two arrive.


`tmp/shots/el-mismatch-desktop.png`, `el-mismatch-phone.png`, `el-context-matched.png`, `el-context-default.png` —
element screenshots, so no image can be mistaken for the wrong part of the page. `tmp/corrections-shots.js` and
`tmp/corrections-shots-elements.js` are the probes that made them; `tmp/corrections-shots.json` holds the
measurements: 25 rows in every state that carries a checklist, no sideways scroll at 1440 or 390, no page errors.
