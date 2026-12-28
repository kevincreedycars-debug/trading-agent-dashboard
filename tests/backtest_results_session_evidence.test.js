"use strict";

/**
 * Section 07 of Backtest Results: the session-level evidence module.
 *
 * The module draws one row per morning - or per morning and mapped market - from the Equal-Weighted Programmatic
 * Baseline's sealed per-morning record, the 25-factor register and Astra V2's own assessment export, and it reads the
 * per-morning replay and the factor-level audit only after each proves it is this sealed dataset. These tests hold it
 * to that: the identity the page already reads, one row per morning of the sealed record, the direction the sealed
 * record states, the register's own codes, and the awaiting wording where an artefact has not been published. No test
 * lets a figure through from an artefact that fails its own validation, and none computes a band or a contribution.
 */

const test = require("node:test");
const assert = require("node:assert/strict");

const evidence = require("../backtester/assets/backtest-results-session-evidence");

const SHA = "e457c60e2a79e60af92cdc4e4503573bacfd2367e19f74d45f435ed69fdfa0af";
const SEAL = "h1-v12";
const MARKETS = ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

const executable = {
  schema_version: "usd-l1-usd-25f-intended-executable-v1",
  per_session: [
    { date: "2024-12-02", outcome: "blocked", direction: "NO_CALL", band: null, net_score: -1, gate: "closed",
      gate_value: 0.213, failed_checks: ["E2"], usable_signals: 9, usable_families: 6 },
    { date: "2024-12-03", outcome: "allowed", direction: "BULLISH", band: 2, net_score: 2.5, gate: "open",
      gate_value: 0.412, failed_checks: [], usable_signals: 11, usable_families: 6 },
    { date: "2024-12-04", outcome: "blocked", direction: "BEARISH", band: 2, net_score: -3, gate: "open",
      gate_value: 0.401, failed_checks: ["E6"], usable_signals: 11, usable_families: 6 }
  ]
};
const diagnostic = {
  sample: {
    series: "usd-layer1", dataset_version: 12, seal_id: SEAL, set_sha256: SHA, sealed_on: "2026-12-27",
    window: { first_session: "2024-12-02", last_session: "2024-12-04", sessions: 3 }
  }
};
const phase22 = { source: { dataset_version: 12, seal_id: SEAL } };
const requirements = {
  factors: [
    { factor_id: "F1", name: "DXY close", role: "vote", family: "trend", casts_signal: "BULLISH",
      series: ["dxy_close"] },
    { factor_id: "F2", name: "Gold close", role: "vote", family: "carry", casts_signal: "BEARISH", series: [],
      h1_input: "gold_close" }
  ]
};
const astraV2Export = {
  per_session: [{
    date: "2024-12-03", gate: "open", failed_checks: [],
    challenger: { direction: "BULLISH", band: 3, trade: true, key_factors: ["F1"], rationale: "fixture only" }
  }]
};
const directionFiltered = {
  reconstruction: { first_session_after_the_anchors: "2026-10-05" },
  sources: [
    {
      role: "primary",
      rules: {
        documented_reclaim_5r: {
          pooled: { sessions_tested: 2, market_sessions_tested: 2, orders: 2, filled: 2, target: 1, stop: 1, open: 0,
            no_fill: 0, r_net_total: 1, resolved: 2 },
          markets: {
            EURUSD: {
              equity_curve: [
                { date: "2026-10-06", market: "EURUSD", direction: "BULLISH", line: 1.0842, outcome: "target",
                  r_net: 2, cumulative_r: 2, trade: "a" },
                { date: "2026-09-30", market: "EURUSD", direction: "BEARISH", line: 1.08, outcome: "stop",
                  r_net: -1, cumulative_r: 1, trade: "b" }
              ]
            },
            XAUUSD: { equity_curve: [] }, NAS100: { equity_curve: [] }, BTCUSD: { equity_curve: [] }
          }
        }
      }
    },
    { role: "standalone", rules: { documented_reclaim_5r: { pooled: {}, markets: {} } } }
  ]
};

function replayRow(date, sealedDirection, outcomeWord) {
  const outcomes = {};
  MARKETS.forEach((market) => { outcomes[market] = { A: outcomeWord, B: "no_call" }; });
  return {
    date: date, gate: "open",
    A: { direction: sealedDirection, band: null, outcome: sealedDirection === "NO_CALL" ? "blocked" : "allowed",
      usable_signals: 9, usable_families: 6, net_score: 0, trade: false },
    B: { direction: "NO_CALL", status: "ABSTAIN_INTEGRITY", band: null },
    outcomes: outcomes
  };
}
function replay(sessions) {
  return {
    schema_version: "usd-l1-research-led-replay-v1", built_on: "2026-12-27",
    provenance: { sealed_dataset: { seal_id: SEAL, set_sha256: SHA, dataset_version: 12, sessions: 3 } },
    per_session: sessions
  };
}
function auditRow(date) {
  return {
    date: date, inputs: { available: 1, missing: 1, older_but_valid: 0, rejected_stale: 0 },
    factors: [
      { code: "F1", source: "dxy_close", timestamp_utc: "2024-12-03T05:00:00Z", freshness: "available", contribution: 1 },
      { code: "F2", source: "gold_close", timestamp_utc: "2024-12-03T04:40:00Z", freshness: "missing",
        contribution: "not read: its reading predates the cutoff" }
    ]
  };
}
function audit(sessions) {
  return {
    schema_version: "usd-l1-research-led-factor-audit-v1", built_on: "2026-12-27",
    provenance: { sealed_dataset: { seal_id: SEAL, set_sha256: SHA, dataset_version: 12, sessions: 3 } },
    per_session: sessions
  };
}
function sources(extra) {
  return Object.assign({
    executable: executable, diagnostic: diagnostic, phase22: phase22,
    four: { conditions: [] }, requirements: requirements, directionFiltered: directionFiltered,
    astraV2Export: astraV2Export, replay: null, factorAudit: null
  }, extra || {});
}
const publishedReplay = () => replay([
  replayRow("2024-12-02", "NO_CALL", "no_call"),
  replayRow("2024-12-03", "BULLISH", "hit"),
  // The one documented collapse: the sealed record computes a band on this morning and stays blocked, and the replay
  // records NO_CALL, so no outcome is claimed for it.
  replayRow("2024-12-04", "NO_CALL", "no_call")
]);
const publishedAudit = () => audit([auditRow("2024-12-02"), auditRow("2024-12-03"), auditRow("2024-12-04")]);
const identity = () => evidence.identityOf(sources());
const dates = () => executable.per_session.map((session) => session.date);

test("the module states the two paths it validates, and offers nothing but its own reading", () => {
  assert.deepEqual(evidence.PATHS, {
    replay: "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json",
    factorAudit: "data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json"
  });
  // Two models only: Astra V1 published counts and no per-morning record, so it has no row to draw.
  assert.deepEqual(Object.keys(evidence.MODELS), ["baseline", "astra_v2"]);
  assert.deepEqual(evidence.VIEWS.map((view) => view.num), ["1", "2", "3", "4"]);
  assert.match(evidence.VIEWS[0].note, /all 521/, "condition 1 names the window it covers");
  assert.match(evidence.VIEWS[1].note, /No trade filter is applied/);
  assert.match(evidence.CHECK_WORDS.E2, /RG-4 volatility gate/);
  assert.deepEqual(evidence.FRESHNESS, ["available", "missing", "older_but_valid", "rejected_stale"]);
});

test("the sealed identity is read from the artefacts the page already loads, dated by the sealed record", () => {
  assert.deepEqual(identity(), {
    series: "usd-layer1", version: 12, sealId: SEAL, setSha256: SHA, sealedOn: "2026-12-27",
    first: "2024-12-02", last: "2024-12-04", sessions: 3, sealFile: ""
  });
  // The replay's and the audit's own provenance names the same seal: a set digest is what the two are held to.
  assert.equal(replay([]).provenance.sealed_dataset.set_sha256, identity().setSha256);
  // The register is read as the requirements state it, and a factor's source falls back to its h1 input.
  const register = evidence.registerOf(requirements);
  assert.deepEqual(register.map((factor) => factor.code), ["F1", "F2"]);
  assert.equal(register[0].source, "dxy_close");
  assert.equal(register[1].source, "gold_close");
});

test("an unpublished replay is awaiting, in words, and never a zero", () => {
  const result = evidence.validateReplay(null, identity(), dates(), executable.per_session);
  assert.deepEqual(result, {
    ok: false, published: false,
    problems: ["no per-morning replay has been published at " + evidence.PATHS.replay],
    rows: [], collapses: 0
  });
});

test("a replay is read only when it is this sealed dataset, every morning once, all five markets, the sealed direction", () => {
  const good = evidence.validateReplay(publishedReplay(), identity(), dates(), executable.per_session);
  assert.equal(good.ok, true);
  assert.deepEqual(good.problems, []);
  assert.equal(good.rows.length, 3);
  // The one documented collapse: 2024-12-04 computes a band and stays blocked, the replay says NO_CALL. It is counted
  // and named, and it does not fail the replay, because no outcome is claimed for that morning.
  assert.equal(good.collapses, 1);

  const stranger = replay([replayRow("2024-12-02", "NO_CALL", "no_call"), replayRow("2024-12-03", "BULLISH", "hit"),
    replayRow("2024-12-04", "NO_CALL", "no_call")]);
  stranger.provenance.sealed_dataset = { seal_id: "h1-v11", set_sha256: "0".repeat(64) };
  const wrongSeal = evidence.validateReplay(stranger, identity(), dates(), executable.per_session);
  assert.equal(wrongSeal.ok, false);
  assert.match(wrongSeal.problems[0], /is not the sealed dataset this page reads/);
  assert.equal(wrongSeal.rows.length, 3, "the rows are still reported, and the page draws none of them");

  const short = evidence.validateReplay(replay([replayRow("2024-12-02", "NO_CALL", "no_call"),
    replayRow("2024-12-03", "BULLISH", "hit")]), identity(), dates(), executable.per_session);
  assert.equal(short.ok, false);
  assert.ok(short.problems.includes("per_session carries 2 mornings, not the 3 of the sealed window"));
  assert.match(short.problems.join(" "), /the replay is missing 1 morning of the sealed record, starting 2024-12-04/);

  const repeated = replay([replayRow("2024-12-02", "NO_CALL", "no_call"),
    replayRow("2024-12-03", "BULLISH", "hit"), replayRow("2024-12-03", "BULLISH", "hit")]);
  assert.match(evidence.validateReplay(repeated, identity(), dates(), executable.per_session).problems.join(" "),
    /per_session repeats 1 morning, starting 2024-12-03/);

  const hollow = publishedReplay();
  delete hollow.per_session[1].outcomes.NAS100.B;
  assert.match(evidence.validateReplay(hollow, identity(), dates(), executable.per_session).problems.join(" "),
    /1 morning carry no outcome for both models on all five markets, starting 2024-12-03/);

  const contrary = publishedReplay();
  contrary.per_session[2].A.direction = "BULLISH";
  const diverged = evidence.validateReplay(contrary, identity(), dates(), executable.per_session);
  assert.equal(diverged.ok, false);
  assert.equal(diverged.collapses, 0, "a morning that carries a trade cannot be waved through as a collapse");
  assert.match(diverged.problems.join(" "),
    /the replay states a direction other than the sealed record's on 1 morning, starting 2024-12-04/);
});

test("the factor-level audit is read only when every morning carries the register's own 25 codes, each with a word", () => {
  const register = evidence.registerOf(requirements);
  const awaiting = evidence.validateFactorAudit(null, identity(), register, dates());
  assert.deepEqual(awaiting, {
    ok: false, published: false,
    problems: ["no factor-level audit has been published at " + evidence.PATHS.factorAudit], rows: []
  });

  const good = evidence.validateFactorAudit(publishedAudit(), identity(), register, dates());
  assert.equal(good.ok, true);
  assert.deepEqual(good.problems, []);
  assert.equal(good.rows.length, 3);

  const unknownCode = publishedAudit();
  unknownCode.per_session[1].factors[1].code = "F3";
  assert.match(evidence.validateFactorAudit(unknownCode, identity(), register, dates()).problems.join(" "),
    /1 morning do not carry the 2 register codes once each, starting 2024-12-03/);

  const duplicated = publishedAudit();
  duplicated.per_session[0].factors[1].code = "F1";
  assert.match(evidence.validateFactorAudit(duplicated, identity(), register, dates()).problems.join(" "),
    /1 morning do not carry the 2 register codes once each, starting 2024-12-02/);

  const outsideVocabulary = publishedAudit();
  outsideVocabulary.per_session[2].factors[0].freshness = "stale";
  assert.match(evidence.validateFactorAudit(outsideVocabulary, identity(), register, dates()).problems.join(" "),
    /1 morning use a freshness class outside available, missing, older_but_valid, rejected_stale, starting 2024-12-04/);

  const unexplained = publishedAudit();
  unexplained.per_session[0].factors[0].contribution = "";
  assert.match(evidence.validateFactorAudit(unexplained, identity(), register, dates()).problems.join(" "),
    /1 morning state no contribution for at least one factor, starting 2024-12-02/);

  const stranger = publishedAudit();
  stranger.provenance.sealed_dataset.set_sha256 = "1".repeat(64);
  const wrongSeal = evidence.validateFactorAudit(stranger, identity(), register, dates());
  assert.equal(wrongSeal.ok, false);
  assert.match(wrongSeal.problems[0], /is not the sealed dataset this page reads/);
});

test("condition 1 draws one row per morning of the sealed record and keeps Astra V2 on its own answer", () => {
  const built = evidence.build(sources({ replay: publishedReplay(), factorAudit: publishedAudit() }));
  assert.equal(built.identity.sessions, 3);
  assert.equal(built.replay.ok, true);
  assert.equal(built.replay.collapses, 1);
  assert.equal(built.audit.ok, true);

  const gated = built.views.gated_directional;
  assert.deepEqual(gated.markets, ["DXY"], "condition 1 is read against the DXY benchmark alone");
  const baseline = gated.rows.filter((row) => row.model === "baseline");
  assert.equal(baseline.length, 3, "one row per morning of the sealed record");
  const call = baseline.filter((row) => row.date === "2024-12-03")[0];
  assert.equal(call.direction, "BULLISH");
  assert.equal(call.status, "allowed");
  assert.equal(call.tradeApproved, true);
  assert.equal(call.score, 2.5);
  assert.equal(call.band, 2);
  assert.equal(call.bandKind, "lookup");
  assert.equal(call.usableSignals, 11);
  assert.equal(call.usableFamilies, 6);
  assert.equal(call.outcome, "hit", "the outcome cell is the replay's own word, printed through its own vocabulary");
  assert.deepEqual(call.inputs, { available: 1, missing: 1, olderButValid: 0, rejectedStale: 0 });
  assert.equal(call.factorRows.length, 2);
  assert.equal(call.factorRows[0].freshness, "available");
  assert.equal(call.factorRows[0].awaiting, false);
  const blocked = baseline.filter((row) => row.date === "2024-12-04")[0];
  assert.equal(blocked.status, "blocked");
  assert.equal(blocked.outcome, "no_call");
  assert.match(blocked.reasons, /E6: the provisional trade rule is met/);
  const quiet = baseline.filter((row) => row.date === "2024-12-02")[0];
  assert.match(quiet.reasons, /gate closed \(RG-4 reading 0\.213\)/);

  const v2 = gated.rows.filter((row) => row.model === "astra_v2");
  assert.equal(v2.length, 1, "Astra V2's own morning, on its own denominator");
  assert.equal(v2[0].band, 3);
  assert.equal(v2[0].bandKind, "self_reported");
  assert.match(v2[0].bandWords, /no calibration is published for this model/);
  assert.equal(v2[0].status, "allowed");
  assert.equal(v2[0].outcome, null, "no outcome is borrowed from the baseline's replay for Astra V2");
  assert.equal(v2[0].score, null);
  assert.equal(v2[0].usableSignals, null);
  assert.equal(v2[0].usableFamilies, null);
  assert.equal(v2[0].rationale, "fixture only");
  assert.deepEqual(v2[0].keyFactors, ["F1"]);
});

test("condition 1's counts are counted from the rows and say which artefact fills the rest", () => {
  const counts = evidence.build(sources({ replay: publishedReplay(), factorAudit: publishedAudit() }))
    .views.gated_directional.counts;
  const byLabel = {};
  counts.forEach((line) => { byLabel[line.label] = line.value; });
  assert.equal(byLabel["Baseline mornings"], "3 of 3 in the sealed window (2024-12-02 to 2024-12-04)");
  assert.equal(byLabel["Call mornings"], "2 of 3 mornings: 1 research call, 1 blocked with a band computed at E2 or E3, 1 NO_CALL");
  assert.equal(byLabel["Gate outcome"], "1 allowed \u00b7 2 blocked \u00b7 0 abstained");
  assert.equal(byLabel["DXY benchmark, scored"], "the four-condition report publishes no benchmark count");
  assert.equal(byLabel["Astra V2 mornings"],
    "1 on its own sample: 1 call, 1 trade answer of its own (never added to the baseline's counts)");
  assert.match(byLabel["Per-morning outcomes"], /^published in the validated replay: 3 of 4 rows carry an outcome cell/);
  assert.match(byLabel["Per-morning outcomes"], /the 1 Astra V2 row carries none: the replay scores the baseline's own call/);
  assert.match(byLabel["Per-morning outcomes"],
    /1 morning on which the sealed record computes a band and stays blocked the replay records as NO_CALL, so no outcome is claimed for it$/);
  assert.equal(byLabel["Input counts and factor rows"], "published in the validated audit: 25 factor rows per morning");
});

test("an absent replay or audit leaves every cell awaiting, in words, with no figure from either", () => {
  const built = evidence.build(sources());
  assert.equal(built.replay.ok, false);
  assert.equal(built.replay.published, false);
  assert.equal(built.audit.ok, false);
  const gated = built.views.gated_directional;
  const rows = gated.rows.filter((row) => row.model === "baseline");
  assert.equal(rows.length, 3);
  rows.forEach((row) => {
    assert.equal(row.outcome, null, "no outcome is claimed while the replay is absent");
    assert.equal(row.inputs, null);
    assert.equal(row.factorRows.length, 2, "the register's rows are still listed");
    row.factorRows.forEach((factor) => {
      assert.equal(factor.awaiting, true);
      assert.equal(factor.freshness, "");
      assert.equal(factor.contribution, "");
    });
  });
  const byLabel = {};
  gated.counts.forEach((line) => { byLabel[line.label] = line.value; });
  assert.equal(byLabel["Per-morning outcomes"], "awaiting " + evidence.PATHS.replay);
  assert.equal(byLabel["Input counts and factor rows"], "awaiting " + evidence.PATHS.factorAudit);
});

test("condition 2 scores each call against the four mapped markets and skips a morning with no call", () => {
  const built = evidence.build(sources({ replay: publishedReplay(), factorAudit: publishedAudit() }));
  const mapped = built.views.unfiltered_diagnostic;
  assert.deepEqual(mapped.markets, ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  const baseline = mapped.rows.filter((row) => row.model === "baseline");
  assert.equal(baseline.length, 8, "two call mornings on four markets; the NO_CALL morning is scored on none");
  assert.deepEqual(baseline.map((row) => row.market).sort(),
    ["BTCUSD", "BTCUSD", "EURUSD", "EURUSD", "NAS100", "NAS100", "XAUUSD", "XAUUSD"]);
  assert.equal(baseline.filter((row) => row.market === "DXY").length, 0, "DXY is condition 1's benchmark");
  assert.equal(baseline.filter((row) => row.date === "2024-12-02").length, 0);
  baseline.forEach((row) => {
    assert.equal(row.outcome, row.date === "2024-12-03" ? "hit" : "no_call", "each row carries the replay's own word");
    assert.equal(row.score !== null, true, "the baseline's own net score is the morning's, repeated on each market");
  });
  const byLabel = {};
  mapped.counts.forEach((line) => { byLabel[line.label] = line.value; });
  assert.match(byLabel["Rows in this view"],
    /^12 session-market rows; 8 carry an outcome cell$/, "the four Astra V2 rows carry none");
  assert.equal(byLabel["Input counts"], "published in the validated audit: 25 factor rows per morning");
});

test("conditions 3 and 4 draw one row per filled trade, each on the ladder its date belongs to", () => {
  const built = evidence.build(sources({ replay: publishedReplay(), factorAudit: publishedAudit() }));
  const full = built.views.l2l_full_5r;
  assert.equal(full.kind, "l2l");
  assert.equal(full.rows.length, 2, "the Half L2L 3R rule publishes no trade in this fixture");
  assert.equal(built.views.l2l_half_3r.rows.length, 0);
  const archived = full.rows.filter((row) => row.date === "2026-10-06")[0];
  assert.equal(archived.ladder, "archived_snapshot");
  assert.equal(archived.pass, "direction_filtered");
  assert.equal(archived.status, "target");
  assert.equal(archived.rNet, 2);
  assert.equal(archived.cumulativeR, 2);
  assert.equal(archived.line, 1.0842);
  assert.equal(archived.outcome, "target", "an L2L row's outcome is its own exit");
  assert.equal(archived.band, null, "a filled trade carries no directional band");
  assert.equal(archived.bandKind, "none");
  assert.equal(archived.reasons, "Direction-filtered pass \u00b7 archived snapshot ladder (2026-10-05 on)");
  const retrospective = full.rows.filter((row) => row.date === "2026-09-30")[0];
  assert.equal(retrospective.ladder, "retrospective_grid");
  assert.equal(retrospective.reasons,
    "Direction-filtered pass \u00b7 retrospective expanded ladder (before 2026-10-05)");
  const byLabel = {};
  full.counts.forEach((line) => { byLabel[line.label] = line.value; });
  assert.equal(byLabel["Direction-filtered pass"],
    "2 sessions tested \u00b7 2 session-markets \u00b7 2 orders \u00b7 2 filled: 1 target, 1 stop, 0 open at the session end \u00b7 0 not " +
    "filled \u00b7 net R 1.0000 over 2 resolved trades");
  assert.equal(byLabel["Standalone pass (expanded grid)"], "the pass publishes no pooled count");
  assert.equal(byLabel["Rows in this view"],
    "2 filled trades: 1 on the retrospective expanded ladder, 1 priced from the archived snapshot (2026-10-05 on)");
});

test("a page with none of the artefacts still builds, with every row and count awaiting", () => {
  const built = evidence.build({});
  assert.equal(built.identity.setSha256, "");
  assert.equal(built.views.gated_directional.rows.length, 0);
  assert.equal(built.views.l2l_full_5r.rows.length, 0);
  assert.equal(built.views.gated_directional.counts.length, 7);
  assert.equal(built.boundary, "2026-10-05", "the archive boundary falls back to the documented date");
  assert.deepEqual(built.views.gated_directional.outcomeOptions, [{ value: "all", label: "All rows" }]);
});
