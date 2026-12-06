"use strict";

// Guards the derived central inventory behind assignment usd-l1-london-pit-conditional v0.1.2: the
// 521-start requested window, the nine declared feature contracts, the 25 adjudicated factors and the
// 10 recommendation rows. Every number is copied from a committed input, so a rebuild cannot quietly
// publish a different window or a readiness that was never measured. The claims this file protects are
// the two that are easy to confuse: 486 of 521 starts have evidence and 0 of them are ready, and a
// morning that carries a value (legacy gold, placeholder calendar) is still not eligible.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { build, OUT_JSON, OUT_MD } = require("../scripts/build_usd_25f_central_inventory");
const { canonicalText, sha256 } = require("../lib/layer1_backtesting/engine");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
const record = readJson(OUT_JSON);
const pkg = readJson("package.json");
const fresh = build();

test("the committed inventory and matrix are what the builder produces", () => {
  assert.deepEqual(record, fresh.record, `${OUT_JSON} is stale - run npm run build:usd-25f-inventory`);
  const committed = fs.readFileSync(path.join(ROOT, OUT_MD), "utf8");
  assert.equal(committed.trimEnd(), fresh.matrix.trimEnd(), `${OUT_MD} is stale - run npm run build:usd-25f-inventory`);
});

test("521 requested session starts split into 486 measured and 35 unmeasured", () => {
  const window = record.requested_window;
  assert.equal(window.declared_session_starts, 521);
  assert.equal(window.measured_session_starts + window.unmeasured_session_starts, window.declared_session_starts);
  assert.equal(window.measured_session_starts, 486);
  assert.equal(window.unmeasured_session_starts, 35);
  assert.equal(window.first_measured, "2024-12-02");
  assert.equal(window.last_measured, "2026-10-12");
  assert.deepEqual(window.unmeasured_range, { first: "2026-10-13", last: "2026-11-30" });
  assert.equal(window.unmeasured_range.last, record.assignment.period.end);
  assert.equal(window.first_measured, "2024-12-02");
});

test("the 725 measured mornings are operand history and only 239 of them warm the model up", () => {
  const window = record.requested_window;
  const warm = record.warm_up;
  assert.deepEqual(window.measured_mornings, { count: 725, first: "2024-01-02", last: "2026-10-12" });
  assert.equal(warm.mornings_before_first_session, 239);
  assert.equal(warm.last < window.first_measured, true);
  assert.equal(window.measured_mornings.count - warm.mornings_before_first_session, window.measured_session_starts);
  assert.match(warm.note, /never scored sessions/i);
});

test("no measured session start is ready for the complete model", () => {
  const readiness = record.session_readiness;
  assert.equal(readiness.measured_sessions, 486);
  assert.equal(readiness.ready, 0);
  assert.equal(readiness.blocked, readiness.measured_sessions);
  assert.equal(readiness.published.ready, 0);
  assert.equal(readiness.published.blocked, 725);
  assert.equal(readiness.published.earliest_eligible, null);
  assert.equal(readiness.blockers_by_input.gold, 486);
  assert.equal(readiness.blockers_by_input.calendar, 486);
  assert.equal(readiness.blockers_by_input.vix, 0);
});

test("a morning can carry a value and still fail its contract", () => {
  const gold = record.inputs.find((input) => input.key === "gold");
  const calendar = record.inputs.find((input) => input.key === "calendar");
  assert.equal(gold.measured.eligible, 0);
  assert.equal(calendar.measured.eligible, 0);
  assert.ok(gold.requested_window.valued_sessions > 0, "the legacy gold column still carries values");
  assert.ok(calendar.requested_window.valued_sessions > 0, "the calendar column still carries a count");
  assert.equal(gold.requested_window.blocked_sessions, 486);
  assert.equal(calendar.requested_window.blocked_sessions, 486);
  assert.equal(gold.reuse.classification, "not_reusable_identity_mismatch");
  assert.equal(calendar.reuse.classification, "not_reusable_incomplete_calendar");
  assert.match(fresh.matrix, /A morning can carry a value and still be ineligible/i);
});


test("the nine declared inputs carry one reuse classification each and agreed totals", () => {
  const summary = record.inputs_summary;
  const buckets = [
    "reusable_eligible_original",
    "reusable_original_pending_amendment",
    "reusable_partial",
    "not_reusable_identity_mismatch",
    "not_reusable_incomplete_calendar"
  ];
  assert.equal(record.inputs.length, 9);
  assert.equal(summary.declared, 9);
  assert.equal(buckets.reduce((total, key) => total + summary[key], 0), summary.declared);
  for (const key of buckets) {
    assert.equal(
      record.inputs.filter((input) => input.reuse.classification === key).length,
      summary[key],
      `${key} must match the rows`
    );
  }
  assert.equal(summary.with_gap + summary.without_gap, summary.declared);
  assert.equal(summary.with_gap, 5);
  assert.equal(summary.amended, record.inputs.filter((input) => input.contract.amended).length);
});

test("every declared input names an instrument, a transform and a maximum age", () => {
  for (const input of record.inputs) {
    assert.ok(input.key, "an input must carry its code key");
    assert.ok(input.display_name, `${input.key} must carry a display name`);
    for (const field of ["source", "instrument", "transform"]) {
      assert.equal(typeof input.contract.effective[field], "string", `${input.key}.${field} must be a string`);
      assert.ok(input.contract.effective[field].length > 0, `${input.key}.${field} must not be empty`);
    }
    assert.equal(typeof input.contract.effective.max_age_hours, "number");
    assert.ok(
      ["matches_declared_inputs_json", "amended"].includes(input.contract.alignment),
      `${input.key} must state how its contract aligns with inputs.json`
    );
    assert.equal(input.contract.amended, input.contract.alignment === "amended", `${input.key} must agree with itself`);
    assert.equal(Array.isArray(input.contract.delta), true);
  }
});

test("the 25 adjudicated factors keep their identities and only 15 name an input", () => {
  const summary = record.factors_summary;
  assert.equal(record.factors.length, 25);
  assert.equal(summary.adjudicated, 25);
  assert.equal(new Set(record.factors.map((factor) => factor.id)).size, 25);
  assert.deepEqual(
    record.factors.map((factor) => factor.ordinal),
    Array.from({ length: 25 }, (unused, index) => index + 1)
  );
  assert.equal(summary.with_declared_input, 15);
  assert.equal(summary.without_declared_input, 10);
  for (const factor of record.factors) {
    if (factor.input_key === null) {
      assert.equal(factor.input_reuse, "no_separate_input", `${factor.id} must not borrow a reuse state`);
      assert.match(factor.data_requirement, /no separate input is declared/i);
      assert.ok(summary.undeclared_ids.includes(factor.id), `${factor.id} must be listed as undeclared`);
      continue;
    }
    const input = record.inputs.find((entry) => entry.key === factor.input_key);
    assert.ok(input, `${factor.id} names an input that is not declared`);
    assert.equal(factor.input_reuse, input.reuse.classification, `${factor.id} must repeat its input's reuse state`);
    assert.equal(factor.data_requirement, `${input.contract.effective.source} ${input.contract.effective.instrument} - ${input.contract.effective.transform}`);
  }
  const counted = Object.values(summary.by_input).reduce((total, count) => total + count, 0);
  assert.equal(counted, summary.with_declared_input);
  for (const [key, count] of Object.entries(summary.by_input)) {
    assert.equal(record.factors.filter((factor) => factor.input_key === key).length, count, `${key} count must match the rows`);
  }
});

test("the open decisions are recommendations with no owner decision recorded", () => {
  const rows = record.open_decisions;
  assert.equal(rows.length, 10);
  assert.equal(new Set(rows.map((row) => row.decision)).size, 8);
  for (const row of rows) {
    assert.match(row.decision, /^D\d+$/);
    assert.equal(row.status, "recommended_not_approved");
    assert.equal(row.owner_decision, null);
    assert.ok(record.inputs.some((input) => input.key === row.input), `${row.decision} names an unknown input`);
  }
  assert.equal(record.assignment.review_source_approval, false);
  assert.equal(record.assignment.bulk_collection_authorised, false);
  assert.equal(record.assignment.source_plan, "PROPOSED_PENDING_SAMPLE_VERIFICATION");
});

test("a rebuild reads committed files that exist and scripts that are wired", () => {
  assert.equal(typeof pkg.scripts[record.refresh.build.replace("npm run ", "")], "string");
  assert.equal(typeof pkg.scripts[record.refresh.check.replace("npm run ", "")], "string");
  for (const input of record.refresh.inputs) {
    assert.ok(fs.existsSync(path.join(ROOT, input)), `${input} must exist for a rebuild`);
  }
  assert.match(record.refresh.contract, /may carry a measured source value/i);
});

test("every copied digest ties to the committed file it was read from", () => {
  const digests = {
    package_inputs: "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json",
    package_rows: "backtester/packages/USD-L1-25F-H1-v0.1.0/rows.json",
    confirmed_spec: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json",
    dataset_seal: "datasets/front.v3.seal.json",
    retrieval_attempts: "datasets/front.retrieval-attempts.json"
  };
  assert.equal(record.provenance.screen_path, "data/usd-layer1-backtester/backtesting-screen-v1.json");
  for (const [key, relative] of Object.entries(digests)) {
    const digest = record.provenance[key];
    const text = canonicalText(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
    assert.equal(digest.sha256, sha256(text), `${key} must digest ${relative}`);
    assert.equal(digest.bytes, Buffer.byteLength(text, "utf8"), `${key} must record the digested size`);
    assert.ok(record.refresh.inputs.includes(relative), `${relative} must be a declared refresh input`);
  }
  assert.match(record.provenance.coverage_sha256, /^[0-9a-f]{64}$/);
  assert.match(record.inventory_sha256, /^[0-9a-f]{64}$/);
  const markdown = fs.readFileSync(path.join(ROOT, OUT_MD), "utf8");
  assert.ok(markdown.includes(`inventory sha256 ${record.inventory_sha256}`), "the matrix must publish the inventory digest");
});

test("the inventory is derived and republishes no source value", () => {
  const allowed = [
    "assignment",
    "coverage_wording",
    "display_names",
    "factors",
    "factors_summary",
    "gatherer_stored",
    "inputs",
    "inputs_summary",
    "inventory_sha256",
    "not_proven",
    "open_decisions",
    "provenance",
    "refresh",
    "requested_window",
    "schema_version",
    "session_readiness",
    "statement",
    "title",
    "warm_up"
  ];
  assert.deepEqual(Object.keys(record).sort(), allowed);
  const text = fs.readFileSync(path.join(ROOT, OUT_JSON), "utf8");
  for (const forbidden of ['"close"', '"open"', '"high"', '"low"', '"price"', '"outcome"']) {
    assert.equal(text.includes(forbidden), false, `the inventory must not republish ${forbidden}`);
  }
  assert.match(record.statement, /adds no measurement of its own/i);
  assert.equal(record.not_proven.length, 6);
});

test("the stored gatherer sessions are storage, not measured H1 mornings", () => {
  const stored = record.gatherer_stored;
  assert.equal(stored.measured_as_h1_input, false);
  assert.equal(stored.session_count, stored.sessions.length);
  assert.equal(record.coverage_wording.model, "Complete-model coverage 0 of 521 sessions ready.");
  assert.match(stored.measured_as_h1_input_basis, /not yet scored H1 mornings/i);
  assert.equal(stored.session_first > record.requested_window.measured_mornings.last, true);
});

test("the matrix states the window, the readiness and the factors the record holds", () => {
  const markdown = fresh.matrix;
  for (const claim of [
    "521",
    "486 of 486",
    "35 (2026-10-13 to 2026-11-30)",
    "725 weekdays, 2024-01-02 to 2026-10-12",
    "239 (2024-01-02 to 2024-11-29)",
    "0 / 486",
    "25 factors: 15 name one of the nine declared inputs and 10 name none."
  ]) {
    assert.ok(markdown.includes(claim), `the matrix must state ${claim}`);
  }
  for (const input of record.inputs) assert.ok(markdown.includes(`\`${input.key}\``), `the matrix must name ${input.key}`);
  for (const factor of record.factors) assert.ok(markdown.includes(factor.display_name), `the matrix must name ${factor.display_name}`);
});

