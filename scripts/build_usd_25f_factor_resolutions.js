#!/usr/bin/env node
"use strict";

/**
 * Build the ten-factor resolution record: the dispositions of F7, F8, F9, F12, F13, F16, F17, F21, F22 and F25
 * from the completed research mapping, and the finalised collection requirements that follow from them.
 *
 *   node scripts/build_usd_25f_factor_resolutions.js           write the resolutions JSON
 *   node scripts/build_usd_25f_factor_resolutions.js --check    fail if the file differs from a fresh build
 *
 * Approves no rule, signs no PA-1, collects nothing, dispatches nothing and leaves the request untouched.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const resolutions = require("../lib/layer1_backtesting/usd_25f_factor_resolutions");
const amendment = require("../lib/layer1_backtesting/usd_25f_calendar_contract_amendment");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-factor-resolutions-v1.json";
const AMENDMENT_RECORD = "data/usd-layer1-inputs/usd-25f-calendar-contract-amendment-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const sha256 = (text) => crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
const fingerprint = (relative) => {
  // The digest and the byte count are both taken on the LF text, so they do not move with a checkout's line endings.
  const text = readText(relative).replace(/\r\n/g, "\n");
  return { path: relative, sha256: sha256(text), bytes: Buffer.byteLength(text, "utf8") };
};

const EFFECTS = Object.freeze({
  definitions_and_sources_resolved: 10,
  owner_decisions_answered_from_evidence: 5,
  owner_escalations_remaining: 5,
  requirements_rows_changed: 3,
  collection_permitted_factors: 10,
  collection_permitted_waiting_on_model_approval: 0,
  owner_approvals_20261224_recorded: 5,
  gating_decisions_decided_by_those_approvals: 2,
  factor_rule_approved: false,
  pa1_signed: false,
  backtest_run: false,
  purchase_made: false,
  enquiry_sent: false,
  live_trading_touched: false,
});

const NOT_ESTABLISHED = Object.freeze([
  "It approves no factor rule and no model mapping: approved_model_mappings stays 0, every rulebook row stays unapproved and PA-1 is unsigned.",
  "It is not a readiness claim: no factor is ready, the published reader stays NO_APPROVED_READER and a collected observation may not vote until a rule is approved.",
  "It does not change the collection request: usd-25f-collection-request v1 keeps its fingerprint 4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f and its PENDING_MODEL_APPROVAL status.",
  "It does not edit the final requirements record, the dispatch, the frozen H1 package or any dataset: the finalised rows are stated here and bound to v1 by digest. The pre-amendment CAL-RULE-2 wording on the F23 and F24 rows is superseded here rather than rewritten in a record already issued.",
  "It does not turn a declared proxy into an observation: the DXY.cash tape is still a labelled proxy and no proxy votes without an approved amendment.",
  "It does not re-open an exclusion the adjudication made: F21 and F22 stay excluded unless the owner amends the role at PA-1.",
  "The five owner approvals of 2026-12-24 settle no factor and hold no right: D7 and D8 are decided on the instrument, D2, D5 and D11 are touched and not decided, no purchase is authorised, no enquiry has been sent and no value may be stored under any route.",
  "Acceptance of the six Phase 10 filings into dataset version 10 is not a value: 521 of 521 sessions are stored and no factor is ready.",
]);

function buildDocument() {
  const requirementsV1 = readJson(resolutions.DOC.requirements);
  const register = readJson(resolutions.DOC.board);

  for (const [factorId, row] of Object.entries(resolutions.RESOLUTIONS)) {
    for (const file of row.evidence) {
      if (!fs.existsSync(path.join(ROOT, file))) {
        throw new Error(`build resolutions: ${factorId} cites an evidence path that does not exist: ${file}`);
      }
    }
  }
  const card = (register.cards || []).find((entry) => entry.id === amendment.OWNER_DECISION.card) || null;
  if (!card) throw new Error("build resolutions: the board register carries no BT-102 card");

  const countsByState = {};
  for (const row of Object.values(resolutions.RESOLUTIONS)) {
    countsByState[row.state] = (countsByState[row.state] || 0) + 1;
  }
  const finalised = resolutions.finaliseRequirements(requirementsV1);
  const permitted = new Set(finalised.collection_permitted_factors);
  const waitingOnApproval = resolutions.COLLECTION_REQUIREMENTS_FINAL.filter(
    (row) => row.approval_dependency !== "none" || !permitted.has(row.factor_id)
  ).length;

  return {
    schema_version: resolutions.SCHEMA,
    as_of: resolutions.AS_OF,
    research_only: true,
    authority: resolutions.AUTHORITY,
    binding: {
      research: fingerprint(resolutions.DOC.research),
      requirements_v1: fingerprint(resolutions.DOC.requirements),
      authorisation: fingerprint(resolutions.DOC.authorisation),
      dispatch: fingerprint(resolutions.DOC.dispatch),
      request: fingerprint(resolutions.DOC.request),
      rulebook_v1: fingerprint(resolutions.DOC.rulebookV1),
      contract: fingerprint(resolutions.DOC.contract),
      amendment_record: fingerprint(AMENDMENT_RECORD),
      board_register: fingerprint(resolutions.DOC.board),
      owner_decisions_20261224: fingerprint(resolutions.DOC.ownerDecisions),
      seal_record_v10: fingerprint(resolutions.DOC.sealRecordV10),
    },
    research: {
      path: resolutions.DOC.research,
      prepared: "2026-12-21",
      trace_as_of: "2026-12-20",
      targets: Object.keys(resolutions.RESOLUTIONS),
      authority: "research mapping only: approved_mappings_supported 0 for the ten targets, approved_model_mappings 0 overall",
    },
    resolutions: Object.fromEntries(
      Object.entries(resolutions.RESOLUTIONS).map(([factorId, row]) => [
        factorId,
        { ...row, evidence: row.evidence.slice(), approved_mapping: null, approved_for_model: false },
      ])
    ),
    resolutions_counts_by_state: countsByState,
    owner_decisions: Object.entries(resolutions.RESOLUTIONS).map(([factorId, row]) => ({
      od: row.od,
      factor_id: factorId,
      state: row.state,
      owner: row.owner,
      disposition: row.next_action,
    })),
    collection_requirements: {
      ...finalised,
      collection_permitted: resolutions.COLLECTION_REQUIREMENTS_FINAL.map((row) => ({ ...row })),
      collection_permitted_waiting_on_model_approval: waitingOnApproval,
      note:
        "the ten collection-permitted observations wait on the publication clock, the stale-session ledger and one open rights term (D11), and on no model approval; the calendar package is staged with 472 verified and 49 unknown; the fourteen that are not permitted wait on an owner right or source decision, and five require no collection at all",
    },
    owner_escalations: resolutions.OWNER_ESCALATIONS.map((row) => ({ ...row })),
    owner_approvals: {
      ...resolutions.OWNER_APPROVALS,
      decisions: resolutions.OWNER_APPROVALS.decisions.map((row) => ({ ...row })),
      gating_decisions_decided: resolutions.OWNER_APPROVALS.gating_decisions_decided.slice(),
      gating_decisions_touched_not_decided: resolutions.OWNER_APPROVALS.gating_decisions_touched_not_decided.slice(),
      gating_decisions_still_open: resolutions.OWNER_APPROVALS.gating_decisions_still_open.slice(),
      note:
        "the five approvals of 2026-12-24 are quoted as recorded; the factor resolutions above keep their states, the escalations above keep their owners, and the approvals are cited inside the dispositions they touch",
    },
    phase_10: {
      ...resolutions.PHASE_10,
      closed_tasks: resolutions.PHASE_10.closed_tasks.slice(),
      filings: resolutions.PHASE_10.filings.map((row) => ({ ...row, factors: row.factors.slice() })),
      note:
        "the six filings accepted into dataset version 10 on 2026-12-24, with the finding each disposition reads from them; acceptance changes no state, no permission and no readiness",
    },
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
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_factor_resolutions.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const count = Object.keys(document.resolutions).length;
  process.stdout.write(
    `wrote ${OUT_PATH} (${count} factors resolved, ${document.collection_requirements.collection_permitted_factors.length} collection-permitted, ` +
      `${document.owner_escalations.length} owner escalations, states ${JSON.stringify(document.collection_requirements.states)}) ` +
      `sha256 ${crypto.createHash("sha256").update(text).digest("hex")}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, OUT_PATH };

