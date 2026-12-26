"use strict";

// The USD 25-factor collection feed, held to the evidence it cites.
//
// The feed exists because three different things were being read as one: a source route answering, a dataset
// being stored, and the engine having loaded it. These tests keep them apart, keep a verified access route
// from turning a factor green, keep one packaged component from satisfying a factor or a requirement, keep a
// rejected route from being called "unavailable", and keep the feed bound to the backtest it describes.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const FEED_PATH = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
const feed = read(FEED_PATH);
const audit = read("docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/provider-subscription-audit-20261207.json");
const inventory = read("docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/inventory/usd-25f-central-inventory.json");
const register = read("docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json");
const statusExport = read("automation/n8n/data-gatherer-dgs2-status-export.v1.json");
const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
const builder = require("../scripts/build_usd_25f_collection_feed.js");

test("the feed is bound to one backtest and reproduces from the committed evidence", () => {
  assert.equal(feed.schema_version, builder.SCHEMA_VERSION);
  assert.equal(feed.backtest.asset, "USD");
  assert.equal(feed.backtest.id, "usd-25-factor-research");
  assert.equal(feed.backtest.assignment.id, "usd-l1-london-pit-conditional");
  assert.equal(feed.backtest.assignment.version, "v0.1.2");
  assert.equal(feed.backtest.window.sessions, 521);
  assert.equal(feed.backtest.factors, 25);
  assert.equal(feed.backtest.requirements, 62);
  assert.deepEqual(builder.build(), feed, "the committed feed is not what a fresh build produces");
});

test("every factor row carries the input, the source, the access, the coverage, the engine state and an owner", () => {
  assert.equal(feed.factors.length, 25);
  const codes = feed.factors.map((row) => row.code);
  assert.deepEqual(codes.slice().sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))), codes, "rows are not in factor order");
  assert.equal(new Set(codes).size, 25);
  for (const row of feed.factors) {
    assert.ok(Array.isArray(row.required_input), `${row.code} required_input is not a list`);
    if (row.storage_state !== "no_own_series") {
      assert.ok(row.required_input.length, `${row.code} declares no required input`);
    }
    assert.ok(row.declared_source && row.declared_source.label, `${row.code} names no source`);
    assert.ok(row.access && ["grey", "amber", "red", "green"].includes(row.access.rag), `${row.code} access has no colour`);
    assert.ok(row.access.word, `${row.code} access has no word`);
    assert.ok(row.collection && typeof row.collection.words === "string", `${row.code} collection has no sentence`);
    assert.equal(row.engine_input && row.engine_input.state, "not_loaded", `${row.code} claims an engine input`);
    assert.ok(Array.isArray(row.owner) && row.owner.length, `${row.code} names no owner`);
    assert.ok(typeof row.next_action === "string" && row.next_action.length, `${row.code} names no next action`);
  }
});


test("a candidate in hand is reported as progress, and only an absent candidate reads as unidentified", () => {
  // Every factor carries the block, so the page never has to infer a candidate from a stage word alone.
  for (const row of feed.factors) {
    const block = row.investigation;
    assert.ok(block, `${row.code} carries no investigation block`);
    assert.ok(["evidenced_candidate", "named_candidate", "none"].includes(block.state), `${row.code} has an unknown investigation state`);
    if (block.state === "none") {
      assert.equal(block.candidate, null, `${row.code} claims no candidate but names one`);
      assert.equal(block.blocker, null, `${row.code} names no candidate but carries a blocker`);
    } else {
      assert.ok(block.candidate, `${row.code} reports an investigation with no candidate named`);
      assert.ok(block.evidence, `${row.code} reports an investigation with no evidence sentence`);
      assert.equal(block.blocker, row.next_action, `${row.code} prints a blocker that is not its own next action`);
    }
  }
  // The one genuinely unidentified case: no entitlement is held and no enquiry is authorised, so no candidate
  // identity is on record and the page may paint grey. A broad-dollar substitute does not fill this label.
  for (const code of ["F11", "F12", "F13"]) {
    const row = feed.factors.find((entry) => entry.code === code);
    assert.equal(row.investigation.state, "none", `${code} claims a candidate for the ICE DXY label`);
    assert.equal(row.investigation.candidate, null);
  }
  // The credit factor is the case the word exists for: a named identity with held prints, no storage right and
  // no working route. It is progress, not an identification.
  const credit = feed.factors.find((entry) => entry.code === "F22");
  assert.equal(credit.investigation.state, "evidenced_candidate");
  assert.match(credit.investigation.candidate, /BAMLH0A0HYM2/);
  // F5 declares h10_broad_dollar in the contract itself (H.10 / DTWEXBGS, memo row 1 BROAD), and the register's
  // CH-F5 names DTWEXBGS as this factor's own series, explicitly not the ICE DXY cash index. So the captured H.10
  // package is not a substitute for another instrument: it is the series the factor asks for, and the candidate
  // is evidenced rather than merely named. The row still says what is open - the release clock, and any
  // entitlement to the ICE DXY label the factor is named after.
  const dollar = feed.factors.find((entry) => entry.code === "F5");
  assert.equal(dollar.investigation.state, "evidenced_candidate");
  assert.match(dollar.investigation.candidate, /H\.10 broad dollar index/);
  assert.match(dollar.investigation.candidate, /not the ICE DXY cash index/);
  assert.match(dollar.investigation.evidence, /release clock/);
  // No factor is ready, and a candidate never turns an engine input on.
  assert.equal(feed.factors.filter((row) => row.investigation.state !== "none").length > 0, true);
  for (const row of feed.factors) {
    assert.equal(row.engine_input.state, "not_loaded", `${row.code} claims an engine input`);
  }
});

test("the card's Source words are the ledger's state table, and a feed candidate is never painted green", () => {
  // Walked rather than addressed by path: the block sits inside the manifest's node tree, and a test that
  // hard-codes its depth would pass while reading nothing.
  const found = [];
  (function walk(node) {
    if (!node || typeof node !== "object") { return; }
    if (node.source_words && node.source_words.states) { found.push(node); return; }
    for (const value of Object.values(node)) { walk(value); }
  })(manifest);
  assert.equal(found.length, 1, `expected one block declaring the Source words, found ${found.length}`);
  const words = found[0].source_words;
  // This card is counted on the ledger, so its words are ledger states: the old amber list of feed access states
  // is gone from the manifest, and no row can be painted off a route stage or an investigation block.
  assert.equal(/in_progress_states/.test(JSON.stringify(manifest)), false,
    "the manifest still carries the feed's access-state amber list");
  const states = Object.entries(words.states);
  assert.equal(states.length, 15);
  assert.deepEqual(states.filter(([, word]) => word === "in_progress").map(([state]) => state).sort(),
    ["derived_model_binding_open", "specific_positioning_candidate_verified_variable_open"]);
  assert.deepEqual(states.filter(([, word]) => word === "not_identified").map(([state]) => state).sort(),
    ["internal_ledger_model_binding_open", "raw_source_variant_conflict"]);
  // The two overrides are load-bearing: F6 and F7 each stand on a ledger state the table would read as
  // identified, and the refusal and the missing source are what hold them at the negative word.
  const ledger = read("data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json");
  const byCode = Object.fromEntries(ledger.ledger.factors.map((factor) => [factor.factor_id, factor]));
  assert.equal(words.states[byCode.F6.source_access_state], "identified");
  assert.equal(words.states[byCode.F7.source_access_state], "identified");
  assert.equal(words.refused_by_the_executable, "not_identified");
  assert.equal(words.no_source_at_the_cutoff, "not_identified");
  assert.equal(words.in_progress, "In progress");
  assert.notEqual(words.in_progress, words.identified);
  // The three DXY labels the feed calls unidentified are the conflict rows here: the ledger records two raw
  // variants and none chosen, so the negative word is exercised on rows that really exist.
  for (const code of ["F11", "F12", "F13"]) {
    assert.equal(words.states[byCode[code].source_access_state], "not_identified", `${code} no longer reads as unidentified`);
    assert.equal(feed.factors.find((row) => row.code === code).investigation.state, "none");
  }
  // The feed's own candidates are still there and still amber on the feed's own card; this card reads their
  // ledger states instead, so F16 keeps the amber word for its open binding, and no candidate turns an engine
  // input on.
  const candidates = feed.factors.filter((row) => row.investigation.state !== "none");
  assert.ok(candidates.length > 0);
  assert.equal(words.states[byCode.F16.source_access_state], "in_progress");
  for (const row of candidates) {
    assert.equal(row.engine_input.state, "not_loaded", `${row.code} claims an engine input off a candidate`);
  }
});

test("DGS2 is stored for 521 of 521 sessions and the engine still has not loaded it", () => {
  const storage = feed.stages.storage;
  assert.equal(storage.sessions.requested, 521);
  assert.equal(storage.sessions.stored, 521);
  assert.equal(storage.sessions.first, "2024-12-02");
  assert.equal(storage.sessions.last, "2026-11-30");
  assert.equal(storage.dataset.version, 6);
  assert.equal(storage.dataset.packages, statusExport.dataset.package_count);
  assert.equal(storage.dataset.identity_sha256, statusExport.dataset.identity_sha256);
  assert.equal(storage.dataset.seal_file, statusExport.dataset.seal_file);
  assert.equal(feed.stages.export.records, 521);
  assert.equal(feed.stages.export.committed, false);
  // The stage that matters: stored and exported is not loaded.
  assert.equal(feed.stages.engine.loaded_export, false);
  assert.equal(feed.stages.engine.state, "not_loaded");
  assert.equal(feed.stages.engine.rag, "grey");
  assert.match(feed.stages.engine.words, /No run of the selected model has loaded the export/);
  // The panel's own path is quoted separately, so the two versions are never merged into one.
  assert.equal(feed.stages.engine.panel_path.dataset_version, "3");
  assert.equal(feed.stages.engine.panel_path.sessions_packaged, 6);
  // Presence is not the cutoff.
  assert.equal(storage.sessions.clock_verified, 0);
  assert.match(storage.not_verified[0], /0 of 521 stored sessions carry clock_verified true/);
});

test("no factor and no requirement is ready, and one packaged component is not a satisfied factor", () => {
  assert.equal(feed.summary.factors.total, 25);
  assert.equal(feed.summary.factors.ready, 0);
  assert.equal(feed.summary.factors.collected, 0);
  assert.equal(feed.summary.requirements.total, register.requirements.length);
  assert.equal(feed.summary.requirements.ready, 0);
  const dgs2 = feed.factors.find((row) => row.code === "F2");
  assert.equal(dgs2.collection.packaged_sessions, 521);
  assert.equal(dgs2.collection.state, "partial", "a packaged component must not read as a collected factor");
  assert.match(dgs2.collection.words, /packaged component does not satisfy it/);
  assert.equal(dgs2.engine_input.state, "not_loaded");
  // A factor with one leg packaged and another missing is partial and says which leg is missing.
  const spread = feed.factors.find((row) => row.code === "F3");
  assert.equal(spread.collection.packaged_sessions, 521);
  assert.equal(spread.collection.state, "partial");
  assert.match(spread.collection.words, /other declared series/);
});

test("the German leg is access-tested, its source decision is recorded, and its clock stays unverified", () => {
  const germanSample = read(
    "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/bundesbank-german-2y-convention-sample.json"
  );
  const record = read(
    "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/bundesbank-german-2y-collection-record-20261207.json"
  );
  // Access tested: the endpoint answered with the requested sample. Nothing more.
  const route = feed.routes.find((entry) => entry.id === "S5");
  assert.equal(route.access.tested, true);
  assert.equal(route.access.answered, true);
  assert.equal(route.access.requested_sample_returned, true);
  assert.equal(route.access.source_accepted, false, "an answered sample is not an accepted source");
  assert.equal(route.access.stage.state, "access_verified_clock_unverified");
  assert.match(route.access.stage.word, /publication clock unverified/);
  assert.match(route.access.evidence, /bundesbank-german-2y-collection-record-20261207\.json#decision\.status$/);
  assert.match(route.access.source_words, /ZST is a zero-coupon spot/);
  assert.match(route.access.source_words, /ZAR is an annual-coupon derived yield/);
  // The convention sample still records what the bounded probe found, and points at the later record.
  assert.equal(germanSample.status, "ACCESS_TESTED_CONVENTION_DECISION_OPEN");
  assert.match(germanSample.convention_check.verdict, /neither Bundesbank series is a semi-annual par constant-maturity benchmark/);
  assert.equal(germanSample.later_record.path.includes("bundesbank-german-2y-collection-record-20261207.json"), true);
  assert.match(germanSample.later_record.what_changed, /D6/);
  for (const label of ["window_start", "latest_served"]) {
    for (const id of ["ZST", "ZAR"]) {
      const fetched = germanSample.samples[label].fetched[id];
      assert.equal(fetched.http_status, 200, `${label} ${id} did not answer`);
      assert.match(fetched.sha256, /^[0-9a-f]{64}$/);
      assert.ok(fetched.observations.some((row) => Number.isFinite(row.value)), `${label} ${id} carried no value`);
    }
    assert.ok(germanSample.samples[label].aligned.length > 0, `${label} has no aligned dates`);
  }
  assert.ok(germanSample.aligned_summary.max_difference_bp > 0 && germanSample.aligned_summary.min_difference_bp < 0,
    "the two series are meant to be measured apart, not assumed to differ by a fixed amount");

  // The collection record is the measured position, and the feed's numbers come from it rather than from memory.
  assert.equal(record.decision.status, "DECIDED_ZAR");
  assert.equal(record.leg_position.rows_under_the_key, record.leg_position.current_rows + record.leg_position.superseded_rows);
  assert.equal(record.leg_position.current_rows, record.leg_position.distinct_dates,
    "every current row must sit on its own date once the placeholders are superseded");
  assert.equal(record.supersession.rows.length, record.supersession.rows_marked);
  assert.equal(record.supersession.rows_deleted, 0);
  assert.equal(record.coverage.session_join.sessions_usable_within_five_business_days, record.coverage.requested.session_starts);
  assert.equal(record.coverage.session_join.remaining_gaps, 0);

  // F3 carries both legs, and the German leg's stored numbers are the record's own.
  const f3 = feed.factors.find((entry) => entry.code === "F3");
  assert.deepEqual(f3.legs.map((leg) => leg.series_key), ["us_2y_yield", "de_2y_yield"]);
  const german = f3.legs.find((leg) => leg.series_key === "de_2y_yield");
  assert.equal(german.packaged, false);
  assert.equal(german.stored.rows, record.leg_position.rows_under_the_key);
  assert.equal(german.stored.distinct_dates, record.leg_position.distinct_dates);
  assert.equal(german.stored.duplicate_dates, 21);
  assert.equal(german.stored.rows, german.stored.distinct_dates + german.stored.duplicate_dates,
    "the duplicate count must be the difference between rows and distinct dates, not a separate number");
  assert.match(german.note, /kept and marked superseded/);
  assert.match(german.stored_source, /measured from historical_macro_series/);
  assert.match(route.collection.words, /521 of 521 requested session starts/);
  assert.match(route.collection.words, /0 sessions missing/);
  assert.equal(route.collection.state, "collected");

  // The decision is recorded, names its series, and does not settle the clock or the rights.
  assert.equal(f3.decision.id, "D6");
  assert.equal(f3.decision.status, "decided");
  assert.equal(f3.decision.decided_on, "2026-12-07");
  assert.equal(f3.decision.decided_series, "BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A");
  assert.equal(f3.decision.recommendation, "ZAR", "the recommendation stays a recommendation beside the decision");
  assert.ok(f3.decision.options.some((option) => /ZST/.test(option)));
  assert.ok(f3.decision.options.some((option) => /Schatz ISIN/.test(option)));
  assert.match(f3.decision.convention_preserved, /not converted/);
  assert.ok(f3.decision.does_not_settle.some((entry) => /publication clock/.test(entry)));
  assert.equal(f3.open_model_decision, false, "a decided source-selection question is no longer open");
  assert.match(f3.next_action, /F3-CLOCK/);
  assert.match(f3.next_action, /per-release publication instant/);
  // The decided identity replaces the inventory's pre-decision label, and the substitution says so.
  assert.equal(f3.required_input[1], "German 2Y series: Bundesbank BBSIS ZAR 2.0-year derived yield, annual coupon (decided by D6 on 2026-12-07)");
  assert.equal(f3.required_input_source.replaced, "German 2Y series (unresolved instrument)");
  assert.match(f3.required_input_source.why, /inventory/);
  assert.equal(f3.declared_source.confirmed, false, "a tested German leg does not confirm the factor's source");
  assert.match(f3.access.words, /The factor's legs are not in the same state/);
  assert.match(f3.access.words, /Deutsche Bundesbank/);
  // No factor becomes ready, and no requirement, because one leg was collected.
  assert.equal(feed.summary.factors.ready, 0);
  assert.equal(feed.summary.requirements.ready, 0);
});

test("the summary keeps four denominators apart and never adds them", () => {
  const summary = feed.summary;
  assert.match(summary.denominators, /never added together/);
  assert.match(summary.routes.note, /not a count of factors/);
  assert.match(summary.requirements.note, /different denominator/);
  assert.equal(summary.routes.total, feed.routes.length);
  assert.equal(summary.factors.total, feed.factors.length);
  assert.equal(summary.requirements.total, register.requirements.length);
  assert.equal(summary.sessions.requested, 521);
  assert.equal(summary.sessions.stored, 521);
  assert.equal(summary.sessions.engine_loaded, 0);
});

test("each route's verdict is the audit's own, and a rejected route keeps its explanation", () => {
  const byId = {};
  feed.routes.forEach((route) => { byId[route.id] = route; });
  assert.equal(byId.S1.access.verdict, audit.fred_alfred.verdict);
  assert.equal(byId.S6.access.verdict, audit.oanda.verdict);
  assert.equal(byId.S6b.access.verdict, audit.alpha_vantage.verdict);
  assert.equal(byId.S10.access.verdict, audit.rapidapi_products[0].verdict);
  assert.equal(byId.S6b.access.stage.rag, "red");
  assert.match(byId.S6b.access.stage.words, /QQQ itself is not unavailable/);
  assert.match(byId.S6b.next_action, /Nasdaq-100 index route whose data rights are confirmed/);
  assert.match(byId.S6b.next_action, /OD-20261224-2/, "the route cites the approval that named the index");
  assert.equal(byId.S7.access.stage.rag, "red");
  assert.match(byId.S7.access.stage.words, /Access is not established/);
  assert.match(byId.S7.next_action, /OD-20261224-4/, "the ICE route carries the authorised no-cost enquiry");
  for (const route of feed.routes) {
    assert.ok(["grey", "amber", "red", "green"].includes(route.access.stage.rag), `${route.id} has no colour`);
    assert.ok(route.access.stage.words && route.access.stage.words.length > 20, `${route.id} carries no explanation`);
    assert.ok(route.next_action, `${route.id} names no next action`);
  }
});

test("the four states the brief named are the four the feed paints", () => {
  const f = (code) => feed.factors.find((row) => row.code === code);
  // Gold: access verified, instrument not accepted, collection not started.
  assert.equal(f("F6").access.state, "access_verified_identity_pending");
  assert.equal(f("F6").access.rag, "amber");
  assert.match(f("F6").access.words, /Historical access is verified/);
  assert.match(f("F6").access.words, /instrument acceptance is pending/);
  // Calendar: the product works, the schedule knowledge and the pre-release consensus are unverified.
  assert.equal(f("F23").access.state, "access_verified_calendar_unverified");
  assert.match(f("F23").access.words, /no schedule-vintage or reschedule record/);
  // Economic surprise: consensus fields available, pre-release consensus and first print unverified.
  assert.equal(f("F7").access.state, "access_verified_calendar_unverified");
  assert.match(f("F7").access.words, /Pre-release consensus and first-print history/);
  assert.deepEqual(f("F7").declared_source.routes, ["S10", "S11"]);
  // QQQ: the tested route is rejected, and the factor is not painted "unavailable".
  assert.equal(f("F10").access.state, "route_rejected");
  assert.equal(f("F10").access.rag, "red");
  assert.match(f("F10").access.words, /alternative route is needed/);
  assert.equal(f("F10").access.words.includes("QQQ is unavailable"), false);
  // ICE: access not established, red, with the blocker named.
  assert.equal(f("F12").access.state, "access_not_established");
  assert.equal(f("F12").access.rag, "red");
  // A factor with no route at all is grey, not amber.
  assert.equal(f("F17").access.rag, "grey");
});

test("a green access route never makes a factor ready, and the feed says so", () => {
  const green = feed.factors.filter((row) => row.access.rag === "green");
  for (const row of green) {
    assert.equal(row.engine_input.state, "not_loaded");
    assert.notEqual(row.collection.state, "collected");
  }
  const claims = feed.not_claimed.join(" ");
  assert.match(claims, /that one collected component satisfies a factor or a requirement/);
  assert.match(claims, /that the engine has loaded the export/);
  assert.match(claims, /collection approval for any factor/);
});

test("the manifest reads the feed only on the USD 25-factor backtest, as the earlier read it is", () => {
  const usd = manifest.build.assets.find((asset) => asset.id === "USD");
  const backtest = usd.backtests.find((entry) => entry.id === "usd-25-factor-research");
  assert.equal(backtest.requirements.artefacts.collection.path, FEED_PATH);
  assert.equal(backtest.requirements.artefacts.collection.label, "Collection feed (earlier read, dataset version 6)");
  // The feed is a quoted earlier read on this card, not its table: no presentation block of the feed's own rows
  // is left on the manifest, so no row here can be painted from a route stage or an investigation state.
  assert.equal(backtest.requirements.collection, undefined,
    "the card still draws the feed's own rows beside the ledger's");
  assert.deepEqual(backtest.requirements.columns, ["Factor name", "Source", "Engine input", "Responsible agent"]);
  assert.equal(JSON.stringify(backtest.requirements).includes("What is stored, exported and loaded"), false,
    "the manifest still names the feed card's title as a block of this model's requirements");
  // No other asset or backtest may name this feed: a selection cannot inherit another model's progress.
  const named = [];
  manifest.build.assets.forEach((asset) => {
    (asset.backtests || []).forEach((entry) => {
      const artefacts = (entry.requirements && entry.requirements.artefacts) || {};
      Object.values(artefacts).forEach((artefact) => {
        const artefactPath = typeof artefact === "string" ? artefact : artefact.path;
        if (artefactPath === FEED_PATH) named.push(`${asset.id}/${entry.id}`);
      });
    });
  });
  assert.deepEqual(named, ["USD/usd-25-factor-research"]);
});

test("no other selection carries the collection feed, so a backtest switch cannot inherit these states", () => {
  const withFeed = [];
  manifest.build.assets.forEach((asset) => {
    (asset.backtests || []).forEach((entry) => {
      const artefacts = (entry.requirements && entry.requirements.artefacts) || {};
      const names = Object.keys(artefacts);
      if (names.indexOf("collection") !== -1) withFeed.push(`${asset.id}/${entry.id}`);
      // Every other selection's artefact set is its own: no collection key, no collection block.
      if (`${asset.id}/${entry.id}` !== "USD/usd-25-factor-research") {
        assert.equal(names.indexOf("collection"), -1, `${asset.id}/${entry.id} names the collection feed`);
        assert.equal(entry.requirements && entry.requirements.collection, undefined,
          `${asset.id}/${entry.id} carries a collection presentation block`);
      }
    });
  });
  assert.deepEqual(withFeed, ["USD/usd-25-factor-research"]);
});

test("the feed's factor list is the inventory's, not a second one", () => {
  const inventoryCodes = inventory.factors.map((factor) => factor.code).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  assert.deepEqual(feed.factors.map((row) => row.code), inventoryCodes);
  for (const row of feed.factors) {
    const source = inventory.factors.find((factor) => factor.code === row.code);
    assert.equal(row.name, source.name);
    if (row.code === "F3") {
      // One label is decided, not the inventory's: the substitution is published with the reason.
      assert.equal(row.required_input_source.replaced, source.required_variables[1]);
      assert.deepEqual(row.required_input.slice(0, 1), source.required_variables.slice(0, 1));
      assert.deepEqual(row.required_input.slice(2), source.required_variables.slice(2));
      assert.notEqual(row.required_input[1], source.required_variables[1]);
      continue;
    }
    if (row.code === "F20") {
      // A second label is resolved rather than substituted: DFII5 stays the register's name, and the identity
      // behind it is published with its evidence. The inventory is left unrewritten, so the row's variable list
      // still matches it exactly and only the source record says what the label now means.
      assert.equal(row.required_input_source.replaced, "DFII5 (bare label, no series identity on record)");
      assert.deepEqual(row.required_input, source.required_variables);
      assert.match(row.required_input_source.with, /Daily Treasury Par Real Yield Curve Rates "5 YR"/);
      continue;
    }
    assert.deepEqual(row.required_input, source.required_variables);
    assert.equal(row.required_input_source, null);
  }
});

test("access tested is counted apart from source accepted, and the four words keep their own meaning", () => {
  const tested = feed.routes.filter((route) => route.access.tested === true);
  assert.deepEqual(feed.summary.routes.access_tested_ids, tested.map((route) => route.id));
  assert.equal(feed.summary.routes.access_tested, tested.length);
  // The two successful access tests the brief named are in the count, and so is FRED.
  for (const id of ["S1", "S5", "S6", "S10", "S11"]) {
    assert.ok(feed.summary.routes.access_tested_ids.includes(id), `${id} answered an access test but is not counted`);
  }
  // A tested route returned the requested sample; nothing is source-accepted while permissions are open.
  for (const route of tested) assert.equal(route.access.requested_sample_returned, true, `${route.id} is counted as tested without the requested sample`);
  assert.equal(feed.summary.routes.source_accepted, 0);
  assert.deepEqual(feed.summary.routes.source_accepted_ids, []);
  for (const route of feed.routes) {
    assert.equal(route.access.source_accepted, false, `${route.id} claims an accepted source`);
    assert.ok(route.access.source_words && route.access.source_words.startsWith("Not a source-accepted route:"), `${route.id} gives no reason`);
  }
  // Alpha Vantage answered without the requested sample: that is its own count, not an access test.
  const alpha = feed.routes.find((route) => route.id === "S6b");
  assert.equal(alpha.access.answered, true);
  assert.equal(alpha.access.tested, false);
  assert.equal(feed.summary.routes.answered_not_the_requested_sample, 1);
  // The counts partition the routes: tested + answered-only + untested === total.
  assert.equal(
    feed.summary.routes.access_tested + feed.summary.routes.answered_not_the_requested_sample + feed.summary.routes.no_access_test_recorded,
    feed.summary.routes.total
  );
  // The words themselves, so no surface can redefine one as another.
  assert.match(feed.vocabulary.access_tested.means, /endpoint returned the requested sample/);
  assert.match(feed.vocabulary.source_accepted.means, /suitability .* permissions/);
  assert.match(feed.vocabulary.collected.means, /every declared input .* every requested session/);
  assert.match(feed.vocabulary.engine_ready.means, /engine has loaded the export/);
  assert.equal(feed.summary.routes.note.includes("'Access tested' means"), true);
});

test("the feed publishes the current sealed position and keeps version 3 as labelled history", () => {
  const current = feed.dataset.current;
  assert.equal(current.version, 6);
  assert.equal(current.packages, 521);
  assert.equal(current.requested, 521);
  assert.equal(current.sealed_at_utc, statusExport.dataset.sealed_at_utc);
  assert.equal(current.identity_sha256, statusExport.dataset.identity_sha256);
  assert.equal(current.manifest_sha256, statusExport.dataset.manifest_sha256);
  assert.equal(current.clock_verified, 0);
  assert.equal(current.reading, "current");
  const history = feed.dataset.history;
  assert.equal(history.length, 1);
  assert.equal(history[0].version, 3);
  assert.equal(history[0].packages, 6);
  assert.equal(history[0].superseded_by, 6);
  assert.equal(history[0].reading, "historical");
  assert.equal(history[0].status_artefact, "data/usd-layer1-inputs/gatherer-status-v2.json");
  assert.match(history[0].rule, /never quoted as the current storage position/);
  // The panel's own status is quoted only as the earlier read, and the reconciliation says what is not standing.
  assert.equal(feed.stages.storage.panel_status.reading, "historical");
  assert.equal(feed.stages.storage.panel_status.sessions_packaged, 6);
  assert.equal(feed.stages.engine.panel_path.reading, "earlier");
  assert.match(feed.reconciliation.not_left_standing, /only six sessions are stored/);
  assert.match(feed.reconciliation.not_left_standing, /preserved as history/);
  assert.equal(feed.reconciliation.earlier_positions[0].sessions, 6);
});

test("a declared input with no identity on record is published on the factor that declares it", () => {
  // The page's green word is about identity, and it is asked of every input a requirement declares - not only of
  // the series the contract happens to list. One factor still declares a further input that has two competing
  // identities on record, so its row carries the gap instead of reading as identified from the legs it does carry.
  const withGap = feed.factors.filter((row) => row.identity_gap);
  assert.deepEqual(withGap.map((row) => row.code), ["F18"]);
  assert.deepEqual(feed.summary.factors.identity_gap_codes, ["F18"]);
  assert.equal(feed.summary.factors.with_an_identity_gap, 1);
  assert.deepEqual(feed.vocabulary.declared_input_identified.gaps_published, ["F18"]);

  for (const row of withGap) {
    const gap = row.identity_gap;
    // The gap names the requirement that declares the input, the input itself, and what is on record for it.
    const requirement = register.requirements.find((entry) => entry.id === gap.requirement);
    assert.ok(requirement, `${row.code} names ${gap.requirement}, which the register does not carry`);
    assert.ok(requirement.fields.includes(gap.declared_input), `${row.code}'s gap input is not the register's`);
    assert.equal(gap.requirement_status, requirement.status);
    assert.ok(row.required_input.includes(gap.declared_input), `${row.code}'s gap input is not its own declared input`);
    assert.ok(["two_identities_on_record", "no_identity_on_record"].includes(gap.state));
    assert.ok(gap.words.length > 120, `${row.code}'s gap carries no sentence of its own`);
    assert.match(gap.words, /not identified\.$/);
    assert.ok(gap.next_action.length, `${row.code}'s gap names no next action`);
    assert.match(gap.evidence, /requirements\.register\.json#requirements\.CH-F\d+\.fields$/);
    // The legs the gate is read beside are unchanged: the gap is published in addition to them, never instead.
    assert.ok(row.investigation && row.access, `${row.code} lost its investigation or access block`);
  }

  // F18's 3M leg has three published bases on record, two of them named by the register, and CH-F18 is UNRESOLVED.
  const front = feed.factors.find((row) => row.code === "F18");
  assert.equal(front.identity_gap.state, "two_identities_on_record");
  assert.equal(front.identity_gap.identities_on_record.length, 3);
  assert.match(front.identity_gap.words, /DGS3MO/);
  assert.match(front.identity_gap.words, /DTB3/);
  assert.match(front.identity_gap.words, /UNRESOLVED/);
  // The choice is published with its options and one recommendation, and the row's own decision block is it.
  const decision = front.identity_gap.decision;
  assert.equal(decision.id, "K-3M-CONVENTION");
  assert.equal(decision.status, "open");
  assert.deepEqual(decision.owner, ["model", "owner"]);
  assert.ok(decision.options.some((option) => /^DGS3MO/.test(option)));
  assert.ok(decision.options.some((option) => /^DTB3/.test(option)));
  assert.ok(decision.options.some((option) => /coupon-equivalent/.test(option)));
  assert.match(decision.recommendation, /^DGS3MO/);
  assert.equal(front.decision.id, "K-3M-CONVENTION", "the row's decision block is not the gap's own decision");
  assert.equal(front.open_model_decision, true);
  assert.match(front.identity_gap.next_action, /recommends DGS3MO/);
});

test("a declared input whose identity the artefacts establish is published, with readiness kept apart", () => {
  // F20's DFII5 used to be the second gap. The 2026-12-08 identity record maps it to the Treasury real curve's
  // 5-year column, and the 2026-12-09 capture re-read that column, so the row publishes the identity instead of
  // the gap - and publishes what still blocks it, which is not an identity question.
  const real = feed.factors.find((row) => row.code === "F20");
  assert.equal(real.identity_gap, null, "F20 still publishes an identity gap the artefacts have closed");
  const established = real.identity_established;
  assert.ok(established, "F20 publishes no identity record");
  assert.equal(established.declared_input, "DFII5");
  assert.equal(established.identity.register_name, "DFII5");
  assert.equal(established.identity.dataset, "Daily Treasury Par Real Yield Curve Rates");
  assert.equal(established.identity.column, "5 YR");
  assert.equal(established.identity.board_equivalent, "H.15 RIFLGFCY05_XII_N.B (INSTRUMENT=TCMII, MATURITY=Y5)");
  assert.equal(established.identity.verdict, "same_series");
  assert.ok(established.captured_observations_in_window > 0);
  // The readiness blocker survives the identity and is not folded into it.
  assert.ok(established.readiness_blockers.length >= 2);
  assert.ok(established.readiness_blockers.some((entry) => /disposition is OPEN/.test(entry)));
  assert.match(real.next_action, /identity is resolved/);
  assert.match(real.next_action, /readiness, not identity/);
  // The identity replaces the stale label on the row's declared input, and the replacement names its evidence.
  assert.equal(real.required_input_source.replaced, "DFII5 (bare label, no series identity on record)");
  assert.match(real.required_input_source.with, /Daily Treasury Par Real Yield Curve Rates "5 YR"/);
  assert.match(real.required_input_source.why, /same_series/);
  assert.deepEqual(feed.summary.factors.resolved_identity_codes, ["F20"]);
  assert.equal(feed.summary.factors.with_a_resolved_identity, 1);
  assert.deepEqual(feed.vocabulary.declared_input_identified.resolutions_published, ["F20"]);
});


test("the resolved 5Y identity is the column the capture read, and the capture is committed", () => {
  // The feed's claim is checked against the evidence file rather than against itself: same publisher dataset,
  // same column, and an observation count the capture actually produced.
  const capture = read(
    "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-front-end-capture-20261209.json"
  );
  const series = capture.series.find((entry) => entry.series_key === "treasury_real_5y_constant_maturity");
  assert.ok(series, "the capture no longer carries the 5-year real column");
  assert.equal(series.dataset, "daily_treasury_real_yield_curve");
  assert.equal(series.published_column, "5 YR");
  assert.equal(series.units, "percent per annum");
  assert.ok(series.coverage.observations_in_window > 0);
  assert.equal(series.coverage.scored_sessions, 521);
  assert.equal(capture.requests.storage_written, false, "the capture claims a storage write it did not make");
  assert.equal(capture.requests.api_key_used, false);
  const established = feed.factors.find((row) => row.code === "F20").identity_established;
  assert.equal(established.captured_observations_in_window, series.coverage.observations_in_window);
  assert.equal(established.session_dates_served, series.session_join.sessions);
  // The three published 3-month bases are captured unconverted, with the register's own question left open.
  const keys = [
    "treasury_bill_13w_bank_discount",
    "treasury_bill_13w_coupon_equivalent",
    "treasury_par_3mo_constant_maturity",
  ];
  for (const key of keys) {
    const entry = capture.series.find((row) => row.series_key === key);
    assert.ok(entry, `the capture lost ${key}`);
    assert.equal(entry.units, "percent per annum");
    assert.ok(entry.coverage.observations_in_window > 0);
  }
  assert.equal(capture.decisions.k_3m_convention.state, "open");
  assert.equal(capture.decisions.k_3m_convention.recommendation.register_name, "DGS3MO");
  assert.equal(capture.comparisons.coupon_equivalent_vs_bank_discount.equal, 0);
  assert.equal(capture.comparisons.coupon_equivalent_vs_bank_discount.b_higher, 521);
});

test("the manifest binds sealed version 11 for the engine read, version 10 for the ledger, and quotes the feed's version 6 beside them", () => {
  const usd = manifest.build.assets.find((asset) => asset.id === "USD");
  const spec = usd.backtests.find((entry) => entry.id === "usd-25-factor-research").requirements;
  // Two bases, declared apart and never merged: the engine read is over the seal the executable pins (version
  // 11), the phase 12 gap ledger counts the nine declared H1 inputs on the version its own record names (10),
  // and the feed's version 6 is named on the artefact label instead of standing in for either.
  assert.deepEqual(spec.binding.dataset, { seal: "h1-v11", version: 11 });
  assert.deepEqual(spec.binding.ledger, { seal: "h1-v10", version: 10 });
  assert.equal(spec.binding.storage, undefined, "the manifest still carries a storage position beside the binding");
  assert.equal(spec.identity, undefined, "the manifest still carries the register-era identity block");
  assert.deepEqual(spec.expected, { sessions: 521, start: "2024-12-01", end: "2026-11-30" });
  // The ledger the binding names is the one on disk, and its own readback is the reproduction the seal rests on.
  const ledger = read(spec.artefacts.ledger.path);
  assert.equal(ledger.ledger.dataset.version, 10);
  assert.equal(ledger.ledger.dataset.seal_id, "h1-v10");
  assert.equal(ledger.ledger.dataset.sealed_on, "2026-12-24");
  assert.equal(ledger.ledger.dataset.readback, "REPRODUCES");
  assert.equal(ledger.ledger.window.sessions, 521);
  // The feed artefact keeps its own position honest while it is quoted: version 6 is current there, version 3 is
  // labelled history, and the rule forbids reporting an earlier package count as the current one.
  const feedNow = read(spec.artefacts.collection.path);
  assert.equal(feedNow.dataset.current.version, 6);
  assert.equal(feedNow.dataset.current.seal_id, "front-v6");
  assert.equal(feedNow.dataset.current.packages, 521);
  assert.equal(feedNow.dataset.history[0].version, 3);
  assert.equal(feedNow.dataset.history[0].reading, "historical");
  assert.equal(feedNow.dataset.history[0].packages, 6);
  assert.match(feedNow.dataset.rule, /an earlier version is quoted beside it as historical evidence/);
});


test("the five owner approvals of 2026-12-24 are carried, quoted by id, and settle no factor", () => {
  const record = read("data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json");
  const block = feed.owner_decisions;
  assert.equal(block.record, "data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json");
  assert.equal(block.recorded_on, "2026-12-24");
  assert.equal(block.approvals.length, 5);
  assert.deepEqual(
    block.approvals.map((entry) => entry.verbatim),
    record.decisions.map((entry) => entry.verbatim),
    "the feed quotes the owner's own words, in the order given"
  );
  assert.deepEqual(
    block.gating_decisions_decided.map((entry) => entry.id),
    ["D7", "D8"],
    "only the instrument questions the owner answered are decided"
  );
  assert.deepEqual(block.gating_decisions_still_open, [
    "D1",
    "D2",
    "D3",
    "D4",
    "D5",
    "D9",
    "D10",
    "D11",
    "K-3M-CONVENTION",
  ]);
  // The approvals move no factor: the summary the page paints is the one it painted before them.
  assert.equal(feed.summary.factors.total, 25);
  assert.equal(feed.summary.factors.ready, 0);
  assert.equal(feed.summary.factors.collected, 0);
  // D8 is decided on the instrument and F10 still collects nothing: the condition is the owner's own.
  const f10 = feed.factors.find((row) => row.code === "F10");
  assert.equal(f10.decision.id, "D8");
  assert.equal(f10.decision.status, "decided");
  assert.equal(f10.decision.decided_on, "2026-12-24");
  assert.match(f10.decision.decision, /Nasdaq-100 index, subject to confirmed data rights/);
  assert.ok(f10.decision.does_not_settle.some((entry) => /no licence, entitlement or written permission/.test(entry)));
  assert.equal(f10.open_model_decision, false, "the instrument question is no longer open");
  assert.match(f10.next_action, /OD-20261224-2/);
  assert.match(f10.next_action, /NOT_COLLECTED\|PERMISSION_UNVERIFIED/);
  // D7 is decided as the benchmark, and the licence keeps F6 where it is.
  const f6 = feed.factors.find((row) => row.code === "F6");
  assert.equal(f6.decision.id, "D7");
  assert.equal(f6.decision.status, "decided");
  assert.match(f6.decision.decided_instrument, /LBMA Gold Price PM USD auction/);
  assert.ok(f6.decision.does_not_settle.some((entry) => /LBMA\/IBA licence/.test(entry)));
  assert.match(f6.next_action, /OD-20261224-4/);
  // F5 is named DTWEXBGS and not DXY: D5 stays open and the row quotes the approval.
  const f5 = feed.factors.find((row) => row.code === "F5");
  assert.match(f5.next_action, /labelled DTWEXBGS and never called DXY/);
  assert.match(f5.next_action, /D5 stays open/);
  assert.equal(f5.open_model_decision, false, "naming an instrument does not make D5 a model decision");
  // The rows awaiting the enquiry carry the authorisation, and it is an enquiry only.
  const f22 = feed.factors.find((row) => row.code === "F22");
  assert.match(f22.next_action, /OD-20261224-4/);
  assert.match(f22.next_action, /research and backtesting only/);
  assert.match(feed.not_claimed.join(" "), /have not been sent/, "an authorised enquiry is not a sent enquiry");
  // Every factor row still pairs its blocker with its next action.
  for (const row of feed.factors) {
    assert.ok(row.next_action && row.next_action.length > 20, `${row.code} has no next action`);
  }
});

test("the Phase 10 filings accepted into dataset version 10 are carried with the decision recorded for each", () => {
  const seal = read("data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json");
  const block = feed.phase_10;
  assert.equal(block.dataset_version, 10);
  assert.equal(block.seal_record, "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json");
  assert.deepEqual(block.closed_tasks, seal.acceptance.closed_tasks);
  assert.equal(block.filings.length, 6);
  assert.deepEqual(
    block.filings.map((entry) => entry.task_id),
    seal.acceptance.filings.map((entry) => entry.task_id)
  );
  assert.ok(block.filings.every((entry) => entry.decision === "accepted"), "every filing carries the accepted decision");
  assert.deepEqual(block.filings.find((entry) => entry.task_id === "DQ-09").factors, ["F3", "F19", "F5"]);
  assert.deepEqual(block.filings.find((entry) => entry.task_id === "DQ-10").factors, ["F6"]);
  assert.equal(feed.summary.factors.ready, 0, "six accepted filings do not make a factor ready");
});
