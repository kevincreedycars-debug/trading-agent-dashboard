"use strict";

// Guards the 2026-12-07 provider-subscription audit record and the access evidence behind the checklist.
//
// The failures worth this file are the ones that made the earlier records misleading rather than wrong:
// one RapidAPI 403 read as "our RapidAPI access is down", a credential described as an entitlement, and a
// sample 200 read as approval. So the tests assert the record keeps the two products apart, keeps every
// stage a progress label, publishes no secret and no source value, and never claims the engine is ready.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const ASSIGNMENT = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";
const AUDIT = `${ASSIGNMENT}/acquisition/samples/provider-subscription-audit-20261207.json`;
const CHECKLIST = `${ASSIGNMENT}/05_SOURCE_ACCESS_CHECKLIST.md`;
const RETURN_PACKAGE = `${ASSIGNMENT}/15_ASTRA_RETURN_PACKAGE_20261207.md`;

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, "");
const readJson = (relative) => JSON.parse(readText(relative));
const audit = readJson(AUDIT);

test("the audit record is research evidence and says so", () => {
  assert.equal(audit.schema_version, "provider-subscription-audit-v1");
  assert.equal(audit.research_only, true);
  assert.equal(audit.method.values_published, 0);
  assert.ok(Array.isArray(audit.what_this_does_not_establish) && audit.what_this_does_not_establish.length >= 4);
});

test("both RapidAPI products are recorded, and one 403 is scoped to its own host", () => {
  const products = audit.rapidapi_products;
  assert.equal(products.length, 2);
  const calendar = products.find((entry) => entry.host === "economic-calendar-api.p.rapidapi.com");
  const factory = products.find((entry) => entry.host === "forex-factory-scraper1.p.rapidapi.com");
  assert.ok(calendar, "the subscribed calendar product must be recorded");
  assert.ok(factory, "the unsubscribed Forex Factory product must be recorded");
  assert.equal(calendar.verdict, "ACCESS_ACTIVE");
  assert.equal(factory.verdict, "NOT_ENTITLED");
  assert.match(factory.interpretation, /nothing about the other product/i);
  assert.equal(factory.retested_today, false);
});

test("a field named consensus is not accepted as a pre-release forecast", () => {
  const calendar = audit.rapidapi_products.find((entry) => entry.host === "economic-calendar-api.p.rapidapi.com");
  const gaps = calendar.not_established.join(" ");
  assert.match(gaps, /consensus_as_of/);
  assert.match(gaps, /schedule-vintage|schedule vintage/);
  const nfpDay = calendar.samples.find((sample) => /NFP day/.test(sample.label));
  assert.ok(nfpDay, "the 2024-12-06 sample must be kept: it is the one that shows lastUpdated is a row-edit stamp");
  assert.match(nfpDay.interpretation, /not a publication clock/);
});

test("the two consequential instruments keep access and identity separate", () => {
  assert.equal(audit.oanda.instrument_tested.type, "METAL");
  assert.match(audit.oanda.verdict, /ACCESS_ACTIVE/);
  assert.match(audit.oanda.verdict, /IDENTITY_MISMATCH/);
  assert.match(audit.alpha_vantage.verdict, /NOT_SUFFICIENT for CH-F10/);
  assert.match(audit.alpha_vantage.samples.find((s) => s.outputsize === "full").provider_message_kind, /premium/);
});

test("the engine handoff distinguishes stored, exported, loaded and ready", () => {
  const handoff = audit.engine_handoff;
  assert.equal(handoff.dataset_identity_sha256, "a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658");
  assert.equal(handoff.records, 521);
  assert.equal(handoff.stages.stored_and_sealed, true);
  assert.equal(handoff.stages.export_delivered, true);
  assert.equal(handoff.stages.selected_engine_loaded_it, false);
  assert.equal(handoff.stages.model_ready_to_generate_calls, false);
  assert.match(handoff.export_path, /^\.local\//);
});

test("storage was inspected fresh and the reuse decision is not a recollection", () => {
  assert.match(audit.storage_reuse.inspected_at_utc, /^2026-12-07T/);
  assert.equal(audit.storage_reuse.session_packages.current, 521);
  assert.ok(audit.storage_reuse.reuse_decision.some((line) => /no recollection was performed/.test(line)));
  assert.ok(audit.storage_reuse.reuse_decision.some((line) => /PREVIOUS_RELEASE_STILL_CURRENT/.test(line)));
});

test("the audit record publishes no credential value", () => {
  const text = readText(AUDIT);
  // A RapidAPI key in this account is 50 characters of lower-case letters and digits; a sha256 digest is 64
  // hex characters, so the two are distinguishable without naming either value.
  const keyLike = text.match(/"[a-z0-9]{35,60}"/g) || [];
  assert.deepEqual(keyLike, [], `a key-like literal appears in ${AUDIT}`);
  assert.doesNotMatch(text, /x-rapidapi-key"?\s*:\s*"[A-Za-z0-9]{20,}/);
  assert.doesNotMatch(text, /Bearer\s+[A-Za-z0-9._-]{20,}/);
});

test("no tracked workflow export still carries the RapidAPI key literal", () => {
  const exported = readText("exports/eco_events_collector.json");
  assert.match(exported, /REDACTED_ROTATE_20261207/);
  assert.doesNotMatch(exported, /x-rapidapi-key\\?"?\s*:\s*\\?"?[A-Za-z0-9]{20,}/);
});

test("the checklist carries the stage vocabulary and the tested routes", () => {
  const checklist = readText(CHECKLIST);
  for (const stage of ["source candidate found", "checking access", "collecting", "partially collected", "engine input ready"]) {
    assert.ok(checklist.includes(stage), `the checklist must name the stage "${stage}"`);
  }
  assert.ok(checklist.includes("provider-subscription-audit-20261207.json"));
  assert.match(checklist, /A stage is a progress label, never a permission/);
});

test("the return package names one decision per open question", () => {
  const packageText = readText(RETURN_PACKAGE);
  for (const id of ["CH-F2", "CH-F6", "CH-F7", "CH-F10", "CH-F23", "CH-F25"]) {
    assert.ok(packageText.includes(id), `the return package must name ${id}`);
  }
  assert.match(packageText, /No claim that the task is complete/);
  assert.match(packageText, /Rotation is the owner's action/);
});
