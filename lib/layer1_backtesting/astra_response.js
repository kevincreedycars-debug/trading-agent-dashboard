"use strict";

/**
 * The Astra research return, imported as inert data.
 *
 * The return answers three asks, names twelve sources and proposes one adapter field list. None of that is an
 * instruction: this module reads the file, checks that it answers *this* export, and writes a record of what it
 * said and what it did not change. It imports no `child_process`, opens no socket and fetches no URL the payload
 * names - a URL in a returned document is a candidate reference, never a destination.
 *
 * What is checked before anything is recorded:
 *
 *   1. the package says of itself that it is research, is not import-ready and does not authorise execution;
 *   2. its `export_sha256` is the sha256 of the export committed here, byte for byte - a return written against
 *      another export is not reconciled, it is refused;
 *   3. `register.sha256` is the sha256 of the committed register;
 *   4. every `ask_id` it answers is an ask the export carries, and every `requirement_ids` entry is a register
 *      requirement;
 *   5. the answer's own factor index is the export's 25 factors, no more and no fewer.
 *
 * What is never done: a requirement status, a factor readiness flag, a storage decision or an owner approval is
 * moved because a returned document asks for it. Each answer is recorded with `changes` set to false and the
 * sentence that explains why, so the next reader cannot mistake a finding for a decision.
 *
 * Research only. Nothing here writes outside `data/usd-layer1-inputs/astra-response-import-v1.json`.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const SCHEMA_VERSION = "usd-l1-astra-response-import-v1";
const STATUS = "RECORDED_NOT_APPLIED";
const AS_OF = "2026-12-11";

const RESPONSE_PATH =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/evidence/astra-response-20261211.json";
const IMPORT_PATH = "data/usd-layer1-inputs/astra-response-import-v1.json";
const EXPORT_PATH = "data/usd-layer1-inputs/astra-requirements-export-v1.json";
const REGISTER_PATH =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json";
const PROXY_BINDING_PATH = "data/usd-layer1-backtester/proxy-dxy-v1/proxy-dxy-binding-v1.json";
const GOLD_BUNDLE_PATH = "data/usd-layer1-backtester/h1-v1/gold.json";

/** The record fields the H1 evidence contract already requires. */
const H1_RECORD_FIELDS = [
  "session_date",
  "value",
  "observed_at_utc",
  "published_at_utc",
  "received_at_utc",
  "vintage",
  "original",
  "operands",
];


/**
 * The adapter fields the return proposes, each mapped to the place this checkout already records it, or to
 * null when nothing does. A null here is the whole of the "format compatibility" work: the field is named in
 * the import record and *not* added to any schema, because widening a record contract because a returned
 * document listed a field is the payload changing the book.
 */
const PROPOSED_FIELD_MAP = [
  { field: "provider", recorded_by: "bundle.source", state: "recorded" },
  { field: "dataset_id", recorded_by: "bundle.input", state: "recorded" },
  { field: "instrument_class", recorded_by: "bundle.instrument", state: "recorded" },
  { field: "observation_date", recorded_by: "record.session_date", state: "recorded" },
  { field: "observation_time", recorded_by: "record.observed_at_utc", state: "recorded" },
  { field: "value", recorded_by: "record.value", state: "recorded" },
  { field: "units", recorded_by: "bundle.transform", state: "partial" },
  { field: "published_at", recorded_by: "record.published_at_utc", state: "recorded" },
  { field: "published_at_precision", recorded_by: null, state: "not_recorded" },
  { field: "available_at", recorded_by: "record.published_at_utc", state: "partial" },
  {
    field: "available_at_basis",
    recorded_by: "lib/layer1_backtesting/h1_acquire.js#CLOCK_POLICY",
    state: "partial",
  },
  { field: "vintage_date", recorded_by: "record.vintage", state: "recorded" },
  { field: "retrieved_at", recorded_by: "record.received_at_utc", state: "recorded" },
  { field: "source_url", recorded_by: "bundle.provenance.raw_manifest -> files[].url", state: "recorded" },
  { field: "raw_capture_hash", recorded_by: "bundle.provenance.raw_manifest -> files[].sha256", state: "recorded" },
  { field: "licence_evidence_url", recorded_by: null, state: "not_recorded" },
];

/** Text that would make the return an instruction to withdraw a recorded decision rather than a finding. */
const WITHDRAWAL_PATTERN = /\b(revoke|revokes|withdraw|withdraws|withdrawn|supersede|supersedes|rescind)\b/i;

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readBuffer(root, relative) {
  return fs.readFileSync(path.join(root, relative));
}

function readJson(root, relative) {
  return JSON.parse(readBuffer(root, relative).toString("utf8"));
}

function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function check(name, ok, detail) {
  return { check: name, result: ok ? "pass" : "fail", detail };
}

function askIdsOf(exported) {
  const ids = new Set();
  for (const factor of exported.factors || []) if (factor.ask_id) ids.add(factor.ask_id);
  return ids;
}

function requirementIdsOf(register) {
  return new Set((register.requirements || []).map((row) => row.id));
}

function factorCodesOf(exported) {
  return (exported.factors || []).map((factor) => factor.code);
}

/**
 * Judge the return against the export committed here.
 *
 * Every problem is a refusal, not a warning: a return that answers a different export, names an ask the export
 * does not carry, or claims its own import readiness cannot be reconciled into this lane's record.
 */
function assessResponse({ response, exported, register, exportSha256, registerSha256, responseSha256 }) {
  const problems = [];
  const checks = [];
  const add = (name, ok, detail) => {
    checks.push(check(name, ok, detail));
    if (!ok) problems.push(`${name}: ${detail}`);
  };

  add("package_kind", response.package_kind === "astra_research_response", `package_kind is ${JSON.stringify(response.package_kind)}`);
  add("research_only_claim", response.research_only === true, `research_only is ${JSON.stringify(response.research_only)}`);
  add(
    "does_not_claim_import_readiness",
    response.import_ready === false,
    `import_ready is ${JSON.stringify(response.import_ready)}; readiness is decided by this importer, never by the payload`
  );
  add(
    "does_not_claim_execution_authority",
    response.execution_authorised_by_file === false,
    `execution_authorised_by_file is ${JSON.stringify(response.execution_authorised_by_file)}`
  );
  add(
    "export_sha256_matches",
    response.export_sha256 === exportSha256,
    `the return was written against ${response.export_sha256} and the committed export is ${exportSha256}`
  );
  add(
    "register_sha256_matches",
    response.register && response.register.sha256 === registerSha256,
    `the return names register ${response.register && response.register.sha256} and the committed register is ${registerSha256}`
  );

  const header = exported.header || {};
  const requested = response.request || {};
  add("export_id_matches", requested.export_id === header.export_id, `request.export_id is ${JSON.stringify(requested.export_id)}`);
  add(
    "export_version_matches",
    requested.export_version === header.export_version,
    `request.export_version is ${JSON.stringify(requested.export_version)}`
  );
  add(
    "export_schema_matches",
    requested.schema_version === header.schema_version,
    `request.schema_version is ${JSON.stringify(requested.schema_version)}`
  );

  const scope = requested.scope || {};
  const expected = header.scope || {};
  for (const field of ["factors", "routes", "requirements", "open_questions", "sessions"]) {
    add(
      `scope_${field}_matches`,
      scope[field] === expected[field],
      `request.scope.${field} is ${JSON.stringify(scope[field])} and the export carries ${JSON.stringify(expected[field])}`
    );
  }
  add("scope_backtest_matches", scope.backtest === expected.backtest, `request.scope.backtest is ${JSON.stringify(scope.backtest)}`);
  add("scope_variant_matches", scope.variant === expected.variant, `request.scope.variant is ${JSON.stringify(scope.variant)}`);

  const asks = askIdsOf(exported);
  const requirements = requirementIdsOf(register);
  const factors = new Set(factorCodesOf(exported));

  const answers = Array.isArray(response.answers) ? response.answers : [];
  add("answers_present", answers.length > 0, `${answers.length} answer(s)`);
  for (const answer of answers) {
    add(`ask_${answer.ask_id}_is_the_export`, asks.has(answer.ask_id), `ask_id ${JSON.stringify(answer.ask_id)} is not an ask the export carries`);
    for (const id of answer.requirement_ids || []) {
      add(`requirement_${id}_is_the_register`, requirements.has(id), `${id} is not a register requirement`);
    }
  }
  const indexed = Array.isArray(response.factor_index) ? response.factor_index : [];
  add("factor_index_is_25", indexed.length === factors.size, `${indexed.length} factors indexed against ${factors.size} in the export`);
  for (const row of indexed) {
    add(`factor_${row.factor}_is_the_export`, factors.has(row.factor), `${row.factor} is not an export factor`);
    for (const id of row.requirement_ids || []) {
      add(`factor_${row.factor}_requirement_${id}`, requirements.has(id), `${id} is not a register requirement`);
    }
  }

  const approvalText = JSON.stringify((response.sources || []).find((source) => source.plan_entry_id === "approved_proxies") || {});
  const answersText = JSON.stringify(answers);
  add(
    "recorded_proxies_not_withdrawn",
    !WITHDRAWAL_PATTERN.test(approvalText) && !WITHDRAWAL_PATTERN.test(answersText),
    "an answer or the approved-proxy entry uses withdrawal language against a recorded decision; a human must reconcile it"
  );

  const spend = response.additional_spend_recommended_usd;
  add(
    "no_spend_recommended",
    spend === 0 || spend === null || spend === undefined,
    `additional_spend_recommended_usd is ${JSON.stringify(spend)}; this lane may not carry a purchase`
  );
  add(
    "no_account_actions",
    Array.isArray(response.account_actions) && response.account_actions.length === 0,
    `account_actions carries ${Array.isArray(response.account_actions) ? response.account_actions.length : "a non-list"}`
  );

  return {
    ok: problems.length === 0,
    problems,
    checks,
    identity: {
      response_file: RESPONSE_PATH,
      response_sha256: responseSha256,
      export_file: EXPORT_PATH,
      export_sha256_actual: exportSha256,
      export_sha256_claimed: text(response.export_sha256),
      export_id: header.export_id || null,
      export_version: header.export_version === undefined ? null : header.export_version,
      register_file: REGISTER_PATH,
      register_sha256_actual: registerSha256,
      register_sha256_claimed: text(response.register && response.register.sha256),
      claimed_export_commit: text(response.commit),
      commit_binding_note:
        "the return names the commit it answered; the binding that is checked is the export hash, because a hash survives a rebase and a commit id does not",
    },
  };
}

/** One answer, recorded with the sentences it used and the moves it does not make. */
function recordAnswer({ answer, exported }) {
  const asked = (exported.factors || []).filter((factor) => factor.ask_id === answer.ask_id);
  return {
    ask_id: answer.ask_id,
    answered_for: asked.map((factor) => ({ factor: factor.code, name: factor.name, addressed_to: factor.addressed_to || [] })),
    requirement_ids: answer.requirement_ids || [],
    register_statement: text(answer.register_statement),
    finding: text(answer.finding),
    action: text(answer.action),
    source: text(answer.source),
    candidate: text(answer.candidate),
    alternative_only: text(answer.alternative_only),
    evidence_quote: text(answer.evidence),
    registered_route_ids: answer.registered_route_ids || [],
    recorded_as: "answer_received",
    changes: {
      register_status: false,
      requirement_status: false,
      factor_readiness: false,
      storage: false,
      engine_input: false,
      why:
        "an answer is source research addressed to this lane; a status moves only on a recorded owner decision or on packaged evidence read back from storage",
    },
    next_move_is_the_named_owners: text(answer.action),
  };
}

/** The two owner decisions the return must not disturb, read from the artefacts that record them. */
function recordedProxies({ root }) {
  const binding = readJson(root, PROXY_BINDING_PATH);
  const gold = readJson(root, GOLD_BUNDLE_PATH);
  return {
    broker_dxy: {
      decision: binding.owner_decision ? binding.owner_decision.id : null,
      dated_on: binding.owner_decision ? binding.owner_decision.dated_on : null,
      variant: binding.variant || null,
      version: binding.version || null,
      file: PROXY_BINDING_PATH,
      quoted: binding.owner_decision ? binding.owner_decision.quoted || [] : [],
    },
    gold_instrument: {
      amendment: gold.amendment ? gold.amendment.id : null,
      version: gold.amendment ? gold.amendment.version : null,
      status: gold.amendment ? gold.amendment.status : null,
      preserves: gold.amendment ? gold.amendment.preserves : null,
      source: gold.source,
      instrument: gold.instrument,
      file: GOLD_BUNDLE_PATH,
      records: Array.isArray(gold.records) ? gold.records.length : null,
    },
    preserved: true,
    preserved_because:
      "the return names the approved proxies as existing access and asks this lane to reconcile the variant binding; it withdraws neither decision, and the import's own withdrawal check passed",
  };
}

/**
 * The adapter the return proposes, diffed against the record contract this checkout already enforces.
 * Nothing is added: the diff is the finding.
 */
function mappingDiff({ response }) {
  const proposed = (response.common_mapping && response.common_mapping.fields) || [];
  const known = new Set(PROPOSED_FIELD_MAP.map((entry) => entry.field));
  const rows = proposed.map(
    (field) => PROPOSED_FIELD_MAP.find((entry) => entry.field === field) || { field, recorded_by: null, state: "not_recorded" }
  );
  return {
    proposed_fields: proposed.length,
    fields_proposed_here_that_this_record_does_not_carry: proposed.filter((field) => !known.has(field)),
    rows,
    recorded: rows.filter((row) => row.state === "recorded").length,
    partial: rows.filter((row) => row.state === "partial").length,
    not_recorded: rows.filter((row) => row.state === "not_recorded").length,
    schema_changes_made: [],
    why:
      "a field list in a returned document is a proposal; widening the H1 record contract because a payload listed a column would let the payload change the book, so the unnamed fields are recorded as gaps and no schema was widened",
    rules_recorded_not_enacted: (response.common_mapping && response.common_mapping.rules) || [],
  };
}


function buildImport({ root }) {
  const responseBuffer = readBuffer(root, RESPONSE_PATH);
  const response = JSON.parse(responseBuffer.toString("utf8"));
  const exported = readJson(root, EXPORT_PATH);
  const register = readJson(root, REGISTER_PATH);
  const exportSha256 = sha256(readBuffer(root, EXPORT_PATH));
  const registerSha256 = sha256(readBuffer(root, REGISTER_PATH));

  const assessment = assessResponse({
    response,
    exported,
    register,
    exportSha256,
    registerSha256,
    responseSha256: sha256(responseBuffer),
  });
  if (!assessment.ok) {
    const error = new Error(
      `the Astra return is refused by ${assessment.problems.length} check(s): ${assessment.problems.join("; ")}`
    );
    error.assessment = assessment;
    throw error;
  }

  const requirements = requirementIdsOf(register);
  const answers = (response.answers || []).map((answer) => recordAnswer({ answer, exported }));
  const sources = (response.sources || []).map((source) => ({
    plan_entry_id: source.plan_entry_id,
    provider: source.provider,
    dataset: source.dataset,
    instrument_class: source.instrument_class,
    requirement_ids: source.requirement_ids || [],
    factor_ids: source.factor_ids || [],
    status: source.status,
    factor_ready: source.factor_ready === true,
    additional_cost_recommended_usd:
      source.price && source.price.additional_cost_recommended_usd !== undefined
        ? source.price.additional_cost_recommended_usd
        : null,
    references: Object.entries(source.urls || {}).flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value])
        .filter((entry) => typeof entry === "string")
        .map((entry) => ({ key, value: entry, kind: /^https:\/\//.test(entry) ? "url" : "route" }))
    ),
    references_are_candidates_only: true,
    next_action: text(source.next_action),
    exceptions: source.exceptions || [],
  }));

  return {
    schema_version: SCHEMA_VERSION,
    status: STATUS,
    imported_on: AS_OF,
    publisher: "data-gatherer",
    purpose:
      "record Astra's returned research against the export this checkout committed, name every move it does not make, and keep the return inert",
    identity: assessment.identity,
    validation: { result: "all_checks_pass", checks: assessment.checks },
    answers,
    sources,
    proxies: recordedProxies({ root }),
    mapping: mappingDiff({ response }),
    not_applied: {
      selected_executable: response.selected_executable === undefined ? null : response.selected_executable,
      selection_action: text(response.selection_action),
      common_mapping_note: text(response.common_mapping && response.common_mapping.note),
      gatherer_actions: response.gatherer_actions || [],
      model_or_internal_dependencies: response.model_or_internal_dependencies || {},
      additional_spend_recommended_usd: response.additional_spend_recommended_usd,
      account_actions: response.account_actions || [],
      why:
        "each of these is a statement about what should happen next; this import records it and executes none of it, because selecting the executable is the coordinator's and spending is the owner's",
    },
    requirements_named_that_the_register_does_not_carry: answers
      .flatMap((answer) => answer.requirement_ids.map((id) => ({ id, answer: answer.ask_id })))
      .filter((entry) => !requirements.has(entry.id)),
    summary: {
      answers: answers.length,
      sources: sources.length,
      factors_indexed: (response.factor_index || []).length,
      requirements_named: new Set(answers.flatMap((answer) => answer.requirement_ids)).size,
      register_status_changed: 0,
      requirements_moved: 0,
      factors_marked_ready: 0,
      schema_fields_added: 0,
      urls_fetched: 0,
      network_calls: 0,
    },
    what_this_does_not_establish: [
      "that any requirement is satisfied: no register status moved, by construction and by test",
      "that any factor is ready: the return says of itself that nothing may be marked ready from it",
      "that the two owner decisions are re-approved: OD-6 and H1-A03 are read from their own files and quoted, not re-dated",
      "that a candidate URL is a route: every URL in the return is recorded as a reference and none was requested",
      "that the selected executable is known: the return leaves it null and asks the coordinator to confirm it",
    ],
  };
}

module.exports = {
  AS_OF,
  EXPORT_PATH,
  GOLD_BUNDLE_PATH,
  H1_RECORD_FIELDS,
  IMPORT_PATH,
  PROPOSED_FIELD_MAP,
  PROXY_BINDING_PATH,
  REGISTER_PATH,
  RESPONSE_PATH,
  SCHEMA_VERSION,
  STATUS,
  askIdsOf,
  assessResponse,
  buildImport,
  mappingDiff,
  recordAnswer,
  recordedProxies,
  requirementIdsOf,
  sha256,
};

