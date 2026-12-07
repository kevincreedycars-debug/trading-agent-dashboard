"use strict";

// Guards the central inventory for assignment usd-l1-london-pit-conditional v0.1.2.
//
// Two failures are worth this file. The first is a quiet re-import of the H1 model package: its nine
// declared inputs and its coverage screen once supplied the "required variables" of a file that is
// about a different model, so a missing or mutated H1 file could change what this backtest says it
// needs. The second is a state that flatters storage - a series that stops in April called ready, a
// commercial calendar called official, a broad dollar index called the label.
//
// So the tests do three things: they recompute every published number from the committed inputs, they
// rebuild the record in a clone that contains no H1 artefact at all and require it to be identical,
// and they assert that no gap is authorised and no value is republished.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const inventory = require("../scripts/build_usd_25f_central_inventory");
const identity = require("../lib/data_gatherer_identity");
const { canonicalText, sha256, stableStringify } = require("../lib/layer1_backtesting/engine");

const { build, verifyRecord, SERIES_ROLE, STORAGE_STATES, REFUSED_INPUTS, DECISIONS, OUT_JSON, OUT_MD } = inventory;

const ROOT = path.resolve(__dirname, "..");
const ASSIGNMENT = identity.ASSIGNMENT_DIR;
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, "");
const readJson = (relative) => JSON.parse(readText(relative));

const record = readJson(OUT_JSON);
const register = readJson(identity.EXPECTED.requirements_register);
const snapshot = readJson(inventory.SNAPSHOT_PATH);
const fresh = build();

/** A temp root holding only the eight files a rebuild reads - and no H1 package, screen or panel. */
const REBUILD_INPUTS = [
  identity.EXPECTED.assignment_config,
  identity.EXPECTED.requirements_register,
  identity.EXPECTED.confirmed_spec,
  `${ASSIGNMENT}/09_COLLECTION_EXPANSION_DECISIONS.md`,
  inventory.SNAPSHOT_PATH,
  inventory.RESEARCH_PATH,
  "datasets/front.v3.seal.json",
  "datasets/front.retrieval-attempts.json"
];

function cloneRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "usd-25f-inventory-"));
  for (const relative of REBUILD_INPUTS) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT, relative), target);
  }
  return root;
}

const withClone = (run) => {
  const root = cloneRoot();
  try {
    return run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
};

const editJson = (root, relative, mutate) => {
  const file = path.join(root, relative);
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  mutate(value);
  fs.writeFileSync(file, JSON.stringify(value, null, 2), "utf8");
};

const keysDeep = (value, seen = []) => {
  if (Array.isArray(value)) {
    for (const item of value) keysDeep(item, seen);
    return seen;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      seen.push(key);
      keysDeep(child, seen);
    }
  }
  return seen;
};

test("the committed inventory and matrix are exactly what the builder produces", () => {
  assert.deepEqual(record, fresh.record, `${OUT_JSON} is stale - run npm run build:usd-25f-inventory`);
  const committed = fs.readFileSync(path.join(ROOT, OUT_MD), "utf8");
  assert.equal(committed, fresh.markdown, `${OUT_MD} is stale - run npm run build:usd-25f-inventory`);
  const content = { ...record };
  delete content.inventory_sha256;
  assert.equal(record.inventory_sha256, sha256(stableStringify(content)), "the digest must describe this content");
  assert.equal(verifyRecord(record), true);
});

test("the inventory names this backtest, and refuses every H1 source by name", () => {
  assert.equal(record.schema_version, "usd-25f-central-inventory-v2");
  assert.equal(record.title, "USD 25-factor backtest central inventory");
  assert.equal(record.generated_by, "scripts/build_usd_25f_central_inventory.js");
  assert.equal(record.assignment.id, "usd-l1-london-pit-conditional");
  assert.equal(record.assignment.version, "v0.1.2");
  assert.equal(record.assignment.candidate, "USD-L1-LONDON-PIT-CONDITIONAL");
  assert.equal(record.assignment.model, "usd-layer1-challenger-v1");
  assert.equal(record.identity.user_facing_backtest, "USD 25-factor backtest");
  assert.deepEqual(record.window, { start: "2024-12-01", end: "2026-11-30" });

  assert.deepEqual(record.identity.refused_inputs, REFUSED_INPUTS);
  for (const refused of REFUSED_INPUTS) {
    assert.equal(identity.isForeignModelPath(refused), true, `${refused} must be recognised as foreign`);
    assert.throws(() => identity.assertOwnRequirementSource(refused), (error) => error.code === "FOREIGN_REQUIREMENTS");
  }
  for (const entry of Object.values(record.inputs)) {
    assert.equal(identity.isForeignModelPath(entry.path), false, `${entry.path} may not be an H1 source`);
  }
  assert.deepEqual(record.identity.enforced_by, ["assertOwnRequirementSource", "resolveAssignment"]);
  assert.match(record.identity.refused_because, /cannot change a single required variable/i);
});

test("a clone with no H1 package, screen or panel rebuilds the identical record", () => {
  withClone((root) => {
    assert.equal(fs.existsSync(path.join(root, "backtester")), false, "the clone must not carry the H1 package");
    assert.deepEqual(build({ root }).record, record);

    // Put a different H1 input list back and rebuild again: the required variables may not move.
    const packageDir = path.join(root, "backtester/packages/USD-L1-25F-H1-v0.1.0");
    fs.mkdirSync(packageDir, { recursive: true });
    fs.writeFileSync(
      path.join(packageDir, "inputs.json"),
      JSON.stringify({ candidate: "USD-L1-25F-H1-v0.1.0", inputs: [{ key: "hnwi_flow" }, { key: "carbon_credits" }] }),
      "utf8"
    );
    const mutated = build({ root }).record;
    assert.deepEqual(mutated.requirements.variables, record.requirements.variables);
    assert.deepEqual(mutated.factors, record.factors);
    assert.equal(mutated.inventory_sha256, record.inventory_sha256);
  });
});

test("the required variables are recomputed from the register alone", () => {
  const chainLabel = new Map(register.chains.map((chain) => [chain.id, chain.label]));
  const byVariable = new Map();
  for (const requirement of register.requirements) {
    if (!Array.isArray(requirement.chains) || requirement.chains.length === 0) continue;
    for (const field of requirement.fields || []) {
      if (!byVariable.has(field)) byVariable.set(field, { chains: new Set(), requirement_ids: new Set(), categories: new Set() });
      const entry = byVariable.get(field);
      for (const id of requirement.chains) entry.chains.add(chainLabel.get(id));
      entry.requirement_ids.add(requirement.id);
      entry.categories.add(requirement.category);
    }
  }
  const chainOrder = (left, right) => Number(left.slice(1)) - Number(right.slice(1));
  const expected = [...byVariable.entries()]
    .map(([variable, entry]) => ({ variable, chains: [...entry.chains].sort(chainOrder), requirement_ids: [...entry.requirement_ids].sort() }))
    .sort((left, right) => (left.variable < right.variable ? -1 : 1));

  const published = record.requirements.variables
    .map((entry) => ({ variable: entry.variable, chains: [...entry.chains].sort(chainOrder), requirement_ids: [...entry.requirement_ids].sort() }))
    .sort((left, right) => (left.variable < right.variable ? -1 : 1));
  assert.deepEqual(published, expected, "every variable must come from a chain-bound requirement field");
  assert.equal(record.requirements.variables.length, 69);
  assert.equal(record.factor_summary.distinct_required_variables, 69);
  assert.equal(record.factor_summary.required_variable_pairs, 75);

  const perChain = {};
  for (const chain of register.chains) perChain[chain.label] = record.requirements.variables.filter((entry) => entry.chains.includes(chain.label)).length;
  assert.deepEqual(record.requirements.variables_per_chain, perChain);
  assert.equal(perChain.F9, 0, "F9 declares no field of its own");
  const requirementIds = new Set(register.requirements.map((requirement) => requirement.id));
  for (const entry of record.requirements.variables) {
    assert.ok(entry.chains.length > 0, `${entry.variable} must name a chain`);
    for (const id of entry.requirement_ids) assert.ok(requirementIds.has(id), `${id} must exist in the register`);
  }
});

test("the register is 62 requirements over 25 chains, split 25 chain-bound and 37 cross-cutting", () => {
  assert.equal(record.requirements.register.requirements, 62);
  assert.equal(record.requirements.register.chains, 25);
  assert.equal(record.requirements.register.expected_requirements, 62);
  assert.equal(record.requirements.register.expected_chains, 25);
  assert.equal(record.requirements.chain_bound, 25);
  assert.equal(record.requirements.cross_cutting.length, 37);
  assert.equal(record.requirements.chain_bound + record.requirements.cross_cutting.length, 62);
  assert.deepEqual(record.requirements.by_status, { CONDITIONAL: 1, FIXED: 25, UNRESOLVED: 36 });

  const statuses = {};
  const categories = {};
  for (const requirement of register.requirements) {
    statuses[requirement.status] = (statuses[requirement.status] || 0) + 1;
    categories[requirement.category] = (categories[requirement.category] || 0) + 1;
  }
  assert.deepEqual(record.requirements.by_status, Object.fromEntries(Object.entries(statuses).sort()));
  assert.deepEqual(record.requirements.by_category, Object.fromEntries(Object.entries(categories).sort()));

  const crossIds = register.requirements.filter((requirement) => (requirement.chains || []).length === 0).map((requirement) => requirement.id).sort();
  assert.deepEqual(record.requirements.cross_cutting.map((row) => row.id).sort(), crossIds);
  for (const row of record.requirements.cross_cutting) {
    assert.ok(row.obligation.length > 0, `${row.id} must carry the register's wording`);
    assert.ok(Array.isArray(row.fields), `${row.id} must state its fields`);
    assert.ok(["FIXED", "CONDITIONAL", "UNRESOLVED"].includes(row.status), `${row.id} has an unknown status ${row.status}`);
  }
});

test("every factor carries a requirement, a known state, and only series storage actually holds", () => {
  assert.equal(record.factors.length, 25);
  assert.deepEqual(record.factors.map((factor) => factor.code), register.chains.map((chain) => chain.label));
  assert.equal(new Set(record.factors.map((factor) => factor.code)).size, 25);
  assert.equal(record.factor_summary.factors, 25);
  assert.equal(record.factor_summary.independent_series, 21);
  assert.equal(record.factor_summary.shared_lineage, 4);

  const requirementIds = new Set(register.requirements.map((requirement) => requirement.id));
  const decisionIds = new Set(DECISIONS.map((decision) => decision.id));
  const storedKeys = new Set([...Object.keys(record.storage.macro.series), ...Object.keys(record.storage.price.series)]);

  for (const factor of record.factors) {
    assert.ok(factor.requirement_ids.length > 0, `${factor.code} must name a requirement`);
    for (const id of factor.requirement_ids) assert.ok(requirementIds.has(id), `${factor.code} names ${id}, which is not in the register`);
    assert.ok(STORAGE_STATES.includes(factor.storage_state), `${factor.code} has an unknown state ${factor.storage_state}`);
    for (const id of factor.gating_decisions) assert.ok(decisionIds.has(id), `${factor.code} is gated by an unknown decision ${id}`);
    for (const link of factor.linked_series) {
      assert.ok(storedKeys.has(link.series_key), `${factor.code} links ${link.series_key}, which storage does not hold`);
      assert.ok(factor.requirement_ids.includes(link.requirement), `${factor.code} links ${link.series_key} through ${link.requirement}, which is not its own`);
      assert.ok(["identity_match", "partial", "identity_mismatch"].includes(link.relationship));
      assert.ok(link.note.length > 0, `${link.series_key} must say why it does or does not qualify`);
      assert.ok(link.stored.rows > 0);
      assert.equal(link.covers_window_end, Boolean(link.stored.last >= record.window.end));
    }
    if (factor.storage_note) assert.ok(factor.storage_note.length > 40, `${factor.code} carries a real explanation`);
  }

  const byCode = new Map(record.factors.map((factor) => [factor.code, factor]));
  assert.equal(byCode.get("F9").storage_state, "no_own_series");
  assert.equal(byCode.get("F17").storage_state, "metadata_ledger_present");
  for (const code of ["F23", "F24"]) assert.equal(byCode.get(code).storage_state, "absent");
  assert.match(byCode.get("F23").storage_note, /commercial calendar feed/i);
  assert.deepEqual(
    record.factors.filter((factor) => factor.storage_state === "stored_identity_match").map((factor) => factor.code),
    ["F1", "F2", "F5"]
  );
});

test("the published state counts are recomputed from the links", () => {
  const recompute = (factor) => {
    if (inventory.CHAIN_STATE_OVERRIDES[factor.id]) return inventory.CHAIN_STATE_OVERRIDES[factor.id].split(":")[0];
    if (factor.linked_series.length === 0) return "absent";
    const relationships = factor.linked_series.map((link) => link.relationship);
    if (relationships.every((relationship) => relationship === "identity_mismatch")) return "stored_substitute_only";
    if (relationships.includes("identity_mismatch")) return "stored_with_identity_mismatch";
    if (relationships.includes("partial")) return "stored_partial";
    return "stored_identity_match";
  };
  for (const factor of record.factors) assert.equal(factor.storage_state, recompute(factor), `${factor.code} must agree with its links`);

  const counts = Object.fromEntries(STORAGE_STATES.map((state) => [state, record.factors.filter((factor) => factor.storage_state === state).length]));
  assert.deepEqual(record.factor_summary.by_storage_state, counts);
  assert.deepEqual(counts, {
    stored_identity_match: 3,
    stored_partial: 9,
    stored_with_identity_mismatch: 0,
    stored_substitute_only: 4,
    absent: 7,
    no_own_series: 1,
    metadata_ledger_present: 1
  });
  assert.equal(record.factor_summary.with_any_stored_series, 16);
  assert.equal(record.factor_summary.covers_window_end, 0);

  const chainIds = new Set(register.chains.map((chain) => chain.id));
  for (const id of [...Object.keys(inventory.CHAIN_STATE_OVERRIDES), ...Object.keys(inventory.CHAIN_STORAGE_NOTES)]) {
    assert.ok(chainIds.has(id), `${id} is overridden but is not a chain in the register`);
  }
});

test("storage is quoted, not embellished, and no stored series reaches the window end", () => {
  assert.deepEqual(record.storage.tables, snapshot.tables);
  assert.deepEqual(Object.keys(record.storage.macro.series), Object.keys(snapshot.macro_series.series));
  assert.deepEqual(Object.keys(record.storage.price.series), Object.keys(snapshot.price_series.series));

  for (const [name, quoted] of [["macro", record.storage.macro], ["price", record.storage.price]]) {
    const source = name === "macro" ? snapshot.macro_series : snapshot.price_series;
    assert.equal(quoted.rows, Object.values(quoted.series).reduce((total, entry) => total + entry.rows, 0), `${name} rows must sum`);
    assert.equal(quoted.inside_window, Object.values(quoted.series).reduce((total, entry) => total + entry.inside_window, 0), `${name} in-window rows must sum`);
    assert.equal(quoted.rows, source.rows);
    assert.equal(quoted.distinct_keys, Object.keys(quoted.series).length);
    assert.equal(quoted.duplicate_dates, Object.values(quoted.series).reduce((total, entry) => total + entry.duplicate_dates, 0));
    for (const [key, entry] of Object.entries(quoted.series)) {
      assert.ok(entry.rows > 0, `${key} must have rows`);
      assert.ok(entry.first <= entry.last, `${key} must have an ordered range`);
      assert.ok(entry.distinct_dates + entry.duplicate_dates >= entry.rows - entry.duplicate_dates, `${key} date counts must be consistent`);
      for (const [field, values] of Object.entries(entry.facets)) {
        assert.ok(Array.isArray(values), `${key}.${field} must be a list of distinct recorded facets`);
        assert.ok(values.every((value) => typeof value === "string"), `${key}.${field} must not carry a number`);
      }
    }
  }

  // Every stored series stops before 2026-11-30, so no factor may claim it reaches the window end.
  for (const entry of [...Object.values(record.storage.macro.series), ...Object.values(record.storage.price.series)]) {
    assert.ok(entry.last < record.window.end, `${entry.last} must be short of ${record.window.end}`);
  }
  const short = [
    ...Object.keys(record.storage.macro.series).map((key) => `macro/${key}`),
    ...Object.keys(record.storage.price.series).map((key) => `price/${key}`)
  ].sort();
  assert.deepEqual(record.coverage.gaps.map((gap) => `${gap.table === "historical_macro_series" ? "macro" : "price"}/${gap.series_key}`).sort(), short);
  for (const gap of record.coverage.gaps) {
    assert.equal(gap.window_end, record.window.end);
    assert.ok(gap.calendar_days_missing > 0, `${gap.series_key} must record positive days missing`);
    assert.equal(gap.calendar_days_missing, Math.round((Date.parse(`${record.window.end}T00:00:00Z`) - Date.parse(`${gap.last_observation}T00:00:00Z`)) / 86400000));
  }
});

test("the requested window is 521 sessions and session-grade coverage is not measurable", () => {
  assert.deepEqual(record.coverage.requested, {
    start: "2024-12-01",
    end: "2026-11-30",
    session_starts: 521,
    first_eligible_session: "2024-12-02",
    last_session: "2026-11-30",
    recorded: true,
    requested_source: "OWNER_INSTRUCTION_TWO_YEAR_SCOPE"
  });
  assert.equal(record.coverage.requested.start, identity.EXPECTED.period.start);
  assert.equal(record.coverage.requested.end, identity.EXPECTED.period.end);
  assert.equal(record.coverage.session_grade.measured, false);
  assert.equal(record.coverage.session_grade.sessions_with_a_stored_package, 6);
  assert.equal(record.coverage.session_grade.current_sessions, 6);
  assert.match(record.coverage.session_grade.why, /not measurable/i);
  assert.match(record.coverage.session_grade.why, /reconstruction panel/i);
  assert.match(record.coverage.session_grade.why, /not read as evidence/i);
  // The count is a measurement of the snapshot, not a statement about storage now, and it says so.
  assert.equal(record.coverage.session_grade.measured_from, record.storage.snapshot.path);
  assert.equal(record.coverage.session_grade.measured_at_utc, record.storage.snapshot.observed_at_utc);
  assert.match(record.coverage.session_grade.measured_at_utc, /^\d{4}-\d{2}-\d{2}T/);
  assert.match(record.coverage.session_grade.why, /not what storage holds now/i);
  assert.match(record.coverage.session_grade.why, /usd-25f-storage-after-v4\.json/);
  assert.doesNotMatch(record.coverage.session_grade.why, /only stored session packages/i);

  const gatherer = record.storage.gatherer;
  assert.equal(gatherer.session_packages.rows, 18);
  assert.equal(gatherer.session_packages.distinct_sessions, 6);
  assert.deepEqual([gatherer.session_packages.first_session, gatherer.session_packages.last_session], ["2026-11-23", "2026-11-30"]);
  assert.equal(Object.values(gatherer.session_packages.versions).reduce((total, entry) => total + entry.rows, 0), gatherer.session_packages.rows);
  for (const entry of Object.values(gatherer.session_packages.versions)) assert.equal(entry.sessions, 6);
  assert.deepEqual(record.storage.supersession.current_versions, ["us_2y_yield@v3"]);
  assert.equal(record.storage.supersession.archive_versions.length, 3);
  assert.match(record.storage.supersession.note, /counts the sessions once/i);

  assert.equal(gatherer.source_observations.series_keys.join(","), "DGS2");
  assert.ok(gatherer.source_observations.clock_verified.every((flag) => flag === "false"), "no stored observation is clock-verified");
  assert.ok(gatherer.availability_evidence.kinds.length > 0);
  assert.equal(gatherer.ingestion_runs.rows, 3);
});

test("the event tables are read for what they are: one stale, one commercial", () => {
  const events = record.storage.events;
  assert.equal(events.historical_economic_events.rows, snapshot.events.historical_economic_events.rows);
  assert.ok(events.historical_economic_events.last < record.window.start, "the dated event table lies before the window");
  assert.equal(events.economic_events.inside_window, snapshot.events.economic_events.inside_window);
  assert.ok(events.economic_events.inside_window > 0, "the commercial feed does hold in-window rows");
  assert.ok(events.economic_events.sources.length > 0);
  for (const source of events.economic_events.sources) {
    assert.equal(/official/i.test(source), false, `${source} is not an official capture and must not read like one`);
  }
  assert.match(record.not_proven.find((item) => /calendar and event/.test(item.claim)).why_not, /commercial calendar feeds/i);
});

test("nothing in this inventory authorises collection", () => {
  assert.deepEqual(record.authorised_gaps, []);
  assert.deepEqual(record.authorisation.authorised_collections, []);
  assert.equal(record.authorisation.owner_decisions_recorded, 0);
  for (const flag of [
    "bulk_collection_authorised",
    "source_plan_finalisation_authorised",
    "live_workflow_change_authorised",
    "supabase_schema_change_authorised",
    "first_slice_network_collection_authorised",
    "first_slice_supabase_write_authorised",
    "first_slice_deployment_authorised",
    "source_approval"
  ]) {
    assert.equal(record.authorisation[flag], false, `${flag} must stay false`);
  }
  // Only preparation was authorised in the reviewed configuration: writing files, not fetching or writing rows.
  assert.equal(record.authorisation.first_slice_preparation_authorised, true);
  assert.match(record.authorisation.statement, /^No gap in the reviewed configuration is authorised/);
  // Three owner instructions are recorded outside the configuration, and each is named as what it is: DGS2 only,
  // carried out at a named version, cited to a file that is absent from this checkout, and not source approval.
  assert.equal(record.recorded_authorisations.length, 3);
  const instruction = record.recorded_authorisations.find((entry) => entry.decision === "D1");
  assert.ok(instruction, "the version-4 instruction must still be recorded");
  assert.equal(instruction.attribution, "OWNER_INSTRUCTION");
  assert.equal(instruction.citation.committed_path, null);
  assert.equal(instruction.citation.present_in_this_checkout, false);
  assert.equal(instruction.carried_out.dataset_version, 4);
  assert.equal(instruction.carried_out.sessions, 521);
  assert.ok(
    instruction.does_not_authorise.some((entry) => /any series other than DGS2/.test(entry)),
    "the instruction must not be readable as covering another series"
  );
  // The warm-up repair is its own row: re-reading the same window is not the earlier row's version 4.
  const repair = record.recorded_authorisations.find((entry) => entry.decision === "D1-WARMUP");
  assert.ok(repair, "the version-5 repair must be recorded as its own instruction");
  assert.equal(repair.attribution, "OWNER_INSTRUCTION");
  assert.equal(repair.recorded_at, "2026-12-06");
  assert.equal(repair.citation.committed_path, null);
  assert.equal(repair.carried_out.dataset_version, 5);
  assert.equal(repair.carried_out.sessions, 521);
  assert.equal(repair.carried_out.seal, "datasets/front.v5.seal.json");
  assert.ok(
    repair.does_not_authorise.some((entry) => /any date before 2024-11-25/.test(entry)),
    "the repair must not be readable as authorising a read before the recorded floor"
  );
  assert.ok(
    repair.does_not_authorise.some((entry) => /any series other than DGS2/.test(entry)),
    "the repair must not be readable as covering another series"
  );
  // The read-floor correction is a third row: it widened the bound the second row recorded, so it may not be
  // folded into it without changing what that row says it authorised.
  const floor = record.recorded_authorisations.find((entry) => entry.decision === "D1-WARMUP-FLOOR");
  assert.ok(floor, "the version-6 read-floor correction must be recorded as its own instruction");
  assert.equal(floor.attribution, "OWNER_INSTRUCTION");
  assert.equal(floor.recorded_at, "2026-12-06");
  assert.equal(floor.citation.committed_path, null);
  assert.equal(floor.carried_out.dataset_version, 6);
  assert.equal(floor.carried_out.sessions, 521);
  assert.equal(floor.carried_out.seal, "datasets/front.v6.seal.json");
  assert.equal(floor.carried_out.records_with_a_computed_change, 521);
  assert.ok(
    floor.does_not_authorise.some((entry) => /earlier than 2024-11-21/.test(entry)),
    "the correction must not be readable as authorising an earlier read floor"
  );
  assert.ok(
    floor.does_not_authorise.some((entry) => /scored period/.test(entry)),
    "the correction must not be readable as moving the scored period or a model calculation"
  );
  assert.ok(
    floor.does_not_authorise.some((entry) => /any series other than DGS2/.test(entry)),
    "the correction must not be readable as covering another series"
  );

  assert.equal(record.decisions.length, DECISIONS.length);
  const requirementIds = new Set(register.requirements.map((requirement) => requirement.id));
  for (const decision of record.decisions) {
    assert.equal(decision.authorises_collection, false, `${decision.id} must not authorise collection`);
    assert.equal(decision.owner_decision, null, `${decision.id} has no owner decision yet`);
    assert.ok(decision.gates.length > 0, `${decision.id} must gate something`);
    for (const gate of decision.gates) assert.ok(requirementIds.has(gate), `${decision.id} gates ${gate}, which is not a requirement`);
  }
  assert.deepEqual(record.decisions.map((decision) => decision.id), DECISIONS.map((decision) => decision.id));

  const ungated = record.factors.filter((factor) => ["absent", "stored_substitute_only", "stored_with_identity_mismatch"].includes(factor.storage_state));
  assert.deepEqual(record.collection_gaps.map((gap) => gap.chain), ungated.map((factor) => factor.code));
  for (const gap of record.collection_gaps) {
    assert.equal(gap.authorised_to_collect, false, `${gap.chain} must not be collectable`);
    assert.equal(gap.owner_decision, null);
    assert.ok(gap.blocking_decisions.length > 0, `${gap.chain} must name the decision that blocks it`);
    assert.ok(gap.what_is_missing.length > 0, `${gap.chain} must carry the register's own wording`);
  }
});

test("the sealed first slice reconciles, and covers one component over six sessions", () => {
  const slice = record.first_slice;
  const seal = JSON.parse(readText("datasets/front.v3.seal.json"));
  const attempts = JSON.parse(readText("datasets/front.retrieval-attempts.json"));

  assert.equal(slice.seal.path, "datasets/front.v3.seal.json");
  assert.equal(slice.attempts.path, "datasets/front.retrieval-attempts.json");
  assert.equal(slice.seal.seal_id, seal.seal_id);
  assert.equal(slice.seal.dataset_version, seal.dataset_version);
  assert.equal(slice.seal.series_key, seal.manifest.series_key);
  assert.deepEqual(slice.seal.requested_window, seal.manifest.requested_window);
  assert.equal(slice.seal.packages_written, seal.manifest.packages_written);
  assert.equal(slice.seal.packages_built, seal.manifest.packages_built);
  assert.equal(slice.seal.identity_sha256, seal.identity.identity_sha256);
  assert.equal(slice.attempts.rows, attempts.attempts.rows.length);
  assert.equal(slice.attempts.rows, attempts.attempts.counts.total);
  assert.equal(Object.values(slice.attempts.outcomes).reduce((total, count) => total + count, 0), slice.attempts.rows);
  assert.equal(slice.attempts.writes, attempts.writes.length);
  assert.ok(slice.attempts.writes_ok <= slice.attempts.writes);

  assert.equal(slice.reconciliation.checks.length, 7);
  assert.equal(slice.reconciliation.all_ok, true);
  for (const check of slice.reconciliation.checks) {
    assert.equal(check.ok, true, `${check.name} must pass`);
    assert.ok(check.detail.length > 0);
  }
  assert.deepEqual(slice.storage_versions_declared, [
    { version: 1, package_count: 6 },
    { version: 2, package_count: 6 },
    { version: 3, package_count: 6 }
  ]);
  assert.equal(
    slice.seal.dataset_version,
    Number(record.storage.supersession.current_versions[0].split("@v")[1]),
    "the sealed version must be the version storage calls current"
  );
});

test("the label is absent and every stored dollar index is a prohibited substitute", () => {
  assert.equal(record.label.stored_instrument, null);
  assert.equal(record.label.stored_state, "absent");
  assert.match(record.label.statement, /official ICE DXY cash index/i);
  assert.deepEqual(record.label.requirements.map((requirement) => requirement.id), ["TGT-01", "TGT-02", "TGT-03"]);
  assert.equal(record.label.prohibited_substitutes.length, 5);
  assert.ok(
    record.label.prohibited_substitutes.some((entry) => /DTWEXBGS/.test(entry)),
    "the broad trade-weighted index must be named as a prohibited substitute"
  );
  assert.deepEqual(record.label.stored_series_that_are_prohibited.map((entry) => entry.series_key).sort(), ["dxy_level", "eurusd"]);
  for (const entry of record.label.stored_series_that_are_prohibited) {
    assert.ok(["TGT-01", "TGT-02", "TGT-03"].includes(entry.requirement));
  }
  // The label requirement itself is what the dollar-momentum factors inherit, so they stay blocked too.
  const blocked = record.factors.filter((factor) => factor.storage_state === "stored_substitute_only").map((factor) => factor.code);
  assert.deepEqual(blocked, ["F6", "F11", "F12", "F13"]);
});

test("no stored value, raw payload or number-as-fact leaks into the record", () => {
  const forbidden = ["value", "raw_value", "price_value", "yield_value", "payload", "close", "open", "high", "low", "volume", "adj_close"];
  for (const key of keysDeep(record)) {
    assert.equal(forbidden.includes(key), false, `${key} is a value-bearing field and may not appear in the inventory`);
  }
  const text = JSON.stringify(record);
  for (const marker of ['"value":', '"raw_value":', '"price_value":', '"payload":']) {
    assert.equal(text.includes(marker), false, `the inventory carries ${marker}`);
  }
  // Facets are recorded vocabularies (units, symbols, statuses), never measurements.
  for (const series of [record.storage.macro.series, record.storage.price.series]) {
    for (const entry of Object.values(series)) {
      for (const values of Object.values(entry.facets)) {
        for (const value of values) assert.equal(typeof value, "string");
      }
    }
  }
  assert.deepEqual(record.notes.length, 3);
  assert.match(record.notes[0], /no price, yield, raw value or payload/i);
  assert.match(record.notes[2], /H1 change cannot move them/i);
});

test("the matrix says the same thing in prose, including what absent means", () => {
  const markdown = fs.readFileSync(path.join(ROOT, OUT_MD), "utf8");
  assert.ok(markdown.startsWith("# USD 25-factor backtest - central inventory\n"), "the matrix must open with its own title");
  assert.ok(markdown.endsWith("\n"), "the matrix must end with a newline");
  assert.equal(markdown.endsWith("\n\n"), false, "the matrix must not end with a blank line");
  assert.ok(markdown.endsWith(`Inventory digest: \`${record.inventory_sha256}\`.\n`));

  // Section 3 is the factor matrix alone; 3a repeats the codes with research columns, so split it out.
  const section = markdown.split("## 3. Factor matrix")[1].split("## 3a.")[0];
  const factorRows = section.split("\n").filter((line) => /^\| F\d+ \|/.test(line));
  assert.equal(factorRows.length, 25, "every factor needs one row");
  for (const factor of record.factors) {
    assert.ok(factorRows.some((row) => row.startsWith(`| ${factor.code} |`)), `${factor.code} is missing from the matrix`);
  }
  assert.ok(markdown.includes("stored_identity_match 3"), "the state legend must carry the recomputed counts");
  assert.ok(markdown.includes("`absent` means no stored series is eligible"), "absent must be defined as eligibility, not presence");
  assert.ok(markdown.includes("- F23: "), "the commercial-feed note belongs beside the state it explains");
  assert.match(markdown, /253 event rows fall inside the window/);
  assert.ok(markdown.includes("Session-grade coverage measured | no"));
  assert.ok(markdown.includes("Series short of the window end (2026-11-30)"));
  assert.ok(markdown.includes("no price, yield or raw value is reproduced"), "the matrix must state what it omits");
  assert.ok(markdown.includes("node scripts/inspect_data_gatherer_storage.js --check"));
});

test("verifyRecord refuses a tampered record at the first invariant it breaks", () => {
  const copy = () => JSON.parse(JSON.stringify(record));
  const seal = (mutated) => {
    const rebuilt = { ...mutated };
    delete rebuilt.inventory_sha256;
    mutated.inventory_sha256 = sha256(stableStringify(rebuilt));
    return mutated;
  };
  const refuses = (mutate, pattern) => {
    const broken = copy();
    mutate(broken);
    assert.throws(() => verifyRecord(broken), pattern);
  };

  refuses((broken) => { broken.schema_version = "usd-25f-central-inventory-v1"; }, /unexpected schema/);
  refuses((broken) => { broken.factors.pop(); }, /24 factors, expected 25/);
  refuses((broken) => { broken.factors[0].storage_state = "stored_everything"; }, /unknown state/);
  refuses((broken) => { broken.factors[0].requirement_ids = []; }, /has no requirement/);
  refuses((broken) => { broken.authorised_gaps = [{ chain: "F23" }]; }, /unauthorised gap/);
  refuses((broken) => { broken.authorisation.authorised_collections = ["F23"]; }, /authorised without an owner decision/);
  refuses((broken) => { broken.factors[0].linked_series[0].relationship = "close_enough"; }, /unknown relationship/);
  refuses((broken) => { broken.factors[0].linked_series[0].stored = null; }, /which storage does not hold/);
  refuses((broken) => { broken.factor_summary.distinct_required_variables += 1; }, /distinct-variable count/);
  refuses((broken) => { broken.storage.gatherer.source_observations.clock_verified.push("true"); }, /clock-verified/);
  refuses((broken) => { broken.first_slice.reconciliation.all_ok = false; }, /do not reconcile/);
  refuses((broken) => { broken.inventory_sha256 = "0".repeat(64); }, /digest does not match/);
  refuses((broken) => { broken.authorisation.statement = undefined; }, /does not survive a JSON round trip/);

  // An absent factor that quietly links an eligible series is the failure the H1-era inventory made.
  refuses((broken) => {
    const factor = broken.factors.find((entry) => entry.storage_state === "stored_identity_match");
    factor.storage_state = "absent";
  }, /absent but links an eligible stored series/);

  // A value smuggled in beside a correctly recomputed digest is still refused.
  const smuggled = copy();
  smuggled.storage.macro.series.vix_level.value = 17.42;
  assert.throws(() => verifyRecord(seal(smuggled)), /carries "value":/);
});

test("the builder refuses a snapshot or a decisions file that is not about this window", () => {
  withClone((root) => {
    editJson(root, inventory.SNAPSHOT_PATH, (snapshot) => { snapshot.assignment.model = "USD-L1-25F-H1-v0.1.0"; });
    assert.throws(() => build({ root }), /describes a different model/);
  });

  withClone((root) => {
    editJson(root, inventory.SNAPSHOT_PATH, (snapshot) => { snapshot.window.start = "2023-12-01"; });
    assert.throws(() => build({ root }), /covers 2023-12-01\.\.2026-11-30/);
  });

  withClone((root) => {
    const file = path.join(root, `${ASSIGNMENT}/09_COLLECTION_EXPANSION_DECISIONS.md`);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/\bD11\b/g, "DX11"), "utf8");
    assert.throws(() => build({ root }), /no row for D11/);
  });

  // The research register may only ever describe this assignment, this register of 25 chains, and no approval.
  withClone((root) => {
    editJson(root, inventory.RESEARCH_PATH, (research) => { research.approval_state = "APPROVED"; });
    assert.throws(() => build({ root }), /may only be NOT_APPROVED/);
  });
  withClone((root) => {
    editJson(root, inventory.RESEARCH_PATH, (research) => { research.factors.pop(); });
    assert.throws(() => build({ root }), /does not match the register's 25 chains/);
  });
  withClone((root) => {
    editJson(root, inventory.RESEARCH_PATH, (research) => {
      const target = research.factors.find((factor) => factor.code === "F1");
      target.stage = "believed";
    });
    assert.throws(() => build({ root }), /unknown stage/);
  });
});

// The checklist feed a dashboard paints: colour per component and per factor, derived from stored counts,
// sealed versions and the committed source-research register. The point of the test is the negative one - a
// collected component never makes the factor ready, a research stage never makes it collected, and no factor
// is reported ready while the other declared variables are absent.
test("the checklist feed reports the DGS2 component collected, research amber, and no factor ready", () => {
  const progress = record.collection_progress;
  const research = readJson(inventory.RESEARCH_PATH);
  assert.equal(progress.schema_version, "usd-25f-collection-progress-v2");
  assert.equal(progress.components.length, 1);
  const [dgs2] = progress.components;
  assert.equal(dgs2.series_key, "DGS2");
  assert.equal(dgs2.dataset_version, 6);
  assert.equal(dgs2.status, "collected");
  assert.equal(dgs2.rag, "green");
  assert.equal(dgs2.sessions_stored, 521);
  assert.equal(dgs2.sessions_requested, 521);
  assert.equal(dgs2.sessions_with_a_computed_change, 521);
  assert.deepEqual(dgs2.collects_for, ["CH-F2", "CH-F3", "CH-F18", "CH-F21"]);
  for (const id of dgs2.collects_for) {
    assert.ok(register.requirements.some((requirement) => requirement.id === id), `${id} must exist in the register`);
  }

  assert.equal(progress.factors.length, record.factors.length);
  assert.equal(progress.summary.ready, 0);
  const active = ["partial", "checking_access", "source_candidate_found", "collecting"];
  const researchByCode = new Map(research.factors.map((factor) => [factor.code, factor]));
  for (const row of progress.factors) {
    assert.equal(row.ready, false, `${row.code} must not be reported ready`);
    assert.ok(["collected", "in_progress", "not_started"].includes(row.status), `${row.code} has an unknown status`);
    // The colour follows the storage status and the research stage together, and says which one applied.
    const expected = row.status === "collected" ? "green" : row.status === "in_progress" || active.includes(row.research_stage) ? "amber" : "red";
    assert.equal(row.rag, expected, `${row.code} colour must follow its status and research stage`);
    if (row.rag === "amber" && row.status === "not_started") assert.match(row.rag_reason, /source research is at/);
    if (row.rag === "red") assert.match(row.rag_reason, /no source route is under research/);
    assert.match(row.why_not_ready, /readiness needs every variable/);
    // The research fields are quoted from the register, never invented here.
    const source = researchByCode.get(row.code);
    assert.ok(source, `${row.code} must exist in the research register`);
    assert.equal(row.research_stage, source.stage);
    assert.deepEqual(row.source_route_ids, source.route_ids);
    assert.equal(row.blocking_action, source.blocking_action);
    assert.deepEqual(row.next_step_owner, source.next_step_owner);
    assert.equal(row.research_rag, research.stage_vocabulary[source.stage].rag);
    assert.equal(row.model_decision_open, Boolean(source.model_decision_open));
    // Amber means research or a collected component; it never means ready, and it never means permitted.
    assert.notEqual(row.rag, "green", `${row.code} may not be green`);
  }
  // The four factors whose requirement names DGS2 say so, and are amber rather than green.
  const servesDgs2 = progress.factors.filter((row) => row.dgs2_component.startsWith("collected"));
  for (const code of ["F2", "F3", "F18", "F21"]) {
    const row = progress.factors.find((entry) => entry.code === code);
    assert.ok(row, `${code} must be in the feed`);
    assert.ok(servesDgs2.includes(row), `${code} reads DGS2 and must say its component is collected`);
    assert.equal(row.status, "in_progress");
    assert.equal(row.rag, "amber");
  }
  // A factor with nothing collected stays red, and a factor that is collected is never green here.
  assert.equal(progress.factors.filter((row) => row.status === "collected").length, 0);
  assert.equal(progress.factors.filter((row) => row.status === "not_started").length, progress.summary.not_started);
  assert.ok(progress.summary.not_started > 0, "some factors have nothing collected");
  assert.equal(progress.summary.painted_amber + progress.summary.painted_red, progress.factors.length);
  assert.equal(progress.summary.painted_amber, progress.factors.filter((row) => row.rag === "amber").length);
  assert.equal(progress.summary.painted_red, progress.factors.filter((row) => row.rag === "red").length);

  // The register behind the colour is carried with its own state, its clocks and its corrections.
  const block = progress.source_research;
  assert.equal(block.register, inventory.RESEARCH_PATH);
  assert.equal(block.approval_state, "NOT_APPROVED");
  assert.equal(record.inputs.source_research.path, inventory.RESEARCH_PATH);
  assert.equal(record.inputs.source_research.sha256, sha256(canonicalText(readText(inventory.RESEARCH_PATH)).replace(/^\uFEFF/, "")));
  const routeStages = research.routes.reduce((counts, route) => ({ ...counts, [route.stage]: (counts[route.stage] || 0) + 1 }), {});
  assert.deepEqual(block.route_stages, routeStages);
  assert.equal(Object.values(block.route_stages).reduce((total, count) => total + count, 0), research.routes.length);
  assert.equal(Object.values(block.factor_stages).reduce((total, count) => total + count, 0), 25);
  assert.deepEqual(block.open_model_decisions.map((clock) => clock.id), research.clocks.map((clock) => clock.id));
  assert.ok(block.open_model_decisions.every((clock) => clock.state === "open"), "every model clock stays open");
  assert.deepEqual(block.corrections_recorded, research.corrections.map((correction) => correction.id));
  assert.equal(block.permissions.fred_api_state, research.permissions.fred_api.state);
  assert.match(block.permissions.note, /not a permission/i);

  assert.equal(progress.collection_gaps.length, record.collection_gaps.length);
  for (const gap of progress.collection_gaps) {
    assert.equal(gap.status, "not_started", `${gap.chain} is not being collected`);
    assert.equal(gap.rag, "red", `${gap.chain} stays unauthorised whatever its research stage`);
    assert.equal(gap.authorised_to_collect, false);
    assert.ok(gap.source_routes.length > 0, `${gap.chain} must name the routes under research`);
    for (const route of gap.source_routes) assert.ok(research.routes.some((entry) => entry.id === route.id));
  }
  assert.match(inventory.matrix(record), /## 3a\. Collection progress \(checklist feed\)/);
  assert.match(inventory.matrix(record), /approval state NOT_APPROVED/);
});

