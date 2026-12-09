# 16 - What the USD 25-factor backtest has actually secured, on the page

Written 2026-12-07 by the data-gatherer lane (`agent/usd-25f-progress-feed`, cut from `origin/main` at
`690a5763`). Published on 2026-12-07: see section 11 for the merge commits, the Pages build and the live
read-back, and section 12 for the F3 pass that followed it.

## 1. The gap this closes

The live Backtest Engine v2 card and its sidebar draw the USD 25-factor selection from four artefacts and
answer two questions per row: is the source identified, and is the engine input ready. They had nothing to
read about the three stages in between, so three different facts were being read as one:

- a source route answering (access),
- a dataset being stored and sealed (storage),
- the engine having loaded the export (consumption).

The gatherer's own evidence says the three are not the same thing for this window: access is verified on part
of the route set, one component is stored for every requested session, and no run has loaded it.

## 2. The feed

New committed artefact, built from committed evidence and checked by a guard:

| What | Path |
| --- | --- |
| Feed | `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` |
| Builder (reads only committed files) | `scripts/build_usd_25f_collection_feed.js` |
| Rebuild / check | `npm run build:usd-25f-collection-feed` / `npm run check:usd-25f-collection-feed` |
| Guard | `tests/usd_25f_collection_feed.test.js` (10 tests) |

It reads: the provider audit of 2026-12-07, the central inventory's own `collection_progress`, the
requirements register, the source-research register, the coordinator handoff, the gatherer's status export and
the dataset-6 seal. No figure is typed in; the one hand-written table maps a register route id to the audit
field its verdict is read from, and the build refuses to run if the audit stops carrying that verdict.

### What it says, in numbers

- Storage: **521 of 521** requested session starts stored in dataset version **6**, sealed
  `2026-12-06T21:25:35.830Z`, identity `a0ec8618...`, manifest `4b988fb8...`; 473 `PUBLISHED_CURRENT`,
  48 `PREVIOUS_RELEASE_STILL_CURRENT`, and **0 of 521 carry `clock_verified` true** - presence is not proof of
  arrival before the 05:00 London cutoff.
- Export: **1,547,853 bytes**, sha256 `cf64b4c4...`, 521 records, written to a **gitignored private path**
  because the bundle carries source values.
- Engine: **not loaded**. No run of the selected model has loaded the export, so no factor is engine-input
  ready on that evidence. The panel's own input path still names the earlier selection it made (dataset
  version 3, 6 packaged sessions); the two statements are printed apart and never added up.
- Routes: **1 of 14** verified, 11 checking or partial, 2 rejected or unresolved.
- Factors: **25** total, 16 with any stored series, 5 carrying the packaged component, **0 collected, 0 ready**.
- Requirements: **62** total, **0 ready**.

The five findings the brief asked to be reflected accurately:

| Factor | State | Word the page prints |
| --- | --- | --- |
| DGS2 (F2 and the six factors that read it) | stored 521/521, export prepared, engine not loaded | "the DGS2 component is packaged ... and a packaged component does not satisfy it" |
| Gold (F6) | OANDA historical access verified, instrument not accepted, collection not started | "Access verified, instrument not accepted" |
| Calendar (F23, F24, F25) | the RapidAPI product works, the schedule knowledge does not | "Access verified, calendar and consensus not verified" |

## 3. The integration, and the colours

`backtester/assets/backtest-engine-v2.manifest.json#build.assets[USD].backtests[usd-25-factor-research].requirements`
gains one artefact (`collection`) and one presentation block (`collection`), and nothing else changes. The
Required inputs card keeps its four columns and its simple summary line; the new material sits in the sidebar
the card opens:

- a one-line count sentence, e.g. `1 of 14 source routes verified, 25 factors, 62 requirements, 0 factors
  ready, 0 factors collected`, followed by the sentence that the four denominators are never added together;
- three stage lines - **storage**, **export**, **engine consumption** - each with its own colour, its own word
  and its own sentences, so "stored" can never be read as "loaded";
- a disclosure with one row per factor: required input, source route, access (colour and word), collection
  coverage, engine input, owner, next action;
- a second disclosure with one row per route: the audit verdict, the audit field it was read from, the factors
  it serves, its collection and engine state, and its next action;
- the feed's own `not_claimed` list.

Colour is never the only signal: every colour carries its word in the same element.

| Colour | Means here | Example in the feed |
| --- | --- | --- |
| Grey | not started, nothing recorded | F17 (no own series), engine "Not loaded by the engine" |
| Amber | source candidate found, access checking, access verified but not collected, partially collected | F6 gold, F7/F23/F24/F25 calendar and consensus, F1 VIX |
| Red | a named route failed, or a blocker is unresolved, with its explanation | F10 (Alpha Vantage QQQ route), F11-F13 (ICE DXY) |
| Green | this one stage is verified | storage (521/521 sealed), export (521 records) |

A green access route does not turn a factor or the card green: the card's state is still the worst of the
manifest's own dimensions, the factor rows keep their engine input at "Not loaded by the engine", and the
summary's ready count stays 0 of 25. The guard asserts exactly that.

Nothing says "collecting" anywhere, because no collection is running: the one collection that finished is
carried as "Stored and sealed" with its counts.

## 4. What was verified here, and what could not be

| Check | Result |
| --- | --- |
| `node --test tests/usd_25f_collection_feed.test.js` | 10 of 10 |
| `node --test tests/required_inputs_handoff_contract.test.js tests/gatherer_status.test.js backtester/tests/component_requirements.test.js backtester/tests/backtest_engine_v2.presentation.test.js backtester/tests/required_inputs_identity.test.js` | 45 of 45 |
| `node --test tests/pair-coverage/eur/eur_pair_workflow_draft.test.js tests/layer1-onboarding/silver/silver_workflow_drafts.test.js` | 20 of 20 |
| Checklist evaluated against the real artefacts, in node | identity `match`, 25 rows, collection feed present with its three stages |
| Browser guards (`backtester/tests/backtest_engine_v2.browser.test.js`) | **not run here**: playwright is not installed in this checkout. The page's DOM behaviour is unverified by this lane and must be run where the browser suite lives. |

The live page was read over HTTPS while this was written: the published manifest names twelve sources, none of
them this feed, and the published `gatherer-status-v2.json` still reports dataset version 3 with 6 packaged
sessions. Those are the states this branch replaces, not states it has already replaced.

| Economic surprise (F7) | consensus fields available, pre-release consensus and first print not | "Access verified, calendar and consensus not verified" |
| QQQ (F10) | the tested Alpha Vantage route is rejected, QQQ is not unavailable | "Route rejected on evidence" + "an alternative route is needed" |

## 5. What is branch-only, and the one outstanding action

Branch `agent/usd-25f-progress-feed`, based on `origin/main` `690a5763`. Nothing is merged and the live page is
unchanged. The page-owning lane (`dashboard-design`) merges this branch - or takes the files below one at a
time - onto `main`. That merge is the only thing standing between this record and a visible dashboard, and
until it happens a pushed branch is not a published dashboard.

Ownership was checked before touching the shared page files, and nothing was overwritten:
`docs/dashboard-design/BACKTEST_ENGINE_V2_STATUS_CONTRACT.md` names the design lane as the owner and states that
only the manifest's sentences and rules are design work; the handoff and conversation notes record the
coordinator as having integrated and published the page; this checkout carries no `.local/orchestration/activity`
record and no `docs/orchestration/projects.json`, so the mailbox tool cannot run from here and the change is sent
as files plus this note, exactly as the earlier handoffs were. The page's own contract was followed rather than
bent: a new source is declared in the manifest's `sources`/`artefacts` blocks, a new presentation block is
declared beside it, and no existing rule, dimension, legend word or UI sentence was rewritten.

The integration files, if the page owner prefers to take them one at a time:

1. `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` (the feed itself)
2. `backtester/assets/backtest-engine-v2.manifest.json` (one artefact entry, one presentation block)
3. `backtester/assets/required-inputs-checklist.js` (the block renderer, additive)
4. `backtester/assets/required-inputs-model.js` (one line: `collection` on the context)
5. `backtester/assets/backtest-engine-v2.css` (`.ri-feed*`, `.ri-stage*`, `.ri-rag`, `.ri-feed-table`)

## 6. Two reporting corrections made in the same pass

**Private use is not a blanket right.** The checklist's rights section no longer reads as though missing public
redistribution rights authorise a private copy. Missing public redistribution rights alone need not block a
permitted private use, but private storage and engine-use permissions must themselves be established per route
and recorded; until they are, neither a stored copy nor an engine-input export is authorised. That is why the
export stays on a gitignored private path and why no claim here rests on it having been loaded.

**The reported credentials are treated as exposed.** The three values the two generated-output guards carried
as denylists are now compared by **SHA-256 digest** (`tests/helpers/leaked-secret-digests.js`), so the guards
still detect exactly those credentials and the values no longer sit in the tree. Two further findings from
re-reading this branch:

- `exports/*_collector.json` still carried the FRED key, the Alpha Vantage key, the Finnhub token and the
  marketplace key. All 146 occurrences across six files are replaced with `REDACTED_*_ROTATE_20261207`
  markers; every file still parses, and the re-serialised `eco_events_collector.json` was proved semantically
  identical to its committed version apart from the key.
- Rotation is still outstanding and is the only remediation for the history: `RAPIDAPI_KEY`, `FRED_API_KEY`,
  `ALPHA_VANTAGE_API_KEY` and the Finnhub token. No shared history was rewritten and no secret was printed.

## 7. Owner decisions, unchanged in substance

1. Rotate the four exposed credentials and update the collectors that read them.
2. Gold: accept a broker METAL quote (OANDA XAU_USD) or require the LBMA/IBA auction - instrument acceptance,
   not access, is the blocker.
3. QQQ: name an alternative official-close route; do not substitute another index.
4. ICE: authorise an enquiry for the official DXY cash index, or accept that the label is unavailable.
5. Calendar and consensus: obtain a dated schedule-vintage archive and a pre-release consensus archive, or
   decide the surprise is unmeasurable.
6. FRED/ICE storage and derived-reuse terms, so the remaining series may be collected and kept.
7. The merge itself, by the page-owning lane, which is what makes any of this visible.

| Official ICE DXY cash (F11-F13) | access not established | "Access not established", red, with the blocker named |
| Every other factor | its own evidenced state, unchanged | grey for not started, amber for checking, partial or verified-but-not-collected |

## 8. The storage reconciliation: version 6 is current, version 3 is history

The page's Required inputs panel reads two artefacts that describe different dataset versions. The published
`gatherer-status-v2.json` binds dataset version 3 and counts six packaged DGS2 sessions of 521 requested. The
collection feed publishes the sealed version 6, which stores 521 of 521. Both statements are true of their own
version, and before this pass the panel printed the version 3 count as though it were the present position.

- The feed now carries a `dataset` block: `current` (version 6, 521 packages, sealed
  2026-12-06T21:25:35.830Z, identity `a0ec8618â€¦`, manifest `4b988fb8â€¦`, 0 clock-verified) and `history`
  (version 3, six packages, read 2026-12-03T20:42:24.988Z, `reading: historical`, `superseded_by: 6`).
- `stages.storage.panel_status` and `stages.engine.panel_path` keep the panel's own version 3 read and label it
  `historical` / `earlier`; `reconciliation` names what is no longer left standing.
- `required-inputs-model.js` reads the sealed position from the feed per contract series (the identity map ties
  gatherer `us_2y_yield` to contract `h15_dgs2`). The coverage layer now reads "521 of 521 requested
  session-inputs are stored in dataset v6, sealed at â€¦, The panel's own status records its earlier dataset v3
  read of 6 session-inputs, preserved as historical evidence".
- The DGS2 factor's row states both numbers with their own denominators: "486 of 521 requested sessions carry a
  value â€¦ 521 of 521 requested sessions carry a stored package in dataset v6, and a stored package is not a
  ready morning". The next action is a re-certification against the sealed version and the release clock, not
  another collection run.
- The manifest's `binding.dataset` stays version 3 **on purpose**: it is the identity the status artefact and
  the loader name, and changing it would make the panel's identity check refuse every row. The sealed position
  is carried beside it in `binding.storage`, and the identity basis text no longer says six packages.

Readiness is untouched by all of this: 25 rows, 0 ready, 0 collected, 0 engine-ready, four different
denominators never summed.

## 9. Access tested is not source accepted

The four words now have one meaning each, published in the feed's `vocabulary` block and in the panel:

- **Access tested** - the endpoint returned the requested sample. Four of fourteen routes: FRED/ALFRED (S1),
  OANDA XAU_USD (S6), and the RapidAPI economic calendar (S10, S11). Alpha Vantage answered without the
  requested sample (100 raw rows; adjusted endpoint premium) and is counted separately.
- **Source accepted** - suitability for the named instrument *and* permissions are both established. **0 of
  14**: the FRED storage and derived-reuse terms are unrecorded, OANDA's XAU_USD is not the LBMA/IBA
  instrument, and the calendar has no schedule-vintage or pre-release consensus field.
- **Collected** and **engine ready** stay separate and both remain at zero.

The old line "1 of 14 source routes verified" is gone. The panel now prints: "4 of 14 source routes answered an
access test with the requested sample; 0 of 14 are source-accepted (suitability and permissions both
established); 1 carries a sealed dataset; 1 answered without the requested sample; 9 have no access test
recorded."

## 10. Checks run for this pass

- `node scripts/build_usd_25f_collection_feed.js --check` - the committed feed is the build.
- `tests/usd_25f_collection_feed.test.js` (14 tests) and `backtester/tests/required_inputs_dataset_reconciliation.test.js`
  (6 tests) - the new counts, the dataset history and the wording guards.
- `backtester/tests/backtest_engine_v2.browser.test.js` (17 tests, Chromium) - the drawing, the drawer, the
  access-tested line, the 25 rows, the coverage layer, a 390px viewport, and switching asset away and back.
- The local unit suite (1,719 tests) and the local browser suite (186 tests). The failures that remain are
  identical at the branch head: 41 unit failures in `l2l_*`, `live_trading_*`, `outcome_session_scorability`,
  `model_candidate_v2_review`, `h1_candidate_dxy_cash` and `data_gatherer_n8n_workflow`, and 4 browser failures
  in the globe, the M5 zoom and the research library. None of them reads the files this pass changes.

## 11. Publication record

- Branch `agent/usd-25f-progress-feed` at `08546061` (the reconciliation commit is `0c73e011`, cut on the
  current `main` tip `1d2003ca`).
- Pull request **#65**, merged **2026-12-07T15:31:38Z** as merge commit `ecefb606`.
- GitHub Pages build for `ecefb606`: **built**, 2026-12-07T15:33:48Z.
- Live page: <https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtest-engine-v2.html>
- Live feed: <https://kevincreedycars-debug.github.io/trading-agent-dashboard/data/usd-layer1-inputs/usd-25f-collection-feed-v1.json>
  (HTTP 200, 90,077 bytes: `access_tested` 4 - S1, S6, S10, S11; `source_accepted` 0; current dataset version 6
  with 521 packages; history version 3 with 6).

Checked on the published page, in Chromium, against the live host (not a local server):

- the Required inputs card opened 25 rows, none ready, with the feed's three stages and the counts line
  "4 of 14 source routes answered an access test with the requested sample; 0 of 14 are source-accepted â€¦";
- "Dataset version 3 held 6 of 521 requested session-inputs â€¦ preserved as historical evidence and superseded
  by version 6" is drawn as history, and no visible line presents six sessions as the current position;
- the DGS2 row states 521 of 521 stored in dataset v6 beside the 486 values the status measures, and keeps
  "not a ready morning";
- at 390px the panel stacks with no horizontal scroll; switching the asset to EUR removes the panel and
  switching back to USD redraws the same 25 rows with no page errors.

No publication blocker remains for this display. The owner decisions in section 7 are unchanged and are named
on the card as blockers rather than hidden.

## 12. F3, narrowed: the German leg

Written 2026-12-07 in the same pass as sections 8-11. Only F3 is touched: no other factor, no dashboard
file. The feed is rebuilt from committed evidence, and one new bounded sample is committed.

### 12.1 What F3 requires

`CH-F3` (`live.f3-us-de-2y-spread-delta`) asks for **DGS2 plus a German 2-year series with matched
convention and source-calendar evidence**, and permits only one nonredundant basis - the level, one leg's
delta, or the spread delta - with per-leg vintages and the age gap retained. The register marks the
requirement `UNRESOLVED` and blocks it on `Q-04`, which asks for the named source and instrument of every
chain, the German 2Y convention among them. The register's own note is the whole problem in one line:
"Schatz, CMT and OIS definitions are not interchangeable without explicit evidence."

### 12.2 Why the source is not marked identified

Four committed statements disagree, and that disagreement is the reason - not an omission:

| artefact | what it says the German leg is |
| --- | --- |
| `data/usd-layer1-inputs/contract-v1.json#bundesbank_bbsis_2y` | "German 2-year Svensson **zero-coupon spot**", instrument `D.I.ZST...` |
| `backtester/importers/germany_2y/README.md` (default feed) | `BBSIS.D.I.**ZAR**...`, the derived yield |
| the warehouse rows under `de_2y_yield` | a ZAR vendor symbol and `DE2Y_PLACEHOLDER` under one key |
| `07_SOURCE_DECISION_SHEET.md` Â§0 | recommend **ZAR** as the pairing; ZST against DGS2 would mix par with zero-coupon |

So the panel's "Source identified: not identified" is correct on its own definition: every series the
factor declares must resolve to one exact identity with no competing identity on record, and two do
compete. The panel's verdict is not an evidence gap; it is the honest output of a real conflict that only
a model decision can settle.

The live page states the conflict itself. Opening F3's row on the published card on 2026-12-07 prints
"Published identity: derived: DGS2 minus a German 2Y zero-coupon spot", while the stored `de_2y_yield`
rows carry a ZAR vendor symbol. The page is therefore naming ZST as the German identity while the warehouse
holds ZAR - which is exactly why the column refuses to call the source identified, and why deleting or
relabelling the stored rows before D6 is answered would hide the defect rather than fix it.

### 12.3 What we already have

- **US leg.** DGS2 is packaged for 521 of 521 requested session starts in sealed dataset version 6; the
  status measures 486 values and the stored macro table holds 458 inside the window. Presence is not
  readiness: 0 of 521 packages carry `clock_verified`.
- **German leg, stored.** 2,134 rows over 2,113 distinct dates: **21 duplicated dates** from a January
  2024 placeholder manifest that overlap the Bundesbank manifest, and therefore **two vendor symbols under
  one series key**. 354 of the rows fall inside the requested window because the stored series ends
  2026-04-30. The originals are untouched; nothing was deleted or merged.
- **German leg, access.** Tested today, both candidate series, on two bounded ranges.

### 12.4 What was collected

Nothing was written to `de_2y_yield` and no spread was computed. What was collected is a **bounded access
test of both candidate series** - the two weeks at the start of the requested window (2024-12-02 to
2024-12-13) and the latest two weeks served (2026-11-02 to 2026-11-28) - committed as
`acquisition/samples/bundesbank-german-2y-convention-sample.json` (22,517 bytes, sha256 `06651562...`).
It records, per series and per range: HTTP 200, body bytes, sha256, the publisher's own `last update`
stamp, the unit and decimals, and every dated value including the explicit no-value rows.

Three findings, each measured rather than remembered:

1. **Neither series matches DGS2's convention.** DGS2 is a semi-annual par constant maturity rebuilt from
   the on-the-run note. ZST is a zero-coupon spot out of the Svensson curve; ZAR is a par-type yield, but
   derived from the same curve and on an **annual** coupon basis; a Schatz ISIN yield is one bond. No
   Bundesbank series is a semi-annual par benchmark, so "matched convention" has to be *defined*, not
   discovered.
2. **"About 1 bp higher" is not a constant.** On the 30 aligned dates the ZAR-minus-ZST difference runs
   from -1 bp to +1 bp, mean -0.1 bp, and it **changes sign between the two samples**: ZAR sits at or above
   ZST at the window start and at or below it at the latest date. Neither series can be recovered from the
   other by adding a fixed number, which is exactly why the substitution is not a technical detail.
3. **The refresh was observed.** Both files were refreshed on 2026-12-07 at 12:18 publisher-local, after
   05:00 London on the same date, with no time-zone field on the CSV. That supports the declared T+1
   bound; it does not verify any historical publication instant.

### 12.5 What the feed now says

Rebuilt (`npm run build:usd-25f-collection-feed`), the feed changes in five places and nowhere else:

- route **S5** moves from "Partially collected" to **"Access tested, convention not settled"** (amber),
  with `tested`, `answered` and `requested_sample_returned` all true and the sample's `status` as its
  cited evidence; `source_accepted` stays **false**, and the reason names the convention gap and the
  declared clock.
- **5 of 14** routes have now answered an access test (S1, **S5**, S6, S10, S11); 1 answered without the
  requested sample; 8 have none recorded; **0 of 14** are source-accepted.
- S5's collection line states the row arithmetic: 2,134 rows, 2,113 distinct dates, 21 duplicated, 354
  inside the window, series ends 2026-04-30, two vendor symbols on one key.
- **F3's row** gains a `legs` block (both legs, their stored counts and whether the sealed dataset packages
  them) and a `decision` block for **D6** (open, owner Astra and model, three options, the recommendation,
  why it matters). Its `next_action` now opens with that decision, and the inventory's own blocking action
  is kept in the same sentence rather than replaced. `open_model_decision` is now true for F3.
- F3's access sentence states each leg's own state instead of the worst route's alone, and S1 is named on
  F3 because it is the route the sealed DGS2 component actually travels: the factor's own route list is
  S5, S2, S1.

One consequence is disclosed rather than hidden: **F19** (`rates.relative-front-end-delta`) shares route
S5, so its access word moves with the route's - from "Partially collected" to "Access tested, convention
not settled" - and every factor row gains the additive `legs` block. F19's own collection, engine state,
next action and decision field are unchanged, and no other factor's access word moves.

Readiness is unchanged: 25 rows, 0 ready, 0 collected, 0 engine-ready, four denominators still never summed.

### 12.6 What remains before F3 is ready

1. **D6 answered** - the one decision below. Nothing else can be collected against a named German series
   until it is.
2. **The German series collected for the whole window**: 152 requested session starts (2026-05-01 to
   2026-11-30) are after the last stored German date, and the count of in-window session starts the 354
   stored rows actually cover is not published, so the gap is at least those 152 trading days.
3. **The duplicate reconciliation applied, not just counted**: the 21 January 2024 dates need a
   supersession record (placeholder rows marked superseded, originals kept), not a delete.
4. **The pairing packaged with the US leg** under one session rule, with both legs' observation dates and
   vintages carried, and the age gap kept as an input rather than erased.
5. **The publication clock verified** against dated captures rather than declared - one capture exists now,
   and one capture is not a history.

### 12.7 The one decision needed (D6)

**Question for Astra.** Which Bundesbank 2.0-year series is the German leg of the US-DE 2Y spread for this
backtest?

- **A. ZAR** - yield derived from the term structure for a bond with annual coupon payments, 2.0 years
  residual maturity. Par-type against DGS2's par; annual rather than semi-annual coupon; model-derived
  rather than an observed on-the-run benchmark.
- **B. ZST** - Svensson zero-coupon spot at 2.0 years residual maturity. A different curve type from DGS2:
  this is the pairing the contract currently names and the one the 2024 replay subtracted from DGS2.
- **C. A Schatz ISIN yield** - an individual bond, not a constant maturity.

**Recommendation: A, ZAR.** It is the only candidate that agrees with DGS2 on curve type, and the
assignment's own correction (Â§0.3 of the source decision sheet) already reaches that conclusion; it has
simply never been confirmed. B would put a zero-coupon spot into a par spread, and C would make the factor
bond-specific.

**Why it matters.** The answer fixes which series is collected, so it fixes the sign and size of every
spread the factor publishes, and the contract, the importer and the warehouse currently name different
answers. On the sample they differ by up to 1 bp in both directions - small per day, but a five-trading-day
change of a sub-10 bp spread sits inside a +/-5 bp threshold, so a 1 bp leg difference is not cosmetic. A
confirmation also lets the contract's `bundesbank_bbsis_2y` identity, the importer's default and the
stored rows be made to agree, which is what "identified" requires.

### 12.8 Checks run for this pass

| Check | Result |
| --- | --- |
| `node scripts/build_usd_25f_collection_feed.js --check` | the committed feed is the build |
| `node --test tests/usd_25f_collection_feed.test.js backtester/tests/required_inputs_dataset_reconciliation.test.js` | 21 of 21 |
| `node --test backtester/tests/backtest_engine_v2.browser.test.js` | 17 of 17, Chromium |
| `node --test tests/required_inputs_handoff_contract.test.js tests/gatherer_status.test.js backtester/tests/component_requirements.test.js backtester/tests/backtest_engine_v2.presentation.test.js backtester/tests/required_inputs_identity.test.js tests/data_gatherer_package.test.js` | 68 of 68 |

The bounded read was taken on 2026-12-07 with no key, no account and no purchase: two ranges, two series,
four responses, 625-969 bytes each.

### 12.9 Publication record for this pass

- Pull request **#67**, merged **2026-12-07T19:38:46Z** as merge commit `fd4ae9fa` onto `main` (`ef562921`),
  after merging `origin/main` into the branch (`5d21b905`) and re-running the checks.
- GitHub Pages build for `fd4ae9fa`: **built**, 2026-12-07T19:39:16Z.
- Live feed: <https://kevincreedycars-debug.github.io/trading-agent-dashboard/data/usd-layer1-inputs/usd-25f-collection-feed-v1.json>
  - HTTP 200, 105,695 bytes: `access_tested` 5 (S1, S5, S6, S10, S11), `source_accepted` 0, S5
  "Access tested, convention not settled", F3 `decision` D6 open with the ZAR recommendation, 0 of 25 ready.
- Live card read in Chromium against the published host: the counts line reads "5 of 14 source routes
  answered an access test ... 0 of 14 are source-accepted ... 8 have no access test recorded", the drawer
  prints S5's new word, the German row arithmetic and "Open model decision D6 ... Recommendation: ZAR",
  25 rows with none ready, and 390px stacks with no horizontal scroll. Screenshot: `tmp/live-f3-german-leg.png`
  (398,560 bytes, not committed).
- The dashboard's own files were not touched: no HTML, CSS, checklist, model or manifest change is in the
  commit, which is why the card's words update without a page edit.



## 13. F3 after D6: the leg is decided and collected

Written 2026-12-07 in a pass that touched F3 only. Section 12 records the state before the owner's answer;
this section records the answer, the collection it authorised, and what is still not established. No
dashboard file was edited, no other factor was started, and no spread was computed.

### 13.1 The decision, as recorded

The owner answered D6 on 2026-12-07:

> I approve Bundesbank's 2.0-year ZAR series as the German source for collection:
> `BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`. Record D6 as this source-selection decision.
> Preserve its annual-coupon derived-yield convention; do not describe it as perfectly matched to DGS2 or
> silently convert it.

It is recorded as `OWNER_INSTRUCTION`, not as a source approval, in
`acquisition/samples/bundesbank-german-2y-collection-record-20261207.json`, and it is published on F3's own
feed row. The convention is carried exactly as the publisher states it - "Yields, derived from the term
structure of interest rates, on listed Federal securities with annual coupon payments / residual maturity of
2.0 years / daily data" - and nothing converts it: the leg is an annual-coupon, model-derived par-type yield,
DGS2 is a semi-annual par constant maturity, and the difference stays visible instead of being netted out.

The decision settles the series. It does not settle the clock, the rights, or any spread arithmetic beyond
the registered rule; those are named in the record rather than assumed away.

### 13.2 What was collected and stored

One fetch, kept byte-for-byte, and the existing importer fed with that file, so the imported rows are exactly
the bytes whose digest is recorded:

| property | reading |
| --- | --- |
| endpoint | public BBSIS series route, no key, no account, no trial, no purchase |
| response | HTTP 200, 233,850 bytes, sha256 `13cf454c8698ecb37c27ec5b895693ba952119738148ac72df4ef92c02fd0d54` |
| history returned | 7,447 dated observations, 1997-08-07 to 2026-12-07, 3,274 weekend/holiday rows marked "No value available" |
| publisher stamp | `last update 2026-12-07 12:18:17`, unit `PROZENT`, two decimals |
| rows written | 151 for 2026-05-01..2026-11-30 (63 non-print days skipped), into the existing Bundesbank manifest |
| rows reused | 2,113 stored dates compared against the same fetch before the write and kept rather than rewritten; **0 mismatches, 0 dates absent from the source**, and the whole leg re-compared after the write |
| warm-up | 25 business days from 2024-10-28, already stored and verified rather than rewritten |
| stored now | 2,264 current rows on 2,264 distinct dates, 2018-01-02..2026-11-30 |
| staged for the engine | `backtester/tmp/bundesbank-de-2y-observations.json`, 549 observations, git-ignored because raw values stay private |

### 13.3 Coverage against the requested trading days

The registered join in `config/usd_l1_factor_rulebook_v1.json` (`age_profiles.bundesbank_daily`) reads the
newest observation dated **strictly before** the session date and carries it while at most five business
days old. Measured against the 521 requested session starts:

- **521 of 521 sessions** have an earlier German print;
- **521 of 521** are inside the five-business-day ceiling;
- **0** sessions are missing a print, **0** are expired by age;
- staleness in business days: 1 on 505 sessions, 2 on 8, 3 on 6, 4 on 2 (never 5 or more);

- the window holds 505 German prints plus 25 in the warm-up.

So the requested two-year coverage has no gap. What is covered is the *reading the registered join produces*,
not a print on every one of 521 dates: the Bundesbank prints on its own calendar, and a German holiday is
carried, which is what the rule says to do.

### 13.4 Duplicates and placeholders, reconciled by record

The 21 duplicated January 2024 dates were never a data-quality accident to be tidied away: the placeholder
rows were built as `us 2y - 2 points`, so their value on a shared date is **not** the Bundesbank value (2024-01-02:
placeholder 2.33, verified ZAR 2.41). They are now reconciled without deleting or merging anything:

- each of the 21 rows keeps its own value and id, gains `revision_tag = superseded_by_zar_20261207` and a
  `metadata.supersession` block naming the verified row that now speaks for its date;
- no row was deleted, and no value was rewritten;
- the placeholder manifest (21 rows, 2024-01-02..2024-01-31) carries a reconciliation note saying exactly that;
- the Bundesbank manifest's `row_count`, `coverage_start` and `coverage_end` were refreshed from the table
  (the import had left them describing the 151-row increment: `row_count` 151, start 2026-05-04), and the
  convention note and source digest were added to its metadata.

After the pass: 2,264 current readings on 2,264 dates, 21 dates holding a superseded row beside the reading,
**0 dates with two current readings**.

### 13.5 Timing: what was verified, and what could not be

The registered treatment is T-1, and it was not changed:

> `age_profiles.bundesbank_daily.first_usable`: "the newest Bundesbank BBSIS observation dated strictly before
> the session date", carried unchanged while at most five business days old.

What the source actually exposes was probed rather than assumed:

| probe | result |
| --- | --- |
| `GET /rest/` | HTTP 404, unknown path - no service index |
| `GET /rest/dataflow/BBSIS?format=structure` | HTTP 404, unknown path - no structure route |
| `GET /rest/data/BBSIS?format=csv&lang=en` | HTTP 400, mixed frequencies - CSV is per series |
| `GET /rest/data/BBSIS/<series>?startperiod=…&endperiod=…&attributes=all` | HTTP 200, 233,847 bytes - **the window parameters and the attributes request are ignored**; the whole current history comes back |
| `bundesbank.de/en/statistics/release-calendar`, `…/time-series/interest-rates` | HTTP 404 on both |

So the public API serves the **current revision only**: no vintage archive, no per-observation publication
instant, no stated time zone. Today's file was refreshed at 12:18 publisher-local on the same calendar date
as its newest observation, which is *consistent with* the T-1 assumption and proves nothing about any earlier
date. **Timing is therefore: join rule registered, publication clock unverified.** No row claims a verified
clock, and this pass did not invent a lookback or a tolerance.

### 13.6 Calculation: registered, and deliberately not computed

The rule is already registered in `config/usd_l1_factor_rulebook_v1.json`
(`rates.relative-front-end-delta`, RG-1):

> `usd_signal = sign((US2Y - DE2Y)_t - (US2Y - DE2Y)_{t-5})`; widening +1 USD, narrowing -1, unchanged 0.

`backtester/lib/usd_layer1_backtester/de_2y.js` and `rule_wiring.js` already implement the T-1 join and the
five-session change, so the calculation was **not** an open model question and is not invented here. It was
also **not run**: this pass collected and stored the leg, staged it privately for the engine, and computed no
spread, sign, threshold or weight. The leg has not been read by a run of the model.

### 13.7 What the feed now publishes, and the one question left

Rebuilt (`npm run build:usd-25f-collection-feed`), four things change and nothing else:

- **S5** reads "**Access tested, publication clock unverified**" (amber), with `tested`, `answered` and
  `requested_sample_returned` true, `source_accepted` still **false**, and its evidence now the collection
  record's `decision.status`;
- **D6** is published as **decided** (`ZAR`, 2026-12-07, owner instruction, series string, convention
  preserved, what it does not settle), and F3's `open_model_decision` is **false**;
- **F3's** required input names the decided series, with the inventory's replaced label quoted beside the
  substitution instead of being silently overwritten; the German leg's stored numbers are the collection
  record's own (2,285 rows, 2,264 dates, 505 inside the window, ending 2026-11-30), and the inventory's
  earlier read is carried beside them;
- **F3's `next_action`** is the one open question, not the answered one.

Counts that must not move do not move: **5 of 14** routes access-tested, **0 of 14** source-accepted, 8 with
no access test recorded, **0 of 25** factors ready, 0 collected, 0 engine-loaded.

**The one question left, for Astra:**

> Does the registered T-1 join count as sufficient availability evidence for the German leg, or must a
> per-release publication instant be obtained before any observation may be used at the 05:00 London cutoff?

It is one question because the series is decided, the coverage is complete and the arithmetic is registered;
what is unresolved is whether "dated strictly before the session" is accepted as the availability proof when
the publisher exposes no vintage archive. Either answer changes admissibility, not a single stored value.


Also named for the coordinator, not rewritten here: `contract-v1.json` still labels the series "Svensson
zero-coupon spot" with a `D.I.ZST…` instrument, because it is generated by
`scripts/build_usd_l1_input_contract.js`, which carries the ZST literal; the importer already defaults to
ZAR and needs no change; and the central inventory is a generated artefact whose generator is not in this
repository, so it keeps its pre-decision read and the measured position is published in the record instead.

### 13.8 Checks run for this pass

| Check | Result |
| --- | --- |
| `node backtester/importers/germany_2y/import_germany_2y.js --preview-only=true --start=2026-05-01 --end=2026-11-30` | `prepared_rows` 151, `skipped_missing` 63, `source_format` bundesbank_csv |
| the same importer with `--file=backtester/tmp/f3-zar-journal-20261207.csv …` and credentials | `[DE2Y] prepared=151 submitted=151 skipped_missing=63` |
| collection read-back (`scripts/f3_german_2y_collect.js`) | 2,285 rows under the key; 2,264 compared, **0 mismatches**; **0** dates missing in the warm-up and window; 521 of 521 sessions usable; staleness 1/505, 2/8, 3/6, 4/2 |
| reconciliation dry run, then `--apply` (`scripts/f3_german_2y_reconcile.js`) | 21 placeholder rows marked, 0 deleted, 0 values rewritten; 2,264 ZAR rows on 2,264 dates, 0 duplicate dates |
| post-write verification (`scripts/f3_german_2y_verify.js`) | 2,264 current rows, tag `base`; 21 placeholder rows, tag `superseded_by_zar_20261207`; every one carries its supersession block |
| `node scripts/build_usd_25f_collection_feed.js --check` | the committed feed is the build |
| `node --test tests/usd_25f_collection_feed.test.js` | 15 of 15 |
| `node --test backtester/tests/germany_2y_importer.test.js` | 4 of 4 |
| `node --test backtester/tests/usd_l1_engine_v1.test.js` | 16 of 16 |
| `node --test tests/required_inputs_handoff_contract.test.js tests/gatherer_status.test.js backtester/tests/component_requirements.test.js backtester/tests/required_inputs_identity.test.js tests/data_gatherer_package.test.js backtester/tests/required_inputs_dataset_reconciliation.test.js` | 69 of 69 |
| `node --test backtester/tests/backtest_engine_v2.browser.test.js` (Chromium) | 17 of 17, after updating two stale expectations to the published words |
| `node --test backtester/tests/backtest_engine_v2.build_tree.browser.test.js backtester/tests/component_requirements.browser.test.js` | 11 of 11 |

Two assertions in `backtester/tests/backtest_engine_v2.browser.test.js` named the previous state and were
updated to what the feed now publishes: S5's stage word ("Access tested, publication clock unverified"), and
the route count, which had read "4 of 14" since before S5's access test was counted. No page file was edited:
the panel renders `next_action` and the route words, so it followed the feed by itself.

The collection used the access already recorded for the German leg: a public endpoint, no key, no account,
no trial and no purchase. It wrote to the table and the manifests that already existed; no schema change, no
migration, no new table, and no dashboard file.

### 13.9 What this pass does not claim

- Not that the German series is a matched convention for DGS2: it is annual-coupon and model-derived, and no
  conversion was invented to close the difference.
- Not that the source is accepted: storage, derived-reuse and redistribution terms are still unrecorded.
- Not that any observation was knowable at 05:00 London on its own date.
- Not that F3 is collected or ready: the spread is uncomputed, the US leg's clock is unverified, and no
  session package carries the German series.
- Not that the contract or the inventory now name ZAR: both are listed for reconciliation above, and being
  listed is not being fixed.

### 13.10 Publication record for this pass

- Commit `38eefb2d` on `agent/usd-25f-progress-feed`, ten files: the collection record (new), the three
  reproduction scripts (new), the feed, its builder, its tests, the convention sample's forward pointer, the
  source decision sheet and this record.
- Pull request **#70**, merged **2026-12-07T20:33:32Z** as merge commit `5beae85b` onto `main`.
- GitHub Pages build for `5beae85b`: **built**, 2026-12-07T20:33:58Z.
- Live feed read back from the published host with a cache-buster:
  <https://kevincreedycars-debug.github.io/trading-agent-dashboard/data/usd-layer1-inputs/usd-25f-collection-feed-v1.json>
  - HTTP 200, **113,195 bytes**;
  - S5 `access_verified_clock_unverified`, "Access tested, publication clock unverified", `tested` true,
    `source_accepted` false, collection `collected`;
  - F3 `decision` **D6 decided**, `ZAR`, 2026-12-07, `BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`,
    `open_model_decision` false, next action "Astra answers F3-CLOCK ...";
  - German leg 2,285 rows, 2,264 distinct dates, 505 inside the window, last 2026-11-30;
  - `required_input[1]` names the decided series;
  - 5 of 14 access-tested, 0 of 14 source-accepted, 0 of 25 ready.
- No dashboard file was touched: the card's words change because the feed it already reads changed.
### 13.11 Astra's return on F3-CLOCK: the evidence found, and what it changes

Astra answered on 2026-12-08 with four instructions: keep the T-1 join but do not treat it as
availability proof; separate "was it available before 05:00 London" from "is this the version that
was available then"; look for a documented schedule, dated releases and a revision policy; and
confirm RG-1 and the rulebook are explicitly bound to the selected model before any calculation.
What was found is recorded in `acquisition/samples/bundesbank-german-2y-collection-record-20261207.json`
under `astra_followup_20261208`. Nothing was recollected, nothing was recomputed, no join changed,
no timestamp was invented and no dashboard file was touched.

**The probe line in §13.5 is withdrawn.** The release-calendar and time-series pages do exist; the
guessed paths were wrong. Read on 2026-12-08:

| probe | result |
| --- | --- |
| `bundesbank.de/en/statistics/statistical-release-calendar` | HTTP 200, **147 entries**, every one date + statistic + reporting period, **no clock time and no time zone** |
| the same page's own filter, `dateFrom=2024-11-01&dateTo=2025-01-31` | **0 results** (the same call for `2026-12-01..2026-12-31` returns 10) |
| `api.statistiken.bundesbank.de/rest/metadata/dataflow/BBK/BBSIS` | HTTP 200, 1,554 bytes, **no annotation**, no release or revision text |
| `api.statistiken.bundesbank.de/rest/metadata/datastructure/BBK/BBK_SEIS` | HTTP 200, 54,786 bytes, **0 annotations** |
| SDMX help, data-query parameters | `firstNVintages`, `lastNVintages`, `startVintage`, `endVintage` exist but "applies only to real-time data" - not to `BBSIS` |

So the documented schedule is **issue-level and date-only**, has **no entry for the backtest
window**, and the series metadata declares no schedule at all: **availability before 05:00 London is
established for no observation in 2024-12-02..2026-11-30.** The only publication evidence the
series itself carries is a series-level `last update` stamp, read three times (2026-11-19 12:22:17,
2026-12-01 12:41:44, 2026-12-07 12:18:17). All three fall around midday Berlin time on the
observation day, which is *consistent with* T-1 and is not a per-release record for 2024.

On revision: the Bundesbank states that first-published data are provisional and "subject to later
statistical revision", and its real-time database keeps dated vintages - but only for about 280
macroeconomic indicators (national accounts, monthly business and labour surveys, prices), and the
API's vintage parameters apply to those flows only. **No vintage of this series is retrievable.** The
one comparison available is our own, and it is narrow: 2,113 rows already in the warehouse at the
2026-12-06 14:00Z storage snapshot equal the 2026-12-07 fetch to two decimals across
2018-01-02..2026-04-30, so no revision of those dates happened in those final 30 hours. It does not
reach back into 2024, because the rows' own capture instant is not recorded here and `created_at`
could not be read this session. The stored leg is therefore **today's version of history**, kept as
unverified retrospective input - not marked verified, not marked engine-ready.

On the calculation: **it does not belong to this model, and it was not run.** The published feed's
`backtest.model` is `usd-layer1-challenger-v1`, whose implementation carries nine mechanisms and no
spread mechanism at all, and whose own text says "F3 (US-DE 2Y spread) is no longer read through
EUR/USD: the spread is missing data". RG-1 lives in `rule_wiring.js`, which calls itself
"experimental ... for the intended USD model" and says "nothing here votes in the published
challenger"; `config/usd_l1_decision_rules_v1.json` names RG-5, RG-3, RG-2, RG-4 and RG-8 and never
RG-1; the 25-row rulebook carries no model id; and the H1 package says the two reference config files
"describe the old experiment". Existing in the repository is not being bound to the model.

Checks run for this pass: the collection record parses (`node -e` read of
`astra_followup_20261208`); the five publisher reads above; and one metadata probe that replaces the
wrong-path 404s. No feed rebuild, no browser suite and no collection script was run, because no
published artefact and no stored value changed.

Two things were sent onward rather than done here:

- the **ZAR generator correction** for the coordinator, spelled out literal by literal in
  `qa/COORDINATOR_ACTION_ZAR_CONTRACT_GENERATOR_20261208.md` (the `h1_acquire.js` source block, the
  contract generator's label/instrument, the coverage prose, then `npm run input:contract` and a
  re-read of `derived_us_de_2y_spread`; the conservative T+1 clock bound is explicitly to be kept);
- the narrowed question for Astra: with no per-release instant obtainable from this source and no
  vintage archive, does the registered T-1 join stand as the availability rule - and if the leg is
  ever to be calculated, who binds RG-1 and the rulebook to a named model version first?

### 13.12 F3 closed as collected raw data, not as verified evidence

The investigation is closed where evidence gathering can close it, and the closure is recorded as
`f3_closure_20261208` in `acquisition/samples/bundesbank-german-2y-collection-record-20261207.json`.
Four states are kept apart rather than merged into one verdict:

- **Availability before each cutoff: `UNVERIFIED_BEFORE_EACH_CUTOFF`.** The release calendar is
  issue-level, date-only, clockless and empty for 2024-11-01..2025-01-31; the SDMX structures carry no
  annotation; the vintage parameters do not apply to this flow. One series-level `last update` stamp
  seen around midday Berlin is consistent with T-1 and is not a per-release record.
- **Vintages: `NO_ESTABLISHED_HISTORICAL_VINTAGE`.** The stored history is today's version of history.
  The one comparison available (2,113 rows equal to two decimals, 0 mismatches in 2,264) bounds
  revision to the final thirty-odd hours and reaches nowhere near 2024.
- **The T-1 join: `RULE_NOT_PROOF`.** It says which observation a session may read; it does not say
  when the publisher made it readable.
- **RG-1: `NOT_BOUND`.** It is not explicitly bound to the selected model and **must not be run as
  that model's F3 calculation**.

The phrase discipline is part of the finding: *no evidence was found through the tested routes* is
recorded as exactly that, and **not** as *evidence cannot exist*. A route that was not tested, or a
capture that could be made later, is an open door, not a negative result.

F3 therefore stays **one of the 25 required factors** as collected raw data with two blockers
(`input_verification`, `model_binding`). It is not verified, not engine-ready, not excluded, and no
timestamp was invented. If it is ever used under an assumed timing rule, that requires an **explicit,
labelled unverified-run policy** that names the assumed rule per observation and states that the output
is conditional on it; such a run can never be counted, described or filed as verified evidence. No such
policy has been written or approved, so no calculation may be run on this leg today.

### 13.13 Two-worker collection pilot prepared, and what it is not

The owner asked for a two-worker pilot that keeps collection moving while the F3 model question sits
with the coordinator. What exists after this pass:

- the central file mailbox this repository already shipped (`scripts/coordination.js`, `npm run
  test:coordination`) now has its register back at its documented path —
  `docs/orchestration/projects.json`, canonical root `D:/trading-agent-data-gatherer`, mode
  `manual-file-mailbox`, two workers, both `instructions_published_awaiting_worker`;
- two worktrees and branches (`D:/trading-agent-data-gatherer.wt/usd-25f-acm` on
  `workers/usd-25f-acm-20261208`, `…/usd-25f-cboe` on `workers/usd-25f-cboe-20261208`), each with its
  own gitignored staging directory;
- one short assignment each, on two hosts that need no owner permission and spend no credit:
  **F21 / route S8** (NY Fed ACM term premium, ≤6 GETs to `www.newyorkfed.org`) and **F1 / route S4**
  (Cboe VIX ten-close comparison, availability record and Cboe terms, ≤3 GETs, reusing the 725 stored
  records);
- paste-ready prompts in `docs/orchestration/AGENT_MESSAGES.md`.

Not claimed: no window was opened, no worker was started, no submission exists, and
`scripts/coordination.js check` therefore reports `pending 0`. Isolation between the two windows is
**instruction-only** for credentials — the machine-level secret store
`%USERPROFILE%\.trading-agent-dashboard\secrets\credentials.clixml` is readable by both — and the
enforced parts are the mailbox's register and hash checks and the secret-scan pre-commit hook. Neither
worker may write storage, merge, deploy, edit a model definition, purchase access or approve a
substitution; the coordinator remains the sole integrator.

