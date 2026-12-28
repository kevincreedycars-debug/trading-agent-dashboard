# Backtest Results: the artefact contracts the page already reads

`backtest-results.html` reads three committed artefacts at every open and thirteen more when they exist (sixteen data
files in all: three required, thirteen optional). This note states the shape of the optional ones and of the private
preview, so the results that are still to come land on a page that is already built to draw them. Section 7 states the
two artefacts section 07 reads and section 8 the comparison and summary section 08 reads.

> **Published 2026-12-27.** Both optional artefacts now exist and the page draws them:
> `usd-25f-v12-direction-filtered-l2l-v1.json` (built by `scripts/build_usd_25f_v12_l2l_expanded_results.js`) and
> `usd-llm-challenger-v2-results-v1.json` (built by `scripts/build_usd_llm_challenger_v2_results.js`). The two
> sections below keep their original wording as the contract; what was added to each shape at publication is listed
> under "Carried at publication".

## 1. The direction-filtered Full L2L 5R and Half L2L 3R pass

`data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json`

Until it existed the two direction-filtered strategies were named in the filter and shown as not run, with the reason.
When it was published the same rows, cards, curves, gallery and examples drew from it, filed apart from the standalone
simulation and never added to it.

**Carried at publication.** The artefact is the four runs the owner asked for on the expanded fixed grid: the two
direction-filtered rules as `sources[role = primary]` and the two standalone rules, direction both, as
`sources[role = standalone]`. Both carry the `rules.<rule>.pooled` / `markets.<market>` Phase 22 shape and `paths`.
Beside them the artefact states:

- `expanded_grid`: the path, digest, totals and per-instrument steps of
  `data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json`, the mechanically extended ladders (same anchors, same
  spacing, every archived rung reproduced, the half grid as the midpoint of every adjacent pair);
- `reconstruction`: the words **retrospective fixed-grid reconstruction**, how many sessions precede the anchors
  (480 of 521), the phrase the page prints wherever these figures appear, and `preserved_historical_results` quoting
  the untouched 41-session Phase 22 figures;
- `matched_sessions`: Astra V2's 64 committed assessments and the engine on the same 64 sessions, four arms
  (`engine_directional`, `engine_trade`, `astra_directional`, `astra_trade`), each with `rules.<rule>.pooled` and
  `markets`, plus the 64-row `session_rows` exchange and a compact `headline`;
- `direction_filter.armed_direction`, `.rule`, `.note`, `coverage`, `limits`, `not_claimed`.

The page reads `sources[role = primary]` for the two direction-filtered rows and `sources[role = standalone]` for the
two expanded standalone rows; a source with no `standalone` entry leaves those two rows showing the waiting reason.


```json
{
  "schema_version": "usd-25f-v12-direction-filtered-l2l-v1",
  "built_on": "YYYY-MM-DD",
  "research_only": true,
  "direction_filter": {
    "armed_direction": "how the pass chose its side, in the builder's own words",
    "rule": "the filter's rule id",
    "note": "anything a reader must know about the filter, or omitted"
  },
  "sources": [{
    "role": "primary",
    "label": "the tapes this pass read, named as the artefact names them",
    "rules": {
      "documented_reclaim_5r": {
        "rule": { "id": "documented_reclaim_5r", "version": "…", "r_multiple": 5 },
        "pooled": { "sessions_tested": 0, "orders": 0, "filled": 0, "target": 0, "stop": 0, "open": 0, "no_fill": 0,
                    "resolved": 0, "win_rate_pct": 0, "r_net_total": 0, "max_drawdown_r": 0, "max_drawdown_pct": 0,
                    "equity_curve": [], "paths": [] },
        "markets": { "EURUSD": {}, "XAUUSD": {}, "NAS100": {}, "BTCUSD": {} }
      },
      "documented_reclaim_3r": {}
    }
  }]
}
```

The `sources[0].rules.<rule>.markets.<market>` and `pooled` blocks are the Phase 22 `l2l_simulation` shape exactly,
read by the same functions; a market block carries `paths` and an `equity_curve` in that same shape. The page reads,
and only reads: `direction_filter.armed_direction`, `.rule`, `.note`, `source.label`, and then `pooled` /
`markets.<key>` with `filled`, `target`, `stop`, `open`, `no_fill`, `resolved`, `win_rate_pct`, `r_net_total`,
`max_drawdown_r`, `max_drawdown_pct`, `equity_curve` and `paths`. A missing figure is printed as a dash and never as
zero.

`tests/backtest_results.browser.test.js` exercises this path today by serving a fixture at the URL through
Playwright's routing: 20 strategy rows, 20 curve paths, 508 gallery trades and 16 example groups, with the
direction-filtered cards prefixed `Direction-filtered ·`.

## 2. Astra V2's results

`data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json`

Until it existed Astra V2 was a proposal only: every V2 cell read `not run`, `proposed` or `awaiting` and the caveat
said so. Now it is published the comparison rows, the side-by-side column, the markets column, the overview card and
the caveat all read it.

**Carried at publication.** The figures are a transcription of the challenger lane's own Coordinator report,
`data/usd-layer1-inputs/usd-llm-challenger-v2-report.json` (execution 8308 of workflow `V43a5gWNOy585o74`, capture
sha256 `e6d1a55282c92458ebf0ed605036591846e1563c36257ffb7fd159cb6d05ec30`), together with its run record
`usd-llm-challenger-v2-run-8308-record.json`, the run compare, the assessment export and the 2-morning overlap
simulation. `intake.naming` reconciles the two filenames: the lane's report keeps its own name and schema and the
dashboard's expected name is this transcription, with the report's digest pinned. `intake.provenance` recomputes every
digest the report pins and refuses a mismatch. `sample.mornings` is 64 (54 balanced primary), so the page prints
`of 64` for V2 and keeps `of 20` for the twenty-morning V1 diagnostic. `l2l` stays `null`: Astra V2 carries a
direction and a trade answer, no entry, stop, target or R, and the mechanics comparison is published apart in
`usd-25f-v12-direction-filtered-l2l-v1.json#matched_sessions`. `ladder_comparison.status` is `PREPARED_NOT_EXECUTED`:
the second blinded request over the 41 ladder-eligible mornings has not been run and no figure from it is published.


```json
{
  "schema_version": "usd-llm-challenger-v2-results-v1",
  "built_on": "YYYY-MM-DD",
  "research_only": true,
  "status": "published",
  "purpose": "one sentence, printed in the side-by-side 'What it is' row",
  "sample": { "mornings": 20, "frame_mornings": 521, "seed": "the seed the sample was drawn with" },
  "engines": [{
    "id": "astra_v2",
    "label": "Astra V2 (<model>)",
    "model": "<model>",
    "dxy": { "benchmark": "DXY.cash", "calls": 0, "scored": 0, "hit": 0, "miss": 0, "no_call": 0,
             "accuracy_pct": 0, "wilson_lower_95_pct": 0 },
    "other_benchmarks": [{ "market": "EURUSD", "scored": 0, "accuracy_pct": 0 }],
    "answers": { "BULLISH": 0, "BEARISH": 0, "NO_CALL": 0, "trade_yes": 0 },
    "cost": { "total_usd": 0, "requests": 0 },
    "execution": { "execution_id": 0, "n8n_workflow_id": "…" }
  }],
  "l2l": null,
  "limits": [],
  "not_claimed": []
}
```

`status` must be exactly `published` for any figure to print; anything else leaves the awaiting wording in place.
Astra V2 carries no entry, stop, target or R, so `l2l` is expected to stay `null` and the page prints that it carries
no trade. Nothing is averaged across engines and no V2 figure is added to the engine's or Astra V1's.

`tests/backtest_results.browser.test.js` exercises this path today with a fixture: `19 of 20 63.16 % 41.03 % 1
$0.310000 for 1 request`, the `Astra V2 (FIXTURE-MODEL)` column header, and the published market cell.

## 3. The private five-minute candle preview

The tapes are a private local research copy under the Data Gatherer's `.local` store. They are **not** committed, not
redistributed and not published, and nothing in this repository copies one. The preview is a loopback server plus a
page, and the owner's instruction of 2026-12-27 is recorded as the authorisation:

- `data/usd-layer1-inputs/usd-25f-v12-private-replay-preview-authorisation-v1.json` - the instruction quoted, what it
  permits (read the private tapes, bind 127.0.0.1 only, four markets, the 41 ladder-eligible sessions 2026-10-05 to
  2026-11-30), what it does not permit, the private store path, the accepted package-manifest digest
  `20640f6b4241f448b0a413ac56a550d648daea591c7bffc60811e38eadea0f08` and the committed ladder snapshot's digest.
- `scripts/serve_private_replay_preview.js` - `npm run preview:private-replay` on port 4175, `127.0.0.1` only (any
  other host is refused at start). Two read-only endpoints: `GET /private-preview/authorisation` (the record plus a
  presence probe, no tape) and `GET /private-preview/tape?market=…&date=…`. Before one bar is returned: the
  authorisation must exist and permit the read; the market must be one of the four lanes and the date inside the 41
  eligible sessions; the manifest's sha256 must equal the accepted pin and the tape's own sha256 must equal its entry
  in that manifest. Any failure answers a refusal with its code (`no_authorisation`, `market_not_permitted`,
  `session_not_eligible`, `manifest_digest_mismatch`, `no_tape`, `tape_not_in_manifest`, `tape_digest_mismatch`) and
  no bars.
- `backtester/private/replay-preview.html` with `backtester/assets/private-replay-preview.js` and
  `backtester/assets/private-replay-model.js` - draws the session's actual M5 bid candles, the ladder levels from the
  committed snapshot that cross the session's range (the count outside it is stated), the reclaim formation (held,
  left, reclaimed) on the candle each instant belongs to, the entry, the stop, the target and the exit, and prints the
  path's own fields and the tape's own metadata. The grid is scaled to the session's candles and the path's marks, so
  a session is not flattened by the ladder's wider 22-level range.
- `tests/private_replay_preview.test.js` - the geometry held to the committed ladder and a synthetic tape (never a
  real bar), and every gate asserted as a refusal, with a temporary store built in the test.

`npm run preview:private-replay` prints the page URL. Opened from GitHub Pages the page loads nothing to draw: there is
no `/private-preview` endpoint there and no tape in the repository.

## 4. The digest selection behind the examples

`backtester/assets/backtest-results-selection.js` holds the rule the gallery's examples block uses: five wins
(`outcome: target`) and five losses (`outcome: stop`) per market, rule and pass, chosen as the smallest SHA-256 of
`"<rule>|<market>|<date>|<direction>|<line>"` compared as lower-case hex. The first eight hex characters are printed
under each example. A group with fewer than five of an outcome lists every one it has and says so. The module's
SHA-256 is held to `node:crypto` by `tests/backtest_results_selection.test.js`, and the selection is recomputed there
from the Phase 22 artefact independently of the module.

## 5. The Required inputs card's synchronisation

`backtester/assets/required-inputs-intended.js` now counts coverage from the **accepted** sealed dataset version 12's
own seal record (`usd-25f-dataset-v12-seal-record-v1.json`, added to the card's manifest), and reads the phase 12 gap
ledger only for what it alone records - each row's source access state, its gap codes, its blockers and its next
action. Where the ledger's version 10 count is quoted it is named as the ledger's own and as version 10's. The layers
read `4582 of 4689 requested input-sessions present in the accepted sealed dataset v12 (h1-v12), sealed 2026-12-27,
107 absent (2.28 %)`; ten rows have every declared input present in v12 against seven in the ledger's v10. The
manifest's stale execution wording (0 of 521 allowed, 114 research calls, dataset version 11) is corrected to the
accepted v12 run: 17 of 521 allowed, 109 research calls, 17 trades.

## 6. The three names: a display contract, not an artefact change

Added 2026-12-27. The page labels three separate things and keeps them apart by name in `NAMING` and `renderNaming()`
(`backtester/assets/backtest-results.js`) and in the `ENGINES` option labels of the engine filter:

| Name | Filter value | Contract |
| --- | --- | --- |
| Equal-Weighted Programmatic Baseline | `programmatic_25f` | The frozen intended 25-factor engine of the two frozen books: 12 voting signals in 6 voting families, one unit of say per family (`config/usd_l1_decision_rules_v1.json`, every family `"weight": 1`; IR-8 of `config/usd_l1_factor_rulebook_v1.json`, "Six families, one unit each.") |
| Independent Astra analysis (V1, V2) | `astra_v1`, `astra_v2` | gpt-6.3-astra's own answers: V1 over the twenty-morning diagnostic (`usd-llm-challenger-v1-diagnostic-v1.json`), V2 over its own sample (`usd-llm-challenger-v2-results-v1.json`), each run once, each on its own denominator |
| Research-led programmatic candidate | none | Not built. The one candidate artefact (`model-candidate-v2-proposal.json`) is a proposal, status `PROPOSED_NOT_RATIFIED`; the page reads it nowhere and prints no figure for it |

Nothing in this contract changes an artefact. No field is added, renamed or re-derived, no weight, aggregation, threshold
or factor treatment moves, and the sealed record stays sealed: the names are labels the page prints. Where an artefact
names a thing in its own words (`engines[0].label` = "USD 25-factor programmatic engine", `engines[0].what`,
`engines[2].status` = "proposed_not_run") those strings are quoted as committed, so a reader sees the artefact's own
vocabulary beside the page's label rather than instead of it. The filter values stay as they are because they key the
artefacts, not the labels. A page that reads a future artefact keeps its "absent" branches: when
`usd-llm-challenger-v2-results-v1.json` or `usd-25f-v12-direction-filtered-l2l-v1.json` is missing, the page still
prints the proposal state / not run and no figure.

## 7. The two artefacts section 07 reads when they exist: the per-morning replay and the factor-level audit

Added 2026-12-27, with **07 Session-level evidence** of `backtest-results.html`
(`backtester/assets/backtest-results-session-evidence.js`). Neither file is committed on this branch; the section is built to draw them
the moment the Data Gatherer publishes them at these paths. Until then the cells each would fill read as awaiting, in
words, rather than as a zero - no placeholder band, score, outcome or contribution is printed, and the pill above the
table reads `Awaiting`.

| Path | What it carries |
| --- | --- |
| `data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json` | The per-morning replay of both models over the sealed window: `provenance.sealed_dataset` (`seal_id`, `set_sha256`, `dataset_version`, `sessions`) and `per_session` - one row per morning with `date`, `gate`, `A` and `B` (each `direction`, `band`, `outcome`, `usable_signals`, `usable_families`, `net_score`, `trade`) and `outcomes` for the five markets `DXY`, `EURUSD`, `XAUUSD`, `NAS100`, `BTCUSD`, each market carrying an `A` and a `B` cell in the vocabulary `hit`, `miss`, `flat`, `no_call`, `no_outcome` |
| `data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json` | The factor-level audit: the same `provenance.sealed_dataset`, then `per_session` - one row per morning with `inputs` (`available`, `missing`, `older_but_valid`, `rejected_stale`) and `factors`: one row per register code with `code`, `source`, `timestamp_utc`, `freshness` (`available`, `missing`, `older_but_valid`, `rejected_stale`) and `contribution` |

A replay is drawn only when it proves it is this sealed dataset: `provenance.sealed_dataset.set_sha256` equals the
sealed dataset the page already reads (`h1-v12`, `e457c60e2a79...`); `per_session` carries exactly the 521 mornings of
the sealed window, each once; every morning carries an outcome cell for both models on all five markets; and every
morning's `A.direction` is the sealed record's own direction. The one exception is counted and named rather than waved
through: a morning the sealed record calls `blocked` while the replay records `NO_CALL` for model A is a collapse, and
the counts line states how many such mornings there are and that no outcome is claimed for them (the guard's fixture
uses `2024-12-04`). Any other disagreement fails the check.

An audit is drawn only when the same identity checks pass and every morning carries the 25 register codes once each, a
freshness class from the vocabulary above and a stated contribution.

An artefact that is published but fails any check is reported in full - the pill reads `Rejected`, the path is named and
each problem is printed - and no figure from it reaches the table: the cells keep the awaiting wording. Nothing in
section 07 computes an outcome, a score, a band or a contribution: each cell is the artefact's own word or number.

**Carried at publication (2026-12-28).** Both files were published at the paths above on 2026-12-28 and both validate, so
section 07 draws them; where either is absent the awaiting wording is unchanged.

- **The replay** carries the contract's shape exactly: `provenance.sealed_dataset` (`seal_id` `h1-v12`, `set_sha256`
  `e457c60e…`, `dataset_version` 12, `sessions` 521), `per_session` with 521 rows, each carrying `date`, `gate`, `A` and
  `B` and the five markets' `outcomes.<market>.{A, B, move_pct}`. Its rows are 755,878 bytes, `9280ac79e7d6…`.
- **The factor audit** was published in its own shape rather than the per-morning one sketched above: `factor_index` (25
  factors), `field_index` (24 fields), `factor_mornings` (13,025 rows: one per factor per morning, with `role`,
  `fields[]`, the artefact's own `status` class, `contributed`, `contribution.signed_term_total`, `context` and
  `exclusion_reason`) and `field_cells` (12,504 rows with the observation and first-availability clocks). The module reads
  either shape: the published rows are grouped by date, the class printed in the Freshness column is the artefact's own
  (`FRESH`, `OLDER_BUT_VALID`, `STALE`, `MISSING`, `UNAVAILABLE`, `CONTEXT_ONLY_NO_FIELD`, `CONTEXT_IN_FORCE`), and the
  four input counts read FRESH and CONTEXT_IN_FORCE as available, OLDER_BUT_VALID as older but valid, STALE as rejected
  as stale, and MISSING, UNAVAILABLE and CONTEXT_ONLY_NO_FIELD as missing. It is accepted only when it names the seal
  `h1-v12` in its own checks and pins the same seal file (`provenance.sealed_dataset.sha256`, `4b07ff268498…`) the
  replay pins; it carries no set digest of its own. Its rows are 10,571,952 bytes, `c134040a1c93…`.

## 8. The four-engine comparison section 08 reads, and the summary it shares with the PDF

Added 2026-12-28, with **08 Four-engine comparison** of `backtest-results.html`
(`backtester/assets/backtest-results-comparison.js`).

| Path | What it carries |
| --- | --- |
| `data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json` | The Data Gatherer's comparative package: `frames` (`window_521`, `matched_all_four_88`, `live_supported`, `cohorts_10x32`), each of the five arms' `sessions_in_frame`, `sessions_with_a_record`, `directional_calls`, `trade_approved`, `tallies.<market>` and `conviction`; `l2l.<frame>.<engine>.<venue>.<rule>.<gate>.{pooled, by_market}`, each aggregate carrying its own `equity_curve` of per-trade rows; `per_session` (`live_layer1_usd_24h`, `astra_cohort_8310`, `astra_run_8308`, `matched_all_four_88`); `agreement`, `compatibility_gaps`, `checks`, `limits`, `not_claimed` |
| `data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json` | The shared summary: the same 1,035 directional rows and 848 execution rows the page draws, written by `scripts/build_usd_l1_comparison_summary.js` from the same module, with the digests of the comparison, the replay and the module pinned in `source` and the eighteen reconciliation checks in `reconciliation` |

The page reads the summary and compares it row for row with its own computation on every open. The frames of the two
artefacts are named alike (`matched_all_four_88` in `frames`, `matched_88` in `l2l`), the ten cohorts are keyed
`<market>|<hit|miss>`, and an engine's band is its own: the candidate publishes none, the live node's 0-100 conviction is
published in ten-point buckets, and the baseline and both Astra runs carry bands 1-5.

**What the module does and does not do.** It reads the artefact's own cells and counts them; it never runs a simulation,
reads a price, computes a score or invents a band. Direction and conviction-band filters are counts of the per-session
rows under the artefact's own market-side mapping (BULLISH USD is long DXY and short the other four) and its own flat
bands; unfilled orders carry no trade row, so they are reported for a whole arm or market and never attributed to a
direction or a band. An artefact that fails any of the eighteen checks prints `Rejected` with every problem named and
draws no figure.

