"use strict";

// The Astra requirements export, held at the points where a hand-built export goes wrong.
//
// The export exists because the questions, the sources and the entitlements live in three files under two owners.
// The way it fails is quiet: a factor that names no source route, a route that lists a factor that does not list
// it back, an owner approval quoted more broadly than the record that granted it, a missing-session count that
// does not add up to the window, or an ask id that changes meaning when a sentence is edited. Each test below
// pins one of those, and the validator is exercised by deliberately breaking a copy of the export.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const astra = require("../lib/layer1_backtesting/astra_requirements");

const EXPORTED = astra.buildExport({ root: ROOT });
const FEED = read(astra.PATHS.feed);
const REGISTER = read(astra.PATHS.register);
const BINDING = read(astra.PATHS.binding);
const RUN = read(astra.PATHS.run);
const OUTPUT = astra.PATHS.feed.replace("usd-25f-collection-feed-v1.json", "astra-requirements-export-v1.json");

const clone = (value) => JSON.parse(JSON.stringify(value));

test("the export builds and passes its own validator", () => {
  assert.equal(EXPORTED.validation.ok, true);
  const names = EXPORTED.validation.checks.map((check) => check.check);
  for (const name of ["header", "factors", "routes", "requirements", "owner_approvals", "incomplete_days", "supporting_artefacts", "non_blocking"]) {
    assert.ok(names.includes(name), `the validator did not report ${name}`);
  }
});

test("every factor carries one stable ask id, and Astra's own question keeps its recorded id", () => {
  assert.equal(EXPORTED.factors.length, 25);
  const ids = EXPORTED.factors.map((factor) => factor.ask_id);
  assert.equal(new Set(ids).size, 25);
  const f3 = EXPORTED.factors.find((factor) => factor.code === "F3");
  // The feed already records this id in its next action: "Astra answers F3-CLOCK".
  assert.equal(f3.ask_id, "F3-CLOCK");
  assert.match(FEED.factors.find((factor) => factor.code === "F3").next_action, /Astra answers F3-CLOCK/);
  assert.ok(f3.addressed_to.includes("astra"));
  for (const factor of EXPORTED.factors) {
    assert.match(factor.ask_id, /^F\d{1,2}-[A-Z_]+$/);
    assert.equal(factor.ask_id, `${factor.code}-${factor.topic}`);
    assert.ok(factor.addressed_to.length > 0, `${factor.code} names nobody`);
    for (const who of factor.addressed_to) assert.ok(astra.KIND_LEGEND[who], `${factor.code} addresses unknown party ${who}`);
  }
});

test("no requirement is invented: every cited row is the register's own, with the register's own status", () => {
  const register = new Map(REGISTER.requirements.map((row) => [row.id, row]));
  for (const factor of EXPORTED.factors) {
    assert.ok(factor.requirements.length > 0, `${factor.code} cites no requirement`);
    for (const cited of factor.requirements) {
      const row = register.get(cited.id);
      assert.ok(row, `${factor.code} cites ${cited.id}, which the register does not carry`);
      assert.equal(cited.status, row.status, `${cited.id}: the export's status differs from the register's`);
      assert.equal(cited.statement, row.statement, `${cited.id}: the export's statement differs from the register's`);
      assert.ok(Object.prototype.hasOwnProperty.call(astra.STATUS_VOCABULARY, cited.status));
    }
    if (factor.register_question) {
      const question = REGISTER.unresolved_questions.find((row) => row.id === factor.register_question.id);
      assert.ok(question, `${factor.code} cites question ${factor.register_question.id}, which the register does not carry`);
      assert.equal(factor.register_question.text, question.question);
    }
  }
  assert.equal(EXPORTED.requirements.count, REGISTER.requirements.length);
  assert.equal(EXPORTED.requirements.open_questions.length, REGISTER.unresolved_questions.length);
});

test("routes and factors cite each other back, so no ask can hide behind a route nobody reads", () => {
  const routes = new Map(EXPORTED.routes.map((route) => [route.route_id, route]));
  for (const factor of EXPORTED.factors) {
    for (const routeId of factor.routes) {
      const route = routes.get(routeId);
      assert.ok(route, `${factor.code} cites route ${routeId}, which the export does not carry`);
      assert.ok(route.factors.includes(factor.code), `route ${routeId} does not list ${factor.code} back`);
    }
  }
  for (const route of EXPORTED.routes) {
    assert.ok(route.factors.length > 0, `route ${route.route_id} names no factor`);
    assert.equal(route.asks.length, route.factors.length);
    assert.ok(route.access.verdict, `route ${route.route_id} carries no access verdict`);
    assert.ok(route.rights_question.lanes.length > 0, `route ${route.route_id} carries no rights lanes`);
    for (const code of route.factors) {
      const factor = EXPORTED.factors.find((row) => row.code === code);
      assert.ok(factor, `route ${route.route_id} lists unknown factor ${code}`);
      assert.ok(factor.routes.includes(route.route_id), `${code} does not cite route ${route.route_id} back`);
    }
  }
  assert.equal(EXPORTED.routes.length, FEED.routes.length);
});

test("OD-6 is exported at the reach it was granted: labelled proxy, lineage preserved, no row moved off UNRESOLVED", () => {
  const od6 = EXPORTED.owner_approvals.find((approval) => approval.id === "OD-6");
  assert.ok(od6, "OD-6 is missing from the export");
  assert.equal(od6.variant, BINDING.variant);
  assert.equal(od6.version, BINDING.version);
  assert.equal(od6.label, BINDING.label);
  assert.equal(od6.lineage, BINDING.lineage);
  assert.deepEqual(od6.preserves, BINDING.preserves);
  assert.ok(od6.quoted.length > 0, "OD-6 is exported without the owner's words");
  assert.match(od6.label, /PROXY_BROKER_DXY/);

  const register = new Map(REGISTER.requirements.map((row) => [row.id, row]));
  assert.ok(BINDING.requirements_binding.rows.length > 0);
  for (const row of BINDING.requirements_binding.rows) {
    assert.equal(row.closes_requirement, false);
    assert.equal(register.get(row.requirement).status, "UNRESOLVED", `${row.requirement} left UNRESOLVED behind the proxy`);
  }
  const dxy = EXPORTED.non_blocking.find((statement) => /ICE cash DXY/.test(statement.statement));
  assert.ok(dxy, "the DXY non-blocking statement is missing");
  assert.equal(dxy.applies_to, BINDING.variant);
  assert.deepEqual(
    dxy.official_requirements_stay.map((row) => row.id).sort(),
    BINDING.requirements_binding.rows.map((row) => row.requirement).sort()
  );
  assert.ok(dxy.does_not_extend_to.length > 0, "the DXY statement does not say what it excludes");
});

test("H1-A03 and OD-7 travel with their own scope, and the gold requirement stays UNRESOLVED", () => {
  const gold = EXPORTED.owner_approvals.find((approval) => approval.id === "H1-A03");
  assert.ok(gold, "H1-A03 is missing from the export");
  assert.equal(gold.instrument.symbol, "XAU_USD");
  assert.equal(gold.instrument.is_official_bullion_price, false);
  assert.match(gold.instrument.what_it_is_not, /not the LBMA Gold Price/);
  assert.ok(gold.limitations.length > 0, "H1-A03 is exported without its limitations");
  assert.ok(gold.differences.length > 0, "H1-A03 is exported without saying what changed");

  const od7 = EXPORTED.owner_approvals.find((approval) => approval.id === "OD-7");
  assert.ok(od7, "OD-7 is missing from the export");
  assert.match(od7.decision, /incomplete|session/i);

  const register = new Map(REGISTER.requirements.map((row) => [row.id, row]));
  const lbma = EXPORTED.non_blocking.find((statement) => /LBMA Gold/.test(statement.statement));
  assert.ok(lbma, "the gold non-blocking statement is missing");
  for (const row of lbma.official_requirements_stay) {
    assert.equal(register.get(row.id).status, row.status);
    assert.equal(row.status, "UNRESOLVED", `${row.id} was quietly closed by the gold proxy`);
  }
});

test("the incomplete days are exported per input, with reasons where they exist and a note where they do not", () => {
  const days = EXPORTED.incomplete_days;
  assert.equal(days.policy, "OD-7");
  assert.match(days.policy_statement, /No gap is filled/);
  assert.equal(days.sessions, RUN.window.sessions);
  assert.equal(days.rows.length, RUN.inputs.length);
  assert.equal(
    days.inputs_with_missing_sessions,
    RUN.inputs.length,
    "an input reports no missing session at all; the coverage block says otherwise"
  );

  let sum = 0;
  for (const row of days.rows) {
    assert.equal(row.sessions_with_a_value + row.sessions_without_a_value, days.sessions, `${row.key} does not add up to the window`);
    assert.equal(row.sessions_without_a_value, RUN.coverage.missing_by_input[row.key], `${row.key} disagrees with the coverage block`);
    assert.ok(row.rule, `${row.key} is exported without a rule for the missing session`);
    assert.equal(typeof row.reason_recorded, "boolean", `${row.key} does not say whether its reasons are recorded`);
    if (row.sessions_without_a_value > 0 && row.reason_recorded) {
      assert.ok(row.reason_codes && Object.keys(row.reason_codes).length > 0, `${row.key} claims reasons but names none`);
      const counted = Object.values(row.reason_codes).reduce((total, count) => total + count, 0);
      assert.equal(counted, row.reason_counts_total, `${row.key}'s reason total does not match its codes`);
      if (row.reason_tallies_to_window) {
        assert.equal(counted, row.sessions_without_a_value, `${row.key}'s reasons do not account for every missing session`);
        assert.equal(row.reason_scope, "run_window", `${row.key} tallies to the window but names another scope`);
      } else {
        assert.equal(row.reason_scope, "bundle_tape", `${row.key} does not tally to the window but claims ${row.reason_scope}`);
        assert.match(row.reason_note, /do not tally to the window/, `${row.key}'s reasons are tape-scoped and the export does not say so`);
      }
    }
    if (row.sessions_without_a_value > 0 && !row.reason_recorded) {
      assert.equal(row.reason_codes, null, `${row.key} names no recorded reason but carries reason codes`);
      assert.equal(row.reason_scope, null, `${row.key} names no recorded reason but claims a scope`);
      assert.match(row.reason_note, /OD-7/, `${row.key} is short with no reason and no note saying OD-7 asks for one`);
    }
    sum += row.sessions_without_a_value;
  }
  assert.equal(days.total_sessions_without_a_value, sum);

  // The bundles that itemise their exclusions must be exported with those codes, and the export must say which of them
  // are scoped to the run's window and which cover a wider tape; the rest must be named as recording no reason at all.
  for (const key of days.inputs_with_recorded_reasons) {
    const row = days.rows.find((entry) => entry.key === key);
    assert.ok(row.reason_codes && Object.keys(row.reason_codes).length > 0, `${key} is listed as recording reasons but carries none`);
  }
  for (const key of days.inputs_without_recorded_reasons) {
    const row = days.rows.find((entry) => entry.key === key);
    assert.equal(row.reason_recorded, false, `${key} is listed as missing a reason but does not say so`);
    assert.ok(row.sessions_without_a_value > 0, `${key} is listed as missing a reason although it has no short session`);
  }
  assert.match(days.reason_coverage, /inputs are short:/);

  const ice = days.rows.find((row) => row.key === "ice");
  const goldRow = days.rows.find((row) => row.key === "gold");
  const vix = days.rows.find((row) => row.key === "vix");
  assert.equal(ice.sessions_without_a_value, 66);
  assert.equal(goldRow.sessions_without_a_value, 7);
  assert.ok(ice.reason_sample.length > 0, "the ice row carries no worked example of a missing session");
  assert.equal(ice.reason_sample[0].reason, "no_05:00_bar_on_session_date");
  assert.ok(ice.bundle_meta && ice.bundle_meta.transform, "the ice row does not say what the bundle is a transform of");
  assert.equal(ice.bundle_report.path, "data/usd-layer1-backtester/h1-v1/ice.json");
  assert.equal(vix.reason_recorded, false, "the vix bundle records no exclusion reason; the export must not claim one");
  assert.equal(vix.bundle_report.records, 725);
  assert.equal(vix.bundle_report.excluded, null, "the vix bundle excludes nothing, so its report has no exclusion count");

  // The ice tape is wider than the run's window, so its 270 exclusions are not 66 window-scoped gaps; the gold bundle
  // is cut to the window, so its 7 exclusions are exactly the 7 sessions the run misses.
  assert.equal(ice.reason_scope, "bundle_tape");
  assert.equal(ice.reason_counts_total, 270);
  assert.ok(days.inputs_with_tape_scoped_reasons.includes("ice"));
  assert.equal(goldRow.reason_scope, "run_window");
  assert.equal(goldRow.reason_counts_total, 7);
  assert.ok(days.inputs_with_window_scoped_reasons.includes("gold"));
  assert.equal(goldRow.reason_note, null, "the gold reasons need no caveat: they are the window's own");
  assert.ok(days.inputs_without_recorded_reasons.includes("vix"));
});



test("the addressee buckets are derived from the feed, and Astra's bucket holds only questions Astra must answer", () => {
  const astraAsks = EXPORTED.grouped.by_addressee.astra;
  assert.ok(Array.isArray(astraAsks) && astraAsks.length > 0, "the Astra bucket is empty; the export asks Astra nothing");
  const expected = FEED.factors
    .filter((factor) => (factor.owner || []).includes("astra") || /\bAstra\b/.test(factor.next_action))
    .map((factor) => `${factor.code}-${astra.ASK_TOPIC[factor.code]}`);
  assert.deepEqual(astraAsks.slice().sort(), expected.slice().sort());
  for (const askId of astraAsks) {
    const factor = EXPORTED.factors.find((row) => row.ask_id === askId);
    assert.ok(factor.addressed_to.includes("astra"));
    assert.ok(factor.recorded_next_action.length > 0);
  }
  for (const [who, asks] of Object.entries(EXPORTED.grouped.by_addressee)) {
    assert.ok(astra.KIND_LEGEND[who], `bucket ${who} has no legend entry`);
    assert.equal(new Set(asks).size, asks.length, `bucket ${who} lists an ask twice`);
  }
  const everyAsk = new Set(Object.values(EXPORTED.grouped.by_addressee).flat());
  for (const factor of EXPORTED.factors) assert.ok(everyAsk.has(factor.ask_id), `${factor.ask_id} is in no bucket`);
  assert.equal(EXPORTED.grouped.no_astra_action.length, 25 - astraAsks.length);
});

test("every supporting artefact is digested by a relative path that exists", () => {
  const keys = new Set();
  for (const artefact of EXPORTED.supporting_artefacts) {
    assert.match(artefact.sha256, /^[0-9a-f]{64}$/, `${artefact.path} carries no sha256`);
    assert.ok(!path.isAbsolute(artefact.path), `${artefact.path} is an absolute path`);
    assert.ok(fs.existsSync(path.join(ROOT, artefact.path)), `${artefact.path} does not exist`);
    assert.ok(artefact.what, `${artefact.path} does not say what it is`);
    keys.add(artefact.key);
    for (const alias of artefact.also_known_as) keys.add(alias);
  }
  for (const key of Object.keys(astra.PATHS)) assert.ok(keys.has(key), `the ${key} artefact is not digested at all`);
  for (const input of RUN.inputs) {
    assert.ok(keys.has(`input:${input.key}`), `the ${input.key} bundle is digested nowhere`);
  }
  const paths = EXPORTED.supporting_artefacts.map((artefact) => artefact.path);
  assert.equal(new Set(paths).size, paths.length, "an artefact is digested twice, so a reader cannot tell which digest to check");
});

test("the export carries no local path and no claim of delivery", () => {
  const strings = [];
  (function walk(node) {
    if (typeof node === "string") strings.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") Object.values(node).forEach(walk);
  })(EXPORTED);
  for (const value of strings) {
    assert.ok(!/^[A-Za-z]:[\\/]/.test(value), `the export leaks an absolute Windows path: ${value}`);
    assert.ok(!value.startsWith("/Users/") && !value.startsWith("/home/"), `the export leaks a home directory: ${value}`);
    assert.ok(
      !/astra_probe|probe_astra|tmp[\\/]probe/i.test(value),
      `the export references a scratch probe: ${value}`
    );
  }
  assert.equal(EXPORTED.header.relay, "the owner, by hand");
  assert.match(EXPORTED.header.transport, /no mailbox, API or shared store/);
  assert.equal(EXPORTED.header.research_only, true);
  assert.equal(EXPORTED.header.scope.sessions, RUN.window.sessions);
  assert.equal(EXPORTED.header.scope.variant, BINDING.variant);
  assert.equal(EXPORTED.header.scope.requirements, REGISTER.requirements.length);
  assert.ok(EXPORTED.header.how_to_answer.length >= 4, "the header does not tell a reader how to answer");
});

test("the export says which run exists: input validation only, not the variant's performance run", () => {
  const status = EXPORTED.selected_run_status;
  assert.equal(status.exported_for, BINDING.variant);
  assert.equal(status.variant_performance_run_executed, false);
  assert.equal(BINDING.engine_handoff.full_performance_backtest_run, false);
  assert.match(BINDING.engine_handoff.why, /performance figure needs the sealed dataset/);
  assert.equal(status.executed_run.model.key, RUN.model.key);
  assert.equal(status.executed_run.window.sessions, RUN.window.sessions);
});

test("the validator refuses an export a reader could not act on", () => {
  const noAddressee = clone(EXPORTED);
  noAddressee.factors[0].addressed_to = [];
  assert.throws(() => astra.validateExport(noAddressee), /nobody is addressed/);

  const noLanes = clone(EXPORTED);
  noLanes.routes[0].rights_question.lanes = [];
  assert.throws(() => astra.validateExport(noLanes), /no rights lanes recorded/);

  const driftedDays = clone(EXPORTED);
  driftedDays.incomplete_days.rows[0].sessions_without_a_value += 1;
  assert.throws(() => astra.validateExport(driftedDays), /do not add up/);

  const vagueApproval = clone(EXPORTED);
  vagueApproval.owner_approvals[0].effect = [];
  delete vagueApproval.owner_approvals[0].differences;
  assert.throws(() => astra.validateExport(vagueApproval), /no stated effect/);

  const unscoped = clone(EXPORTED);
  unscoped.non_blocking[0].official_requirements_stay = [];
  assert.throws(() => astra.validateExport(unscoped), /does not say which requirement rows stay open/);
});

test("the committed export is current against the artefacts it reads", () => {
  assert.ok(fs.existsSync(path.join(ROOT, OUTPUT)), `${OUTPUT} is missing; run npm run build:astra-export`);
  const committed = fs.readFileSync(path.join(ROOT, OUTPUT), "utf8");
  assert.equal(committed, `${JSON.stringify(EXPORTED, null, 2)}\n`, `${OUTPUT} is stale; rebuild it`);
  const parsed = JSON.parse(committed);
  assert.equal(parsed.header.export_id, astra.EXPORT_ID);
  assert.equal(parsed.validation.ok, true);
});
