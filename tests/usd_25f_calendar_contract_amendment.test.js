"use strict";

/**
 * H1-A04: the calendar contract amendment, the freshness rule BT-102 asked for, the V2 validator integration
 * and the candidate-bundle re-validation. Nothing here approves a rule or signs a PA-1.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const amendment = require("../lib/layer1_backtesting/usd_25f_calendar_contract_amendment");
const builder = require("../scripts/build_usd_25f_calendar_contract_amendment");
const { evaluateCell } = require("../lib/layer1_backtesting/input_validation");
const { REQUIRED_TYPES, TYPE_EQUIVALENTS } = require("../lib/layer1_backtesting/h1_coverage");

const ROOT = path.join(__dirname, "..");
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const sha256 = (text) => crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");

const FAMILY_BASE = {
  digest_verified: true,
  archive_digest: "DFQUUC5SAF7YIUSLVATCQ2OPR2C523SK",
  visible_text_length: 7575,
  state: "verified_no_releases",
  reason: "NO_RELEASE_STATED_IN_COVERED_SCHEDULE",
};

const families = () => [
  { ...FAMILY_BASE, family: "bls_cpi", captured_at_utc: "2024-11-29T15:47:32Z", coverage: { stated_first_release: "2024-11-13", stated_last_release: "2025-12-10" } },
  { ...FAMILY_BASE, family: "bls_employment_situation", captured_at_utc: "2024-11-30T05:01:38Z", coverage: { stated_first_release: "2024-11-01", stated_last_release: "2025-12-05" } },
  { ...FAMILY_BASE, family: "bea_schedule", captured_at_utc: "2024-12-01T18:40:12Z", coverage: { year_header: 2024, stated_first_release: "2024-12-04", stated_last_release: "2024-12-27" }, page_stated_last_modified: { bea_page_last_modified_printed: "11/30/24" } },
  { ...FAMILY_BASE, family: "fed_fomc_calendar", captured_at_utc: "2024-12-02T03:01:19Z", coverage: { years_listed: [2024, 2025, 2026], year_section_present: true }, page_stated_last_modified: { fed_last_update_printed: "November 26, 2024" } },
];

const CONTRACT = {
  key: "calendar",
  label: "Release calendar",
  kind: "schedule",
  lookback_rule: "schedule",
  min_operands: 5,
  max_age_hours: null,
  required_types: REQUIRED_TYPES,
  type_equivalents: TYPE_EQUIVALENTS,
  freshness_rule: amendment.AMENDMENT.with.freshness_rule,
};

const SESSION = { date: "2024-12-02", cutoff_at_utc: "2024-12-02T05:00:00.000Z" };

const record = (overrides = {}) => ({
  session_date: "2024-12-02",
  value: 0,
  original: true,
  observed_at_utc: "2024-12-02T05:00:00Z",
  published_at_utc: "2024-12-02T05:00:00Z",
  release_types: REQUIRED_TYPES.slice(),
  operands: REQUIRED_TYPES.map((type) => ({ type, value: 1 })),
  families: families(),
  ...overrides,
});

test("H1-A04 replaces the calendar's 24 h bound with CAL-RULE-2 and the frozen package still verifies", () => {
  assert.equal(amendment.AMENDMENT.id, "H1-A04");
  assert.equal(amendment.AMENDMENT.version, "v0.1.4");
  assert.equal(amendment.AMENDMENT.input, "calendar");
  assert.equal(amendment.AMENDMENT.kind, "freshness_rule");
  assert.equal(amendment.AMENDMENT.preserves, "USD-L1-25F-H1-v0.1.0");
  assert.equal(amendment.AMENDMENT.replaces.hours, 24);
  assert.equal(amendment.AMENDMENT.with.hours, null);
  assert.equal(amendment.AMENDMENT.with.freshness_rule.rule_id, "CAL-RULE-2");
  assert.equal(amendment.AMENDMENT.with.freshness_rule.requirement, "schedule_currency");
  assert.deepEqual(amendment.AMENDMENT.with.freshness_rule.clauses, [
    "CAPTURE_NOT_BEFORE_CUTOFF",
    "DIGEST_UNVERIFIED",
    "EMPTY_OR_UNREADABLE_PAGE",
    "STATED_SCHEDULE_DOES_NOT_COVER_SESSION",
    "PUBLICATION_BOUND_MISSING",
    "RESCHEDULE_NOT_RECORDED",
  ]);
  assert.equal(amendment.AMENDMENT.not_a_model_approval, true);

  const packageInputs = readJson(amendment.DOC.packageInputs);
  assert.deepEqual(packageInputs.calendar.slice(0, 3), [
    amendment.AMENDMENT.replaces.source,
    amendment.AMENDMENT.replaces.instrument,
    amendment.AMENDMENT.replaces.transform,
  ]);
  assert.equal(packageInputs.calendar[3], 24);
  assert.equal(amendment.assertReplacementHolds(packageInputs).id, "H1-A04");

  const drifted = { ...packageInputs, calendar: [...packageInputs.calendar.slice(0, 3), 48] };
  assert.throws(() => amendment.assertReplacementHolds(drifted), /the amendment replaces 24/);

  const built = builder.buildDocument();
  assert.equal(built.binding.h1_package_verify.result, "passed", "the frozen package verify.js still passes");
  assert.equal(built.binding.package_inputs.sha256, "144ae500af5c9d4d1f37a7be2b34b5074f8a85c89269ff699895155f2db4a77f");
  assert.equal(built.amendment.package.inputs_sha256, built.binding.package_inputs.sha256, "the package bytes are unchanged");
  assert.equal(built.effects.h1_package_bytes_changed, false);
  assert.equal(built.effects.factor_rule_approved, false);
  assert.equal(built.effects.pa1_signed, false);
});

test("the V2 validator judges a schedule contract by CAL-RULE-2 and names the failed clause", () => {
  const contract = amendment.amendedCalendarContract(CONTRACT);
  assert.equal(contract.max_age_hours, null);
  assert.equal(contract.freshness_rule.rule_id, "CAL-RULE-2");

  const eligible = evaluateCell({ contract, session: SESSION, record: record(), bundleValid: true });
  assert.equal(eligible.eligible, true);
  assert.equal(eligible.code, null);
  assert.equal(eligible.freshness_rule, "CAL-RULE-2");
  assert.equal(eligible.schedule_state, "verified");
  assert.deepEqual(eligible.schedule_codes, []);

  const late = families();
  late[0] = { ...late[0], captured_at_utc: SESSION.cutoff_at_utc };
  const rejected = evaluateCell({ contract, session: SESSION, record: record({ families: late }), bundleValid: true });
  assert.equal(rejected.eligible, false);
  assert.equal(rejected.code, "schedule_unproven");
  assert.ok(rejected.failed.includes("fresh"));
  assert.ok(rejected.schedule_codes.includes("bls_cpi:CAPTURE_NOT_BEFORE_CUTOFF"));

  const noFamilies = evaluateCell({ contract, session: SESSION, record: record({ families: [] }), bundleValid: true });
  assert.equal(noFamilies.eligible, false);
  assert.deepEqual(noFamilies.schedule_codes, ["all:NO_FAMILY_EVIDENCE"]);

  // A contract that declares no freshness rule keeps the age bound exactly as before.
  const unamended = evaluateCell({
    contract: { ...CONTRACT, freshness_rule: undefined, max_age_hours: 24 },
    session: SESSION,
    record: record({ observed_at_utc: "2024-11-30T05:00:00Z", published_at_utc: "2024-11-30T05:00:00Z" }),
    bundleValid: true,
  });
  assert.equal(unamended.code, "stale_or_unproven");
  assert.equal(unamended.freshness_rule, undefined);
});

test("the candidate bundle re-validates under the amended requirement and the counts reconcile", () => {
  const built = builder.buildDocument();
  const status = readJson(amendment.DOC.status);
  const revalidation = built.revalidation;

  assert.equal(revalidation.before.sessions, 521);
  assert.equal(revalidation.before.ready, status.totals.ready);
  assert.equal(revalidation.before.eligible_cells, status.totals.eligible_cells);
  assert.equal(revalidation.before.calendar_eligible, 0);
  assert.equal(revalidation.before.calendar_bundle_present, false);
  assert.equal(revalidation.calendar_under_cal_rule_2.verified, 472);
  assert.equal(revalidation.calendar_under_cal_rule_2.unknown, 49);
  assert.equal(revalidation.other_inputs_all_eligible_sessions, 336);
  assert.equal(revalidation.after_with_the_calendar_staged.ready, 306);
  assert.equal(revalidation.after_with_the_calendar_staged.blocked, 215);
  assert.equal(revalidation.after_with_the_calendar_staged.eligible_cells, status.totals.eligible_cells + 472);
  assert.equal(revalidation.unknown_with_other_inputs_eligible, 30);
  assert.equal(revalidation.reconciles, true);
  assert.match(revalidation.projection, /not staged/);

  for (const key of ["requirements", "authorisation", "contract", "research"]) {
    assert.match(built.binding[key].sha256, /^[a-f0-9]{64}$/, key);
  }
  assert.equal(built.binding.requirements.sha256, "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347");
  assert.equal(built.binding.authorisation.sha256, "c7aff718df071d23eceb93deacedb048d4280779ee643856e513288c3370fa97");
  assert.equal(built.binding.dispatch.sha256, "228366d2a65b71f113898f47202d758318923ecb73d05c629bee60b08dd74c56");
  assert.equal(built.binding.contract.sha256, "764fdc397e4083f54f42c6c5d2dd95639dbd80a9e54674380d1965fe5a173953");
});

test("DQ-08, BT-102 and contract item U6 are recorded as resolved, and the record reproduces from its builder", () => {
  const built = builder.buildDocument();
  assert.equal(built.schema_version, "usd-l1-25f-calendar-contract-amendment-v1");
  assert.equal(built.authority, "contract_amendment_applied_no_rule_approved_no_pa1_signed");
  assert.equal(built.resolves.task_dq08.task_id, "DQ-08");
  assert.equal(built.resolves.task_dq08.status_before, "issued_to_v2_owner");
  assert.equal(built.resolves.task_dq08.status_after, "applied");
  assert.equal(built.resolves.task_dq08.was_required_contract_change.applied, false, "the dispatch record says the change was not applied there");
  assert.equal(built.resolves.owner_decision_bt102.card, "BT-102");
  assert.equal(built.resolves.owner_decision_bt102.status_before, "waiting_on_you");
  assert.equal(built.resolves.owner_decision_bt102.status_after, "done");
  assert.match(built.resolves.owner_decision_bt102.proposed_rule, /published before that morning's cutoff/);
  assert.equal(Object.keys(built.resolves.owner_decision_bt102.acceptance_met).length, 3);
  assert.equal(built.resolves.contract_item_u6.id, "U6");
  assert.match(built.resolves.contract_item_u6.was, /freshness rule is measured on the observation clock/);
  assert.equal(built.rule.id, "CAL-RULE-2");
  assert.equal(built.rule.clauses.length, 6);

  const text = JSON.stringify(built, null, 2) + "\n";
  assert.equal(readText(builder.OUT_PATH).replace(/\r\n/g, "\n"), text, "the committed record matches a fresh build");
  assert.equal(sha256(readText(amendment.DOC.research)), built.binding.research.sha256);
});

