"use strict";

// Three collection records made on 2026-12-05, held to the artefacts they describe: the gold and scoring
// reference (D-4, D-5), the outcome-tape fetch (D-10), the release-calendar probes (D-3), and the package
// identity reconciliation (Q8-Q10). They read files only; nothing here collects, publishes or rewrites anything.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const read = (relative) => require(path.join(ROOT, relative));
const text = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");

const gold = read("data/usd-layer1-inputs/gold-and-scoring-reference-v1.json");
const calendar = read("data/usd-layer1-backtester/release-calendar-collection-v1.json");
const front = read("data/usd-layer1-backtester/gatherer/front.v3.json");
const assignment = read("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const status = read("data/usd-layer1-inputs/gatherer-status-v2.json");
const eventCalendar = read("data/usd-layer1-backtester/event-calendar-v1.json");
const run = read("data/usd-layer1-backtester/run-v1.json");
const FETCH_RECORD = "data/usd-layer1-backtester/h1-v1/oanda-outcome-tape-fetch-2026-12-05T16-44-37-234Z.json";

test("gold is carried as a labelled F6 proxy and never as the LBMA auction", () => {
  const input = gold.f6_gold_input;
  assert.equal(input.labels.status, "PROPOSED_F6_INPUT");
  assert.equal(input.labels.proxy, true);
  assert.equal(input.labels.is_lbma_auction, false);
  assert.deepEqual(input.labels.interchangeable_with, []);
  assert.match(input.labels.required_label_on_every_output, /not the LBMA Gold Price PM auction/);
  assert.match(input.not_the_h1_gold_input, /specification change, not a data acquisition/);
  assert.ok(gold.research_basis_for_gold.length >= 3);
});

test("the dollar reference separates the intended ICE DXY from the broker proxy in every label", () => {
  const reference = gold.dollar_scoring_reference;
  assert.equal(reference.intended.id, "ice_dxy_0500_fixing");
  assert.equal(reference.intended.held, false);
  assert.equal(reference.intended.status, "INTENDED_NOT_HELD");
  assert.equal(reference.currently_measured_proxy.is_official_cash_dxy, false);
  // The proxy description is the run's own, not a second opinion about it.
  const instrument = run.tests.dxy_direction_broker_cfd.instrument;
  assert.equal(reference.currently_measured_proxy.rows, instrument.rows);
  assert.equal(reference.currently_measured_proxy.first_bar, instrument.first_bar);
  assert.equal(reference.currently_measured_proxy.last_bar, instrument.last_bar);
  assert.equal(reference.currently_measured_proxy.flat_band_pct, instrument.flat_band_pct);
  assert.notEqual(reference.separation_rule.proxy_result_label, reference.separation_rule.official_result_label);
  assert.match(reference.separation_rule.rule, /never reported as an ICE_DXY result/);
});

test("both paid routes are flagged before purchase and neither spends", () => {
  const routes = gold.dollar_scoring_reference.paid_access_to_flag_before_purchase;
  assert.equal(routes.length, 2);
  for (const route of routes) {
    assert.equal(route.decision, "FLAG_BEFORE_PURCHASE");
    assert.equal(route.spend_authorised, false);
    assert.match(route.cost, /UNCONFIRMED/);
  }
  assert.deepEqual(
    routes.map((route) => route.route).sort(),
    ["ICE DXY official fixing history", "LBMA Gold Price PM history via an IBA licence"]
  );
});

test("the outcome-tape fetch covers the 35 sessions at both boundaries and keeps the period", () => {
  const record = read(FETCH_RECORD);
  assert.equal(record.requested_window.in_scope_sessions, 35);
  assert.match(record.requested_window.period_preserved, /521 session starts, unchanged and not shortened/);
  assert.equal(record.sessions_with_a_start_candle, 35);
  assert.equal(record.sessions_with_an_end_candle, 27);
  assert.equal(record.sessions_with_both_boundaries, 27);
  assert.equal(record.sessions.length, 35);
  assert.equal(record.sessions[0].session_start_london, "2026-10-13");
  assert.equal(record.sessions[34].session_start_london, "2026-11-30");
  const xau = record.instruments.find((entry) => entry.instrument === "XAU_USD");
  assert.ok(xau.rows_appended > 700);
  assert.match(xau.first_appended_at_utc, /^2026-10-14T00:00:00/);
  assert.match(xau.last_appended_at_utc, /^2026-12-01T04:00:00/);
  assert.match(record.read_only, /no account, no order, no position/);
  // The committed record must agree with the gold reference's coverage block.
  assert.equal(gold.f6_gold_input.coverage_now.record, FETCH_RECORD);
  assert.equal(gold.f6_gold_input.coverage_now.start_boundaries_with_a_candle, 35);
});

test("the release-calendar probes stage no row and never claim a pre-cutoff vintage from a live page", () => {
  assert.equal(calendar.status, "PROBED_NO_ROWS_STAGED");
  assert.equal(calendar.events, undefined, "a row was staged from a live schedule page");
  assert.equal(calendar.sources.length, 4);
  for (const source of calendar.sources) {
    assert.equal(source.http_status, 200);
    assert.equal(source.machine_readable_rows, 0);
    assert.ok(source.establishes && source.does_not_establish);
  }
  assert.equal(calendar.already_staged.file, "data/usd-layer1-backtester/event-calendar-v1.json");
  assert.equal(eventCalendar.status, "partial_staged");
  assert.deepEqual(eventCalendar.scope.staged_types, ["fomc_statement"]);
  assert.match(calendar.what_was_known_before_the_cutoff.rule, /never the schedule then/);
  assert.match(calendar.what_was_known_before_the_cutoff.schedule_changes, /never overwritten/);
  assert.equal(calendar.next_collection_milestone.id, "release-calendar-vintage-archive");
  assert.ok(calendar.findings.some((line) => /[Bb]and 5 .* unreachable/.test(line)));
});

test("the published ids are the six storage holds; the run record's six are carried as superseded", () => {
  const controller = front.records.map((record) => record.package.content_sha256);
  const controllerIds = front.records.map((record) => record.package.package_id);
  const manifestRows = assignment.runtime_evidence.manifest.packages.rows;
  const manifest = manifestRows.map((row) => row.sha256);
  const manifestIds = manifestRows.map((row) => row.package_id);
  const sealed = read("data/usd-layer1-backtester/gatherer/front.v3.seal.json");
  const series = status.coverage.series.find((entry) => entry.series === "DGS2");
  assert.equal(controller.length, 6);
  assert.equal(manifest.length, 6);
  // The published set is the storage read, and it is the controller artefact's set, digests included.
  assert.equal(series.package_ids_source, "storage_read");
  assert.deepEqual(series.package_ids, controllerIds);
  assert.deepEqual(series.package_ids, sealed.storage.identities.map((row) => row.package_id));
  assert.deepEqual(sealed.storage.identities.map((row) => row.content_sha256), controller);
  // The run record's set is named in full and published nowhere.
  assert.deepEqual(series.superseded_package_ids, manifestIds);
  assert.deepEqual(series.package_ids.filter((id) => manifestIds.includes(id)), []);
  const overlap = controller.filter((digest) => manifest.includes(digest));
  assert.deepEqual(overlap, [], "the two identity sets now intersect; re-read storage before trusting this test");
  // The status says which record its ids came from, so the coverage list cannot be read without it.
  assert.equal(status.package_identity.storage.source, "supabase:data_gatherer_current_session_packages");
  assert.equal(status.package_identity.storage.set_sha256, sealed.storage.set_sha256);
  assert.equal(status.package_identity.run_record.status, "SUPERSEDED_NOT_STORAGE");
  assert.equal(status.package_identity.run_record.overlap, 0);
  assert.equal(front.dataset.dataset_version, 3);
  assert.equal(assignment.runtime_evidence.manifest.dataset_version, 3);
  // Every digest in either set appears in the reconciliation note, so the note names what it judges.
  const note = text("docs/research/usd-session/v2/PACKAGE_IDENTITY_RECONCILIATION_20261205.md");
  for (const digest of [...controller, ...manifest]) assert.ok(note.includes(digest), `the note omits ${digest}`);
  assert.match(note, /Storage and the controller record agree on \*\*6 of 6\*\* identities/);
  assert.match(note, /This checkout is stale \| \*\*No\.\*\*/);
});

test("records_with_a_value: 0 counts an uncomputable transform, not missing or withheld data", () => {
  assert.equal(front.dataset.records_with_a_value, 0);
  assert.equal(front.records.length, 6);
  for (const record of front.records) {
    assert.equal(typeof record.stored_level.value, "number", `${record.session_date} stores no level`);
    assert.equal(record.package.value_present, true);
    assert.equal(record.value, null);
    assert.match(record.value_absent_reason, /required by the declared/);
  }
  const note = text("docs/research/usd-session/v2/PACKAGE_IDENTITY_RECONCILIATION_20261205.md");
  assert.match(note, /not missing engine data and not a value\s+withheld from publication/);
});

test("declared and verified publication clocks are never conflated in the artefacts that report them", () => {
  const availability = read("data/usd-layer1-backtester/input-retrieval-v1.json").models.challenger.availability;
  assert.equal(availability.keys.contemporaneous_capture, 0);
  assert.equal(availability.keys.published_before_cutoff, 6224);
  assert.equal(availability.publication_clocks.verified, 2070);
  assert.equal(availability.publication_clocks.declared_only, 4154);
  assert.equal(availability.state, "historical_availability_supported");
  const note = text("docs/research/usd-session/v2/PACKAGE_IDENTITY_RECONCILIATION_20261205.md");
  assert.match(note, /4,154 declared-clock values are \*\*not\*\* verified/);
  const review = read("data/usd-layer1-inputs/units-and-operands-v2-review.json");
  const claimedVerified = review.inputs.filter((input) => input.timing.category === "verified");
  assert.deepEqual(claimedVerified.map((input) => input.key).sort(), [
    "broad_dollar_d1_pct",
    "broad_dollar_d5_pct",
    "usdchf_d1_pct",
    "usdjpy_d1_pct"
  ]);
});
