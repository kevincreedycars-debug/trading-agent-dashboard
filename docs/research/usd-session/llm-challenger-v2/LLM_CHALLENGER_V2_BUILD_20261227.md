# USD LLM Analysis Challenger V2 - build, verification and registration, 2026-12-27

Status: DIAGNOSTIC_ONLY, research only, registered in n8n and inactive. No paid request has been made.
Branch `research/usd-llm-challenger-v1-20261227`, worktree
`D:/trading-agent-dashboard-codex/.local/worktrees/usd-llm-challenger-v1`.
V1, its sample, workflow, manifest, notes and execution 8307 are untouched; the existing backtest, the sealed
version 12 record and every live system are untouched by this build.

This note answers the owner's six-part instruction: verify the original research document (1), independent
analysis (2), the sample (3), all four testing conditions (4), the comparative results (5) and delivery (6).
The proposal of the same date is superseded where it differs: the payload now carries the research adjudication
whole instead of a projected guidance block, the sample is the whole 64-morning pool with a balanced primary
subset instead of 32, and the four conditions include both L2L tests.

## 1. The research adjudication: identity, coverage, leakage

- Document: `docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md`.
  It was retrieved from the project's own history at `ce300a2c` (branch `research/usd-f2-stage1-20261103`, the
  branch the registered manifest names) with `git show`, written byte for byte into this checkout under the path
  the manifest gives, and committed here.
- Verified: **140,703 bytes, 780 lines, SHA-256 `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76`** -
  the `sha256`, `bytes` and `lines` in `data/research/usd-session/final-adjudication-manifest.json#output` and the
  values the owner gave. `verifyAdjudication()` re-checks the manifest, the byte count, the line count and the
  digest on every build; a missing or edited document stops the build.
- Coverage supplied to the model: the whole document, unedited, as `research_adjudication.text` (140,219
  characters). It carries its own corrected final conclusions, the 17 finding-by-finding decisions D01-D17, the
  accepted / rejected / unresolved claims, the cross-factor and causal audit with all 28 rates pairs, the eight
  macro-regime and eight release coverage decisions, the sources fetched and their limits, the coverage checklist,
  **25 factor sections covering 182 ordered probes**, and the conditional candidate specification it ends with -
  including its stated disposition ("insufficient exact-session and incremental evidence; conditional candidate
  specification, blocked from execution", `CONFIG_BLOCKED`, every parameter `UNRESOLVED`).
- Nothing was substituted: there is no programmatic rulebook block, no factor summary, no `adjudicator`, no
  `band_scale`. `research_sections` adds only a join: each of the 25 factor ids with the field names this dataset
  supplies for it (from `config/usd_l1_factor_rulebook_v1.json`) and the document's own `### <factor_id>` heading.
  `research_adjudication.reading` says plainly that the document is guidance and caveat, not a rule set or a
  scoring recipe, and that no formula, weight or threshold should be executed from it.
- Leakage scan, run at build over the text and over the 64 session dates: 0 calendar dates (YYYY-MM-DD), 0 sealed
  session dates present, 0 answer-key words (`engine_hit`, `engine_miss`, `answer_key`, `sealed dataset`,
  `h1-v12`, `dataset version 12`), 0 forbidden JSON keys. The document's own prose date (4 November 2026) and its
  literature windows (1999-2017 and so on) are research provenance; the ISO date is not sent in the payload's
  identity block, and both prompt strings carry no `YYYY-MM-DD` at all. The 19 uses of the word "outcome" in the
  document are the research's own generic wording (outcome definitions and test plans), not any session's result.

## 2. Independent analysis: the V2 payload

- Model call unchanged from V1's final configuration: `gpt-6.3-astra`, OpenAI Responses API (`operation:
  response`), reasoning effort `high` with no summary, every built-in tool off, no custom tool connected,
  `simplify: false`, `retryOnFail: false`, one request per execution, manual trigger only, registered inactive.
  `executionTimeout` raised to 1,200 s for the longer prompt.
- System prompt: 2,968 characters, sha256 `0e7f105bb5245c502ce4df009ad98f88a427af020012e5b9e9af004a7023b83e`.
  It states the task (own view of the dollar for each morning), that the research adjudication is supplied whole
  as guidance and caveat, that **no voting rule, weight, threshold, band formula or trade formula is supplied and
  none is expected**, and the eleven answer rules.
- User prompt: 248,940 characters, sha256 `c25887e211346ece5f318a1092c6e7b03581047978a6aeb381e5a316146c6c4b`,
  one JSON object: `experiment_id`, `research_only`, `task`, `what_you_receive`, `what_is_withheld`,
  `conviction_scale` (1-5, the analyst's own), `abstention_reasons` (three closed values), `value_presentation`,
  `field_definitions` (the same 24 fields), `research_sections` (25), `research_adjudication` (title, identity by
  digest only, reading, full text), `output_contract`, `sessions` (64 blinded mornings).
- Answer contract: `session_id`, `direction` (BULLISH / BEARISH / NO_CALL), `conviction` (own integer 1-5, null
  on NO_CALL), `trade` (own boolean, never derived), `key_factors` (at most three supplied field names),
  `counter_narrative` (the strongest argument against the call, at most 40 words), `rationale` (at most 40
  words), `abstention_reason` (null unless NO_CALL). The validate node repairs off-spec fields on a written
  record (conviction clamped 1-5 and dropped on NO_CALL, trade read from a non-boolean and recorded, key factors
  filtered and trimmed, abstention reason checked against the three values) and fails the run on a reply that
  cannot be matched to the 64 sessions.
- Tests assert the V2-authored payload and the system prompt carry none of: `net_score`, `deadband`,
  `min_agreement`, `min_participation`, `vote_rule`, `trade_rule`, `volatility_gate`, `adjudicator`, `E6`,
  `RG-4`, `agreement`, "at least 3" or "band is at least" - outside the research text itself, which is the
  research's own words and is carried unedited.

## 3. The sample

- Frame, identical to V1's so the outcome scoring is identical: every morning of the sealed version 12 run on
  which the engine issued a direction, was not blocked, and the DXY outcome scored as a hit or a miss - **84
  mornings, 37 engine hits, 47 engine misses**.
- Exclusion: V1's twenty mornings, by date, read from `data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json`.
  **64 mornings remain: 27 engine hits and 37 engine misses** - the extended sample, every one of them untested.
- Balanced primary sample, prespecified and drawn from the seed alone: all 27 engine hits the pool holds plus
  the 27 engine misses with the lowest `sha256(seed|balanced_miss|date)` digests - **54 mornings, 27 hits and 27
  misses**. The other 10 misses stay in the extended sample and are reported outside the balanced one.
- Seed (committed, never sent to a model): `USD-LLM-ANALYSIS-CHALLENGER-V2|h1-v12|2026-12-27`. Ordering and
  numbering: `sha256(seed|blinding|date)` ascending, S01 to S64, so a session number says nothing about the
  engine's result, the balanced sample or the calendar.
- Files: `data/usd-layer1-inputs/usd-llm-challenger-v2-selection.json` (103,630 bytes, sha256
  `4bebccc0551bf82156f3e94aab9cce3e27de49904b213374fb91e539241386ad`) and
  `data/usd-layer1-inputs/usd-llm-challenger-v2-snapshots.json` (292,105 bytes, sha256
  `6c5d869fd4b9b636ba01666e044dca871c86cd7c1bf5f2afdd9081fb0e29900d`; pack sha256
  `5b2d0fe3c16b40874550d4771355392427dedaff25546a981ea3e91a852ac868`). Answer key sha256
  `1ad1ca7ce584f5405c3c2c80742ff9409ce8bfb958617ac2fc02c4c032800b3d`; it exists only inside the Compare node.
- The blinded pack carries no date, no engine answer, no outcome and no balanced-sample flag; a test checks each
  of those against all 64 rows.
- Untouched: never sent to a model (V1 sent only its own twenty, which are excluded); not chosen by any outcome
  (seed only); the prompt wording is fixed by digest in the manifest before the one call; rebuilt by `--check`
  from the seal and the seed.

## 4. The four testing conditions

A and B are scored inside the workflow's Compare node, on the sealed outcome series the existing backtest
reads; C and D are simulated offline from the exported assessments, because the Phase 22 tapes stay in the
private research store and never enter n8n.

**A. DXY directional accuracy (primary).** The Compare node scores the engine and the LLM with one polarity
(`DXY`: BULLISH predicts UP), the sealed 0.086 % flat band and Wilson 95 % lower bounds, on the extended sample
(64) and on the balanced primary sample (54) separately. It re-derives the engine's result from the polarity rule
for every row and throws if that differs from the sealed result, so reaching a number at all is the engine
cross-check.

**B. EUR/USD, XAU/USD, NAS100 and BTC/USD directional accuracy.** Four more benchmarks under each one's own
documented polarity and frozen flat band: EUR/USD 0.100 %, XAU/USD 0.152 %, NAS100 0.210 % from the sealed
version 12 scoring, and BTC/USD 0.553 % from the accepted Phase 22 FTMO BTCUSD hourly series (510 of 521
sessions; 63 of the 64 sample mornings carry a move, 16 of them flat). No figure is blended across markets.

**C and D. Full L2L 5R and half L2L 3R.** `scripts/export_usd_llm_challenger_v2_assessments.js` writes the
engine-compatible export from the run, and `scripts/build_usd_llm_challenger_v2_l2l.js` runs both documented
rules (`documented_reclaim_5r`, `documented_reclaim_3r`) through `l2l_reclaim.js` and
`l2l_reclaim_bid_ask.js` on the Phase 22 five-minute bid/ask tapes, `first_per_pair`, on the archived ladder the
repository holds (one snapshot, 22 rungs per lane, verified against its index sha256 and resolved by
`level_provenance`). Identical mechanics for both models: the one thing a model's assessment does is name the
side - a BULLISH dollar call arms the short side of every USD-quoted lane, a BEARISH call the long side, a
NO_CALL arms nothing. Two gate readings are reported apart: `directional` (primary: every directional call arms
the rule) and `trade` (secondary: only mornings answered trade = true). No level is invented, snapped or
extrapolated; a stop under one grid point is refused by the rule, never widened; a missing tape is a recorded
refusal.

The actual eligible-session overlap, reported as it is:

- the archived ladder prices **41 sessions** (2026-10-05 to 2026-11-30) and no others;
- **2 of the 64 V2 mornings fall inside them**: S24 2026-10-05, which is in the balanced primary sample, and
  S49 2026-11-06, which is in the extended sample only;
- the engine was called on 6 of the 41 ladder-eligible sessions (2026-10-05, 2026-10-19, 2026-11-02,
  2026-11-06, 2026-11-12, 2026-11-19);
- the accepted Phase 22 reference figures (direction `both`, all 41 sessions, no model assessment) are printed
  beside the overlap and never mixed into it: pooled full 5R 122 trades at 10.38 %, R -20.043; pooled half 3R
  132 trades at 25.00 %, R +3.1498;
- the export and the simulation were exercised end to end at build time on the real ladder and the real Phase 22
  tapes with a synthetic 64-answer run, into a temp file only; for the two overlap sessions the mechanics
  produced 7 orders per side-gated run with no refusals and no missing bar. Nothing synthetic is committed.

## 5. The comparative results that will be reported

For both analysis engines, per the Compare node and the L2L artefact:

- directional accuracy by market (DXY, EUR/USD, XAU/USD, NAS100, BTC/USD) with hit, miss, flat, no outcome,
  scored and Wilson 95 % lower bound, on the balanced primary sample (54) and the extended sample (64);
- correct and incorrect predictions per benchmark and per cohort (engine_hit 27, engine_miss 37; balanced 27 and
  27);
- conviction and abstention: NO_CALL count and rate, the three abstention reasons, covered mornings and the hit
  rate among covered; the LLM's own conviction counts 1-5, mean, and accuracy by conviction against the primary
  benchmark; direction and conviction agreement with the engine;
- trades, wins, losses and win rates for C and D (per market and pooled, per rule, per model, per gate), with
  net R, maximum drawdown (R and %) and the equity curve; the engine's own trade column and trade agreement in
  the Compare node;
- the directional conditions report accuracy, not R; the L2L simulations report R, drawdown and trade counts.

## 6. Delivery

- **Workflow**: `automation/n8n/usd-llm-analysis-challenger-v2.workflow.json` (393,234 bytes, sha256
  `da3fca2ff7ce3dc230080d0d0084586bfe7335d0753790ae9870fb76854e6460`), eight nodes, inactive, manual trigger only.
  Registered through `scripts/n8n_api_call.ps1 -Action CreateWorkflow` without the read-only `active` key:
  **id `V43a5gWNOy585o74`**, name "USD LLM Analysis Challenger V2 (disabled, manual, research only)",
  `active: false`, URL `https://silver17.app.n8n.cloud/workflow/V43a5gWNOy585o74`, version id
  `b317381e-1c53-4524-b41a-5fcb095f4280`, read back with `GetWorkflow -Full`: model `gpt-6.3-astra`, Responses
  operation, reasoning high / no summary, `builtInTools {}`, `retryOnFail false`, credential "OpenAI account 2",
  `pinData {}`, pinned system prompt digest equal to the manifest, and its `Load blinded sample` +
  `Prepare blinded prompt` code run locally reproduces the manifest digests exactly (pack `5b2d0fe3...`, system
  `0e7f105b...`, user `c25887e2...`) with the registered adjudication (`7f71c76f...`) inside the prompt.
- Manifest: `automation/n8n/usd-llm-analysis-challenger-v2.manifest.json` (12,250 bytes, sha256
  `cd2cd1677c0e9d4661e6020e6bc2b3ed7d9eb390dd50e07dce804ef394037fee`), `deployment_status REGISTERED_INACTIVE`.
- **Estimated API cost** for the one paid request: the prompt is 251,908 characters (system 2,968 + user
  248,940). V1's one run cost 16,605 input tokens for 48,036 characters (2.89 characters per token), so V2 is
  about **87,000 input tokens** (nearly all of them a 30-minute cache write) and about **7,000-9,000 output
  tokens** (64 JSON answers of roughly 95 tokens each plus reasoning at high effort). At the published
  `gpt-6.3-astra` rates V1 recorded on 2026-12-27 ($8.00 input, $10.00 30-minute cache write, $40.00 output per
  1M tokens): cache write 87,000 x $10/M = $0.870, output 8,000 x $40/M = $0.320, **about $1.19**; at the plain
  input rate it would be $1.02. Budget to plan for: **about $1.00-$1.20**, one request; the exact figure comes
  from the run's usage block.
- **Coordinator export**: `docs/research/usd-session/llm-challenger-v2/COORDINATOR_ASSESSMENT_EXPORT_20261227.md`
  describes the engine-compatible assessment export, its schema, where it lands
  (`data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json`) and the one command that runs C and D
  on it. It can only be built after the paid run; the builders are committed and tested now.
- **Tests**: `node --test tests/usd_llm_challenger_v2.test.js` - 12 tests: build equals committed files; the
  adjudication pin and leakage scan; the 64/54 sample and the V1 exclusion; the L2L overlap; workflow structure;
  model node configuration and pinned prompt; the prompt boundary and the absent rulebook tokens; the shipped
  nodes run end to end over a synthetic reply; the compare numbers on both samples and five benchmarks; the side
  rule; the L2L mechanics pass the side through unchanged; the export shape. V1's seven tests and the eight
  `l2l_reclaim_bid_ask` tests still pass.
- **Build and check**: `node scripts/select_usd_llm_challenger_v2_sample.js [--check]`,
  `node scripts/build_usd_llm_challenger_v2_workflow.js [--check]`,
  `node scripts/preview_usd_llm_challenger_v2.js [--json]` (read-only), plus the two L2L scripts above. The
  Phase 22 artefacts (the accepted results file, the bid/ask rule module and its tests, the two v12 documents)
  were brought onto this branch from `origin/main` byte for byte in their own commit; no other lane's files
  were touched.
- **What is waiting**: one paid `gpt-6.3-astra` request over the 64 mornings, sent by pressing Execute on the
  inactive workflow after the owner's go-ahead. After the run, in this order:
  1. `& scripts/n8n_api_call.ps1 -Action ListExecutions -Query 'workflowId=V43a5gWNOy585o74&limit=5'` and then
     `-Action GetExecution -Id <id> -Full` to read the execution back (one execution only; the workflow is
     manual, with no trigger of any kind);
  2. save the `Compare against the engine` item as JSON and run
     `node scripts/export_usd_llm_challenger_v2_assessments.js --run <run.json>`;
  3. `node scripts/build_usd_llm_challenger_v2_l2l.js --package <phase22 package> --manifest <p22-manifest.json>`
     for C and D, then write the four-condition table into these notes.
- **State at the close of this build** (2026-12-27, branch `research/usd-llm-challenger-v1-20261227`, not
  pushed): working tree clean; `node --test tests/usd_llm_challenger_v2.test.js
  tests/usd_llm_challenger_v1.test.js tests/l2l_reclaim_bid_ask.test.js tests/l2l_reclaim.test.js` 27 of 27;
  both `--check` builds and the read-only preview pass; the workflow as served by n8n matches the committed
  file node for node and connection for connection (8 nodes, `active: false`, version id
  `b317381e-1c53-4524-b41a-5fcb095f4280`), and n8n reports **no execution** of `V43a5gWNOy585o74`.

## Guardrails and not claimed

- No measured number, table, seal or live system was changed; V1 is untouched. No model, network or paid call
  was made in this build.
- No level, threshold, weight or formula was invented: the L2L simulation reads the archived ladder and the
  Phase 22 tapes through the rule modules; the research document is carried whole, including its own caveats
  and its blocked (`CONFIG_BLOCKED`) disposition.
- Nothing here is a verdict, an approval, a validated edge or a position; the engine's 84-morning record
  (44.05 %, Wilson lower 33.92 %) remains the reference line, and 54 or 64 mornings cannot establish an edge.

## After the paid run: the Coordinator report and the prepared ladder comparison (2026-12-27)

- **Run 8308** (workflow `V43a5gWNOy585o74`, manual, one execution): success, 6 nodes, 103.3 s,
  2026-12-27T18:48:23.442Z to 18:50:06.778Z, capture sha256
  `e6d1a55282c92458ebf0ed605036591846e1563c36257ffb7fd159cb6d05ec30`. The three exports this note names
  above now exist: `usd-llm-challenger-v2-run-8308-compare.json`, `...-assessment-export.json`,
  `...-l2l-results.json`.
- **The ladder comparison** is built by `lib/layer1_backtesting/usd_llm_challenger_v2_ladder.js` and
  `scripts/prepare_usd_llm_challenger_v2_ladder.js`: the 41 ladder-eligible sessions of 2026-10-05 to
  2026-11-30, new seed `USD-LLM-ANALYSIS-CHALLENGER-V2-LADDER|h1-v12|2026-12-27`, ids L01 to L41 in
  `sha256(seed|blinding|date)` order, 3 mornings already exposed by V1 or V2 (2026-10-05, 2026-11-02,
  2026-11-06) and 38 fresh ones. It writes `usd-llm-challenger-v2-ladder-selection.json` and
  `usd-llm-challenger-v2-ladder-pack.json`; `--check` reproduces both from the committed inputs and the
  private Phase 22 package (never committed), and needs `--package <private> --manifest <p22>` to be given.
  `challenger_arm.status` is `NOT_RUN`: nothing was paid for, no request was made, and the owner paused the
  proposed further paid request on 2026-12-27 (`paused_on`, `paused_by`, `paused_because` on the arm).
- **The Coordinator report** is `data/usd-layer1-inputs/usd-llm-challenger-v2-report.json` (144,753 bytes,
  sha256 `c29698eaeaa9fa5f4b0498084602d3a9878e19415ee5fa77768e60dc3028999d`), written by
  `scripts/build_usd_llm_challenger_v2_report.js` from the committed files alone (no network, no model);
  `--execution <capture.json>` writes the run record `usd-llm-challenger-v2-run-8308-record.json` and
  `--check` re-verifies the report byte for byte. Its `provenance` block pins all six source files, and
  `next_step.state` is `paused_by_owner`.
- **The page's own results file** is `data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json` (13,224
  bytes, sha256 `cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb`), schema
  `usd-llm-challenger-v2-results-v1`, written by `scripts/build_usd_llm_challenger_v2_results_v1.js` from the
  report, the compare record and the run record only, with the balanced primary 54-morning block as the
  headline and the extended 64-morning block in `engines[0].extended`; it is the shape
  `docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md` section 2 fixes, and `l2l` is null.
  The handoff note for the Coordinator is `COORDINATOR_RESULTS_20261227.md` in this folder.
- **Tests**: `tests/usd_llm_challenger_v2_ladder.test.js` (12 tests) covers the id space, the blinding order
  rebuilt from the seed alone, the exposure map, `assertBlinded` refusals, the committed selection and pack,
  the cost lines, the error lists, the trade answers, the committed report and the `--check` rebuild;
  `tests/usd_llm_challenger_v2_results_v1.test.js` (10 tests) covers the contracted file: path and schema, the
  54/64 sample split, the DXY and four-benchmark blocks, the answer tallies read from the compare rows, the
  re-hashed provenance, the paused wording, the builder's refusals and the byte-for-byte `--check` rebuild.
  With `tests/usd_llm_challenger_v2.test.js`, `tests/usd_llm_challenger_v1.test.js` and
  `tests/l2l_reclaim_bid_ask.test.js`: 49 of 49 green. The whole unit suite has 7 failing tests in five
  suites outside this lane (`usd_25f_h1_521_run`, `usd_25f_request`, `usd_l1_fresh_call`,
  `usd_l1_input_contract`, `usd_l1_market_readiness`); none of them reads a challenger file, and none was
  touched here.



## The input coverage audit (2026-12-27)

- **Note**: `docs/research/usd-session/llm-challenger-v2/INPUT_COVERAGE_AUDIT_20261227.md`; machine-readable
  matrix `data/usd-layer1-inputs/usd-llm-challenger-v2-input-coverage-v1.json` (schema
  `usd-l1-llm-challenger-v2-input-coverage-v1`, 176,027 bytes, sha256
  `b9613ae1a50462473a1483412cd1223c785d5bdc23efae87831d06cb9442a372`), written by
  `scripts/audit_usd_llm_challenger_v2_inputs.js [--check] [--gatherer-pack <path>]` from committed files alone.
- **What it found**: 29 of the 64 purchased mornings carried all 24 fields (136 cells absent); the 41-session
  ladder pack, prepared and unrun, 20 of 41 (85 cells absent); no supplied reading is older than its declared age
  bound. Of the 25 adjudication factors: 7 numeric_complete, 5 numeric_partial, 6 consolidated_into_another_factor
  (rulebook `counted_elsewhere`), 3 context_flag_only (`live.f8-fed-bias` and the two calendar rows), 4
  no_operational_representation (`rates.term-premium-and-curve`, `rates.credit-spread-delta`,
  `live.f7-economic-surprise`, `macro.release-surprise-at-first-print`).
- **Conviction and factor use, from execution 8308 only**: bands 1-5 = 4, 28, 12, 3, 0 mornings and 17 NO_CALL; trades
  only in band 3 (10 of 12) and band 4 (3 of 3); `key_factors` 192 citations across 12 fields, 12 fields never
  cited, none of a field that was null that morning.
- **Gatherer reconciliation**: both packs declare sealed dataset version 12 (`h1-v12`); the private phase 20
  24-field candidate (484,051 bytes, sha256 `e169e0f8...`) would close 124 of the 136 and 84 of the 85 gaps but is
  not what the packs were built from; the five balanced 32-correct/32-incorrect market samples named in the
  request were not found in either checkout and are asked about in the reply.
- **Tests**: `tests/usd_llm_challenger_v2_input_coverage.test.js` 14 tests; 63 of 63 across this file and the six
  existing challenger suites. The proposed expanded scope (A1-A6) is recorded in the audit file and the note; no
  paid request was made and the ladder stays paused.

## Addendum, 2026-12-27 evening: four lookback fields on this payload are sample-anchored

Recorded when the 88-date cohort expansion rebuilt every purchased session from sealed dataset version 12
(`docs/research/usd-session/llm-challenger-v2/ASTRA_COHORT_EXPANSION_PREP_20261227.md`, section 5):

- this build called `execution.fieldsOf(loaded, sampleDates)` with the 64 sample dates. `fieldsOf` treats the
  list it is given as the session calendar, so its lookbacks index the sample. The engine run reads
  `execution.fieldsOf(loaded, execution.sessionsOf(loaded))`, the 521 sealed sessions;
- on the payload execution 8308 carried, `vix_d5_chg` is the change against the VIX level five sampled
  mornings back (64 of 64 mornings differ from the five-session change), `fx_eurusd_momentum_5s_pct` the
  cut-off close against five sampled mornings back (64 of 64), `fx_eurusd_momentum_1s_pct` and
  `fx_usdjpy_momentum_1s_pct` the change against the previous sampled morning (51 of 64 each). The other 20
  fields match the engine's own values on every morning;
- the committed workflow, the prompt digests and the result stand as bought and are not edited. No purchased
  answer can be reused on a corrected payload, so the cohort expansion requests all 88 mornings on the
  session-calendar read. A rebuild of this workflow with the lookback argument fixed is deliberately **not**
  done here: the file is the record of what was run.
