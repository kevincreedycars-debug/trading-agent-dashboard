# Coordinator handoff: the USD LLM Analysis Challenger V2 results and the prepared ladder comparison, 2026-12-27

For the Coordinator. This is the single machine-readable answer to the one paid V2 request (n8n execution
**8308**, workflow `V43a5gWNOy585o74`), together with the second blinded comparison that is prepared and
**not executed**. Nothing else was paid for, no model was called in this build, and V1, the original backtest
and every live system are untouched.

## The file to read

    data/usd-layer1-inputs/usd-llm-challenger-v2-report.json
    schema usd-l1-llm-challenger-v2-report, 143,524 bytes
    sha256 a39cfb0390db4179889596bb115fc81aba94d8099714d620de275c3a9e5cb316

Rebuilt from the committed files alone, no network and no model, by

    node scripts/build_usd_llm_challenger_v2_report.js            # writes the report
    node scripts/build_usd_llm_challenger_v2_report.js --check    # re-verifies byte for byte
    node scripts/build_usd_llm_challenger_v2_report.js --execution <capture.json>  # writes the run record

## Every file behind it, as it sits on disk

| what | path under `data/usd-layer1-inputs/` | bytes | sha256 |
| --- | --- | --- | --- |
| run 8308 compare | `usd-llm-challenger-v2-run-8308-compare.json` | 360,081 | `20aa046185610962bdae7bb190207bb75776020ccde6b08606aad75d22de11da` |
| run 8308 record | `usd-llm-challenger-v2-run-8308-record.json` | 1,193 | `bc0419c3d27223e068ebf3bb3010c63381637ef040f37cca074febd12ab66b3d` |
| assessment export | `usd-llm-challenger-v2-assessment-export.json` | 73,578 | `4fe3a7c87cc9af6e7ad33d3aec139296d574b6623d7d119b2deb985f790a487f` |
| L2L results | `usd-llm-challenger-v2-l2l-results.json` | 109,151 | `fbe61cd35566ca335ed3c51862038ebac67e68cc2fa15c390c06b804072f0084` |
| ladder selection | `usd-llm-challenger-v2-ladder-selection.json` | 47,092 | `6b42da6e2684c57c8bcf26a3ef5bffbc09a919ff8432345238c964278c771854` |
| ladder blinded pack | `usd-llm-challenger-v2-ladder-pack.json` | 243,510 | `ad452bbc8b9694799424b60f0ec2e1850ceec466068cddd054ebc85b2f43720f` |
| this report | `usd-llm-challenger-v2-report.json` | 143,524 | `a39cfb0390db4179889596bb115fc81aba94d8099714d620de275c3a9e5cb316` |

The report's own `provenance` block carries these entries, and the browser-side unit suite re-hashes every
one of them, so a hand edit to any of the six fails the build.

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

## The comparison that is prepared and not executed

One further blinded request over the **41 ladder-eligible mornings** (2026-10-05 to 2026-11-30), numbered L01
to L41 by a new sha256 seed, carrying the research adjudication whole, with three of the mornings already carried
by an earlier request (2026-10-05, 2026-11-02, 2026-11-06) and 38 never seen. The selection, the exposures, the
blinded pack and the engine arm are committed and check green
(`node scripts/prepare_usd_llm_challenger_v2_ladder.js --check`); `challenger_arm.status` is **`NOT_RUN`**
and `next_step.state` is `prepared_not_executed`. It needs the owner's explicit approval of one more paid
request, estimated at about 50,000 to 60,000 input tokens and a few thousand output tokens, on the basis of the
74,137 input and 7,960 output tokens the paid V2 request used.

Nothing in this report is a verdict, a validated edge, an approval or a position: the engine's 84-morning
reference line (44.05 %, Wilson lower 33.92 %) stands, 64 or 54 mornings cannot establish an edge, and the
report states the same in its `not_claimed` block.
