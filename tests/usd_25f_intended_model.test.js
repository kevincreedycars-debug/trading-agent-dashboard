"use strict";

/**
 * The intended 25-factor executable: the twelve votes under MD-1..MD-8, the eligibility rule, the bands and
 * caps through `decision_rules_v1`, the safeguards, and the offline adapter over sealed dataset version 10.
 *
 * The synthetic mornings carry the fields the rulebook's rows declare, so the access record may let a row vote;
 * they are fixtures, not evidence. The adapter cases run only where the private sealed dataset is on the machine.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-intended-executable-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_intended_executable.js");
const GATHERER_SEAL_V11 = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v11.seal.json";

const engine = require("../backtester/lib/usd_layer1_backtester/engine_v1");
const votesModule = require("../backtester/lib/usd_layer1_backtester/intended_25f_votes_v1");
const executable = require("../backtester/lib/usd_layer1_backtester/intended_25f_v1");
const adapter = require("../lib/layer1_backtesting/usd_25f_intended_execution");
const tapeFields = require("../lib/layer1_backtesting/usd_25f_tape_fields");

const DATE = "2026-01-15";
const CUTOFF = engine.cutoffFor(DATE).session.cutoff_at_utc;

/** A morning on which every declared field the rulebook's rows read is present and fresh. */
const FULL_FIELDS = Object.freeze({
  us_2y_d5_bps: 7,
  us_2y_yield: 4.8,
  us_10y_real_d5_bps: 4,
  us_10y_real_yield: 2.4,
  us_de_2y_spread_d5_bps: 3,
  de_2y_yield: 2.6,
  vix_level: 14,
  vix_d5_chg: -1.5,
  gold_d1_pct: -0.4,
  usdjpy_d1_pct: 0.3,
  usdchf_d1_pct: 0.2,
  broad_dollar_d5_pct: 0.4,
  broad_dollar_d1_pct: 0.1,
  fx_eurusd_momentum_1s_pct: -0.2,
  fx_usdjpy_momentum_1s_pct: 0.1,
  fx_eurusd_momentum_5s_pct: -0.6,
  fx_overnight_range_position: 0.8,
  fx_overnight_range_pips: 24,
  gold_d5_pct: -1.2,
  gold_price: 3608.1,
  nasdaq100_d5_pct: -0.9,
  nasdaq100_price: 20500.4,
  fx_eurusd_volatility_ratio_60s: 1.25
});

const EVENTS = Object.freeze({ "live.f8-fed-bias": { available: true, statement_date: "2025-12-10" } });

function sessionOf(date, fields) {
  const cutoff = engine.cutoffFor(date).session.cutoff_at_utc;
  return {
    date,
    cutoff_at_utc: cutoff,
    inputs: { ...fields },
    input_meta: Object.keys(fields).map((key) => [key, cutoff, 0])
  };
}

function decideMorning(fields, extra = {}) {
  const session = sessionOf(DATE, fields);
  return executable.decide({
    date: DATE,
    fields,
    cutoffAtUtc: session.cutoff_at_utc,
    session,
    events: EVENTS,
    calendarStaged: false,
    ...extra
  });
}

/** A synthetic F8 archive with one statement, labelled as the caller asks. */
function archiveWith(shift, releasedAtUtc = "2025-12-10T19:00:00.000Z") {
  return {
    statements: [
      {
        date: releasedAtUtc.slice(0, 10),
        released_at_utc: releasedAtUtc,
        bias: shift === "hawkish_shift" ? "hawkish" : shift === "dovish_shift" ? "dovish" : "neutral",
        shift,
        score: 0,
        action: "hold",
        action_size: 0,
        direction: "NEUTRAL",
        url: "fixture://statement",
        title: "fixture statement"
      }
    ]
  };
}

test("the executable binds the committed decision rules and rulebook", () => {
  const definition = executable.modelDefinition();
  assert.equal(definition.key, "usd_candidate_25f_v1");
  assert.equal(definition.version, "usd-l1-decision-rules-v1.0.0");
  assert.equal(definition.families.length, 6);
  assert.equal(definition.signal_count, 12);
  assert.equal(definition.bands.length, 5);
  assert.equal(definition.caps.length, 2);
  assert.equal(definition.eligibility.min_usable_signals, 6);
  assert.equal(definition.eligibility.min_usable_families, 4);
  assert.equal(definition.trade_rule.min_band, 3);
  assert.deepEqual(definition.families.map((family) => family.signals.length), [3, 3, 3, 1, 1, 1]);
  assert.deepEqual(definition.safeguards.map((entry) => entry.id), executable.SAFEGUARD_IDS);
  assert.equal(executable.SAFEGUARD_IDS.length, 21);
  assert.equal(Object.keys(definition.md_binding).length, 8);
  assert.equal(votesModule.SIGNAL_IDS.length, 12);
});

test("MD-1: the change votes are sign-only and vix_level keeps the 25 / 16 thresholds", () => {
  assert.equal(votesModule.vixLevelVote(30), -1, "above 25 votes -1 USD on the rulebook's direction");
  assert.equal(votesModule.vixLevelVote(20), 0, "between 16 and 25 is neutral");
  assert.equal(votesModule.vixLevelVote(10), 1, "below 16 votes +1 USD");
  const bare = (fields) => votesModule.votesFromFields({ fields, cutoffAtUtc: CUTOFF, archive: archiveWith("no_change") }).votes;
  assert.equal(bare({ vix_d5_chg: 0.01 }).vix_change, -1, "a rise of any size votes -1, no deadband");
  assert.equal(bare({ vix_d5_chg: -0.01 }).vix_change, 1);
  assert.equal(bare({ vix_d5_chg: 0 }).vix_change, 0);
  assert.equal(bare({ gold_d5_pct: -0.001 }).gold, 1, "a fall of any size votes +1");
  assert.equal(bare({ gold_d5_pct: 0.001 }).gold, -1);
  assert.equal(bare({ nasdaq100_d5_pct: -0.001 }).equities, 1);
  assert.equal(bare({ broad_dollar_d5_pct: 0.001 }).broad_dollar, 1);
  assert.equal(bare({ us_2y_d5_bps: -0.01 }).us_2y, -1);
  assert.equal(bare({ us_de_2y_spread_d5_bps: 0.01 }).relative_front_end, 1);
});

test("MD-2: session momentum averages the two one-session mirrors and needs both", () => {
  const both = votesModule.sessionMomentumVote({ fx_eurusd_momentum_1s_pct: -0.2, fx_usdjpy_momentum_1s_pct: 0.1 });
  assert.equal(both.vote, 1, "EUR/USD falling (+1 USD) and USD/JPY rising (+1 USD) average to +1");
  const split = votesModule.sessionMomentumVote({ fx_eurusd_momentum_1s_pct: -0.2, fx_usdjpy_momentum_1s_pct: 0 });
  assert.equal(split.vote, 0.5, "one mirror USD positive and the other flat average to +0.5");
  const cancel = votesModule.sessionMomentumVote({ fx_eurusd_momentum_1s_pct: -0.2, fx_usdjpy_momentum_1s_pct: -0.1 });
  assert.equal(cancel.vote, 0, "mirrors that disagree cancel");
  const missing = votesModule.sessionMomentumVote({ fx_eurusd_momentum_1s_pct: -0.2 });
  assert.equal(missing.vote, null);
  assert.deepEqual(missing.missing, ["fx_usdjpy_momentum_1s_pct"]);
});

test("MD-3: safe haven needs all three one-day changes before it votes", () => {
  const all = votesModule.safeHavenVote({ gold_d1_pct: -0.4, usdjpy_d1_pct: 0.3, usdchf_d1_pct: 0.2 });
  assert.equal(all.vote, 1);
  assert.equal(all.confirmation, false, "USD/CHF did not confirm and is recorded as not confirming");
  const noChf = votesModule.safeHavenVote({ gold_d1_pct: -0.4, usdjpy_d1_pct: 0.3 });
  assert.equal(noChf.vote, null, "a missing third leg makes the signal absent, not half a vote");
  assert.deepEqual(noChf.missing, ["usdchf_d1_pct"]);
});

test("RG-3 and RG-2: the range floor and the statement clock", () => {
  assert.equal(votesModule.overnightRangeVote({ fx_overnight_range_position: 0.9, fx_overnight_range_pips: 9 }).vote, null);
  assert.equal(votesModule.overnightRangeVote({ fx_overnight_range_position: 0.7, fx_overnight_range_pips: 24 }).vote, 1);
  assert.equal(votesModule.overnightRangeVote({ fx_overnight_range_position: 0.3, fx_overnight_range_pips: 24 }).vote, -1);
  assert.equal(votesModule.overnightRangeVote({ fx_overnight_range_position: 0.5, fx_overnight_range_pips: 24 }).vote, 0);
  const hawk = votesModule.fedBiasVote({ cutoffAtUtc: CUTOFF, archive: archiveWith("hawkish_shift") });
  assert.equal(hawk.vote, 1);
  const dovish = votesModule.fedBiasVote({ cutoffAtUtc: CUTOFF, archive: archiveWith("dovish_shift") });
  assert.equal(dovish.vote, -1);
  const late = votesModule.fedBiasVote({
    cutoffAtUtc: CUTOFF,
    archive: archiveWith("hawkish_shift", "2026-02-01T19:00:00.000Z")
  });
  assert.equal(late.vote, null, "a statement released after the cutoff cannot vote that morning");
  assert.deepEqual(late.missing, ["f8_fomc_statements"]);
});

test("an allowed morning: twelve votes, six families, band 4, the research trade answer", () => {
  const record = decideMorning(FULL_FIELDS);
  assert.equal(record.outcome, "allowed");
  assert.equal(record.direction, "BULLISH");
  assert.equal(record.band, 4);
  assert.equal(record.uncapped_band, 4);
  assert.equal(record.net_score, 5, "five of six family votes are +1 and the event family votes 0");
  assert.equal(record.participation, 1);
  assert.equal(record.usable_signals, 12);
  assert.equal(record.usable_families, 6);
  assert.equal(record.failed_checks.length, 0);
  assert.equal(record.eligibility.all_met, true);
  assert.equal(record.trade.answer, true, "band 3 or above, gate open, event usable, all twelve signals");
  assert.equal(record.trade.executed, false, "nothing was sized, sent or placed");
  assert.equal(record.trade.sizing, null);
  assert.deepEqual(record.safeguards_applied, executable.SAFEGUARD_IDS);
  assert.equal(record.gate.open, true);
  assert.equal(record.families.length, 6);
  const usd = record.families.find((family) => family.id === "usd");
  assert.equal(usd.vote, 1);
});

test("the gate fails closed: an undefined RG-4 ratio blocks the morning", () => {
  const fields = { ...FULL_FIELDS };
  delete fields.fx_eurusd_volatility_ratio_60s;
  const record = decideMorning(fields);
  assert.equal(record.outcome, "blocked");
  assert.equal(record.direction, "NO_CALL");
  assert.equal(record.band, null);
  assert.equal(record.gate.open, null);
  assert.equal(record.gate.status, null);
  assert.equal(record.trade.answer, false);
  assert.ok(record.failed_checks.includes("E2"), "E2 records the gate refusal");
  assert.equal(record.eligibility.gate_defined_and_open, false);
});

test("cap 2: an unstaged calendar holds the band at 4, a staged calendar reaches band 5", () => {
  const archive = archiveWith("hawkish_shift");
  const unstaged = decideMorning(FULL_FIELDS, { archive, calendarStaged: false });
  assert.equal(unstaged.outcome, "allowed");
  assert.equal(unstaged.net_score, 6, "all six family votes are +1");
  assert.ok(unstaged.agreement > 0.99, "six of six family votes agree");
  assert.equal(unstaged.uncapped_band, 5);
  assert.equal(unstaged.band, 4, "cap 2 holds the band at 4 while the calendar is not staged");
  assert.equal(unstaged.caps_applied.length, 1);
  assert.equal(unstaged.caps_applied[0].cap, "event calendar not staged");
  const staged = decideMorning(FULL_FIELDS, { archive, calendarStaged: true });
  assert.equal(staged.band, 5, "a staged calendar leaves the band uncapped");
  assert.equal(staged.caps_applied.length, 0);
  assert.equal(staged.band_5_seen, true);
});

test("eligibility: three usable signals are below the six-signal floor", () => {
  const record = decideMorning({ vix_level: 14, vix_d5_chg: -1.5, fx_eurusd_volatility_ratio_60s: 1.25 }, { events: {} });
  assert.equal(record.outcome, "blocked");
  assert.equal(record.usable_signals, 3, "the two VIX votes and the archived statement vote");
  assert.equal(record.usable_families, 2, "the risk family and the event family");
  assert.ok(record.failed_checks.includes("E4"), "E4 records the coverage shortfall");
  assert.equal(record.eligibility.signals_met, false);
  assert.equal(record.eligibility.families_met, false);
  assert.equal(record.band, null);
});

test("the adapter maps five sealed inputs, derives five book fields off their operands, computes seven off the sealed tapes and refuses three bundles, by name", () => {
  assert.deepEqual(adapter.FIELD_MAPPINGS.map((row) => row.input), ["vix", "front", "spread", "real", "broad"]);
  assert.deepEqual(adapter.DERIVED_MAPPINGS.map((row) => row.field), [
    "us_2y_yield",
    "us_10y_real_yield",
    "de_2y_yield",
    "broad_dollar_d1_pct",
    "vix_d5_chg"
  ]);
  assert.deepEqual(adapter.TAPE_INPUTS, ["eurusd_h1_tape", "usdjpy_h1_tape"]);
  assert.deepEqual(adapter.SERIES_INPUTS, ["usdjpy_d1_pct", "usdchf_d1_pct"]);
  assert.equal(adapter.LOOKBACK_INPUT, "vix_lookback_prints");
  assert.deepEqual(adapter.TAPE_MAPPINGS.map((row) => row.field), [
    "fx_eurusd_momentum_1s_pct",
    "fx_eurusd_momentum_5s_pct",
    "fx_eurusd_volatility_120h_pct",
    "fx_eurusd_volatility_ratio_60s",
    "fx_overnight_range_pips",
    "fx_overnight_range_position",
    "fx_usdjpy_momentum_1s_pct"
  ]);
  assert.match(adapter.TAPE_MAPPINGS.find((row) => row.field === adapter.GATE_FIELD).decision, /MD-4/);
  assert.deepEqual(adapter.REFUSED_MAPPINGS.map((row) => row.input), ["ice"]);
  for (const row of adapter.REFUSED_MAPPINGS) assert.match(row.why, /MD-2/);
  // gold and qqq are read under the label the frozen rulebook puts on each reading, and ice alone stays refused.
  assert.deepEqual(adapter.LABELLED_MAPPINGS.map((row) => row.input), ["gold", "qqq"]);
  assert.deepEqual(adapter.LABELLED_MAPPINGS.find((row) => row.input === "gold").fields.slice().sort(), [
    "gold_d1_pct",
    "gold_d5_pct",
    "gold_price"
  ]);
  assert.deepEqual(adapter.LABELLED_MAPPINGS.find((row) => row.input === "qqq").fields.slice().sort(), [
    "nasdaq100_d5_pct",
    "nasdaq100_price"
  ]);
  for (const row of adapter.LABELLED_MAPPINGS) {
    assert.match(row.identity, /not the (LBMA Gold Price PM auction|Nasdaq-100 index)/);
    assert.equal(row.is_official_benchmark, false, "neither held bundle is called a benchmark it is not");
  }
  assert.equal(adapter.GATE_FIELD, "fx_eurusd_volatility_ratio_60s");
  assert.equal(adapter.F8_EVENT_ROW, "live.f8-fed-bias");
  assert.equal(adapter.businessDaysBetween("2026-11-27", "2026-11-30"), 1);
  assert.equal(adapter.businessDaysBetween("2026-11-28", "2026-11-28"), 0);
  assert.equal(adapter.businessDaysBetween("2026-11-20", "2026-11-30"), 6);
  // The MD-4 convention the coordinator froze is the sample (n-1) one and the MD-5 window is eight hours.
  assert.equal(tapeFields.OVERNIGHT_WINDOW_HOURS, 8);
  assert.equal(tapeFields.stdev([2, 4]), Math.sqrt(2), "sample standard deviation, n-1 in the denominator");
});

test("the committed executable record satisfies its twelve checks over sealed dataset version 11", () => {
  const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));
  assert.equal(record.schema_version, "usd-l1-usd-25f-intended-executable-v1");
  assert.equal(record.ok, true);
  assert.equal(record.checks.length, 12);
  for (const check of record.checks) assert.equal(check.holds, true, `${check.id}: ${check.detail}`);
  assert.equal(record.adapter.dataset_version, 11);
  assert.equal(record.adapter.seal.seal_id, "h1-v11");
  assert.equal(record.adapter.seal.bundles_verified, 14);
  assert.equal(record.adapter.seal.extension_packages, 5);
  assert.equal(record.run.sessions, 521);
  assert.equal(record.run.outcomes.allowed, 17);
  assert.equal(record.run.outcomes.abstained, 186);
  assert.equal(record.run.outcomes.blocked, 318);
  assert.equal(record.run.trade_answers, 17);
  assert.equal(record.adapter.fields.supplied_by_the_sealed_dataset, 24);
  assert.equal(record.adapter.fields.supplied.filter((row) => row.derived === true).length, 5);
  assert.equal(record.adapter.fields.supplied.filter((row) => row.computed_from_tape === true).length, 7);
  assert.equal(record.adapter.fields.supplied.filter((row) => row.labelled_proxy === true).length, 5);
  for (const row of record.adapter.fields.supplied.filter((entry) => entry.labelled_proxy === true)) {
    assert.match(row.identity, /not the (LBMA Gold Price PM auction|Nasdaq-100 index)/);
    assert.equal(row.is_official_benchmark, false);
  }
  assert.equal(record.adapter.fields.supplied.find((row) => row.field === "vix_d5_chg").sessions, 520);
  assert.equal(record.adapter.fields.supplied.find((row) => row.field === "gold_d5_pct").sessions, 514);
  assert.equal(record.adapter.fields.supplied.find((row) => row.field === "nasdaq100_d5_pct").sessions, 466);
  assert.equal(record.adapter.fields.supplied.find((row) => row.field === "broad_dollar_d5_pct").sessions, 299);
  assert.deepEqual(record.adapter.fields.never_supplied, []);
  assert.equal(record.adapter.fields.vocabulary, 24);
  assert.deepEqual(record.adapter.fields.refused.map((row) => row.input), ["ice"]);
  assert.deepEqual(record.adapter.fields.labelled.map((row) => row.input), ["gold", "qqq"]);
  // The age screen: the four H.10 fields lose 222 readings each and the two QQQ fields 20 each.
  const withheld = Object.fromEntries(record.adapter.fields.withheld_by_age.map((row) => [row.field, row.sessions_withheld]));
  assert.deepEqual(withheld, {
    broad_dollar_d1_pct: 222,
    broad_dollar_d5_pct: 222,
    usdchf_d1_pct: 222,
    usdjpy_d1_pct: 222,
    nasdaq100_d5_pct: 20,
    nasdaq100_price: 20
  });
  assert.equal(record.adapter.gate.input, "fx_eurusd_volatility_ratio_60s");
  assert.deepEqual(record.adapter.gate.states, { open: 205, closed: 312, undefined: 4 });
  assert.match(record.adapter.gate.estimator, /sample \(n-1\)/);
  // MD-4 verification: 121 closes for 120 returns, and the sample convention corrected to the looser of the two.
  assert.equal(tapeFields.VOLATILITY_BARS, 120);
  assert.equal(tapeFields.VOLATILITY_CLOSES, 121);
  assert.equal(record.adapter.gate.verification.depth.closes_required, 121);
  assert.equal(record.adapter.gate.verification.depth.returns_required, 120);
  assert.match(record.adapter.gate.verification.convention.correction, /LOOSER/);
  assert.match(record.adapter.gate.verification.convention.measured, /2026-03-09/);
  assert.equal(record.adapter.events.sessions_with_a_statement_at_the_cutoff, 521);
  assert.equal(record.run.failed_checks.E2, 316);
  assert.equal(record.run.failed_checks.E3, 6);
  assert.equal(record.run.provenance.sessions_blocked_at_E3, 6);
  assert.deepEqual(record.run.signals.session_momentum, { usable_sessions: 512, absent_sessions: 9 });
  assert.deepEqual(record.run.signals.overnight_range, { usable_sessions: 507, absent_sessions: 14 });
  assert.equal(record.run.signals.vix_change.usable_sessions, 520);
  assert.deepEqual(record.run.signals.safe_haven, { usable_sessions: 295, absent_sessions: 226 });
  assert.deepEqual(record.run.signals.broad_dollar, { usable_sessions: 299, absent_sessions: 222 });
  assert.deepEqual(record.run.signals.gold, { usable_sessions: 514, absent_sessions: 7 });
  assert.deepEqual(record.run.signals.equities, { usable_sessions: 466, absent_sessions: 55 });
  assert.equal(record.remaining.gate.sessions_blocked, 316);
  assert.equal(record.remaining.provenance.sessions_blocked, 6);
  assert.deepEqual(record.remaining.calls.bands, { 1: 15, 2: 69, 3: 25, 4: 5, 5: 0 });
  assert.equal(record.remaining.calls.mornings_with_a_call, 114);
  assert.equal(record.remaining.calls.bullish, 55);
  assert.equal(record.remaining.calls.bearish, 59);
  assert.equal(record.remaining.calls.deadband_abstentions, 89);
  assert.equal(record.run.calendar.staged_sessions, 472);
  assert.equal(record.model.safeguards.length, 21);
  assert.equal(record.per_session.length, 521);
  assert.ok(!("sessions_ready_all_nine_declared_inputs" in record.run), "the nine-input ready count is not quoted");
  // The outcome scoring: two declared benchmarks, each with its own denominator and lower bound.
  assert.equal(record.scoring.benchmarks.length, 2);
  const eur = record.scoring.benchmarks.find((row) => row.key === "EURUSD");
  const dxy = record.scoring.benchmarks.find((row) => row.key === "DXY");
  assert.equal(eur.flat_band_pct, 0.1, "the project's frozen EUR/USD flat band");
  assert.equal(dxy.flat_band_pct, 0.086, "the broker lane's own frozen flat band");
  assert.equal(eur.usd_bullish_predicts, "DOWN");
  assert.equal(dxy.usd_bullish_predicts, "UP");
  for (const benchmark of [eur, dxy]) {
    assert.equal(benchmark.scored, benchmark.hit + benchmark.miss);
    assert.equal(benchmark.calls, 114, "every non-blocked morning with a direction is scored or counted flat/unscored");
    assert.ok(benchmark.wilson_lower_95 < benchmark.accuracy, "a lower bound is reported beside every accuracy");
    assert.match(benchmark.denominator, /flat band/);
  }
  assert.equal(eur.hit, 35);
  assert.equal(eur.miss, 38);
  assert.equal(eur.flat, 20);
  assert.equal(eur.scored, 73);
  assert.equal(eur.accuracy_pct, 47.95);
  assert.equal(eur.wilson_lower_95_pct, 36.88);
  assert.equal(dxy.hit, 42);
  assert.equal(dxy.miss, 44);
  assert.equal(dxy.scored, 86);
  assert.equal(dxy.accuracy_pct, 48.84);
  assert.equal(Object.keys(eur.by_split).sort().join(","), "development,holdout,validation");
  assert.equal(record.scoring.per_session.length, 521);
});

test("a reading older than its field's declared age bound is booked absent, not voted and not zeroed", () => {
  const stale = adapter.fieldsOf(
    {
      byInput: {
        broad: {
          records: [
            {
              session_date: "2026-11-30",
              value: 0.4,
              observed_at_utc: "2026-11-20T21:00:00.000Z",
              operands: [
                { value: 120, observed_at_utc: "2026-11-19T21:00:00.000Z" },
                { value: 120.5, observed_at_utc: "2026-11-20T21:00:00.000Z" }
              ]
            }
          ]
        },
        vix: {
          records: [{ session_date: "2026-11-30", value: 15.2, observed_at_utc: "2026-11-27T21:15:00.000Z" }]
        }
      }
    },
    ["2026-11-30"]
  );
  const fields = stale.fields.get("2026-11-30") || {};
  assert.equal(fields.broad_dollar_d5_pct, undefined, "the stale broad-dollar reading is not supplied");
  assert.equal(fields.broad_dollar_d1_pct, undefined, "nor the one-day change derived from the same operands");
  assert.equal(fields.vix_level, 15.2, "a fresh reading of the same morning is supplied");
  const withheld = Object.fromEntries(stale.withheld.map((row) => [row.field, row]));
  assert.equal(withheld.broad_dollar_d5_pct.sessions, 1);
  assert.equal(withheld.broad_dollar_d5_pct.bound, 4, "the rulebook's fred_daily bound for the field");
  assert.deepEqual(withheld.broad_dollar_d5_pct.ages, { 6: 1 });
});

test("the scoring helpers read a frozen band, a USD direction and the declared split", () => {
  const scoring = require("../lib/layer1_backtesting/usd_25f_intended_scoring");
  assert.equal(scoring.classify(0.05, 0.1), "FLAT");
  assert.equal(scoring.classify(0.1001, 0.1), "UP");
  assert.equal(scoring.classify(-0.4, 0.1), "DOWN");
  assert.equal(scoring.resultOf("BULLISH", "DOWN", "DOWN"), "hit", "a USD-bullish call predicts EUR/USD down");
  assert.equal(scoring.resultOf("BULLISH", "UP", "DOWN"), "miss");
  assert.equal(scoring.resultOf("BEARISH", "DOWN", "DOWN"), "miss");
  assert.equal(scoring.resultOf("BULLISH", "UP", "UP"), "hit", "the broker index rises on a USD-bullish call");
  assert.equal(scoring.resultOf("NO_CALL", "UP", "UP"), "unscored");
  assert.equal(scoring.resultOf("BULLISH", "FLAT", "UP"), "flat");
  const splits = {
    development: { start: "2024-01-02", end: "2025-03-31" },
    validation: { start: "2025-04-01", end: "2025-10-31" },
    holdout: { start: "2025-11-01", end: "2026-12-31" }
  };
  assert.equal(scoring.splitOf("2024-12-02", splits), "development");
  assert.equal(scoring.splitOf("2025-06-02", splits), "validation");
  assert.equal(scoring.splitOf("2026-11-30", splits), "holdout");
});

test("a later version's committed record may declare its own labelled equity binding, and never the gold leg", () => {
  const v11 = JSON.parse(fs.readFileSync(RECORD, "utf8"));
  // Version 11 declares nothing, so the two held bundles are read as they were.
  assert.deepEqual(
    adapter.labelledMappingsFor({ record: v11 }).map((row) => row.input),
    ["gold", "qqq"]
  );
  const ndx = {
    input: "nasdaq100_daily_close",
    fields: ["nasdaq100_price", "nasdaq100_d5_pct"],
    identity: "Nasdaq-100 Index (NDX) daily close: the index level the book rows name, not the QQQ fund the engine contract declares",
    instrument: "Nasdaq-100 Index (NDX) daily close",
    provider: "Nasdaq",
    row: "live.f10-equity-versus-usd",
    declaration:
      "OD-20261224-2 names the Nasdaq-100 index for the two nasdaq100_* fields; the engine contract qqq declares the QQQ fund close, so the substitution is declared on the face of the record",
    price_how: "the last close the record carries: the official Nasdaq-100 index close at the session cut-off",
    is_official_benchmark: true
  };
  const declared = { ...v11, labelled_bindings: { equity: ndx } };
  const mappings = adapter.labelledMappingsFor({ record: declared });
  assert.deepEqual(mappings.map((row) => row.input), ["gold", "nasdaq100_daily_close"]);
  assert.equal(
    mappings[0],
    adapter.LABELLED_MAPPINGS.find((row) => row.input === "gold"),
    "the gold leg is the sealed constant and is not replaced by a declaration"
  );
  assert.deepEqual(mappings[1].fields, ["nasdaq100_price", "nasdaq100_d5_pct"]);
  assert.equal(mappings[1].is_official_benchmark, true);
  assert.deepEqual(adapter.proxyFieldMapOf(mappings[1]), tapeFields.EQUITY_PROXY_FIELDS);
  assert.deepEqual(adapter.proxyFieldMapOf(mappings[0]), tapeFields.PROXY_FIELDS.gold);
  // The declaration cannot take the gold leg or the refused ice bundle, and cannot omit a label.
  for (const input of ["gold", "ice"]) {
    assert.throws(
      () => adapter.labelledMappingsFor({ record: { ...v11, labelled_bindings: { equity: { ...ndx, input } } } }),
      /not an equity input/
    );
  }
  for (const key of ["input", "identity", "instrument", "provider", "row", "declaration"]) {
    const broken = { ...ndx };
    delete broken[key];
    assert.throws(
      () => adapter.labelledMappingsFor({ record: { ...v11, labelled_bindings: { equity: broken } } }),
      new RegExp(`without a ${key}`)
    );
  }
  assert.throws(
    () => adapter.labelledMappingsFor({ record: { ...v11, labelled_bindings: { equity: { ...ndx, fields: [] } } } }),
    /no fields/
  );
});

test("the four evidence counts are declared per dataset version, and a version without a declaration is refused", () => {
  assert.deepEqual(adapter.expectationsFor(11), {
    bundles_expected: 14,
    sessions: 521,
    first_session: "2024-12-02",
    last_session: "2026-11-30",
    withheld_by_age: 928,
    calendar_staged: 472
  });
  // Version 12 declares its own four counts, and a version with no declaration is refused rather than
  // checked against another version's numbers.
  assert.deepEqual(adapter.expectationsFor(12), {
    bundles_expected: 15,
    sessions: 521,
    first_session: "2024-12-02",
    last_session: "2026-11-30",
    withheld_by_age: 888,
    calendar_staged: 500
  });
  assert.throws(() => adapter.expectationsFor(13), /no expectations are declared for dataset version 13/);
  // A later version writes its own record: it may not overwrite version 11's file.
  const refused = spawnSync(process.execPath, [BUILDER, "--version", "12"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /name one with --out/);
});

test(
  "the executable record reproduces from a fresh build over the sealed version 11",
  { skip: !fs.existsSync(GATHERER_SEAL_V11) && "the private sealed dataset is not on this machine" },
  () => {
    const run = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const fresh = adapter.buildRecord({ version: 11 });
    const committed = JSON.parse(fs.readFileSync(RECORD, "utf8"));
    assert.deepEqual(fresh, committed);
  }
);



