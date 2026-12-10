"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { RUNGS, evaluateCell, validateInputs } = require("../lib/layer1_backtesting/input_validation");
const { cutoffFor } = require("../lib/layer1_backtesting/input_preparation");

const CONTRACT = {
  order: 0,
  key: "vix",
  label: "VIX close",
  source: "Cboe",
  instrument: "VIX spot close",
  transform: "index points, latest completed close",
  max_age_hours: 96,
  min_operands: 1,
  kind: "series",
  lookback_rule: "present",
  required_types: [],
  type_equivalents: {},
};

const SESSION = { date: "2024-01-02", cutoff_at_utc: "2024-01-02T05:00:00.000Z" };

function vixRecord(overrides = {}) {
  return {
    session_date: SESSION.date,
    value: 18.4,
    observed_at_utc: "2024-01-01T21:15:00.000Z",
    published_at_utc: "2024-01-01T21:20:00.000Z",
    received_at_utc: null,
    vintage: "2024-01-01",
    original: true,
    operands: [{ value: 18.4, observed_at_utc: "2024-01-01T21:15:00.000Z", vintage: "2024-01-01" }],
    ...overrides,
  };
}

function evaluate({ contract = CONTRACT, session = SESSION, record = vixRecord(), bundleValid = true } = {}) {
  return evaluateCell({ contract, session, record, bundleValid });
}

test("the rung ladder is the published one, in order", () => {
  assert.deepEqual(RUNGS, ["present", "original", "lookback", "fresh", "clocked", "identity", "schedule_complete"]);
});

test("a complete original observation is eligible and keeps its value", () => {
  const cell = evaluate();
  assert.equal(cell.eligible, true, cell.failed.join(","));
  assert.equal(cell.code, null);
  assert.deepEqual(cell.failed, []);
  assert.equal(cell.value, 18.4);
  assert.equal(cell.present, true);
  assert.equal(cell.operands, 1);
});

test("a morning with no record has no value and is blocked at the first rung", () => {
  const cell = evaluate({ record: null });
  assert.equal(cell.eligible, false);
  assert.equal(cell.code, "missing_value");
  assert.equal(cell.value, null, "nothing is carried forward from a neighbouring morning");
  assert.equal(cell.present, false);
  assert.equal(cell.failed[0], "present");
});

test("a record dated for another morning is not the record for this one", () => {
  const cell = evaluate({ record: vixRecord({ session_date: "2024-01-01" }) });
  assert.equal(cell.code, "missing_value");
  assert.equal(cell.value, null);
});

test("a stale observation keeps the value it had but is not usable", () => {
  const cell = evaluate({
    record: vixRecord({ observed_at_utc: "2023-12-01T21:15:00.000Z", published_at_utc: "2023-12-02T21:20:00.000Z" }),
  });
  assert.equal(cell.eligible, false);
  assert.equal(cell.code, "stale_or_unproven");
  assert.deepEqual(cell.failed, ["fresh"]);
  assert.equal(cell.value, 18.4, "the original observation is published, never replaced");
  assert.equal(cell.present, true);
});

test("a publication after the cutoff is unclocked however fresh it looks", () => {
  const cell = evaluate({ record: vixRecord({ published_at_utc: "2024-01-02T05:30:00.000Z" }) });
  assert.equal(cell.eligible, false);
  assert.equal(cell.code, "unclocked");
  assert.deepEqual(cell.failed, ["clocked"]);
});

test("a record that names another instrument fails the identity rung", () => {
  const cell = evaluate({ record: vixRecord({ instrument: "OANDA XAU/USD" }) });
  assert.equal(cell.eligible, false);
  assert.equal(cell.code, "identity_unverified");
  assert.deepEqual(cell.failed, ["identity"]);
});

test("a bundle that does not validate blocks every one of its mornings", () => {
  const cell = evaluate({ bundleValid: false });
  assert.equal(cell.code, "unverified_original");
  assert.ok(cell.failed.includes("original"));
  assert.ok(cell.failed.includes("identity"), "identity cannot be established from an unverified bundle");
});

test("an operand list shorter than the declared depth fails lookback, not originality", () => {
  const contract = { ...CONTRACT, min_operands: 6, lookback_rule: "operands" };
  const cell = evaluate({ contract });
  assert.equal(cell.eligible, false);
  assert.equal(cell.code, "incomplete_lookback");
  assert.deepEqual(cell.failed, ["lookback"]);
  assert.equal(cell.value, 18.4);
});

test("a schedule input needs every declared release type, aliases included", () => {
  const contract = {
    ...CONTRACT,
    kind: "schedule",
    lookback_rule: "schedule",
    required_types: ["CPI"],
    type_equivalents: { CPI: ["consumer price index"] },
  };
  const covered = evaluate({ contract, record: vixRecord({ operands: [], release_types: ["Consumer Price Index"] }) });
  assert.equal(covered.eligible, true, covered.failed.join(","));

  const short = evaluate({ contract, record: vixRecord({ operands: [], release_types: ["NFP"] }) });
  assert.equal(short.eligible, false);
  assert.equal(short.code, "incomplete_calendar");
  // A schedule input's lookback *is* its coverage, so an uncovered morning fails both rungs at once.
  assert.deepEqual(short.failed, ["lookback", "schedule_complete"]);
});

test("the 05:00 cutoff is solved per date: GMT in January, BST in July", () => {
  const winter = cutoffFor("2024-01-02");
  const summer = cutoffFor("2024-07-02");
  assert.equal(winter.offset_abbrev, "GMT");
  assert.equal(winter.at_utc, "2024-01-02T05:00:00.000Z");
  assert.equal(summer.offset_abbrev, "BST");
  assert.equal(summer.at_utc, "2024-07-02T04:00:00.000Z");
});


test("the roll-ups, the date evidence and the code totals agree", () => {
  const prepared = {
    inputs: [{ ...CONTRACT, bundle: { valid: true } }],
    sessions: [
      { date: "2024-01-02", cutoff_at_utc: "2024-01-02T05:00:00.000Z" },
      { date: "2024-01-03", cutoff_at_utc: "2024-01-03T05:00:00.000Z" },
    ],
    records: { vix: new Map([["2024-01-02", vixRecord()]]) },
  };
  const validation = validateInputs({ prepared });
  assert.equal(validation.sessions, 2);
  assert.equal(validation.ready, 1);
  assert.equal(validation.blocked, 1);
  assert.equal(validation.cells, 2);
  assert.equal(validation.eligible_cells, 1);
  assert.equal(validation.first_ready_date, "2024-01-02");
  assert.equal(validation.first_blocked_date, "2024-01-03");
  assert.deepEqual(validation.codes, [{ code: "missing_value", cells: 1 }]);
  assert.equal(validation.inputs[0].eligible, 1);
  assert.equal(validation.inputs[0].blocked, 1);
  assert.equal(validation.inputs[0].share_eligible, 50);
  assert.equal(validation.inputs[0].code, "partial_evidence");
  assert.deepEqual(validation.inputs[0].codes, [{ code: "missing_value", sessions: 1 }]);
  assert.equal(validation.dates[0].ready, true);
  assert.deepEqual(validation.dates[1].blocked, [{ input: "vix", code: "missing_value" }]);
});

test("the committed artefact is what a rebuild produces, and its own checks pass", () => {
  const { build, serialise } = require("../scripts/build_input_status");
  const root = path.resolve(__dirname, "..");
  const committed = fs.readFileSync(path.join(root, "data/usd-layer1-backtester/input-status-v1.json"), "utf8");

  const payload = build();
  assert.equal(serialise(payload), committed, "run: node scripts/build_input_status.js");

  assert.equal(payload.status, "blocked");
  assert.equal(payload.checks.failed, 0);
  for (const check of payload.checks.results) assert.equal(check.status !== "failed", true, check.check);
  assert.equal(payload.totals.ready + payload.totals.blocked, payload.totals.sessions);
  assert.equal(payload.totals.eligible_cells <= payload.totals.cells, true);

  // The calendar has no bundle, so it blocks every morning and nothing is filled in for it.
  const calendar = payload.inputs.find((entry) => entry.key === "calendar");
  assert.equal(calendar.eligible, 0, "calendar");
  assert.equal(calendar.blocked, payload.totals.sessions, "calendar");
  // Gold now carries an imported bundle under amendment H1-A03. Its coverage is the bundle's, and the blocked
  // mornings are the venue closures with no 05:00 bar: nothing is borrowed from a neighbouring hour.
  const gold = payload.inputs.find((entry) => entry.key === "gold");
  assert.equal(gold.eligible + gold.blocked, payload.totals.sessions, "gold reconciles over the window");
  assert.equal(gold.eligible > 0, true, "gold should carry the approved proxy's evidence");
  assert.deepEqual(gold.codes, [{ code: "missing_value", sessions: gold.blocked }], "gold is blocked only where a bar is absent");
  // A control over one complete input passes on every morning: the blocked result is the evidence's.
  assert.equal(payload.demonstration.valid.ready, payload.demonstration.valid.sessions);
  assert.equal(payload.demonstration.blocked.available, true);
  assert.equal(payload.demonstration.blocked.blocked.length > 0, true);

  // The artefact says what it is not, so it cannot be mistaken for the L2L sweep coverage beside it.
  assert.deepEqual(
    payload.related.map((entry) => entry.path),
    ["data/usd-layer1-backtester/coverage-v1.json", "data/usd-layer1-backtester/backtesting-screen-v1.json"]
  );
  for (const entry of payload.related) assert.equal(entry.relationship.length > 40, true, entry.path);
});

test("the cutoff check reproduces both DST seasons of the committed run", () => {
  const { cutoffReproduction } = require("../scripts/build_input_status");
  const run = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../data/usd-layer1-backtester/run-v1.json"), "utf8"));
  const check = cutoffReproduction(run);
  assert.equal(check.status, "passed", JSON.stringify(check.mismatches));
  assert.equal(check.compared, run.sessions.length);
  assert.equal(check.seasons.GMT > 0, true, "the run crosses the winter season");
  assert.equal(check.seasons.BST > 0, true, "the run crosses the summer season");
});


test("the V2 path agrees with the published H1 audit, rung for rung", () => {
  const payload = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../data/usd-layer1-backtester/input-status-v1.json"), "utf8")
  );
  // The audit is built by a different implementation (h1_coverage + h1_evidence) over the same bundles.
  const agreement = payload.checks.results.find((check) => check.check === "audit_agreement");
  assert.equal(agreement.status, "passed", JSON.stringify(agreement.compared.filter((row) => row.status !== "agrees")));
  assert.equal(agreement.differences, 0);
  assert.equal(agreement.compared.length, 9 + 7 + 3, "nine inputs, seven comparable rungs, three totals");

  for (const row of agreement.compared) assert.equal(row.status, "agrees", JSON.stringify(row));

  // `present` is the one rung that differs, by design and by a published amount.
  assert.equal(agreement.present_rung.status, "by_design");
  assert.equal(agreement.present_rung.ours < agreement.present_rung.published, true);
  assert.equal(payload.rungs.eligible, payload.totals.eligible_cells);
  assert.equal(payload.rungs.present, payload.rungs.original, "a value is only ever present when a record carries it");
});
