# Astra cohort expansion — the 88-morning comparison, 2026-12-27

Status: DIAGNOSTIC_ONLY, research only. **Run once, scored offline, nothing published to a page yet.** One
paid `gpt-6.3-astra` request (n8n execution 8310, about $1.30) answered all 88 mornings of the Data
Gatherer's ten balanced cohorts; this note records what came back, what it scored and where every figure
lives. Not an edge, an approval, a rule change, a position or an order.

## 1. The run

| item | value |
| --- | --- |
| workflow | `d4bZMtPctf0q2dh2`, version `89a79bac-730c-4a31-b2f8-87ac13f6de3e`, manual, inactive before and after |
| started with | one click on Execute by the owner, 2026-12-27T23:15:27Z (the public API has no run endpoint for a manual trigger) |
| finished | 2026-12-27T23:17:27Z, 120.3 s, status success; every node success |
| request | one OpenAI Responses API call, `gpt-6.3-astra`, reasoning effort high, built-in tools off, no retry |
| reply | response `resp_0fb60745358ce7a6006b319c1279f487d2809f4fd0b6311694`, status completed, 41,620 characters of one JSON reply, parsed and validated with **no repair**, not reordered |
| answers | 88 of 88, S01 to S88 in the order the prompt asked |
| capture | the fetched execution capture (2,812,670 bytes, kept out of the repository) sha256 `190d2617ce61cf12ce7c333c3e297b8db1df8ee0a6a932c6ce0beee80fb378dc`, recorded in the run record; the record also pins the answers file's own digest |

## 2. What it cost

| line | tokens | rate per M | USD |
| --- | --- | --- | --- |
| 30-minute cache write | 88,653 | $10 | 0.886530 |
| cached input read | 0 | $0.40 | 0 |
| remaining input | 3 | $8 | 0.000024 |
| output, reasoning tokens included | 10,301 (421 reasoning) | $40 | 0.412040 |
| **total** | 98,957 (88,656 in, 10,301 out) | | **1.298594** |

About $1.30 for the one request. The prepared band was $1.11 to $1.28 on an estimated 84,500 input and
10,950 output tokens; the request came in at 88,656 input (the adjudication and pack are dense) and 10,301
output, so the forecast missed at the top by about two cents. Rates read on 2026-12-27 and recorded in the
V1 build record, as the V2 run used them.

## 3. The answers

- direction: BULLISH 35, BEARISH 34, NO_CALL 19;
- conviction on the 69 directional calls: 1 on 14, 2 on 25, 3 on 23, 4 on 7, 5 on 0; mean 2.33;
- trade = true on 26 mornings (19 of them above conviction 1);
- abstentions: `conflicting_evidence` 16, `no_clear_edge` 2, `missing_inputs` 1 — all three reasons used.

## 4. The five-market comparison on the union of 88

Both arms scored by the same polarity rule and the same frozen flat band; a NO_CALL leaves the denominator.

| market | engine hit/scored | engine % (Wilson) | Astra hit/scored | Astra % (Wilson) | Astra minus engine |
| --- | --- | --- | --- | --- | --- |
| DXY | 35/80 | 43.75 (33.41) | 27/64 | 42.19 (30.87) | -1.56 |
| EURUSD | 32/64 | 50.00 (38.10) | 22/48 | 45.83 (32.58) | -4.17 |
| XAUUSD | 40/72 | 55.56 (44.09) | 33/56 | 58.93 (45.88) | +3.37 |
| NAS100 | 40/75 | 53.33 (42.16) | 21/59 | 35.59 (24.60) | -17.74 |
| BTCUSD | 32/64 | 50.00 (38.10) | 23/54 | 42.59 (30.33) | -7.41 |

Every interval overlaps the other arm's; none of these gaps is established on this frame.

## 5. The ten balanced cohorts

On a cohort's own market the engine's 32 of 32 (hit cohorts) or 0 of 32 (miss cohorts) is the design, not
a measurement. Astra, on the same 32 dates:

| cohort | Astra scored | Astra % (Wilson) | NO_CALL | matched-date: paired scored | engine % / Astra % there |
| --- | --- | --- | --- | --- | --- |
| DXY hit | 24 | 75.00 (55.10) | 8 | 24 | 100 / 75.00 |
| DXY miss | 27 | 14.81 (5.92) | 5 | 27 | 0 / 14.81 |
| EURUSD hit | 22 | 77.27 (56.56) | 10 | 22 | 100 / 77.27 |
| EURUSD miss | 26 | 19.23 (8.51) | 6 | 26 | 0 / 19.23 |
| XAUUSD hit | 24 | 79.17 (59.53) | 8 | 24 | 100 / 79.17 |
| XAUUSD miss | 25 | 28.00 (14.28) | 7 | 25 | 0 / 28.00 |
| NAS100 hit | 24 | 62.50 (42.71) | 8 | 24 | 100 / 62.50 |
| NAS100 miss | 28 | 10.71 (3.71) | 4 | 28 | 0 / 10.71 |
| BTCUSD hit | 26 | 73.08 (53.92) | 6 | 26 | 100 / 73.08 |
| BTCUSD miss | 28 | 14.29 (5.70) | 4 | 28 | 0 / 14.29 |

Matched-date reading: each arm scored only on the dates where both gave a scored directional call on the
cohort's market; on the miss cohorts that is where the engine's 0 of 32 leaves it, and Astra still found
3 to 7 of those 18 to 25 misses (NAS100 3, DXY 4, BTCUSD 4, EURUSD 5, XAUUSD 7).

## 6. Conviction bands, trade answers, abstentions

Conviction is the analyst's own 1 to 5; the engine's band is a rulebook lookup and is not the same scale.
On DXY, over the union of 88:

| conviction | mornings | DXY hit/scored | DXY % (Wilson) |
| --- | --- | --- | --- |
| 1 | 14 | 5/12 | 41.67 (19.33) |
| 2 | 25 | 9/24 | 37.50 (21.16) |
| 3 | 23 | 9/23 | 39.13 (22.16) |
| 4 | 7 | 4/5 | 80.00 (37.55) |
| 5 | 0 | 0/0 | n/a |

The band ordering does not rise monotonically: band 4 is the only band with four or more hits, on five
scored mornings, and band 5 was never used. That is a description of 88 mornings, not a calibration.

Trade-approved accuracy: Astra marked trade on 26 mornings. On those mornings its directional call read
DXY 13/24 (54.17 %, Wilson 35.07), EURUSD 11/20 (55.00), XAUUSD 15/22 (68.18), NAS100 9/21 (42.86),
BTCUSD 9/20 (45.00). The engine marked trade on 14 mornings; its own DXY read there was 4/12 (33.33).
The two arms agree on the trade answer on 62 of 88 mornings (both 7, neither 55; Astra only 19, engine
only 7). None of this is a profit and loss: no entry, stop, target or R is attached to either arm here.

Abstentions: NO_CALL on 19 of 88 mornings (21.59 %), so 69 were covered and every accuracy above is read
on the covered mornings only. The engine was called on all 88; on the 19 mornings Astra abstained the
engine's own DXY record was 9/16 (56.25 %) — the standing-aside cost on this frame, and equally a sign
that Astra stood aside on mornings the engine handled well.

## 7. Completeness, and the engine on this frame

The payload supplies 1,938 of 2,112 cells; 43 mornings are complete (no absent field) and 45 carry a gap.
Scored apart: on the 43 complete mornings Astra reads DXY 16/31 (51.61 %), on the 45 gapped mornings
DXY 11/33 (33.33 %); the engine reads 20/40 (50.00 %) on the complete and 15/40 (37.50 %) on the gapped. The absent fields
are the ageing ones: the four H.10 series 41 mornings each (164 cells), `nasdaq100_d5_pct` 6,
`nasdaq100_price` 2, and one morning each on the two FX one-session momentum fields.

The engine's own record on the 88: a direction on every morning (BULLISH 41, BEARISH 47), band 1 on 13,
band 2 on 52, band 3 on 20, band 4 on 3, band 5 on 0; gate open on all 88; check E6 the only failure, on
the 74 mornings it abstained with a direction held; trade on the 14 remaining. Direction agreement with
Astra: 55 of 88 mornings (62.50 %); mean absolute conviction/band difference 0.81 over the 69 calls where
both gave a number.

## 8. The artefacts

| file | bytes | sha256 |
| --- | --- | --- |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json` | 98,999 | `32955829057fd1ffe32ad68c52813fbd9c3cd25e06b81d1c789cbca13e914f11` |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json` | 2,058 | `7759bc04833693301c4c9feff74206a002641efe3ff60072514526756649f465` |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-report.json` | 394,751 | `54c9bd391e1d8b16a1a7582139e90522eec677732c0864ed1dfb633beb9887de` |

Builder: `scripts/build_usd_llm_challenger_v2_cohort_report.js` (`--execution <capture>` writes the two run
files, a plain run writes the report, `--check` rebuilds all of it in memory). Test:
`tests/usd_llm_challenger_v2_cohort_report.test.js`, 15 of 15. The report re-scores the engine side from
the sealed engine direction and refuses to write a tally if any of the 88 × 5 = 440 engine outcomes fails
to match the stored outcome; it also re-reads the validation node's own counts (direction, conviction,
trade, abstention reasons) and asserts every one against the committed answers.

## 9. The 64 purchased assessments stay a separate arm

They are not merged into the 88-morning arm and none of their published numbers is recomputed or
withdrawn: `data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json` (13,224 bytes, sha256
`cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb`) is pinned unchanged in the report's
provenance and named there as the historical arm "V2 as purchased, four lookback fields sample-anchored".
The two arms answer different payloads: the purchased one anchored `vix_d5_chg`,
`fx_eurusd_momentum_5s_pct`, `fx_eurusd_momentum_1s_pct` and `fx_usdjpy_momentum_1s_pct` on the sample order.
The 88-morning request replaces that arm rather than topping it up.

## 10. Not claimed, and what is next

- no verdict, edge, factor approval, order or position; a diagnostic over ten balanced cohorts on one
  paid request, where only 8 of the 88 mornings were unseen by any Astra challenger;
- no fresh blind test; no claim that the intervals separate the arms — they all overlap;
- no L2L: the simplified Full L2L 5R and Half L2L 3R arms are deferred to the Data Gatherer's expanded
  mathematical implementation, which the owner reports is being resolved separately and will be applied to
  these Astra predictions afterwards; the 5-morning archived-ladder overlap stays a note only;
- **next**: one additions-only entry on the Backtest Results page, a separate page change that waits its
  turn so nothing already published is overwritten.

## 11. Verification

| check | result |
| --- | --- |
| `node scripts/build_usd_llm_challenger_v2_cohort_report.js --check` | ok, report 394,751 B, digest unchanged |
| `node --test tests/usd_llm_challenger_v2_cohort_report.test.js` | 15 of 15 pass |
| the six existing challenger suites with it | 82 of 82 pass |
| `node scripts/test-local.js unit`, this checkout | 2,223 tests, 2,165 pass, 47 fail |
| the same suite on the parent commit (`90eafa519`), no cohort files | 2,208 tests, 2,149 pass, 48 fail — the same 47 names plus one flaky; none of the 47 is in this lane (controller replay, workflow bundle hashes, lane 2 tickets, older registry digests on this branch's base), and this change adds 15 tests and removes no green one |
| `ListExecutions workflowId=d4bZMtPctf0q2dh2` after the run | one execution, 8310, success |
| what was NOT done | no second paid call, no page change, no data file outside this checkout touched |

## 12. The artefacts prepared from this run (2026-12-28)

| artefact | builder | size | sha256 |
| --- | --- | --- | --- |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json` (page-ready, status `published`) | `scripts/build_usd_llm_challenger_v2_cohort_results_v1.js [--check]` | 311,602 | `54c5aa4c…` |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-assessment-export.json` (Data Gatherer, expanded L2L) | `scripts/export_usd_llm_challenger_v2_cohort_assessments.js [--check]` | 216,909 | `1f988369…` |
| `data/usd-layer1-inputs/usd-llm-challenger-v3-all25-evaluation-spec-v1.json` (next evaluation, `PREPARED_NOT_RUN`) | `scripts/build_usd_llm_challenger_v3_all25_spec.js [--check]` | 30,183 | `c3499382…` |

- The page-ready file carries the ten balanced 32/32 comparisons, the five conviction bands, both arms'
  trade-approved accuracy, the 19 abstentions and the 88 per-morning assessments, in the contract's own
  shape (`l2l: null`, one engine block `astra_v2_cohort_expansion`). It is for an additions-only page entry;
  the page itself is the dashboard line's step and was not changed.
- The export carries 88 engine-compatible rows and the `l2l` handover block: 41 archived-ladder sessions, the
  5-morning overlap (S20, S29, S31, S51, S84), the side rule and the two gate readings. No simulation run.
- The specification requires one view of each of the rulebook's 25 factors per morning; cost band $2.18–$3.23
  from the measured run, budget $3.25, hard cap $4.00; nothing built, registered or called.
- Handover: `COORDINATOR_COHORT_HANDOVER_20261228.md`. Spec note: `ASTRA_V3_ALL25_EVALUATION_SPEC_20261228.md`.
- Verified: three `--check` ok; `tests/usd_llm_challenger_v2_cohort_results.test.js` 13 of 13; the nine
  challenger suites 95 of 95. Unchanged: this report (394,751 B, sha `54c9bd39…`) and the published 64-morning
  results (13,224 B, sha `cd709369…`).
- Not done: no page change, no n8n call, no spend, no L2L run, no file outside this checkout.



