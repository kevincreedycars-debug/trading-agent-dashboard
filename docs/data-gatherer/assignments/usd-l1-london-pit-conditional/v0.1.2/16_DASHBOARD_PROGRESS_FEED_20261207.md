# 16 - What the USD 25-factor backtest has actually secured, on the page

Written 2026-12-07 by the data-gatherer lane (`agent/usd-25f-progress-feed`, cut from `origin/main` at
`690a5763`). Branch only; not merged, therefore not live.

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
  2026-12-06T21:25:35.830Z, identity `a0ec8618…`, manifest `4b988fb8…`, 0 clock-verified) and `history`
  (version 3, six packages, read 2026-12-03T20:42:24.988Z, `reading: historical`, `superseded_by: 6`).
- `stages.storage.panel_status` and `stages.engine.panel_path` keep the panel's own version 3 read and label it
  `historical` / `earlier`; `reconciliation` names what is no longer left standing.
- `required-inputs-model.js` reads the sealed position from the feed per contract series (the identity map ties
  gatherer `us_2y_yield` to contract `h15_dgs2`). The coverage layer now reads "521 of 521 requested
  session-inputs are stored in dataset v6, sealed at …, The panel's own status records its earlier dataset v3
  read of 6 session-inputs, preserved as historical evidence".
- The DGS2 factor's row states both numbers with their own denominators: "486 of 521 requested sessions carry a
  value … 521 of 521 requested sessions carry a stored package in dataset v6, and a stored package is not a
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
  "4 of 14 source routes answered an access test with the requested sample; 0 of 14 are source-accepted …";
- "Dataset version 3 held 6 of 521 requested session-inputs … preserved as historical evidence and superseded
  by version 6" is drawn as history, and no visible line presents six sessions as the current position;
- the DGS2 row states 521 of 521 stored in dataset v6 beside the 486 values the status measures, and keeps
  "not a ready morning";
- at 390px the panel stacks with no horizontal scroll; switching the asset to EUR removes the panel and
  switching back to USD redraws the same 25 rows with no page errors.

No publication blocker remains for this display. The owner decisions in section 7 are unchanged and are named
on the card as blockers rather than hidden.


