# Backtest Results: the artefact contracts the page already reads

`backtest-results.html` reads three committed artefacts at every open and two more when they exist. This note states
the shape of the two optional ones and of the private preview, so the results that are still to come land on a page
that is already built to draw them - no new section, no new script, no re-architecture.

## 1. The direction-filtered Full L2L 5R and Half L2L 3R pass

`data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json`

Until it exists the two direction-filtered strategies are named in the filter and shown as not run, with the reason.
When it is published the same rows, cards, curves, gallery and examples draw from it, filed apart from the standalone
simulation and never added to it.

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

Until it exists Astra V2 is a proposal only: every V2 cell reads `not run`, `proposed` or `awaiting` and the caveat
says so. When it is published the comparison rows, the side-by-side column, the markets column, the overview card and
the caveat all read it.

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
