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
  // The four factors the owner approved an instrument for on 2026-12-10 carry a candidate and a blocker that
  // names the calculation rule - not a claim that a source is missing, and not a claim that a value is stored.
  for (const code of ["F11", "F12", "F13"]) {
    const row = feed.factors.find((entry) => entry.code === code);
    assert.equal(row.investigation.state, "evidenced_candidate", `${code} no longer names its approved instrument`);
    assert.match(row.investigation.candidate, /PROXY_BROKER_DXY|FTMO DXY\.cash/);
    assert.match(row.next_action, /Coordinator:/, `${code}'s blocker is not a coordinator decision`);
  }
  // F6's instrument is approved too, and its blocker is packaging and rights rather than an instrument choice.
  const gold = feed.factors.find((entry) => entry.code === "F6");
  assert.equal(gold.investigation.state, "evidenced_candidate");
  assert.match(gold.investigation.candidate, /H1-A03/);
  assert.match(gold.next_action, /packaging and rights/);
  // F17 is the one factor with no candidate because there is no external source to have one: CH-F17 is FIXED and
  // reads the gatherer's own identity, clock, completeness and age states.
  const quality = feed.factors.find((entry) => entry.code === "F17");
  assert.equal(quality.investigation.state, "none", "F17 claims a source candidate for an internal rule");
  assert.equal(quality.investigation.candidate, null);
  assert.equal(quality.access.state, "internal_rule_no_external_source");
  assert.match(quality.next_action, /no external source/);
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

test("the page's own source-word list paints an evidenced candidate amber and never green", () => {
  // Walked rather than addressed by path: the block sits inside the manifest's node tree, and a test that
  // hard-codes its depth would pass while reading nothing.
  const found = [];
  (function walk(node) {
    if (!node || typeof node !== "object") { return; }
    if (node.source_words && node.source_words.in_progress_states) { found.push(node); return; }
    for (const value of Object.values(node)) { walk(value); }
  })(manifest);
  assert.equal(found.length, 1, `expected one block declaring source words, found ${found.length}`);
  const words = found[0].source_words;
  // A factor with a candidate in hand must reach the amber word by one of the two routes the checklist has: its
  // stage is listed, or its investigation block names the candidate. Otherwise it would read as unidentified.
  const candidates = feed.factors.filter((row) => row.investigation.state !== "none");
  assert.ok(candidates.length > 0);
  for (const row of candidates) {
    const byStage = words.in_progress_states.includes(row.access.state);
    const byCandidate = ["evidenced_candidate", "named_candidate"].includes(row.investigation.state);
    assert.ok(byStage || byCandidate, `${row.code} would read as unidentified although a candidate is in hand`);
  }
  // A rejected or unestablished route is not an amber stage by itself: on its own it is the negative word, and
  // only the candidate block may lift such a row. That is how the DXY factors kept the negative word until the
  // owner approved a proxy for them on 2026-12-10, and how the one factor with no candidate still reads grey.
  assert.equal(words.in_progress_states.includes("route_rejected"), false);
  assert.equal(words.in_progress_states.includes("access_not_established"), false);
  // The two stages the refresh added are amber and declared, so a row that carries one without a candidate
  // sentence still reads as progress rather than as a negative finding.
  assert.ok(words.in_progress_states.includes("access_verified_approved_proxy"));
  assert.ok(words.in_progress_states.includes("access_verified_storage_withheld"));
  assert.equal(words.in_progress_states.includes("internal_rule_no_external_source"), false);
  const negative = feed.factors.filter(
    (row) => !words.in_progress_states.includes(row.access.state) && row.investigation.state === "none"
  );
  assert.ok(negative.length > 0, "no factor reaches the negative word, so it is never exercised");
  // Exactly one factor reaches the negative word after the 2026-12-10 refresh, and it reaches it for the opposite
  // reason to a missing source: F17 needs no external input at all, so no candidate identity can exist for it.
  // Every other factor either carries a candidate in hand or a stage that is progress on its own.
  assert.deepEqual(negative.map((row) => row.code), ["F17"]);
  assert.equal(negative[0].access.state, "internal_rule_no_external_source");
  // The words under that row say why, so the grey is not read as a negative measurement of a source.
  assert.match(negative[0].access.words, /no external provider to identify/);
  assert.equal(words.in_progress, "In progress");
  assert.notEqual(words.in_progress, words.identified);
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
  assert.match(byId.S6b.next_action, /alternative QQQ route/);
  assert.equal(byId.S7.access.stage.rag, "red");
  assert.match(byId.S7.access.stage.words, /Access is not established/);
  for (const route of feed.routes) {
    assert.ok(["grey", "amber", "red", "green"].includes(route.access.stage.rag), `${route.id} has no colour`);
    assert.ok(route.access.stage.words && route.access.stage.words.length > 20, `${route.id} carries no explanation`);
    assert.ok(route.next_action, `${route.id} names no next action`);
  }
});

test("the four states the brief named are the four the feed paints", () => {
  const f = (code) => feed.factors.find((row) => row.code === code);
  // Gold: the instrument is approved by the owner and the licence is not held, so the state is amber and says
  // both things rather than collapsing them.
  assert.equal(f("F6").access.state, "access_verified_approved_proxy");
  assert.equal(f("F6").access.rag, "amber");
  assert.match(f("F6").access.words, /approved the OANDA XAU\/USD proxy/);
  assert.match(f("F6").access.words, /does not grant/);
  assert.equal(f("F6").storage_state, "stored_approved_proxy_only");
  // Calendar: the product works, the schedule knowledge and the pre-release consensus are unverified.
  assert.equal(f("F23").access.state, "access_verified_calendar_unverified");
  assert.match(f("F23").access.words, /no schedule-vintage or reschedule record/);
  // Economic surprise: consensus fields available, pre-release consensus and first print unverified.
  assert.equal(f("F7").access.state, "access_verified_calendar_unverified");
  assert.match(f("F7").access.words, /Pre-release consensus and first-print history/);
  assert.deepEqual(f("F7").declared_source.routes, ["S10", "S11"]);
  // QQQ: a second route answered, and the instrument is still not the one the package names.
  assert.equal(f("F10").access.state, "access_verified_identity_pending");
  assert.equal(f("F10").access.rag, "amber");
  assert.match(f("F10").access.words, /second route answered/);
  assert.match(f("F10").access.words, /Nasdaq-100 index level while the package names the Invesco QQQ/);
  assert.equal(f("F10").storage_state, "retrieved_not_stored");
  // ICE: the owner approved a labelled proxy, so the missing-source word no longer applies.
  assert.equal(f("F12").access.state, "access_verified_approved_proxy");
  assert.equal(f("F12").access.rag, "amber");
  assert.equal(f("F12").storage_state, "stored_approved_proxy_only");
  // Credit: retrieved and refused storage, which is two facts and not one.
  assert.equal(f("F22").access.state, "access_verified_storage_withheld");
  assert.equal(f("F22").access.rag, "amber");
  assert.match(f("F22").access.words, /A 200 is not a right/);
  assert.equal(f("F22").storage_state, "retrieved_not_stored");
  // A factor with no external source is grey and says why, not red and not amber.
  assert.equal(f("F17").access.rag, "grey");
  assert.equal(f("F17").access.state, "internal_rule_no_external_source");
  assert.match(f("F17").access.words, /no external provider to identify/);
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

test("the manifest reads the feed only on the USD 25-factor backtest, and names its binding", () => {
  const usd = manifest.build.assets.find((asset) => asset.id === "USD");
  const backtest = usd.backtests.find((entry) => entry.id === "usd-25-factor-research");
  assert.equal(backtest.requirements.artefacts.collection.path, FEED_PATH);
  assert.equal(backtest.requirements.collection.title, "What is stored, exported and loaded");
  assert.deepEqual(backtest.requirements.collection.columns, ["Factor", "Access", "Collection", "Engine input", "Owner", "Next action"]);
  assert.match(backtest.requirements.collection.note, /may turn a row or this card green/);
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

test("the manifest carries the sealed storage position beside the binding it leaves on version 3", () => {
  const usd = manifest.build.assets.find((asset) => asset.id === "USD");
  const spec = usd.backtests.find((entry) => entry.id === "usd-25-factor-research").requirements;
  // The dataset binding is the identity the published status and the loader name, so a change to it here would
  // blank the panel; the storage position is carried beside it instead.
  assert.equal(spec.binding.dataset.version, "3");
  assert.equal(spec.binding.storage.current.version, "6");
  assert.equal(spec.binding.storage.current.packages, 521);
  assert.equal(spec.binding.storage.history[0].version, "3");
  assert.equal(spec.binding.storage.history[0].reading, "historical");
  assert.match(spec.binding.storage.note, /never quoted as the current storage position/);
  assert.match(spec.collection.vocabulary.access_tested, /endpoint returned the requested sample/);
  assert.equal(spec.identity.h15_dgs2.basis.includes("Six packages are stored"), false);
  assert.match(spec.identity.h15_dgs2.basis, /521 of 521 requested sessions are stored in dataset version 6/);
});

test("the 2026-12-10 refresh is published with its evidence, and an approved instrument is not called ready", () => {
  const byCode = (code) => feed.factors.find((row) => row.code === code);
  // Every refreshed row names the record that decided it, the sentences it withdraws, and what is still open.
  const refreshed = feed.factors.filter((row) => row.refresh);
  assert.deepEqual(refreshed.map((row) => row.code), ["F6", "F8", "F10", "F11", "F12", "F13", "F16", "F17", "F22"]);
  for (const row of refreshed) {
    assert.equal(row.refresh.as_of, "2026-12-10");
    assert.ok(["owner", "coordinator", "data-gatherer"].includes(row.refresh.decided_by), `${row.code} names no decider`);
    assert.ok(row.refresh.evidence.length, `${row.code} cites no evidence field`);
    assert.ok(row.refresh.supersedes.length, `${row.code} withdraws nothing, so it is not a refresh`);
    assert.ok(row.refresh.remaining.length, `${row.code} names nothing left to do`);
  }
  // The two owner decisions, by id, on the rows they decided.
  assert.equal(byCode("F6").refresh.decision.id, "H1-A03");
  for (const code of ["F11", "F12", "F13"]) {
    assert.equal(byCode(code).refresh.decision.id, "OD-6");
  }
  // The two retrieval outcomes: answered and withheld, which is not the same as stored.
  for (const code of ["F10", "F16", "F22"]) {
    assert.equal(byCode(code).storage_state, "retrieved_not_stored");
    assert.match(
      byCode(code).access.words,
      /retrieved and withheld|none was stored|Storage did not follow retrieval|nothing was stored/,
      `${code} does not say that the series was retrieved and not stored`
    );
  }
  // The archive that was staged all along, and the rule that never needed a source.
  assert.equal(byCode("F8").storage_state, "staged_archive_present");
  assert.match(byCode("F8").access.words, /counts_in_score false/);
  assert.equal(byCode("F17").storage_state, "metadata_ledger_present");
  // The summary counts four separate questions and no readiness.
  const summary = feed.summary.refresh;
  assert.deepEqual(summary.instrument_approved_by_owner, ["F6", "F11", "F12", "F13"]);
  assert.deepEqual(summary.stored_approved_proxy_only, ["F6", "F11", "F12", "F13"]);
  assert.deepEqual(summary.retrieved_not_stored, ["F10", "F16", "F22"]);
  assert.deepEqual(summary.staged_archive, ["F8"]);
  assert.deepEqual(summary.internal_rule, ["F17"]);
  assert.deepEqual(summary.awaiting_a_coordinator_definition, ["F8", "F11", "F12", "F13", "F16", "F17"]);
  assert.equal(summary.ready, 0);
  // And no approval moved a register requirement off UNRESOLVED or turned an engine input on.
  const status = (id) => register.requirements.find((entry) => entry.id === id).status;
  for (const id of ["CH-F6", "CH-F10", "CH-F11", "CH-F12", "CH-F13", "CH-F22"]) {
    assert.equal(status(id), "UNRESOLVED", `${id} moved off UNRESOLVED on an instrument approval`);
  }
  for (const row of feed.factors) {
    assert.equal(row.engine_input.state, "not_loaded", `${row.code} claims an engine input after the refresh`);
  }
});

test("a refresh claim that stops being true fails the build instead of publishing the older sentence", () => {
  // The guard is exercised on a copy of the real builder: one claim is rewritten to a number the files do not
  // carry, and the build must refuse rather than fall back to the inventory's earlier wording.
  const source = fs.readFileSync(path.join(ROOT, "scripts/build_usd_25f_collection_feed.js"), "utf8");
  const broken = source.replace('field: "report.records", equals: 514', 'field: "report.records", equals: 999');
  assert.notEqual(broken, source, "the claim the test edits is no longer in the builder");
  const target = path.join(ROOT, "tmp", `build_usd_25f_collection_feed.broken-${process.pid}.js`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, broken);
  try {
    const fresh = require(target);
    assert.throws(
      () => fresh.build(),
      /F6: .*gold\.json#report\.records reads 514, not 999/,
      "a claim that no longer holds was published anyway"
    );
  } finally {
    fs.rmSync(target, { force: true });
  }
});

