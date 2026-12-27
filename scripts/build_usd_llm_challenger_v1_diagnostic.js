#!/usr/bin/env node
"use strict";

/**
 * The USD LLM analysis challenger V1 diagnostic, execution 8307 (research only).
 *
 * The challenger is a standalone, manually triggered n8n workflow that asks one OpenAI model
 * (`gpt-6.3-astra`, Responses API, high reasoning, no tools) for a 05:00 Europe/London USD call on twenty
 * sealed weekday mornings and compares those calls with what the frozen USD Layer 1 intended 25-factor
 * engine answered on the same mornings. One paid request was made, execution 8307 on 2026-12-27; the
 * comparison is a diagnostic on a chosen sample, not a measurement of either engine over the window.
 *
 * This script writes the diagnostic as an artefact so the Backtest Results dashboard can print it beside the
 * engine's own sealed results. Every figure here is transcribed from the record the challenger lane
 * committed on its own branch -
 * `docs/research/usd-session/llm-challenger-v1/LLM_CHALLENGER_V1_BUILD_20261227.md` on branch
 * `research/usd-llm-challenger-v1-20261227`, commit 39ee6dbb41af615f1a8dad1d2e1790d47c580f55 - which is not
 * merged into this branch, so the record itself is not in this repository. Nothing is re-scored, re-called
 * or re-fetched here: the counts the record states are re-added into their totals, the accuracy of each
 * side is recomputed from its own hit and scored counts, and each Wilson 95 % lower bound is recomputed
 * with the sealed controller's own function (`wilsonLowerBound`, z = 1.96) and must equal the record's.
 *
 *   node scripts/build_usd_llm_challenger_v1_diagnostic.js            write the artefact
 *   node scripts/build_usd_llm_challenger_v1_diagnostic.js --check     compare with the committed file
 *
 * Research only. The diagnostic approves no rule, changes no model, claims no edge and publishes no call.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const controller = require("../backtester/lib/usd_layer1_backtester/backtest_controller");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json";
const BUILT_ON = "2026-12-27";

/** The record the diagnostic is transcribed from. It lives on another branch and is not in this tree. */
const RECORD = Object.freeze({
  path: "docs/research/usd-session/llm-challenger-v1/LLM_CHALLENGER_V1_BUILD_20261227.md",
  branch: "research/usd-llm-challenger-v1-20261227",
  commit: "39ee6dbb41af615f1a8dad1d2e1790d47c580f55",
  committed_at_utc: "2026-12-27T16:23:27Z",
  git_blob: "f481a144686630d11b5c7a7ef247ec33ab1deeb1",
  sha256: "b77a594c1bfef58944d5177c7fc3b79f1430288ecbce3332b24f05011a76c248",
  worktree: "D:/trading-agent-dashboard-codex/.local/worktrees/usd-llm-challenger-v1"
});

/** The one paid request, as the record reads it back from n8n. */
const EXECUTION = Object.freeze({
  n8n_workflow_id: "eq30UyF6VaISpVur",
  n8n_workflow_name: "USD LLM Analysis Challenger V1 (disabled, manual, research only)",
  n8n_workflow_version_id: "09d977ea-03c9-4553-80f3-d6406f17af5c",
  execution_id: 8307,
  execution_mode: "manual",
  execution_status: "success",
  started_at_utc: "2026-12-27T16:18:37.286Z",
  stopped_at_utc: "2026-12-27T16:19:09.958Z",
  duration_seconds: 32.7,
  model_node_ms: 29502,
  requests: 1,
  response_id: "resp_0dd1cf24fc61c165006b313a5f4e6087d294a3fc08ad7c74e1",
  response_characters: 6822
});

/** The model call, exactly as the node was configured and as the response reported it. */
const MODEL_CALL = Object.freeze({
  model: "gpt-6.3-astra",
  api: "OpenAI Responses API (POST /v1/responses)",
  reasoning_effort: "high",
  reasoning_mode: "standard",
  reasoning_summary: null,
  tools: [],
  built_in_tools: {},
  service_tier: "default",
  store: true,
  status: "completed",
  incomplete_details: null,
  retry_on_fail: false,
  credential: "OpenAI account 2 (id VY1FMMlFQNwU3Ctt, value stored in n8n and never in the repository)"
});

/** The twenty mornings the sample was drawn from, as the build record states them. */
const SAMPLE = Object.freeze({
  design: "twenty-session stratified diagnostic: ten engine misses and ten engine hits, drawn by digest from the 84-morning frame",
  mornings: 20,
  cohorts: Object.freeze({ engine_miss: 10, engine_hit: 10 }),
  frame_mornings: 84,
  frame_definition: "mornings on which the sealed engine issued a direction, was not blocked, and the DXY outcome scored as a hit or a miss",
  frame_engine_misses: 47,
  frame_engine_hits: 37,
  series: "usd-l1-london-pit-conditional",
  dataset_version: 12,
  seal_id: "h1-v12",
  sealed_on: "2026-12-27",
  set_sha256: "e457c60e2a79e60af92cdc4e4503573bacfd2367e19f74d45f435ed69fdfa0af",
  seed: "USD-LLM-ANALYSIS-CHALLENGER-V1|h1-v12|2026-12-27",
  window: Object.freeze({ first_session: "2024-12-01", last_session: "2026-11-30", sessions: 521 }),
  selection_record: "data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json",
  selection_record_bytes: 41669,
  blinded_pack: "data/usd-layer1-inputs/usd-llm-challenger-v1-snapshots.json",
  blinded_pack_bytes: 61755,
  pack_sha256: "1d586161e9eefaa8c219c68c60035e113530af48b533f9aca250ff34395a34db",
  answer_key_sha256: "dde496023aa7431b5eb007163ddf3c16c40f5fedeb88fb3cbbbf750f9e4b5a5a",
  labels: "S01 to S20, ordered by sha256(seed|blinding|date); no label carries a date, a cohort, an engine answer or an outcome",
  prompt: Object.freeze({
    sessions: 20,
    supplied_fields: 24,
    supplied_cells: 428,
    absent_cells: 52,
    system_characters: 2341,
    system_sha256: "ba7a568e37d0fb53454326cf9ddd212bdefc9cec60beac219aedb3e0bebc71fd",
    user_characters: 45695,
    user_sha256: "ec4d60156d5f9490d0f3c20676193bda9ced5c08ef96f78e7f4f88d6ca2c041a"
  })
});

/** What the model answered, as the validator recorded it: twenty assessments, nothing repaired. */
const ASTRA_ANSWERS = Object.freeze({
  assessments: 20,
  repairs: [],
  direction: Object.freeze({ BEARISH: 7, BULLISH: 11, NO_CALL: 2 }),
  no_call_sessions: Object.freeze(["S08", "S16"]),
  bands: Object.freeze({ "1": 3, "2": 11, "3": 2, "4": 2, none: 2 }),
  trade_yes: 4
});

/** The engine's own answers on the same twenty mornings, as the comparator printed them. */
const ENGINE_ANSWERS = Object.freeze({
  direction_held: 20,
  no_call: 0,
  trade_yes: 2,
  trade_abstained: 18
});

/**
 * The primary benchmark, DXY, under one polarity and one flat band on both sides. The engine's 10 hit and
 * 10 miss are the stratification design, not a measurement of the engine; the record says so in as many
 * words and this artefact carries that sentence with the numbers.
 */
const DXY = Object.freeze({
  benchmark: "DXY.cash (FTMO spot CFD) one-hour tape, the sealed ice bundle",
  flat_band_pct: 0.086,
  polarity: "usd_bullish_predicts UP",
  engine: Object.freeze({ hit: 10, miss: 10, no_call: 0, scored: 20, accuracy_pct: 50.0, wilson_lower_95_pct: 29.93 }),
  astra_v1: Object.freeze({ hit: 8, miss: 10, no_call: 2, scored: 18, accuracy_pct: 44.44, wilson_lower_95_pct: 24.56 }),
  recovered: Object.freeze({
    count: 0,
    of: 10,
    detail: "of the engine's ten DXY misses the model corrected none: nine stayed a miss and one (S16) became NO_CALL"
  }),
  retained: Object.freeze({
    count: 8,
    of: 10,
    detail: "of the engine's ten DXY hits the model retained eight: S07 flipped to a miss and S08 became NO_CALL"
  }),
  direction_agreement: Object.freeze({ agree: 17, of: 20 }),
  band_agreement: Object.freeze({ identical: 7, of: 18, mean_absolute_difference: 0.72 }),
  trade_answer_agreement: Object.freeze({ agree: 16, of: 20, both: 1, astra_only: 3, engine_only: 1, neither: 15 })
});

/** Conviction bands on DXY, hit of scored, as the record prints them. */
const DXY_BANDS = Object.freeze({
  engine: Object.freeze([
    Object.freeze({ band: 1, hit: 2, scored: 3, accuracy_pct: 66.67 }),
    Object.freeze({ band: 2, hit: 4, scored: 11, accuracy_pct: 36.36 }),
    Object.freeze({ band: 3, hit: 4, scored: 6, accuracy_pct: 66.67 }),
    Object.freeze({ band: 4, hit: null, scored: null, accuracy_pct: null, note: "not used" })
  ]),
  astra_v1: Object.freeze([
    Object.freeze({ band: 1, hit: 0, scored: 3, accuracy_pct: 0.0 }),
    Object.freeze({ band: 2, hit: 6, scored: 11, accuracy_pct: 54.55 }),
    Object.freeze({ band: 3, hit: 0, scored: 2, accuracy_pct: 0.0 }),
    Object.freeze({ band: 4, hit: 2, scored: 2, accuracy_pct: 100.0 })
  ])
});

/** The three other benchmarks the comparator scored on the same twenty mornings. */
const OTHER_BENCHMARKS = Object.freeze([
  Object.freeze({
    market: "EURUSD",
    label: "EUR/USD",
    engine: Object.freeze({ scored: 12, accuracy_pct: 41.67 }),
    astra_v1: Object.freeze({ scored: 12, accuracy_pct: 33.33, flat: 3, no_outcome: 3, no_call: 2 })
  }),
  Object.freeze({
    market: "XAUUSD",
    label: "XAU/USD",
    engine: Object.freeze({ scored: 16, accuracy_pct: 56.25 }),
    astra_v1: Object.freeze({ scored: 14, accuracy_pct: 64.29, flat: null, no_outcome: null, no_call: null })
  }),
  Object.freeze({
    market: "NAS100",
    label: "NAS100",
    engine: Object.freeze({ scored: 18, accuracy_pct: 61.11 }),
    astra_v1: Object.freeze({ scored: 17, accuracy_pct: 70.59, flat: null, no_outcome: null, no_call: null })
  })
]);

/** Pooled over the four benchmarks by band, hit of scored, as the record prints it. */
const POOLED_BANDS = Object.freeze({
  engine: Object.freeze([
    Object.freeze({ band: 1, hit: 7, scored: 10, accuracy_pct: 70.0 }),
    Object.freeze({ band: 2, hit: 13, scored: 34, accuracy_pct: 38.24 }),
    Object.freeze({ band: 3, hit: 15, scored: 22, accuracy_pct: 68.18 })
  ]),
  astra_v1: Object.freeze([
    Object.freeze({ band: 1, hit: 2, scored: 10, accuracy_pct: 20.0 }),
    Object.freeze({ band: 2, hit: 23, scored: 39, accuracy_pct: 58.97 }),
    Object.freeze({ band: 3, hit: 3, scored: 6, accuracy_pct: 50.0 }),
    Object.freeze({ band: 4, hit: 5, scored: 6, accuracy_pct: 83.33 })
  ])
});

/** One request, billed at the published OpenAI rates the record read on 2026-12-27. */
const COST = Object.freeze({
  currency: "USD",
  requests: 1,
  rates_read_on: "2026-12-27",
  rates_source: "platform.openai.com/docs/pricing, Standard speed, short context (under 272,000 input tokens)",
  rates_per_million: Object.freeze({ input: 8.0, cached_input: 0.4, cache_write_30_minute: 10.0, output: 40.0 }),
  usage: Object.freeze({
    input: 16605,
    input_cache_write_30_minute: 16602,
    input_cached_read: 0,
    input_plain: 3,
    output: 2074,
    output_reasoning: 359,
    total: 18679
  }),
  lines: Object.freeze([
    Object.freeze({ item: "30-minute cache write", tokens: 16602, rate_per_million: 10.0, cost_usd: 0.16602 }),
    Object.freeze({ item: "remaining input", tokens: 3, rate_per_million: 8.0, cost_usd: 0.000024 }),
    Object.freeze({ item: "output (359 of them reasoning)", tokens: 2074, rate_per_million: 40.0, cost_usd: 0.08296 })
  ]),
  total_usd: 0.249004,
  total_words: "about 25 cents",
  if_billed_at_plain_input_rate_usd: 0.2158,
  note: "nothing was read from cache, so no cached-input charge arose; a second identical request would read the cache at $0.40 per 1M input"
});

/** What the record states about V2 as of the same day: proposed, not approved, not built, no call made. */
const ASTRA_V2 = Object.freeze({
  id: "astra_v2",
  label: "Astra V2",
  status: "proposed_not_run",
  status_words: "proposed, not approved, not built, not registered, no call made",
  proposal: "docs/research/usd-session/llm-challenger-v2/LLM_CHALLENGER_V2_PROPOSAL_20261227.md",
  audit: "docs/research/usd-session/llm-challenger-v2/LLM_CHALLENGER_V1_PROMPT_AUDIT_20261227.md",
  branch: "research/usd-llm-challenger-v1-20261227",
  sample: "a fresh, prespecified, untouched draw from the same frame, excluding V1's twenty, from a new committed seed, with no outcome stratification",
  what_changes: "no rulebook, no band lookup, no trade formula, no vote rules, no family weights and no deadband in the message: the research programme's factor adjudications stand as guidance, the analyst gives its own 1 to 5 conviction, its own trade answer and an explicit abstention reason",
  what_stays: "the sealed dataset version 12 and the 05:00 London cut-off, the 24 supplied fields, the blinding, gpt-6.3-astra over the Responses API at high reasoning with no tools, one request, manual trigger only, the same outcome scoring and the same DIAGNOSTIC_ONLY reporting",
  results: null
});

const CAVEATS = Object.freeze([
  "This is a twenty-session stratified diagnostic, not full-period performance: ten of the twenty mornings were engine misses and ten were engine hits, chosen by digest, so the engine's 10 of 20 is the design and not a measurement of the engine.",
  "One model, one prompt, one request, one run. Nothing was repeated, no second sample was drawn, and no verdict is published.",
  "Both intervals are wide and they overlap: engine Wilson 95 % lower bound 29.93 %, Astra 24.56 %.",
  "The challenger answered a direction, a band and a trade yes or no on twenty mornings. It carries no entry, stop, target or R, so no L2L trade and no equity curve is simulated for it."
]);

function sha256Text(text) {
  return crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** Accuracy of one side, recomputed from its own counts; the record's printed figure must match. */
function accuracyOf(side, stated, label) {
  const scored = side.scored;
  if (side.hit + side.miss !== scored) {
    throw new Error(`${label}: hit ${side.hit} + miss ${side.miss} does not equal scored ${scored}`);
  }
  const accuracy = round((side.hit / scored) * 100, 2);
  if (accuracy !== stated) {
    throw new Error(`${label}: accuracy ${accuracy} % does not equal the record's ${stated} %`);
  }
  const wilson = round(controller.wilsonLowerBound(side.hit, scored) * 100, 2);
  if (wilson !== side.wilson_lower_95_pct) {
    throw new Error(`${label}: Wilson lower ${wilson} % does not equal the record's ${side.wilson_lower_95_pct} %`);
  }
  return { ...side, accuracy_pct: accuracy, wilson_lower_95_pct: wilson };
}

/** The cost lines re-added, and each line recomputed from its own tokens and rate. */
function costOf(cost) {
  const lines = cost.lines.map((line) => {
    const recomputed = round((line.tokens / 1e6) * line.rate_per_million, 6);
    if (recomputed !== line.cost_usd) {
      throw new Error(`cost line "${line.item}": ${recomputed} does not equal the record's ${line.cost_usd}`);
    }
    return { ...line, cost_usd: recomputed };
  });
  const total = round(lines.reduce((sum, line) => sum + line.cost_usd, 0), 6);
  if (total !== cost.total_usd) {
    throw new Error(`cost total ${total} does not equal the record's ${cost.total_usd}`);
  }
  const usage = cost.usage;
  if (usage.input_cache_write_30_minute + usage.input_cached_read + usage.input_plain !== usage.input) {
    throw new Error("the input token split does not add back up to the input total");
  }
  if (usage.input + usage.output !== usage.total) {
    throw new Error("input + output does not equal the total token count");
  }
  return { ...cost, lines, total_usd: total };
}

/** The band rows re-added: the hits and the scored of each side must add up to the side's own totals. */
function bandsOf(rows, side, label) {
  const hits = rows.reduce((sum, row) => sum + (row.hit || 0), 0);
  const scored = rows.reduce((sum, row) => sum + (row.scored || 0), 0);
  if (hits !== side.hit || scored !== side.scored) {
    throw new Error(`${label}: the band rows add to ${hits} of ${scored}, not ${side.hit} of ${side.scored}`);
  }
  return rows.map((row) => (row.scored ? { ...row, accuracy_pct: round((row.hit / row.scored) * 100, 2) } : row));
}

/** The diagnostic, every figure re-added or recomputed before it is written. */
function buildReport() {
  const engine = accuracyOf(DXY.engine, DXY.engine.accuracy_pct, "DXY engine");
  const astra = accuracyOf(DXY.astra_v1, DXY.astra_v1.accuracy_pct, "DXY Astra V1");

  const trade = DXY.trade_answer_agreement;
  const engineTrades = trade.both + trade.engine_only;
  const astraTrades = trade.both + trade.astra_only;
  if (engineTrades !== ENGINE_ANSWERS.trade_yes) {
    throw new Error("the trade answers do not add to the engine's two trades");
  }
  if (astraTrades !== ASTRA_ANSWERS.trade_yes) {
    throw new Error("the trade answers do not add to Astra's four trades");
  }
  if (trade.both + trade.astra_only + trade.engine_only + trade.neither !== trade.of) {
    throw new Error("the trade agreement cells do not add to the twenty mornings");
  }
  if (DXY.direction_agreement.agree > DXY.direction_agreement.of) {
    throw new Error("direction agreement is larger than the sample");
  }
  const noCalls = ASTRA_ANSWERS.direction.NO_CALL;
  if (noCalls !== ASTRA_ANSWERS.no_call_sessions.length || noCalls !== DXY.astra_v1.no_call) {
    throw new Error("the NO_CALL count and the named NO_CALL sessions disagree");
  }
  if (Object.values(ASTRA_ANSWERS.direction).reduce((sum, count) => sum + count, 0) !== ASTRA_ANSWERS.assessments) {
    throw new Error("the direction counts do not add to the twenty assessments");
  }
  if (Object.values(ASTRA_ANSWERS.bands).reduce((sum, count) => sum + count, 0) !== ASTRA_ANSWERS.assessments) {
    throw new Error("the band counts do not add to the twenty assessments");
  }
  const cost = costOf(COST);

  return {
    schema_version: "usd-l1-usd-llm-challenger-v1-diagnostic-v1",
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_llm_challenger_v1_diagnostic.js",
    purpose:
      "the USD LLM analysis challenger V1 diagnostic, execution 8307: twenty sealed weekday mornings put to gpt-6.3-astra and compared with the frozen intended 25-factor engine under one polarity and one flat band, transcribed from the challenger lane's committed build record",
    authority: {
      kind: "research diagnostic",
      is_a_result: false,
      approves_a_rule: false,
      changes_a_model: false,
      claims_an_edge: false,
      publishes_a_call: false,
      words:
        "DIAGNOSTIC_ONLY. Nothing here changes the engine, its seal, any workflow, any live trading system or any dashboard figure published before it, and no verdict is published."
    },
    provenance: {
      record: RECORD.path,
      record_sha256: RECORD.sha256,
      record_git_blob: RECORD.git_blob,
      record_branch: RECORD.branch,
      record_commit: RECORD.commit,
      record_committed_at_utc: RECORD.committed_at_utc,
      record_worktree: RECORD.worktree,
      record_in_this_repository: false,
      record_note:
        "the build record is committed on research/usd-llm-challenger-v1-20261227 and is not merged into this branch, so the record itself is not in this tree; every figure in this artefact is transcribed from it and the re-additions above are the only arithmetic done here",
      execution: EXECUTION,
      model_call: MODEL_CALL
    },
    sample: SAMPLE,
    engines: [
      {
        id: "programmatic_25f",
        label: "USD 25-factor programmatic engine",
        short: "25-factor engine",
        role: "incumbent",
        what:
          "the frozen intended 25-factor engine, the sealed record's own answers: twelve voting signals, equal family weights, the deadband, the band lookup and the trade formula",
        results_source: "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json",
        status: "sealed"
      },
      {
        id: "astra_v1",
        label: "Astra V1 (gpt-6.3-astra)",
        short: "Astra V1",
        role: "challenger",
        what:
          "one OpenAI gpt-6.3-astra request over the Responses API at high reasoning, no tools, given the frozen adjudicator rulebook and the twenty blinded mornings, run once by hand",
        results_source: "this artefact",
        status: "run_once"
      },
      ASTRA_V2
    ],
    diagnostic: {
      kind: "twenty-session stratified diagnostic",
      not_full_period_performance: true,
      headline:
        "twenty-session stratified diagnostic, not full-period performance: the engine answered 10 of 20 DXY calls correctly (50.00 %) and Astra 8 of 18 scored (44.44 %) with 2 NO_CALL; the engine's ten misses were recovered 0 times and its ten hits were kept 8 times",
      caveats: CAVEATS,
      dxy: {
        benchmark: DXY.benchmark,
        flat_band_pct: DXY.flat_band_pct,
        polarity: DXY.polarity,
        engine,
        astra_v1: astra,
        recovered: DXY.recovered,
        retained: DXY.retained,
        direction_agreement: DXY.direction_agreement,
        band_agreement: DXY.band_agreement,
        trade_answer_agreement: DXY.trade_answer_agreement
      },
      engine_answers: ENGINE_ANSWERS,
      astra_answers: ASTRA_ANSWERS,
      bands_dxy: {
        notes: "hit of scored on DXY, each side under its own bands; Astra band 3 or 4 rests on four mornings and band 4 on two, which says nothing on its own",
        engine: bandsOf(DXY_BANDS.engine, DXY.engine, "DXY bands, engine"),
        astra_v1: bandsOf(DXY_BANDS.astra_v1, DXY.astra_v1, "DXY bands, Astra V1")
      },
      bands_pooled_four_benchmarks: {
        notes: "hit of scored pooled over DXY, EUR/USD, XAU/USD and NAS100 on the same twenty mornings",
        engine: POOLED_BANDS.engine,
        astra_v1: POOLED_BANDS.astra_v1
      },
      other_benchmarks: OTHER_BENCHMARKS,
      cost
    },
    l2l: {
      engine: null,
      astra_v1: null,
      astra_v2: null,
      words:
        "no L2L trade is simulated for Astra V1: it answered a direction, a band and a trade yes or no on twenty mornings and carries no entry, stop, target or R. The two L2L simulations in the Phase 22 package are the engine's own and stay the engine's own, on 41 ladder-eligible sessions."
    },
    limits: [
      "The sample is twenty mornings chosen as ten engine misses and ten engine hits, so neither side's accuracy here estimates its accuracy over the window.",
      "The engine's figures on these mornings are the sealed record's own answers re-read by the challenger's comparator; the challenger's figures are one model's first reply.",
      "The three other benchmarks are reported on the same twenty mornings as the comparator printed them; no Astra flat, no-outcome or NO_CALL split was recorded for XAU/USD or NAS100 and none is inferred here.",
      "Cost is one request's tokens at the published OpenAI rates read on 2026-12-27; no second request was made and none is priced.",
      "No L2L trade, equity curve, drawdown or R multiple exists for either challenger; those figures on the dashboard belong to the engine's own Phase 22 simulation on 41 ladder-eligible sessions."
    ],
    not_claimed: [
      "No edge, no approval, no rule change, no model change.",
      "No claim that Astra beats or loses to the engine: both intervals are wide and overlap.",
      "No claim about any morning outside the twenty, and no claim about any other model, prompt or reasoning effort.",
      "No claim that Astra V2 has been built, registered or run: it is a proposal."
    ]
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const report = buildReport();
  const text = `${JSON.stringify(report, null, 2)}\n`;
  const target = path.join(ROOT, OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_llm_challenger_v1_diagnostic.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const dxy = report.diagnostic.dxy;
  process.stdout.write(
    `wrote ${OUT_PATH} (sha256 ${sha256Text(text)})\n` +
      `  DXY diagnostic on ${report.sample.mornings} mornings: engine ${dxy.engine.hit} of ${dxy.engine.scored} (${dxy.engine.accuracy_pct} %), ` +
      `Astra V1 ${dxy.astra_v1.hit} of ${dxy.astra_v1.scored} (${dxy.astra_v1.accuracy_pct} %) with ${dxy.astra_v1.no_call} NO_CALL\n` +
      `  recovered ${dxy.recovered.count} of ${dxy.recovered.of} engine misses, retained ${dxy.retained.count} of ${dxy.retained.of} engine hits, ` +
      `direction agreement ${dxy.direction_agreement.agree} of ${dxy.direction_agreement.of}, cost $${report.diagnostic.cost.total_usd}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  OUT_PATH,
  BUILT_ON,
  RECORD,
  EXECUTION,
  MODEL_CALL,
  SAMPLE,
  ASTRA_ANSWERS,
  ENGINE_ANSWERS,
  DXY,
  DXY_BANDS,
  OTHER_BENCHMARKS,
  POOLED_BANDS,
  COST,
  ASTRA_V2,
  CAVEATS,
  buildReport,
  accuracyOf,
  costOf,
  bandsOf,
  sha256Text
};
