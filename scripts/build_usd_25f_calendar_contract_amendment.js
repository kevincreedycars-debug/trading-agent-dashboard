#!/usr/bin/env node
"use strict";

/**
 * Build the H1-A04 calendar contract amendment record: task DQ-08 applied, the owner's BT-102 freshness rule
 * answered by CAL-RULE-2, contract item U6 resolved, and the candidate bundle re-validated under the amended
 * requirement.
 *
 *   node scripts/build_usd_25f_calendar_contract_amendment.js           write the amendment JSON
 *   node scripts/build_usd_25f_calendar_contract_amendment.js --check    fail if the file differs from a build
 *
 * The frozen H1 package is never edited: the amendment is a delta record against it, and the builder runs the
 * package's own `verify.js` so an amendment that broke the package fails here. Approves no rule, signs no PA-1,
 * runs no backtest, buys nothing.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const amendment = require("../lib/layer1_backtesting/usd_25f_calendar_contract_amendment");
const { CALENDAR_CURRENCY_RULE } = require("../lib/layer1_backtesting/usd_25f_calendar_currency_rule");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-calendar-contract-amendment-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
/** Every digest this record publishes is the sha256 of the LF text, the convention the other records use. */
const sha256 = (text) => crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
const fingerprint = (relative) => {
  // The digest and the byte count are both taken on the LF text, so they do not move with a checkout's line endings.
  const text = readText(relative).replace(/\r\n/g, "\n");
  return { path: relative, sha256: sha256(text), bytes: Buffer.byteLength(text, "utf8") };
};

/** Run the frozen package's own verify.js; a throw fails the build, which is acceptance line one of DQ-08. */
function runPackageVerify() {
  const script = path.join(ROOT, amendment.DOC.packageVerify);
  execFileSync(process.execPath, [script], {
    cwd: path.join(ROOT, "backtester/packages/USD-L1-25F-H1-v0.1.0"),
    stdio: "pipe",
  });
  return "passed";
}

const EFFECTS = Object.freeze({
  rule_defect_freshness_cleared_on_the_calendar_contract: true,
  f23_f24_contract_blocker_removed: true,
  h1_package_bytes_changed: false,
  dataset_v8_edited: false,
  factor_rule_approved: false,
  pa1_signed: false,
  backtest_run: false,
  purchase_made: false,
  live_trading_touched: false,
});

const NOT_ESTABLISHED = Object.freeze([
  "It approves no factor rule and no model mapping: approved_model_mappings stays 0, F23 and F24 stay calendar context read beside the call and never cast a vote, and PA-1 is unsigned.",
  "It does not stage the calendar: task DQ-07 is issued to the Data Gatherer and the after figures are a projection with the D1 evidence attached, not a readiness claim.",
  "It does not turn the 49 unknown sessions into zero releases or into a filled value; they stay unknown with the clause that blocked them.",
  "It does not establish a publisher publication time earlier than the capture: the capture instant is a conservative upper bound and a printed last-modified date is the publisher's own statement.",
  "It does not edit the frozen H1 package, the request, the dispatch, the final requirements, the contract record or any dataset: the amendment is a separate dated record.",
]);

function buildDocument() {
  const packageInputs = readJson(amendment.DOC.packageInputs);
  amendment.assertReplacementHolds(packageInputs);
  const dispatch = readJson(amendment.DOC.dispatch);
  const contract = readJson(amendment.DOC.contract);
  const status = readJson(amendment.DOC.status);
  const register = readJson(amendment.DOC.register);

  const task = (dispatch.tasks || []).find((entry) => entry.task_id === "DQ-08") || null;
  if (!task) throw new Error("build amendment: the dispatch record carries no DQ-08 task");
  const requiredChange =
    (((dispatch.calendar_requirement_resolution || {}).resolved_requirement || {}).required_contract_change) || {};
  const u6 = (contract.unresolved || []).find((entry) => entry.id === "U6") || null;
  if (!u6) throw new Error("build amendment: contract-v1.json carries no U6 item");
  const card = (register.cards || []).find((entry) => entry.id === amendment.OWNER_DECISION.card) || null;
  if (!card) throw new Error("build amendment: the board register carries no BT-102 card");

  const verify = runPackageVerify();
  const revalidation = amendment.revalidate({
    status,
    calendar: {
      verified: amendment.HISTORICAL_EVIDENCE.verified_under_cal_rule_2,
      unknown: amendment.HISTORICAL_EVIDENCE.unknown_under_cal_rule_2,
    },
  });

  return {
    schema_version: amendment.SCHEMA,
    as_of: amendment.AS_OF,
    research_only: true,
    authority: amendment.AUTHORITY,
    binding: {
      requirements: fingerprint(amendment.DOC.requirements),
      authorisation: fingerprint(amendment.DOC.authorisation),
      dispatch: fingerprint(amendment.DOC.dispatch),
      contract: fingerprint(amendment.DOC.contract),
      currency_rule: fingerprint(amendment.DOC.currencyRule),
      validator: fingerprint(amendment.DOC.validator),
      package_inputs: fingerprint(amendment.DOC.packageInputs),
      package_sums: fingerprint(amendment.DOC.packageSums),
      input_status: fingerprint(amendment.DOC.status),
      board_register: fingerprint(amendment.DOC.register),
      research: fingerprint(amendment.DOC.research),
      h1_package_verify: { script: amendment.DOC.packageVerify, result: verify },
    },
    resolves: {
      task_dq08: {
        task_id: task.task_id,
        lane: task.lane,
        gap: task.gap,
        owner: task.owner,
        factors: task.factors,
        status_before: task.status,
        status_after: "applied",
        work: task.work,
        acceptance: task.acceptance,
        acceptance_status: {
          "the package verify still passes after the amendment":
            `passed: ${amendment.DOC.packageVerify} ran unchanged against the frozen package`,
          "the validator reproduces 472 verified and 49 unknown on the D1 rows":
            "reproduced on 2026-12-22 with the rule's own evaluateSession over the D1 receipt (0a46dd5a...)",
          "no rule is approved and no PA-1 is signed by the amendment":
            "it is a freshness rule for a context input, not a factor rule: approved_model_mappings 0, pa1_signed false",
        },
        was_required_contract_change: requiredChange,
      },
      owner_decision_bt102: {
        ...amendment.OWNER_DECISION,
        card_title_in_the_register: card.title,
        status_before: "waiting_on_you",
        status_after: "done",
        decided_on: amendment.AS_OF,
      },
      contract_item_u6: {
        id: u6.id,
        scope: u6.scope,
        was: u6.what,
        next_action_was: u6.next_action,
        resolved_by: "H1-A04 and CAL-RULE-2; the calendar freshness question is no longer an open rule item",
      },
    },
    rule: {
      id: CALENDAR_CURRENCY_RULE.id,
      title: CALENDAR_CURRENCY_RULE.title,
      decided_at: CALENDAR_CURRENCY_RULE.decided_at,
      decided_by: CALENDAR_CURRENCY_RULE.decided_by,
      source: amendment.DOC.currencyRule,
      clauses: CALENDAR_CURRENCY_RULE.clauses.map((clause) => ({ id: clause.id, code: clause.code, text: clause.text })),
      keeps: CALENDAR_CURRENCY_RULE.keeps.slice(),
    },
    amendment: {
      ...amendment.AMENDMENT,
      package: {
        preserves: amendment.AMENDMENT.preserves,
        inputs_sha256: sha256(readText(amendment.DOC.packageInputs)),
        sums_sha256: sha256(readText(amendment.DOC.packageSums)),
        verify,
      },
    },
    historical_evidence: amendment.HISTORICAL_EVIDENCE,
    revalidation,
    effects: EFFECTS,
    what_this_does_not_establish: NOT_ESTABLISHED,
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const document = buildDocument();
  const text = JSON.stringify(document, null, 2) + "\n";
  const target = path.join(ROOT, OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_calendar_contract_amendment.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const counts = document.revalidation;
  process.stdout.write(
    `wrote ${OUT_PATH} (H1-A04 ${document.amendment.version}, calendar 24 h -> ${document.amendment.with.freshness_rule.rule_id}; ` +
      `ready ${counts.before.ready} -> ${counts.after_with_the_calendar_staged.ready} of ${counts.before.sessions}, ` +
      `eligible cells ${counts.before.eligible_cells} -> ${counts.after_with_the_calendar_staged.eligible_cells}) ` +
      `sha256 ${crypto.createHash("sha256").update(text).digest("hex")}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, OUT_PATH };
