"use strict";

/**
 * The target model identity.
 *
 * These tests hold the correction of 2026-12-05 in place: the target is `USD-L1-LONDON-PIT-CONDITIONAL` through
 * `usd-layer1-challenger-v1`, the candidate has no executable rule, the missing rules are the ones the candidate's own
 * register names, and neither the 23-input draft nor the H1 package can be bound as the target. They also pin the
 * refusals to the files they quote, so a draft that gets ratified fails here instead of leaving a stale claim on disk.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const identity = require("../lib/layer1_backtesting/target_model_identity");
const { inputs, buildIdentity, renderMarkdown } = require("../scripts/build_target_model_identity");

const ROOT = path.join(__dirname, "..");
const JSON_PATH = "data/usd-layer1-inputs/target-model-identity-v1.json";
const DOC_PATH = "docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md";

const SOURCE = inputs();
const RECORD = buildIdentity(SOURCE);
const COMMITTED = JSON.parse(fs.readFileSync(path.join(ROOT, JSON_PATH), "utf8"));
const DOC = fs.readFileSync(path.join(ROOT, DOC_PATH), "utf8").replace(/\r\n/g, "\n");
const clone = (value) => JSON.parse(JSON.stringify(value));

test("the target is one candidate and one frozen vehicle, imported rather than retyped", () => {
  assert.equal(identity.CANDIDATE.id, "USD-L1-LONDON-PIT-CONDITIONAL");
  assert.equal(identity.CANDIDATE.specification_version, "0.1.0");
  assert.equal(identity.CANDIDATE.rule_defined, false);
  assert.equal(identity.CANDIDATE.config_status, "CONFIG_BLOCKED");
  assert.equal(identity.CHALLENGER.id, "usd-layer1-challenger-v1");
  assert.equal(identity.CHALLENGER.frozen_on, "2026-11-10");
  assert.equal(identity.CHALLENGER.parent, "usd-layer1-challenger-v0");
  assert.equal(identity.CHALLENGER.mechanisms, 9);
  assert.equal(identity.CHALLENGER.families, 7);
  assert.equal(identity.CHALLENGER.inputs.length, 9);
  assert.equal(identity.CHALLENGER.rules.total_weight, 7);
  // The vehicle runs; it is not the candidate, and it says so itself.
  assert.equal(identity.CHALLENGER.executable, true);
  assert.equal(identity.CHALLENGER.is_the_candidate, false);
  assert.match(identity.CHALLENGER.label_as, /CONFIG_BLOCKED/);
});

test("the vehicle's rules are inherited, so they cannot stand in for the candidate's undefined rule", () => {
  const verdict = identity.RULES_VERDICT;
  assert.equal(verdict.target_has_complete_executable_rules, false);
  assert.equal(verdict.executable_vehicle_is_the_candidate, false);
  assert.deepEqual(verdict.missing, ["X-06", "X-07", "X-11", "TGT-03"]);
  assert.match(verdict.answer, /inherited thresholds/);
  assert.match(verdict.closing_rule, /never by adopting another book's numbers/);
  assert.equal(identity.CANDIDATE.unresolved.length, 6);
  assert.ok(identity.CANDIDATE.unresolved.some((line) => /the sign of every factor/.test(line)));
  // Every mechanism's threshold is carried as data, so the doc cannot summarise a number the code does not hold.
  assert.equal(identity.CHALLENGER.thresholds.length, 9);
  assert.equal(identity.CHALLENGER.rules.inherited_from, "usd-layer1-challenger-v0");
});

test("the missing rules are the candidate register's own rows, verbatim", () => {
  const byId = Object.fromEntries(SOURCE.register.requirements.map((entry) => [entry.id, entry]));
  for (const gap of identity.missingRules(SOURCE.register)) {
    assert.equal(gap.status, byId[gap.requirement].status);
    assert.equal(gap.statement, byId[gap.requirement].statement);
    assert.deepEqual(gap.fields, byId[gap.requirement].fields);
  }
  const fields = Object.fromEntries(identity.missingRules(SOURCE.register).map((gap) => [gap.requirement, gap.fields]));
  assert.ok(fields["X-06"].includes("THETA_DOWN/THETA_UP"));
  assert.ok(fields["X-06"].includes("FALLBACK_PRIORITY"));
  assert.ok(fields["TGT-03"].includes("EPS_LABEL"));
  assert.ok(fields["X-11"].includes("coverage floor"));

  // A register that loses the row fails loudly rather than reporting nothing missing.
  const thinned = clone(SOURCE.register);
  thinned.requirements = thinned.requirements.filter((entry) => entry.id !== "X-06");
  assert.throws(() => identity.missingRules(thinned), /no longer carries X-06/);
});

test("neither older book can be bound as the target, and the pair binds cleanly", () => {
  const ok = identity.assessBinding({
    candidate_id: identity.CANDIDATE.id,
    challenger_id: identity.CHALLENGER.id,
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.target.candidate.id, identity.CANDIDATE.id);

  const book = identity.assessBinding({
    candidate_id: identity.CANDIDATE.id,
    challenger_id: "usd_candidate_25f_v1",
  });
  assert.equal(book.ok, false);
  assert.ok(book.problems.some((line) => /refused as the target challenger/.test(line)));
  assert.ok(book.problems.some((line) => /DRAFT_UNAPPROVED_NOT_FROZEN/.test(line)));

  const h1 = identity.assessBinding({ candidate_id: identity.CANDIDATE.id, challenger_id: "usd_l1_25f_h1" });
  assert.equal(h1.ok, false);
  assert.ok(h1.problems.some((line) => /change the model relative to the original intended specification/.test(line)));

  // Naming the candidate as the book would run a rule the research never wrote.
  const confused = identity.assessBinding({
    candidate_id: identity.CANDIDATE.id,
    challenger_id: identity.CANDIDATE.id,
  });
  assert.equal(confused.ok, false);
  assert.ok(confused.problems.some((line) => /declares no executable rule/.test(line)));

  const wrongCandidate = identity.assessBinding({
    candidate_id: "usd_l1_25f_h1",
    challenger_id: identity.CHALLENGER.id,
  });
  assert.equal(wrongCandidate.ok, false);
  assert.ok(wrongCandidate.problems.some((line) => /the target candidate is USD-L1-LONDON-PIT-CONDITIONAL/.test(line)));
});

test("the record and its doc are a fresh render of the files they cite", () => {
  assert.deepEqual(COMMITTED, RECORD);
  assert.equal(DOC, renderMarkdown(buildIdentity(inputs())));
  assert.match(DOC, /Does the target have complete executable rules\?/);
  assert.match(DOC, /X-06/);
  assert.match(DOC, /usd-l1-factor-rulebook-v2\.0\.0-draft/);
  assert.match(DOC, /USD-L1-25F-H1-v0\.1\.0/);
  assert.match(DOC, /stays compatible, and nothing is collected again/);
  assert.match(DOC, /independent review before headline accuracy publication/);
});

test("a refusal that quotes another book's status fails when that status moves", () => {
  const ratified = clone(SOURCE);
  ratified.rulebook.status = "RATIFIED";
  assert.throws(() => buildIdentity(ratified), /target identity must be decided, not inherited/);

  const renamed = clone(SOURCE);
  renamed.h1Rulebook = SOURCE.h1Rulebook.replace(
    "This choice changes the model relative to the original intended specification",
    "This is the intended specification"
  );
  assert.throws(() => buildIdentity(renamed), /no longer carries the sentence/);

  const tenFeatures = clone(SOURCE);
  tenFeatures.h1Inputs = { ...SOURCE.h1Inputs, extra: ["provider", "series", "unit", 1] };
  assert.throws(() => buildIdentity(tenFeatures), /declares 10 features/);

  const mismatched = clone(SOURCE);
  mismatched.config = { ...SOURCE.config, assignment_version: "v9.9.9" };
  assert.throws(() => buildIdentity(mismatched), /requirements register names/);

  // And when the contract's run subject finally names the target, the gap closes without an edit here.
  const named = clone(SOURCE);
  named.contract.models = [...named.contract.models, { key: identity.CHALLENGER.id }];
  assert.equal(buildIdentity(named).run_subject_gap.target_listed, true);
});

test("the DGS2 component is compatible and needs no recollection", () => {
  assert.equal(RECORD.target.assignment.id, "usd-l1-london-pit-conditional");
  assert.equal(RECORD.target.assignment.version, "v0.1.2");
  assert.equal(RECORD.dgs2_component.requirement.primary, "CH-F2");
  assert.deepEqual(RECORD.dgs2_component.requirement.primary_chain, ["live.f2-us-2y-delta"]);
  assert.deepEqual(RECORD.dgs2_component.requirement.named_by, ["CH-F2", "CH-F3", "CH-F18", "CH-F21"]);
  assert.equal(RECORD.dgs2_component.compatible_with_the_target, true);
  assert.equal(RECORD.dgs2_component.recollection.required, false);
  assert.equal(RECORD.dgs2_component.recollection.stored_sessions, SOURCE.seal.storage.identities.length);
  assert.equal(RECORD.dgs2_component.recollection.stored_set_sha256, SOURCE.seal.storage.set_sha256);
  assert.match(RECORD.dgs2_component.collection_is_not_implementation, /does not give the candidate a rule/);
});

test("the record makes no accuracy, readiness or ratification claim", () => {
  assert.equal(RECORD.research_only, true);
  assert.equal(RECORD.executable_rules.verdict.target_has_complete_executable_rules, false);
  assert.equal(RECORD.what_this_does_not_establish.length, 5);
  assert.ok(RECORD.what_this_does_not_establish.some((line) => /accuracy/.test(line)));
  assert.equal(RECORD.standing_instructions[0].not_a_permission_request, true);
  assert.equal(RECORD.standing_instructions[0].status, "GIVEN_2026_12_05");
  assert.ok(RECORD.refused_substitutes.every((entry) => entry.artefacts.length > 0));
});

