"use strict";

/**
 * The engine's acceptance step between a delivered dataset version and the published consumption record.
 *
 * What this is: the checklist the coordinator runs when the gatherer reports that a version has been reconciled and
 * its package identities republished. It reads the evidence in the order the identity is built - candidate, executable
 * model, requirements, period, dataset version, package identities, digests - and only then reads a value through the
 * same loader and consumer the published record comes from. It is a reader: it collects nothing, transforms nothing,
 * fills nothing, and its only write is the consumer's own record, behind an explicit flag.
 *
 * What it refuses, by name, rather than proceeding:
 *   - a version the status, the manifest and the dataset document do not all name;
 *   - a period, candidate, model or requirement set that is not the selected one;
 *   - a package identity or digest the published manifest does not also name;
 *   - a scoring verdict that disagrees with the register's own state: while `X-06`, `X-07`, `X-11` or `TGT-03` is
 *     unresolved there, `scoring.allowed` must be false and that requirement must be named; once the register carries
 *     a resolution, a verdict is read as the rules' own evidence rather than judged here.
 *
 * A recorded pass is not readiness. Loading a full window of packages proves the connection between the gatherer's
 * store and the engine, and nothing about the model, the label or a morning.
 *
 * Dataset acceptance is not model-rule approval, and the gate reflects that in both directions: this step never
 * requires a requirement to stay unresolved, and it never treats its own pass as the approval of a rule. It reads the
 * register, reads the consumer's verdict, and holds them to each other.
 */

const fs = require("node:fs");
const path = require("node:path");

const consumer = require("../lib/layer1_backtesting/challenger_input_consumer");
const collection = require("../lib/layer1_backtesting/gatherer_collection_request");
const gathererDataset = require("../lib/layer1_backtesting/gatherer_dataset");
const scoringEligibility = require("../lib/layer1_backtesting/scoring_eligibility");
const target = require("../lib/layer1_backtesting/target_model_identity");

const ROOT = path.resolve(__dirname, "..");
const IDENTITY_PATH = "data/usd-layer1-inputs/target-model-identity-v1.json";
// The register is the only file that says whether a rule requirement is still open, so the scoring gate is read from
// it rather than assumed from the requirement ids.
const REGISTER_PATH = collection.REGISTER_FILE;

function readJson(root, relative) {
  try {
    return { value: JSON.parse(fs.readFileSync(path.join(root, relative), "utf8").replace(/^\uFEFF/, "")), error: null };
  } catch (error) {
    return { value: null, error: `${relative}: ${error.message}` };
  }
}

function version(value) {
  return value === null || value === undefined || value === "" ? null : String(value);
}

/** One check, its pass, and the sentence a reader needs when it fails. The problems are copied: every check builds its
 * own list, so a later check can neither empty nor add to an earlier one. */
function check(id, question, problems = [], detail = null) {
  const list = problems.slice();
  return { id, question, ok: list.length === 0, problems: list, detail };
}

/**
 * The scoring gate, read from the register rather than asserted about the requirement ids.
 *
 * Three permissions are separate here, and the gate keeps them apart. Whether a *dataset* may be recorded is this
 * step's question; whether the *candidate's rules* are approved is the register's, and this function reads the answer
 * instead of supplying one; and whether a *score* may be produced is neither of those, because a status field is not a
 * coefficient. So:
 *
 *   - while any of `X-06`, `X-07`, `X-11`, `TGT-03` is `UNRESOLVED`, `scoring.allowed` must be false and that
 *     requirement must be named among the blockers - a record that scored would be a rule this research never wrote;
 *   - when the register carries a resolution for all four, a refusal is accepted either way, and a stale citation of a
 *     resolved requirement is reported rather than hidden;
 *   - and an `allowed: true` verdict is admitted only when every other applicable requirement is closed *and* the
 *     verdict arrives with `usd-l1-scoring-eligibility-v1` evidence: the registered rule artefact with its version and
 *     a digest reproduced from the file, the evaluation configuration frozen before validation and holdout, and a model
 *     that declares a rule. Resolving four rows is not what enables scoring, and this step supplies none of the
 *     artefacts it names.
 *
 * @param {object} options
 * @param {object|null} options.register the loaded `requirements.register.json`
 * @param {object} [options.scoring] the consumer's verdict
 * @param {object|null} [options.evidence] the record `scoring_eligibility.assess(...)` returned, when one exists
 * @param {string} [options.registerPath] where the register was read from, for the report
 * @returns {{ok: boolean, problems: string[], detail: object}}
 */
function assessScoringGate({ register = null, scoring = {}, evidence = null, registerPath = REGISTER_PATH } = {}) {
  const problems = [];
  const states = scoringEligibility.requirementsOf(register);
  const openStates = states.filter((state) => state.open);
  const unreadableStates = states.filter((state) => state.unknown);
  const ruleStates = target.MISSING_RULE_REQUIREMENTS.map((id) => {
    const found = states.find((state) => state.id === id) || null;
    return found ? { requirement: found.id, status: found.status, unresolved: found.open } : null;
  }).filter(Boolean);
  // The same question the scorer asks: which requirements block *a score*, by the scope the register declares. An open
  // input requirement is deferred to the register's own missing-data rules and is reported rather than counted.
  const blocking = scoringEligibility.blockingRequirements(register);
  const eligibilityProblems = evidence && Array.isArray(evidence.problems) ? evidence.problems : [];
  const detail = {
    register: registerPath,
    allowed: typeof scoring.allowed === "boolean" ? scoring.allowed : null,
    unresolved: [],
    resolved: [],
    blocked_by: [],
    closed_for: [],
    stale_rule_blockers: [],
    applicable_requirements: states.length,
    open_requirements: openStates.map((state) => state.id),
    open_count: openStates.length,
    unreadable_status: unreadableStates.map((state) => ({ requirement: state.id, status: state.status })),
    blocking: {
      count: blocking.count,
      by_scope: blocking.by_scope,
      requirements: blocking.requirements.slice(0, 12),
    },
    deferred_inputs: blocking.deferred.map((entry) => ({ requirement: entry.requirement, handled_by: entry.handled_by })),
    unstated_applicability: blocking.unstated_applicability,
    missing_data_rules: { ok: blocking.missing_data_rules.ok, problems: blocking.missing_data_rules.problems },
    eligibility: {
      present: Boolean(evidence),
      schema_version: evidence ? evidence.schema_version || null : null,
      eligible: evidence ? evidence.eligible === true : null,
      problem_count: eligibilityProblems.length,
      reasons: eligibilityProblems.slice(0, 5),
    },
    note:
      "dataset acceptance and model-rule approval are separate: this check reads the register's state and the " +
      "consumer's verdict, and never requires a requirement to stay unresolved or to become resolved"
  };

  if (!register) {
    problems.push(`${registerPath} could not be read, so whether ${target.MISSING_RULE_REQUIREMENTS.join(", ")} are open is unknown`);
  }

  // A requirement that has vanished is an error, not an empty row: silence must not read as resolution either.
  for (const id of target.MISSING_RULE_REQUIREMENTS) {
    if (!states.some((state) => state.id === id)) {
      problems.push(`${registerPath} no longer carries ${id}, so its state cannot be read`);
    }
  }

  detail.unresolved = ruleStates.filter((state) => state.unresolved).map((state) => state.requirement);
  detail.resolved = ruleStates
    .filter((state) => !state.unresolved)
    .map((state) => ({ requirement: state.requirement, status: state.status }));
  detail.blocked_by = [...new Set((scoring.blocked_by || []).reduce((ids, entry) => ids.concat((entry && entry.requirement) || []), []))];

  if (detail.allowed === null) {
    problems.push("scoring.allowed is not a boolean, so the consumer's verdict is not recorded");
  }
  if (detail.allowed !== null && detail.unresolved.length > 0) {
    if (detail.allowed !== false) {
      problems.push(`scoring.allowed is ${detail.allowed} while ${detail.unresolved.join(", ")} remain unresolved in the register`);
    } else {
      for (const id of detail.unresolved) {
        if (!detail.blocked_by.includes(id)) problems.push(`${id} is unresolved and not named among the scoring blockers`);
      }
    }
  }
  if (ruleStates.length === target.MISSING_RULE_REQUIREMENTS.length && detail.unresolved.length === 0) {
    detail.model_rule_approval = "the register carries a resolution for all four; this step reads it and does not grant it";
    if (detail.allowed === false) {
      detail.stale_rule_blockers = detail.blocked_by.filter((id) => target.MISSING_RULE_REQUIREMENTS.includes(id));
      detail.closed_for = (scoring.blocked_by || [])
        .filter((entry) => entry && !((entry.requirement || []).some((id) => target.MISSING_RULE_REQUIREMENTS.includes(id))))
        .map((entry) => entry.id);
    }
  }

  // A resolved register is not a scorable model. The four rows are decisions; a score needs the artefacts those
  // decisions describe, so the two gaps are reported together and the reader sees the whole of it at once.
  if (detail.allowed === true) {
    if (blocking.count > 0) {
      const shown = blocking.requirements
        .slice(0, 6)
        .map((entry) => `${entry.requirement} (${entry.scope})`)
        .join(", ");
      problems.push(
        `scoring.allowed is true while ${blocking.count} requirement(s) still block a score (${shown}` +
          `${blocking.count > 6 ? ", ..." : ""}): resolving the four rule rows does not close what the register scopes ` +
          "to execution, evaluation or publication"
      );
    }
    for (const state of unreadableStates) {
      problems.push(`${state.id} carries ${state.status}, which reads as neither open nor resolved`);
    }
    const admission = scoringEligibility.admissible(evidence);
    for (const line of admission.problems) {
      problems.push(`scoring.allowed is true without admissible eligibility evidence: ${line}`);
    }
    if (admission.ok) {
      detail.model_scoring_evidence = { rules: evidence.rules, evaluation: evidence.evaluation };
    }
  }

  return { ok: problems.length === 0, problems, detail };
}

/**
 * The whole acceptance, in memory. Nothing is written here, so a caller can ask the question as often as it likes.
 *
 * @param {object} options
 * @param {string} [options.root] repository root
 * @param {number|null} [options.datasetVersion] the version under acceptance; defaults to the version the status names
 * @param {string} [options.datasetDir] where the dataset document is read from
 * @returns {object} `{ ok, checks, record, selected, would_replace_record }`
 */
function runAcceptance({ root = ROOT, datasetVersion = null, datasetDir = gathererDataset.DATASET_DIR } = {}) {
  const statusRead = readJson(root, consumer.STATUS_PATH);
  const assignmentRead = readJson(root, consumer.ASSIGNMENT_PATH);
  const identityRead = readJson(root, IDENTITY_PATH);
  const status = statusRead.value || {};
  const assignment = assignmentRead.value || {};
  const identityFile = (identityRead.value && identityRead.value.target) || {};
  const requested = consumer.REQUESTED;

  const reportedVersion = version(status.identity && status.identity.dataset && status.identity.dataset.version);
  const selected = datasetVersion === null ? reportedVersion : String(datasetVersion);
  const problems = [];

  // 1. A version to accept, and the evidence that names it.
  if (!statusRead.value) problems.push(statusRead.error);
  if (!assignmentRead.value) problems.push(assignmentRead.error);
  if (!identityRead.value) problems.push(identityRead.error);
  if (!/^\d+$/.test(String(selected === null ? "" : selected))) {
    problems.push(`no dataset version is selected and the status names none: ${JSON.stringify(selected)}`);
  }
  const selection = check("selection", "is there one dataset version under acceptance?", problems, {
    selected,
    selected_from: datasetVersion === null ? consumer.STATUS_PATH : "the command line",
    dataset_dir: datasetDir
  });

  // 2. Candidate, executable model and requirement set: the identity the engine is allowed to read.
  problems.length = 0;
  const spec = (status.identity && status.identity.research_specification) || {};
  const executable = (status.identity && status.identity.executable_model) || {};
  const assigned = (status.identity && status.identity.gatherer_assignment) || {};
  const binding = target.assessBinding({ candidate_id: spec.id, challenger_id: executable.id });
  for (const line of binding.problems) problems.push(line);
  if (version(spec.id) !== target.CANDIDATE.id) problems.push(`candidate: expected ${target.CANDIDATE.id}, received ${version(spec.id)}`);
  if (version(spec.version) !== target.CANDIDATE.specification_version) {
    problems.push(`candidate specification version: expected ${target.CANDIDATE.specification_version}, received ${version(spec.version)}`);
  }
  if (version(executable.id) !== target.CHALLENGER.id) problems.push(`model: expected ${target.CHALLENGER.id}, received ${version(executable.id)}`);
  if (version(executable.frozen_on) !== target.CHALLENGER.frozen_on) {
    problems.push(`model freeze date: expected ${target.CHALLENGER.frozen_on}, received ${version(executable.frozen_on)}`);
  }
  const publishedAssignment = identityFile.assignment || {};
  if (version(assigned.id) !== version(publishedAssignment.id) || version(assigned.version) !== version(publishedAssignment.version)) {
    problems.push(
      `assignment: the status names ${version(assigned.id)} ${version(assigned.version)}, the published identity names ${version(publishedAssignment.id)} ${version(publishedAssignment.version)}`
    );
  }
  if (Number(publishedAssignment.requirements) !== 62 || Number(publishedAssignment.chains) !== 25) {
    problems.push(`requirements: expected the 62-requirement, 25-chain register, received ${publishedAssignment.requirements} / ${publishedAssignment.chains}`);
  }
  const candidateModel = check("candidate_model_requirements", "is this the selected candidate, model and requirement set?", problems, {
    candidate: `${target.CANDIDATE.id} ${target.CANDIDATE.specification_version}`,
    model: target.CHALLENGER.id,
    assignment: `${version(publishedAssignment.id)} ${version(publishedAssignment.version)}`,
    requirements: publishedAssignment.requirements === undefined ? null : publishedAssignment.requirements,
    chains: publishedAssignment.chains === undefined ? null : publishedAssignment.chains,
    unresolved_rule_requirements: target.MISSING_RULE_REQUIREMENTS.slice()
  });

  // 3. The period, before any count is drawn over it.
  problems.length = 0;
  const statusPeriod = status.period || {};
  const assignmentPeriod = assignment.period || {};
  const identityPeriod = publishedAssignment.period || {};
  for (const [where, period, sessions] of [
    ["status", statusPeriod, statusPeriod.sessions],
    ["assignment", assignmentPeriod, assignmentPeriod.session_starts],
    ["published identity", identityPeriod, identityPeriod.sessions]
  ]) {
    if (version(period.start) !== requested.start || version(period.end) !== requested.end) {
      problems.push(`${where} period: expected ${requested.start}..${requested.end}, received ${version(period.start)}..${version(period.end)}`);
    }
    if (Number(sessions) !== Number(requested.sessions)) {
      problems.push(`${where} sessions: expected ${requested.sessions}, received ${sessions === undefined ? null : sessions}`);
    }
  }
  if (statusPeriod.requested_period_confirmed !== true) problems.push("status: the requested period is not recorded as confirmed");
  const period = check("period", "is the period the confirmed requested period?", problems, {
    start: requested.start,
    end: requested.end,
    sessions: requested.sessions
  });

  // 4. The dataset version, named in every place the status records it.
  problems.length = 0;
  const datasetIdentity = (status.identity && status.identity.dataset) || {};
  const packageIdentity = status.package_identity || {};
  const manifestBlock = (assignment.runtime_evidence && assignment.runtime_evidence.manifest) || {};
  const manifestRows = (manifestBlock.packages && manifestBlock.packages.rows) || [];
  const places = [
    ["identity.dataset.version", datasetIdentity.version],
    ["package_identity.dataset_version", packageIdentity.dataset_version],
    ["runtime_evidence.manifest.dataset_version", manifestBlock.dataset_version]
  ];
  for (const [where, value] of places) {
    // A field the status does not carry at all is reported, not assumed: silence is not agreement.
    if (version(value) === null) problems.push(`${where}: not recorded, so agreement with version ${selected} is not established`);
    else if (version(value) !== selected) problems.push(`${where}: expected ${selected}, received ${version(value)}`);
  }
  const datasetVersionCheck = check("dataset_version", `does every status field name version ${selected}?`, problems, {
    places: places.map(([where, value]) => ({ where, value: version(value) }))
  });

  // 5. The manifest rows: one per requested session, each with an identity and a digest.
  problems.length = 0;
  if (manifestRows.length === 0) problems.push(`${consumer.ASSIGNMENT_PATH}#runtime_evidence.manifest.packages.rows carries no rows`);
  if (manifestRows.length !== Number(requested.sessions)) {
    problems.push(`manifest rows: expected ${requested.sessions}, received ${manifestRows.length}`);
  }
  const rowsWithVersion = manifestRows.filter((row) => version(row.dataset_version) !== null);
  if (rowsWithVersion.length > 0) {
    const wrong = rowsWithVersion.filter((row) => version(row.dataset_version) !== selected);
    if (wrong.length) problems.push(`${wrong.length} manifest row(s) name a dataset version other than ${selected}`);
  }
  // The manifest row names the digest `sha256`; the dataset document names it `content_sha256`. Either is the same
  // content digest, and a row carrying neither is the finding.
  const unidentifiedRows = manifestRows.filter((row) => !row.package_id || (!row.content_sha256 && !row.sha256));
  if (unidentifiedRows.length) problems.push(`${unidentifiedRows.length} manifest row(s) carry no package id or no content digest`);
  const duplicateIds = manifestRows.length - new Set(manifestRows.map((row) => row.package_id)).size;
  if (manifestRows.length && duplicateIds > 0) problems.push(`${duplicateIds} duplicate package id(s) in the manifest`);
  const manifest = check("manifest_rows", "is there one manifest row per requested session, with an identity and a digest?", problems, {
    rows: manifestRows.length,
    expected_rows: requested.sessions,
    rows_naming_the_version: rowsWithVersion.length
  });

  // 6. The dataset document itself, through the loader the rest of the tree reads.
  problems.length = 0;
  const requestedVersion = /^\d+$/.test(String(selected)) ? Number(selected) : Number.NaN;
  const selectionResult = gathererDataset.resolve({ root, key: consumer.COMPONENT.key, version: requestedVersion, dir: datasetDir });
  if (!selectionResult.ok) problems.push(selectionResult.reason);
  const document = selectionResult.document || null;
  const records = (document && Array.isArray(document.records) && document.records) || [];
  const packages = (document && document.dataset && Array.isArray(document.dataset.packages) && document.dataset.packages) || [];
  if (selectionResult.ok && records.length !== Number(requested.sessions)) {
    // Not the selector's refusal: a short window is a fact about the period, and it is stated rather than accepted.
    problems.push(`${selectionResult.path} carries ${records.length} record(s) for a ${requested.sessions}-session period`);
  }
  const datasetFile = check("dataset_file", `does the selected directory hold a readable version ${selected}?`, problems, {
    path: selectionResult.path || null,
    dir: datasetDir,
    records: records.length,
    packages: packages.length
  });

  // 7. Package identities and digests: the dataset's own set, joined to the published manifest.
  problems.length = 0;
  const agreement = selectionResult.status_agreement || {};
  const withValue = records.filter((record) => typeof record.value === "number" && Number.isFinite(record.value)).length;
  if (!selectionResult.ok) {
    problems.push("not reached: the dataset document could not be selected, so no identity was read");
  } else {
    if (agreement.matched !== records.length) problems.push(`status_agreement.matched: expected ${records.length}, received ${agreement.matched}`);
    if (agreement.unidentified !== 0) problems.push(`status_agreement.unidentified: expected 0, received ${agreement.unidentified}`);
    if (agreement.mismatched !== 0) problems.push(`status_agreement.mismatched: expected 0, received ${agreement.mismatched}`);
    if (agreement.holds !== true) problems.push("status_agreement: the published status does not hold this set of packages");
    const duplicateRecordIds = records.length - new Set(records.map((record) => record.package && record.package.package_id)).size;
    if (duplicateRecordIds > 0) problems.push(`${duplicateRecordIds} duplicate package id(s) among the dataset's records`);
    const noDigest = records.filter((record) => !record.package || !record.package.content_sha256 || record.package.sha256_reproduced !== true);
    if (noDigest.length) problems.push(`${noDigest.length} record(s) carry no reproduced content digest`);
  }
  const packageIdentities = check("package_identities", "does every stored package identity join the published manifest by id and digest?", problems, {
    records: records.length,
    matched: agreement.matched === undefined ? null : agreement.matched,
    unidentified: agreement.unidentified === undefined ? null : agreement.unidentified,
    mismatched: agreement.mismatched === undefined ? null : agreement.mismatched,
    digests_reproduced: (document && document.dataset && document.dataset.hashes_reproduced) || null,
    records_with_a_prepared_value: withValue,
    note: "a record without a prepared value is not a failure of identity; it is reported, so delivery and readiness stay apart"
  });

  return finish({
    root,
    datasetVersion: requestedVersion,
    datasetDir,
    selected,
    checks: [selection, candidateModel, period, datasetVersionCheck, manifest, datasetFile, packageIdentities]
  });
}

/** The consumer's own read, and the verdict that stops a scored record being published. */
function finish({ root, datasetVersion, datasetDir, selected, checks }) {
  const record = consumer.consume({ root, datasetVersion, datasetDir });

  const readProblems = [];
  if (!record.ok) {
    const refusal = record.refused || {};
    readProblems.push(`the consumer refused at ${refusal.stage || "identity"}`);
    for (const problem of refusal.problems || []) readProblems.push(`${problem.field}: ${problem.why}`);
  }
  const consumerCheck = check("consumer_read", `does the consumer read version ${selected} under this identity?`, readProblems, {
    ok: record.ok,
    rows: record.rows.length,
    joined: record.join ? record.join.matched : null,
    refused_at: (record.refused && record.refused.stage) || null
  });

  // The register says whether a rule requirement is open; whether the artefacts a score actually consumes exist is a
  // separate question, asked here with no artefacts offered, so the answer is the truth about this checkout rather than
  // a permission. Asking it enables nothing.
  const registerRead = readJson(root, REGISTER_PATH);
  const eligibility = scoringEligibility.assess({
    register: registerRead.value,
    model: { id: target.CANDIDATE.id, rule_defined: target.CANDIDATE.rule_defined, is_the_candidate: true },
    artefacts: [],
    evaluation: null,
    root,
    registerPath: REGISTER_PATH
  });
  const gate = assessScoringGate({
    register: registerRead.value,
    scoring: record.scoring || {},
    evidence: eligibility.evidence
  });
  if (registerRead.error) gate.problems.unshift(registerRead.error);
  const scoringCheck = check(
    "scoring_gate",
    "is the scoring verdict consistent with the register's own state, and is a score backed by registered evidence?",
    gate.problems,
    gate.detail
  );
  scoringCheck.ok = gate.ok && !registerRead.error;

  // A job that starts under one selection and finishes under another must not write its rows under the second one.
  const holdProblems = [];
  const first = consumer.openRun({ root, datasetVersion, datasetDir });
  const second = consumer.openRun({ root, datasetVersion, datasetDir });
  if (!first.ok || !second.ok) holdProblems.push("a run could not be opened twice, so the selection cannot be held while the run is open");
  else {
    if (first.identity_digest !== second.identity_digest) holdProblems.push("the identity digest moved between two reads of the same selection");
    const seal = consumer.sealRun(first, { identity: second.identity });
    if (!seal.ok) for (const problem of seal.problems) holdProblems.push(problem.why);
  }
  const holdCheck = check("identity_held", "does the selection hold while the run is open?", holdProblems, {
    identity_digest: first.ok ? first.identity_digest : null
  });

  const all = checks.concat([consumerCheck, scoringCheck, holdCheck]);
  const ok = all.every((entry) => entry.ok);
  return {
    ok,
    checks: all,
    record,
    selected,
    dataset_version: datasetVersion,
    dataset_dir: datasetDir,
    would_replace_record: ok,
    note: ok
      ? "every check passed; the record may be regenerated, loading the window proves the connection and nothing about " +
        "readiness, and no rule requirement had to stay open for this to pass"
      : "no check may be skipped: the failing checks are the answer, and the published record stays as it was"
  };
}

function main(argv = []) {
  const flag = (name) => {
    const index = argv.indexOf(name);
    const joined = (argv.find((argument) => argument.startsWith(`${name}=`)) || "").split("=")[1];
    const raw = index >= 0 ? argv[index + 1] : joined;
    return raw === undefined || raw === "" ? null : String(raw);
  };
  const write = argv.includes("--write");
  const versionArg = flag("--dataset-version");
  const dirArg = flag("--dataset-dir");
  const rootArg = flag("--root");
  if (versionArg !== null && !/^\d+$/.test(versionArg)) {
    process.stderr.write(`--dataset-version ${JSON.stringify(versionArg)} is not a whole number\n`);
    return 1;
  }
  const result = runAcceptance({
    root: rootArg === null ? ROOT : path.resolve(rootArg),
    datasetVersion: versionArg === null ? null : Number(versionArg),
    datasetDir: dirArg === null ? gathererDataset.DATASET_DIR : dirArg.replace(/\\/g, "/").replace(/\/$/, "")
  });

  const lines = [`dataset version under acceptance: ${result.selected}`];
  for (const entry of result.checks) {
    lines.push(`${entry.ok ? "PASS" : "FAIL"}  ${entry.id}: ${entry.question}`);
    for (const problem of entry.problems) lines.push(`        ${problem}`);
  }
  lines.push(`verdict: ${result.ok ? "accepted" : "not accepted"}; published record ${write && result.ok ? "replaced" : "untouched"}`);
  process.stdout.write(lines.join("\n") + "\n");

  if (!result.ok) return 1;
  if (write) {
    consumer.write({ record: result.record, root: rootArg === null ? ROOT : path.resolve(rootArg) });
    process.stdout.write(
      `wrote ${consumer.OUTPUT_PATH}: ${result.record.rows.length} package(s), ${result.record.join.matched} joined, ` +
        `scoring allowed ${result.record.scoring.allowed} (dataset acceptance is not model-rule approval)\n`
    );
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { runAcceptance, main, assessScoringGate, IDENTITY_PATH, REGISTER_PATH };
