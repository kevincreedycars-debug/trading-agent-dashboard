# Coordinator handoff: the engine-compatible V2 assessment export and the L2L simulation, 2026-12-27

> Written before the paid run. The export, the L2L results, the Coordinator report and the page's results
> file now exist on disk; read `COORDINATOR_RESULTS_20261227.md` in this folder for the results, the digests
> and the arm the owner paused on 2026-12-27.

For the Coordinator. This note describes the assessment export USD LLM Analysis Challenger V2 produces for the
L2L simulation (conditions C and D of the four-condition plan), so the two L2L mechanics tests can be run on
Astra's assessments with exactly the execution mechanics the Phase 22 run used.
Status: the builders are committed and tested; the export itself cannot exist until the one paid V2 run is
approved and made. Nothing was paid for, and V1, the existing backtest and every live system are untouched.

## What the export is

`data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json`
(schema `usd-l1-llm-challenger-v2-assessment-export-v1`), written by

    node scripts/export_usd_llm_challenger_v2_assessments.js --run <the V2 run output saved as JSON>

The `--run` file is either node's output saved from the n8n execution: the `Validate assessment` item
(`{ assessment: [ ...64 answers... ], validation, model }`) or the `Compare against the engine` item
(`{ diagnostic: { rows: [...] }, model, report_lines }`; the answers are read from `diagnostic.rows[].llm`).

Each `per_session` row is **engine-compatible**, i.e. it carries the engine's answer in the same field names as
the sealed executable record `data/usd-layer1-inputs/usd-25f-intended-executable-v12.json#per_session`:

| field | engine side | challenger side (`row.challenger`) |
| --- | --- | --- |
| `date` | session date (also `session_id`, `balanced`, `ladder_eligible` on the row) | - |
| `outcome` | allowed / abstained / blocked | - |
| `direction` | BULLISH / BEARISH / NO_CALL | same field, Astra's own call |
| `band` | the rulebook band 1-4, null on NO_CALL | Astra's own conviction 1-5, null on NO_CALL |
| `net_score`, `failed_checks`, `usable_signals`, `usable_families`, `gate`, `gate_value`, `calendar_staged` | as in the executable record | - |
| `trade` | true only when `outcome` is allowed | Astra's own yes/no, read as given |
| `key_factors`, `counter_narrative`, `rationale`, `abstention_reason` | - | Astra's own answers |

Row counts: 64 (the extended sample), of which 54 are the balanced primary sample. The `l2l` block names the 41
sessions the archived ladder can price, the overlap with the export (**2 sessions**: S24 2026-10-05, in the
balanced primary sample, and S49 2026-11-06, extended only), the side rule and the two gate readings. The file's
`source` block carries the digests of the selection record, the run file, the Phase 22 results and the research
adjudication.

## How the L2L simulation reads it (identical mechanics for both models)

    node scripts/build_usd_llm_challenger_v2_l2l.js \
      --package D:/trading-agent-data-gatherer/.local/usd25f/dataset/outcome-execution-20261227 \
      --manifest D:/trading-agent-data-gatherer/.local/usd25f/phase22-20261227/p22-manifest.json

`USD25F_PHASE22_PACKAGE` / `USD25F_PHASE22_MANIFEST` may stand in for the two flags. The script:

- reads the archived ladder from `data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json`
  through `level_snapshots.loadArchive` (index sha256 verified) and `level_provenance.buildLevelProvenance`, and
  refuses unless it resolves to the same 41 sessions the Phase 22 run recorded; no level is invented, snapped or
  extrapolated;
- reads the Phase 22 five-minute bid/ask tapes (`m5-tapes/<LANE>/<date>.json`), checking the bundle symbol and
  that every bar carries both quote sides; a missing tape is a recorded refusal, never a skipped row;
- runs `l2l_reclaim_bid_ask.simulateReclaimsBidAsk` for `documented_reclaim_5r` and `documented_reclaim_3r`,
  `first_per_pair`, on the overlap sessions, for each model and each gate reading:
  - **side rule** (identical for the engine and the challenger): BULLISH dollar call -> `short` on every
    USD-quoted lane (EUR/USD, XAU/USD, US100.cash, BTC/USD); BEARISH -> `long`; NO_CALL -> nothing is armed;
  - **gates**: `directional` (primary - every directional call arms the rule on its side) and `trade` (secondary -
    only mornings the model answered trade = true arm the rule);
- writes `data/usd-layer1-inputs/usd-llm-challenger-v2-l2l-results.json` (schema
  `usd-l1-llm-challenger-v2-l2l-results-v1`) with per-rule, per-lane and pooled `orders, filled, target, stop,
  open, no_fill, win_rate, r_net_total, max_drawdown_r, max_drawdown_pct, equity_curve`, the refusal tally and
  skipped counts, for `engine_directional`, `challenger_directional`, `engine_trade` and `challenger_trade`, plus
  the accepted Phase 22 reference figures over all 41 sessions (`headline.l2l`, direction `both`) printed apart
  and never mixed into the overlap.

The exchange row the Coordinator needs is `l2l.overlap_sessions`: the two sessions and both models' direction and
trade answer on each. Everything else in the export is carried so the board can read either engine's assessment
from one file with the same scoring code.

## What is already verified, and what is not

- Verified now: the export builder and the simulation run end to end on the real ladder and the real Phase 22
  tapes with a synthetic 64-answer run (temp file only, nothing synthetic committed): 7 orders per side-gated run
  across the 2 overlap sessions, 0 refusals, 0 missing bars; the side rule and the mechanics are asserted equal to
  a direct `simulateReclaimsBidAsk` call in `tests/usd_llm_challenger_v2.test.js`.
- Not yet: the export itself, the simulation results and the comparative table - all three wait on the one paid
  V2 run and the owner's go-ahead. The workflow to run is `V43a5gWNOy585o74`
  (`https://silver17.app.n8n.cloud/workflow/V43a5gWNOy585o74`), registered inactive.
- Not claimed: no edge, no approval, no position; the overlap is 2 sessions and a mechanics comparison on 2
  sessions cannot carry a verdict.
