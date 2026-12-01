# Backtest Engine v2: the asset-specific build tree (2026-11-30)

`backtest-engine-v2.html` now opens on a choice: an **Asset**, then a **Backtest** for that asset. The ten
elements below are the build tree for that choice, each element carrying one of three published states, a list
of its own dependencies, and a hover/focus card that says exactly what is missing or being built. The
right-hand inspector shows the same words plus every dependency's artefact, field, value and stamp.

This is a presentation change over evidence that already existed, plus one interface for a lane that does not
exist in this tree yet. No model, rule, score, workflow, dataset or n8n object was changed.

## 1. What changed

| File | Change |
| --- | --- |
| `backtest-engine-v2.html` | The selector row inside the existing head card (`#crAsset`, `#crBacktest`, `#crRefresh`, `#crSelectNote`) and the summary strip above the drawing (`#crBuildSummary`). Cache-busting query moved to `20261130-build-tree-1`. |
| `backtester/assets/backtest-engine-v2.manifest.json` | A `build` block: the three states and their meanings, the six-to-three map, the asset catalogue, the registered backtest, 39 dependencies across the ten elements, the three summary rows, and the gatherer interface address. Two sources added (`levels`, `comparison`). |
| `backtester/assets/backtest-engine-v2.js` | Build-tree derivation, the two dropdowns, the summary strip, per-element dependency rows, the hover/focus card, the dependency section in the inspector, the unregistered-asset state, and a refresh that re-reads every artefact. |
| `backtester/assets/backtest-engine-v2.css` | The selector row, summary strip, status markers, dependency rows and hover card. Additions only; the bands, wires, cards, inspector frame and shared navigation are untouched. |
| `backtester/tests/backtest_engine_v2.build_tree.test.js` | 13 tests over the derivation, run against the committed artefacts. |
| `backtester/tests/backtest_engine_v2.build_tree.browser.test.js` | 5 tests in Chromium: 1440px and 390px, an unreadable artefact, a published gatherer status, and the shared bar and rail. |
| `backtester/tests/fixtures/gatherer-status-example.json` | The example payload for the gatherer interface. A test fixture only; never served, never offered as a backtest. |
| `docs/dashboard-design/BUILD_TREE_GATHERER_STATUS_INTERFACE.md` | The contract that lane publishes to. |

## 2. The catalogue: eight assets, one research backtest

The dropdown lists the eight assets the rail already lists - USD, EUR, Gold, Silver, NQ, BTC, WTI, GBP. Only
USD carries a registered backtest, `usd-25-factor-research`, and it is the only option the second dropdown ever
offers. The constant fixture, the production baseline replay and the two challenger adapters are steps *inside*
that backtest and are shown in the inspector as steps: none of them is offered as a second research backtest,
and `not_offered` in the manifest says so in the page's own words.

For the other seven assets there is nothing to choose. The second dropdown is disabled and reads **No backtest
registered**; the tree draws no elements at all; the summary strip is hidden; the inspector says the same; and
the sentence on screen states that nothing is inherited from the USD build. A test asserts that the Gold tree
contains no node, number or stamp from USD.

## 3. Where every status comes from

An element is the **worst** of its own dependencies and never better. A dependency is read by the rules the
manifest already uses (`exists`, `eq`, `gt`, `eqPath`, `olderThanPath`), in order, first match wins. Six
evidence states map to the three published ones: `complete` to **Available**; `pending`, `stale` and `inactive`
to **In progress**; `blocked`, `unknown` and anything unrecognised to **Element missing**.

| Element | Dependencies, and the field each is read from |
| --- | --- |
| Layer 1 strategy | `decision-rules-v1.json` `version`, `families.length`; `spec-check-v1.json` `verdict`, `spec.id`, `spec.specification_version`, `spec.model`, `spec.rule_defined`; `n8n-execution-evidence-v1.json` `workflows.children[2].id` |
| Required inputs | `input-retrieval-v1.json` `models`, `capture_corpus.entries`; the gatherer deployment, the gatherer dataset |
| Historical data | `evidence.source_dataset.sessions`, `source_dataset.cutoff_contract.cutoff_local`, `historical_validity.receipted_complete`; the gatherer deployment, the gatherer dataset |
| Validate inputs | `evidence.sweep.summary.records`; `input-retrieval-v1.json` `statement`; `evidence.claims.historical_availability.status` |
| Blocked | `evidence.sweep.summary.by_validation_mode.structural.failed_verification`; `readiness.published.counts.blocked` |
| Generate call | `n8n/fresh-call-v1.json` `deployed_identity.parent_workflow_id`, `live_call.child_executions[model=challenger].execution_id`, `verdict.status` |
| Market x test matrix | `usd_layer1_market_matrix.json` `tests`; `readiness.published.counts.scored`, `measured_tick_replay`, `blocked` |
| Outcomes data | `readiness.published.markets`; `m5-archive-status.json` `coverage.instruments_with_bid_ask`; `level-snapshots/index.json` `snapshots[0].generated_at_utc` |
| Compare with baseline | `parity-v1.json` `ok`, `checked`; `model-comparison-v1.json` `models` |
| Results dashboard | `evidence.schema_version`; `readiness.published.counts.scored`; `counts.ready`; `advantage.status` |

Two further artefacts are declared as sources so the tree can bind them: the pre-session ladder index and the
model comparison. Both already existed and are already published.

The states today, read from the committed artefacts: `blocked`, `call` and `baseline` are **Available**;
`strategy`, `required`, `history`, `validate`, `matrix`, `prices` and `results` are **Element missing**, each
for a named reason (the candidate's rule is not validated; 0 captures held; 0 of 725 mornings receipted;
availability `not_established`; 11 of 24 cells blocked; bid and ask for 0 of 4 instruments; 0 of 24 cells
ready). The strategy's identity dependencies do resolve - candidate `USD-L1-LONDON-PIT-CONDITIONAL`, version
`0.1.0`, model `usd-layer1-challenger-v1` - but its own adjudication records `CONFIG_BLOCKED` with
`rule_defined: false`, so identity is not mistaken for validation. No element is **In progress** today, because
every element with a pending dependency also has a missing one - the yellow state is visible on those
dependencies and on the dataset summary row.

## 4. Missing evidence never reads green

- A source that fails to load is recorded as failed; every rule that reads it returns `unknown`, which maps to
  **Element missing**. The dependency row says `unavailable - the page could not read it`.
- A rule path that resolves to nothing falls through to the next rule and ends at `unknown`.
- A sentence whose template cannot be filled is not printed; the manifest's own fallback is printed instead.
- An element with no dependencies is **Element missing**, not available.
- A state the page does not recognise maps to **Element missing**.

## 5. Available software is not a finished build

The strip above the drawing carries three rows, each read from its own artefacts:

| Row | Read from | Today |
| --- | --- | --- |
| Engine software | `spec-check-v1.json` `verdict` | **Available**: the specification verdict is `pass`, with 3 hand examples and 3 corrupted calls caught |
| Complete dataset | `historical_validity.receipted_complete`, then `source_dataset.sessions` | **In progress**: 725 mornings structurally accepted, 0 receipted |
| Completed backtest | `published.counts.ready`, then `counts.scored` | **Element missing**: 0 of 24 ready (4 scored, 1 proxy-scored, 8 measured by tick replay, 11 blocked) |

The note under them says, in the page's own words, that these three are kept apart on purpose: available engine
software can sit beside an incomplete dataset and a backtest that has not finished. A green element is never a
claim that the build runs end to end.

## 6. The gatherer, as a dependency of the tree

The historical data gatherer is a **dependency of `Required inputs` and `Historical data`**, not a second tree,
score or backtest. It is read from one address, `data/usd-layer1-inputs/gatherer-status-v2.json`, which does not
exist yet. The page draws it as **two dependencies on each element** - **deployment availability** and **dataset
completeness** - because one status can establish one without the other. Until the file exists, both read
**Element missing** with the sentence that says no status has been published and that reported development is
not verified deployment. Absence is not progress, an unreadable file is not progress, and neither dependency can
make the other green.

The contract the lane publishes to is `BUILD_TREE_GATHERER_STATUS_INTERFACE.md`: one file. The research
specification, gatherer assignment and executable model are compared field by field, and the dataset must
publish its own identity; a near-match is a mismatch. The deployment is green only when `deployment.verified`
is `true` with a non-empty `deployment.evidence` list. The dataset is green only when its own identity is
valid, its period is explicitly confirmed, `coverage.ready_series` reaches `coverage.required_series`, and
its four-field session record is valid. The session fields are printed as published and never inferred from
one another. A file that will not parse, a v1 file, an identity mismatch or an unrecognised `state` is refused
and both dependencies stay missing; a pending period or an invalid session record leaves only the dataset
missing. An explicit `state: "building"` is the only input that reads **In progress**.

## 7. Timestamps and refresh

Every dependency prints the artefact it read, the field, the value and that artefact's own stamp
(`generated_at`, `frozen_on`, `created_at`, or none). The status line reads `N of 12 evidence sources read -
read HH:MM:SS UTC`, where the time is when the page last fetched, not when the evidence was built; the
inspector's footer keeps the evidence build time separately. **Refresh evidence** re-reads all sources and the
gatherer status without reloading the page.

## 8. What is preserved

The approved design format is unchanged: the shared bar and rail on every page (byte-identical, regenerated
from the partial and checked at 15 pages), the navy page, the purple configurable band, the cyan wires, the
three bands, the ten cards and the nine connections, and the right-hand inspector with its `Sof / Dep / Dat /
Res` dimensions and its "Build progress & next actions" disclosures. The selector row is inside the head card
that was already there, and the summary strip sits above the drawing inside the flow card; neither is a new
panel and neither moves anything the approved reference placed.

The three states are a word as well as a colour, and the only shape difference is the red triangle with an
exclamation for **Element missing**; a dot marks the two live states. The accessible description of each card
is the same sentence the hover card shows.

## 9. Verification

| Command | Result |
| --- | --- |
| `node --test backtester/tests/backtest_engine_v2.build_tree.test.js` | 13/13 |
| `node --test backtester/tests/backtest_engine_v2.build_tree.browser.test.js` | 5/5 (1440px, 390px, unreadable artefact, a published gatherer status, shared bar and rail) |
| `node --test backtester/tests/backtest_engine_v2.browser.test.js` | 6/6 - the previous guard, unchanged |
| `node --test backtester/tests/backtest_engine_v2.presentation.test.js tests/usd_l1_market_readiness.test.js` | 13/13 |
| `node --test tests/spec_check.test.js` | 5/5 - the four identity fields are generated and pinned |
| `node scripts/build_usd_l1_platform_evidence.js --check` | reproduced, 0 changes |
| `node backtester/scripts/build_shared_nav.js --check` | 15 pages, 21 rail entries, 9 outbound, 0 changes |
| `node scripts/test-local.js` (full suite) | not re-run for this revision. Previous run: 1378 tests, 1366 pass, 7 fail, 5 skipped; the failures are the unrelated browser/legacy tests below. |

The full suite's failures are not this change: `tests/backtesting_h1.browser.test.js` (1),
`tests/dashboard_globe_landmasses.browser.test.js` (2), `tests/h1_candidate_dxy_cash.test.js` (1),
`tests/live_trading_chart_zoom.browser.test.js` (1) and `tests/research_library.browser.test.js` (1) fail the
same way in a clean worktree at `origin/main` `1759c9dd`. The seventh,
`tests/live_trading_lane_status.browser.test.js`, passed 8/8 when run alone and failed once under full-suite
load. No page, test or artefact in this change is imported by any of them.

Browser checks exercised, at both 1440px and 390px: the eight-asset dropdown with one registered backtest; ten
elements, each carrying its own two to eight dependency rows; hover showing the sentence and the dependency list;
keyboard focus showing the same card; `Enter` opening the inspector; `Escape` closing it; the Gold selection
drawing no elements and inheriting no USD text; switching back restoring every status; **Refresh evidence**
updating the read time; no horizontal overflow; no page errors.

## 10. Boundaries

- No model rule, scoring rule, dataset, manifest of evidence, workflow or n8n object was changed.
- No backtest was run and no number was recomputed. Every figure on the page is read from an artefact that
  already existed, except the two sources newly declared (`levels`, `comparison`), which also already existed.
- No gatherer was built: the page defines the interface and shows both dependencies, deployment and dataset, as
  missing.
- Nothing is written to Supabase or n8n by this page, at build time or at run time.

## 11. Pull request and publication

| Item | Value |
| --- | --- |
| Pull request | [#42](https://github.com/kevincreedycars-debug/trading-agent-dashboard/pull/42), `design: an asset-specific build tree on Backtest Engine v2`, base `main` |
| Branch | `codex/asset-build-tree-v1` |
| Final branch commit | `f2d23a3c` |
| Merge commit | `55a754d0` - squashed to `main` on 2026-12-01 at 11:21:28Z |
| Live site | https://kevincreedycars-debug.github.io/trading-agent-dashboard/backtest-engine-v2.html |

GitHub Pages publishes `main`, so the merge was the deploy. The four served files were fetched cache-busted and
compared with `55a754d0` after Pages updated; each is byte-identical to the merged file (line endings aside):

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `backtest-engine-v2.html` | 22,221 | `8FB749D4B835D6DAA925FB23067A1F8DB294E82FC4FF2AE9F2281FDEA1A08848` |
| `backtester/assets/backtest-engine-v2.js` | 65,332 | `85A77210F40783D64900C21B7756C42978A30D34AA374236E01D98C4F9027E24` |
| `backtester/assets/backtest-engine-v2.css` | 51,826 | `A2A99D616E63745A8AC4AFDAF14E32C43798CFB6F45EDD578724110AC3F11EE8` |
| `backtester/assets/backtest-engine-v2.manifest.json` | 96,088 | `6CEC082F5F52B6B875FFBC563A6895491D271D80F766967C9B52501343440236` |

The live page was then loaded in Chromium at 1440px. It drew the ten elements with the statuses in section 3;
the strategy card showed eight dependencies, with `adjudication` the only red one and the candidate, version
and model named; both gatherer rows on `Historical data` read **Element missing** from the unpublished status
file; and the page raised no errors and made no failed requests. Nothing in this change needs a data rebuild:
the page reads the artefacts it already read.

This verification record itself was committed after the merge as a documentation-only follow-up. No page,
manifest, reader or stylesheet byte changed, so the four hashes above remain the served bytes.

