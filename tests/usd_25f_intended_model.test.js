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
const GATHERER_SEAL_V10 = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v10.seal.json";

const engine = require("../backtester/lib/usd_layer1_backtester/engine_v1");
const votesModule = require("../backtester/lib/usd_layer1_backtester/intended_25f_votes_v1");
const executable = require("../backtester/lib/usd_layer1_backtester/intended_25f_v1");
const adapter = require("../lib/layer1_backtesting/usd_25f_intended_execution");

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

test("the adapter maps five sealed inputs and refuses three, by name", () => {
  assert.deepEqual(adapter.FIELD_MAPPINGS.map((row) => row.input), ["vix", "front", "spread", "real", "broad"]);
  assert.deepEqual(adapter.REFUSED_MAPPINGS.map((row) => row.input), ["ice", "gold", "qqq"]);
  for (const row of adapter.REFUSED_MAPPINGS) assert.match(row.why, /OD-20261224|MD-2/);
  assert.equal(adapter.businessDaysBetween("2026-11-27", "2026-11-30"), 1);
  assert.equal(adapter.businessDaysBetween("2026-11-28", "2026-11-28"), 0);
  assert.equal(adapter.businessDaysBetween("2026-11-20", "2026-11-30"), 6);
});

test("the committed executable record satisfies its ten checks and calls no morning", () => {
  const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));
  assert.equal(record.schema_version, "usd-l1-usd-25f-intended-executable-v1");
  assert.equal(record.ok, true);
  assert.equal(record.checks.length, 10);
  for (const check of record.checks) assert.equal(check.holds, true, `${check.id}: ${check.detail}`);
  assert.equal(record.run.sessions, 521);
  assert.equal(record.run.outcomes.blocked, 521);
  assert.equal(record.run.outcomes.allowed, 0);
  assert.equal(record.run.outcomes.abstained, 0);
  assert.equal(record.run.trade_answers, 0);
  assert.equal(record.run.band_counts, null);
  assert.equal(record.adapter.fields.supplied_by_the_sealed_dataset, 5);
  assert.equal(record.adapter.fields.vocabulary, 24);
  assert.equal(record.run.calendar.staged_sessions, 472);
  assert.equal(record.model.safeguards.length, 21);
  assert.equal(record.model.families.length, 6);
  assert.equal(record.model.bands.length, 5);
  assert.equal(record.per_session.length, 521);
  assert.ok(!("sessions_ready_all_nine_declared_inputs" in record.run), "the nine-input ready count is not quoted");
});

test(
  "the executable record reproduces from a fresh build",
  { skip: !fs.existsSync(GATHERER_SEAL_V10) && "the private sealed dataset is not on this machine" },
  () => {
    const run = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const fresh = adapter.buildRecord({ version: 10 });
    const committed = JSON.parse(fs.readFileSync(RECORD, "utf8"));
    assert.deepEqual(fresh, committed);
  }
);



