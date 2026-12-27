# Coordinator handoff: the USD LLM Analysis Challenger V2 results, the dashboard contract file and the paused ladder comparison, 2026-12-27

For the Coordinator. This hands over the one paid V2 request (n8n execution **8308**, workflow
`V43a5gWNOy585o74`): the full research report, the run record, the engine-compatible assessment export, and
the same results in the shape the Backtest Results page reads. The second blinded ladder comparison is
prepared, **not executed**, and now **paused by the owner** until the results already purchased are evaluated
through the retrospective full-range L2L grid. Nothing else was paid for, no model was called in this build,
and V1, the original backtest and every live system are untouched.

## The files to read

    data/usd-layer1-inputs/usd-llm-challenger-v2-report.json        the full research record
    schema usd-l1-llm-challenger-v2-report, 144,753 bytes
    sha256 c29698eaeaa9fa5f4b0498084602d3a9878e19415ee5fa77768e60dc3028999d

    data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json    the page's contract shape (section 2)
    schema usd-llm-challenger-v2-results-v1, 13,224 bytes
    sha256 cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb

Rebuilt from the committed files alone, no network and no model, by

    node scripts/build_usd_llm_challenger_v2_report.js            # writes the report
    node scripts/build_usd_llm_challenger_v2_report.js --check    # re-verifies byte for byte
    node scripts/build_usd_llm_challenger_v2_report.js --execution <capture.json>  # writes the run record
    node scripts/build_usd_llm_challenger_v2_results_v1.js        # writes the page's results file
    node scripts/build_usd_llm_challenger_v2_results_v1.js --check

## Every file behind it, as it sits on disk

| what | path under `data/usd-layer1-inputs/` | bytes | sha256 |
| --- | --- | --- | --- |
| run 8308 compare | `usd-llm-challenger-v2-run-8308-compare.json` | 360,081 | `20aa046185610962bdae7bb190207bb75776020ccde6b08606aad75d22de11da` |
| run 8308 record | `usd-llm-challenger-v2-run-8308-record.json` | 1,193 | `bc0419c3d27223e068ebf3bb3010c63381637ef040f37cca074febd12ab66b3d` |
| assessment export | `usd-llm-challenger-v2-assessment-export.json` | 73,578 | `4fe3a7c87cc9af6e7ad33d3aec139296d574b6623d7d119b2deb985f790a487f` |
| L2L results | `usd-llm-challenger-v2-l2l-results.json` | 109,151 | `fbe61cd35566ca335ed3c51862038ebac67e68cc2fa15c390c06b804072f0084` |
| ladder selection | `usd-llm-challenger-v2-ladder-selection.json` | 47,713 | `4872bc68a4aba5f9e877a09a10c61d7c2d400f6f70560f91842f2e209f68f779` |
| ladder blinded pack | `usd-llm-challenger-v2-ladder-pack.json` | 243,510 | `ad452bbc8b9694799424b60f0ec2e1850ceec466068cddd054ebc85b2f43720f` |
| this report | `usd-llm-challenger-v2-report.json` | 144,753 | `c29698eaeaa9fa5f4b0498084602d3a9878e19415ee5fa77768e60dc3028999d` |
| the page's results file | `usd-llm-challenger-v2-results-v1.json` | 13,224 | `cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb` |

The report's own `provenance` block carries the first six, the results file's `provenance` block carries the
report and the six behind it, and the unit suites re-hash every one of them, so a hand edit to any file fails
the build.

## Reconciled with the Coordinator's dashboard contract

`docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md` section 2 fixes the page's file as
`data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json`, schema `usd-llm-challenger-v2-results-v1`,
`status: "published"` for any figure to print. That file now exists and is built by
`scripts/build_usd_llm_challenger_v2_results_v1.js` from the committed report, compare record and run record
only. What it carries:

- `sample`: 54 mornings (balanced primary), `frame_mornings` 64, `seed`
  `USD-LLM-ANALYSIS-CHALLENGER-V2|h1-v12|2026-12-27`, the dataset seal and window.
- `engines[0]`: id `astra_v2`, label `Astra V2 (gpt-6.3-astra)`, model `gpt-6.3-astra`, the `dxy` block
  (benchmark `DXY.cash`, calls 54, scored 39, hit 14, miss 25, no_call 15, 35.9 %, Wilson lower 22.74 %),
  `other_benchmarks` for EURUSD, XAUUSD, NAS100 and BTCUSD, `answers` (17 BULLISH, 22 BEARISH, 15 NO_CALL,
  11 trade_yes), `cost` ($1.059764, one request) and `execution` (8308, `V43a5gWNOy585o74`).
- `engines[0].extended`: the same fields for the 64-morning extended sample, kept apart from the primary one.
- `l2l: null` (Astra V2 carries no entry, stop, target or R), `limits` and `not_claimed` in the report's words.

Two things the Coordinator should note when the page takes this file: the side-by-side table and comparison
rows hard-code "of 20" for the Astra V2 column, and V2's sample is 54 mornings (64 extended), so that literal
needs to read `sample.mornings`; and `status: "published"` is only the page's gate, the report's own status
stays `DIAGNOSTIC_ONLY`, which the file states in its `limits`.

## The run itself

One manual execution of `V43a5gWNOy585o74`, execution id 8308, success, six nodes, 2026-12-27T18:48:23.442Z to
18:50:06.778Z, 103.3 seconds, of which the model node took 100.1 seconds. Capture sha256
`e6d1a55282c92458ebf0ed605036591846e1563c36257ffb7fd159cb6d05ec30`. Model `gpt-6.3-astra`, reasoning effort
high, built-in tools disabled; the reply validated without repair, no fences stripped, no reordering, 64
answers out. Cost, from the returned usage block at the rates read on 2026-12-27: 74,134 cache-write tokens at
$10/M, 3 plain input at $8/M, 7,960 output at $40/M, **$1.059764** for one request ("about $1.06").

## The headline, exactly as the report states it

- Sample: 64 extended mornings, 54 balanced primary (27 engine hits, 27 engine misses).
- DXY direction, extended: engine 42.19 %, challenger 34.04 % (17 NO_CALL, covered 47 of 64); difference
  -8.15 points. Balanced primary: engine 50 %, challenger 35.9 % (15 NO_CALL); difference -14.1 points.
- Errors corrected by the challenger: 4 (S14, S39, S45, S52; 2 balanced). New errors: 3 (S02, S11, S41; all
  balanced). Net +1. Engine hit, challenger abstained: 12. Engine miss, challenger abstained: 5. Both hit 12,
  both miss 28. The counts add to 64.
- Trade answers: engine 10 mornings (3 DXY hits, 30 %), challenger 13 (7 hits, 53.85 %); both traded 3,
  challenger only 10, engine only 7, neither 44.
- L2L against the archived ladder, identical mechanics for both arms, overlap only 2 mornings (S24 2026-10-05,
  S49 2026-11-06): `documented_reclaim_5r` engine 7 orders / 0 target / 6 stop / 1 open / -5.1725R, challenger
  4 orders / 0 target / 3 stop / 1 open / -2.1725R. Two mornings are not a result.
- The standalone Phase 22 control on the same 41 ladder mornings, direction both: 5R 129 orders, 10.38 %,
  -20.043R; 3R 139 orders, 25 %, +3.1498R.
- The engine's own simulated arm on the 41 ladder mornings: directional 5R 20 orders, 28.57 %, +11.9118R,
  drawdown 4.5002R; directional 3R 21 orders, 30 %, +4R; trade-gated 5R 5 orders, 50 %, +8.0713R; trade-gated
  3R 6 orders, 50 %, +6R.

### All five directional benchmarks, extended sample (64 mornings)

Challenger (`gpt-6.3-astra`), both sides on the same polarity and the same frozen flat band:

| benchmark | calls | NO_CALL | scored | hit | miss | flat | no outcome | accuracy | Wilson lower 95 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DXY | 64 | 17 | 47 | 16 | 31 | 0 | 0 | 34.04 % | 22.17 % |
| EURUSD | 64 | 17 | 37 | 13 | 24 | 4 | 6 | 35.14 % | 21.83 % |
| XAUUSD | 64 | 17 | 37 | 18 | 19 | 10 | 0 | 48.65 % | 33.45 % |
| NAS100 | 64 | 17 | 39 | 16 | 23 | 5 | 3 | 41.03 % | 27.08 % |
| BTCUSD | 64 | 17 | 36 | 13 | 23 | 11 | 0 | 36.11 % | 22.48 % |

Engine (its own answers re-read by the same comparator on the same 64 mornings):

| benchmark | calls | NO_CALL | scored | hit | miss | flat | no outcome | accuracy | Wilson lower 95 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DXY | 64 | 0 | 64 | 27 | 37 | 0 | 0 | 42.19 % | 30.87 % |
| EURUSD | 64 | 0 | 49 | 23 | 26 | 5 | 10 | 46.94 % | 33.70 % |
| XAUUSD | 64 | 0 | 51 | 30 | 21 | 13 | 0 | 58.82 % | 45.17 % |
| NAS100 | 64 | 0 | 53 | 25 | 28 | 8 | 3 | 47.17 % | 34.38 % |
| BTCUSD | 64 | 0 | 47 | 20 | 27 | 16 | 1 | 42.55 % | 29.51 % |

Challenger minus engine on the DXY primary benchmark: -8.15 points.

### All five directional benchmarks, balanced primary sample (54 mornings)

Challenger:

| benchmark | calls | NO_CALL | scored | hit | miss | flat | no outcome | accuracy | Wilson lower 95 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DXY | 54 | 15 | 39 | 14 | 25 | 0 | 0 | 35.90 % | 22.74 % |
| EURUSD | 54 | 15 | 31 | 11 | 20 | 4 | 4 | 35.48 % | 21.12 % |
| XAUUSD | 54 | 15 | 31 | 17 | 14 | 8 | 0 | 54.84 % | 37.77 % |
| NAS100 | 54 | 15 | 32 | 14 | 18 | 4 | 3 | 43.75 % | 28.17 % |
| BTCUSD | 54 | 15 | 30 | 12 | 18 | 9 | 0 | 40.00 % | 24.59 % |

Engine:

| benchmark | calls | NO_CALL | scored | hit | miss | flat | no outcome | accuracy | Wilson lower 95 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DXY | 54 | 0 | 54 | 27 | 27 | 0 | 0 | 50.00 % | 37.11 % |
| EURUSD | 54 | 0 | 43 | 23 | 20 | 5 | 6 | 53.49 % | 38.92 % |
| XAUUSD | 54 | 0 | 43 | 27 | 16 | 11 | 0 | 62.79 % | 47.86 % |
| NAS100 | 54 | 0 | 44 | 20 | 24 | 7 | 3 | 45.45 % | 31.71 % |
| BTCUSD | 54 | 0 | 40 | 17 | 23 | 13 | 1 | 42.50 % | 28.51 % |

Challenger minus engine on the DXY primary benchmark: -14.1 points.

## The comparison that is prepared, not executed, and paused by the owner

One further blinded request over the **41 ladder-eligible mornings** (2026-10-05 to 2026-11-30), numbered L01
to L41 by a new sha256 seed, carrying the research adjudication whole, with three of the mornings already carried
by an earlier request (2026-10-05, 2026-11-02, 2026-11-06) and 38 never seen. The selection, the exposures, the
blinded pack and the engine arm are committed and check green
(`node scripts/prepare_usd_llm_challenger_v2_ladder.js --package <private> --manifest <p22> --check`);
`challenger_arm.status` is **`NOT_RUN`** and `next_step.state` is now **`paused_by_owner`**.

On 2026-12-27 the owner paused the proposed further paid request until the results already purchased are
evaluated: the Coordinator will implement the full-range retrospective L2L grid reconstruction, so the 64
Astra V2 assessments already bought can be read over a much wider execution comparison than the two-morning
overlap the archived ladder allows here. No further paid request is made until that reading exists, and any
later request needs the owner's fresh approval. The ladder selection and blinded pack stay committed and
unused, with the digests in the table above.

Nothing in this report is a verdict, a validated edge, an approval or a position: the engine's 84-morning
reference line (44.05 %, Wilson lower 33.92 %) stands, 64 or 54 mornings cannot establish an edge, and the
report states the same in its `not_claimed` block.
