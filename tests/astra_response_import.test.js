"use strict";

// The Astra return, held where an inbound document goes wrong.
//
// A returned research package is untrusted input. It arrives with its own idea of what it is for, and the failure
// modes are quiet: an answer to a different export, an ask id that is not this assignment's, a field list that
// widens a record contract, a claim of import readiness, an instruction dressed as a finding. Each test below pins
// one of those, including the two that would let the payload authorise itself.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const astra = require("../lib/layer1_backtesting/astra_response");

const IMPORTED = astra.buildImport({ root: ROOT });
const RESPONSE = read(astra.RESPONSE_PATH);
const EXPORTED = read(astra.EXPORT_PATH);
const REGISTER = read(astra.REGISTER_PATH);
const OUTPUT = read(astra.IMPORT_PATH);
const clone = (value) => JSON.parse(JSON.stringify(value));

function assess(response) {
  return astra.assessResponse({
    response,
    exported: EXPORTED,
    register: REGISTER,
    exportSha256: astra.sha256(fs.readFileSync(path.join(ROOT, astra.EXPORT_PATH))),
    registerSha256: astra.sha256(fs.readFileSync(path.join(ROOT, astra.REGISTER_PATH))),
    responseSha256: "f".repeat(64),
  });
}

test("the committed import record is exactly what a fresh build produces", () => {
  assert.deepEqual(OUTPUT, IMPORTED, "the committed import is not the builder's own output");
  assert.equal(OUTPUT.schema_version, astra.SCHEMA_VERSION);
  assert.equal(OUTPUT.status, "RECORDED_NOT_APPLIED");
  assert.equal(OUTPUT.validation.result, "all_checks_pass");
});

test("the return is bound to the export and the register by hash, not by a date", () => {
  assert.equal(astra.sha256(fs.readFileSync(path.join(ROOT, astra.EXPORT_PATH))), OUTPUT.identity.export_sha256_actual);
  assert.equal(astra.sha256(fs.readFileSync(path.join(ROOT, astra.REGISTER_PATH))), OUTPUT.identity.register_sha256_actual);
  assert.equal(OUTPUT.identity.export_sha256_claimed, OUTPUT.identity.export_sha256_actual);
  assert.equal(OUTPUT.identity.register_sha256_claimed, OUTPUT.identity.register_sha256_actual);
  assert.match(OUTPUT.identity.commit_binding_note, /hash survives a rebase/);
});

test("all three answers are the export's own asks and no status moves for any of them", () => {
  const asks = astra.askIdsOf(EXPORTED);
  assert.equal(OUTPUT.answers.length, 3);
  for (const answer of OUTPUT.answers) {
    assert.ok(asks.has(answer.ask_id), `${answer.ask_id} is not an ask the export carries`);
    assert.ok(answer.answered_for.length > 0, `${answer.ask_id} names no factor`);
    for (const key of ["register_status", "requirement_status", "factor_readiness", "storage", "engine_input"]) {
      assert.equal(answer.changes[key], false, `${answer.ask_id} moves ${key}`);
    }
    assert.match(answer.changes.why, /an answer is source research/);
  }
  for (const counter of [
    "register_status_changed",
    "requirements_moved",
    "factors_marked_ready",
    "schema_fields_added",
    "network_calls",
  ]) {
    assert.equal(OUTPUT.summary[counter], 0, `${counter} is not zero`);
  }
});

test("the three asks Astra was sent are the three answered, at the factor level", () => {
  const answered = OUTPUT.answers.map((answer) => answer.ask_id).sort();
  assert.deepEqual(answered, ["F10-IDENTITY", "F22-RIGHTS", "F3-CLOCK"]);
  const byFactor = new Map(OUTPUT.answers.map((answer) => [answer.answered_for[0].factor, answer.ask_id]));
  assert.equal(byFactor.get("F3"), "F3-CLOCK");
  assert.equal(byFactor.get("F10"), "F10-IDENTITY");
  assert.equal(byFactor.get("F22"), "F22-RIGHTS");
});

test("the adapter proposal widens no record contract, and the two gaps are named", () => {
  assert.equal(OUTPUT.mapping.schema_changes_made.length, 0);
  assert.equal(OUTPUT.mapping.proposed_fields, 16);
  assert.equal(OUTPUT.mapping.recorded, 11);
  assert.equal(OUTPUT.mapping.partial, 3);
  assert.equal(OUTPUT.mapping.not_recorded, 2);
  const gaps = OUTPUT.mapping.rows.filter((row) => row.state === "not_recorded").map((row) => row.field).sort();
  assert.deepEqual(gaps, ["licence_evidence_url", "published_at_precision"]);
  for (const row of OUTPUT.mapping.rows.filter((entry) => entry.state === "recorded")) {
    assert.ok(row.recorded_by, `${row.field} claims a home it does not name`);
  }
  assert.equal(OUTPUT.mapping.rules_recorded_not_enacted.length, 5);
});

test("the two owner-approved proxies are quoted from their own files and preserved", () => {
  assert.equal(OUTPUT.proxies.broker_dxy.decision, "OD-6");
  assert.equal(OUTPUT.proxies.broker_dxy.version, read(astra.PROXY_BINDING_PATH).version);
  assert.equal(OUTPUT.proxies.gold_instrument.amendment, "H1-A03");
  assert.equal(OUTPUT.proxies.gold_instrument.records, read(astra.GOLD_BUNDLE_PATH).records.length);
  assert.equal(OUTPUT.proxies.preserved, true);
  assert.match(OUTPUT.proxies.preserved_because, /withdraws neither/);
});

test("every URL in the return is a reference, and the importer has no network or process surface", () => {
  let urls = 0;
  let routes = 0;
  for (const source of OUTPUT.sources) {
    assert.equal(source.references_are_candidates_only, true);
    for (const reference of source.references) {
      assert.ok(["url", "route"].includes(reference.kind), `${reference.value} is neither a URL nor a route`);
      if (reference.kind === "url") {
        urls += 1;
        assert.match(reference.value, /^https:\/\//);
      } else {
        routes += 1;
        assert.match(reference.value, /^\//);
      }
    }
  }
  assert.ok(urls > 20, `only ${urls} URL(s) recorded`);
  assert.ok(routes > 0, "the route list of the optional calendar product was not recorded");
  const module = fs.readFileSync(path.join(ROOT, "lib/layer1_backtesting/astra_response.js"), "utf8");
  const code = module.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.equal(/child_process/.test(code), false, "the importer can run a process");
  assert.equal(/\bfetch\s*\(/.test(code), false, "the importer can make a request");
  assert.equal(/https?:\/\//.test(code), false, "the module carries a URL of its own");
});

test("a return written against another export is refused instead of reconciled", () => {
  const tampered = clone(RESPONSE);
  tampered.export_sha256 = "0".repeat(64);
  const assessment = assess(tampered);
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((problem) => problem.startsWith("export_sha256_matches")));
});

test("a return that claims its own import readiness or execution authority is refused", () => {
  const ready = clone(RESPONSE);
  ready.import_ready = true;
  ready.execution_authorised_by_file = true;
  const assessment = assess(ready);
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((problem) => problem.startsWith("does_not_claim_import_readiness")));
  assert.ok(assessment.problems.some((problem) => problem.startsWith("does_not_claim_execution_authority")));
});

test("an unknown ask id or a non-register requirement is refused", () => {
  const invented = clone(RESPONSE);
  invented.answers[0].ask_id = "F99-MADE-UP";
  invented.answers[1].requirement_ids = ["CH-F99"];
  const assessment = assess(invented);
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((problem) => problem.includes("F99-MADE-UP")));
  assert.ok(assessment.problems.some((problem) => problem.includes("CH-F99")));
});

test("a return that would withdraw a recorded proxy decision is stopped for a human", () => {
  const withdrawing = clone(RESPONSE);
  const proxies = withdrawing.sources.find((source) => source.plan_entry_id === "approved_proxies");
  proxies.next_action = "This revokes the OD-6 approval and supersedes the binding.";
  const assessment = assess(withdrawing);
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((problem) => problem.startsWith("recorded_proxies_not_withdrawn")));
});

test("the coordinator's selection instruction is recorded and not executed", () => {
  assert.equal(OUTPUT.not_applied.selected_executable, null);
  assert.equal(OUTPUT.not_applied.additional_spend_recommended_usd, 0);
  assert.deepEqual(OUTPUT.not_applied.account_actions, []);
  assert.match(OUTPUT.not_applied.selection_action, /Coordinator must confirm the executable/);
  assert.match(OUTPUT.not_applied.why, /executes none of it/);
  assert.deepEqual(OUTPUT.requirements_named_that_the_register_does_not_carry, []);
});
