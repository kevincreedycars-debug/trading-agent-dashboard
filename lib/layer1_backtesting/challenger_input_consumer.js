"use strict";

/**
 * The engine's consumer of the gatherer's prepared session packages, bound to the corrected target identity
 * (research only, 2026-12-06).
 *
 * What this is: the engine-side half of the handoff. It reads the dataset the gatherer sealed, checks the whole
 * selected identity before it reads a value, joins the collection record to the controller's own consumption
 * record through the exact package identity, and says plainly which packages it consumed. It is a reader: it
 * calls the loader the rest of the tree already calls (`gatherer_dataset.resolve`), and it does not collect,
 * transform, fill or score anything.
 *
 * What it refuses, by name, rather than proceeding:
 *   - a status, assignment or dataset naming another candidate, another executable model or another assignment;
 *   - a dataset version that is absent, mislabelled, short of a package per record, or whose digests did not
 *     reproduce inside the export that wrote it (that refusal is the loader's and is carried through untouched);
 *   - a period that disagrees with the confirmed requested period, because a count drawn over another window is
 *     another window's count;
 *   - a fixture, whenever a reader might mistake it for collected coverage, verified history or performance.
 *
 * What it will not do: produce a prediction. `USD-L1-LONDON-PIT-CONDITIONAL` declares no executable rule
 * (`rule_defined: false`) and its own register leaves `X-06`, `X-07`, `X-11` and `TGT-03` unresolved, so a
 * prediction here would be an invented rule. The refusal is returned as data, with the requirements that close it.
 *
 * Four facts stay apart on every record, because merging them invents readiness: what the gatherer collected, what
 * it verified, what the controller consumed, and whether the model has a rule at all.
 */

const fs = require("node:fs");
const path = require("node:path");

const gathererDataset = require("./gatherer_dataset");
const target = require("./target_model_identity");
const { cutoffFor } = require("./input_preparation");
const { sha256, stableStringify } = require("./engine");

const SCHEMA_VERSION = "usd-l1-challenger-input-consumption-v1";
const STATUS_PATH = "data/usd-layer1-inputs/gatherer-status-v2.json";
const ASSIGNMENT_PATH = "data/usd-layer1-inputs/gatherer-assignment-v1.json";
const INPUT_PATH_PATH = "data/usd-layer1-inputs/gatherer-input-path-v1.json";
const OUTPUT_PATH = "data/usd-layer1-inputs/challenger-input-consumption-v1.json";

/**
 * The one component the gatherer has packaged for this assignment, named rather than discovered. A component is
 * not a model input: `us_2y_yield` is a stored 2-year level, and the challenger's mechanism reads the five-day
 * change of it, which no accepted artefact declares under this identity (see `openGaps`).
 */
const COMPONENT = Object.freeze({
  key: "front",
  component_id: "us_2y_yield",
  series_key: "DGS2",
  challenger_mechanism: "us_2y",
  challenger_input: "us_2y_d5_bps"
});

/** The requested period, as the assignment records it. A record over another window is refused, not rescaled. */
const REQUESTED = Object.freeze({ start: "2024-12-01", end: "2026-11-30", sessions: 521 });

const STATUS_LABELS = Object.freeze({
  collection: "what the gatherer has collected and stored",
  verification: "what the gatherer has verified, separately from collection",
  consumption: "what this controller actually read, by package identity",
  model: "whether the model has an executable rule to apply"
});

function readJson(root, relative) {
  if (!root) return { value: null, error: "no repository root was given" };
  try {
    return { value: JSON.parse(fs.readFileSync(path.resolve(root, relative), "utf8").replace(/^\uFEFF/, "")), error: null };
  } catch (error) {
    return { value: null, error: `${relative}: ${error.message}` };
  }
}

function fileDigest(root, relative) {
  try {
    const text = fs.readFileSync(path.resolve(root, relative), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    return { sha256: sha256(text), bytes: Buffer.byteLength(text, "utf8") };
  } catch (error) {
    return { sha256: null, bytes: null, error: error.message };
  }
}

function version(value) {
  return value === null || value === undefined || value === "" ? null : String(value);
}

function problem(field, expected, received, why) {
  return { field, expected, received, why };
}

/** The identity this consumer is allowed to read, derived from the modules rather than retyped here. */
function expectedIdentity() {
  return {
    candidate: {
      id: target.CANDIDATE.id,
      specification_version: target.CANDIDATE.specification_version,
      rule_defined: target.CANDIDATE.rule_defined,
      config_status: target.CANDIDATE.config_status
    },
    executable_model: {
      id: target.CHALLENGER.id,
      frozen_on: target.CHALLENGER.frozen_on,
      parent: target.CHALLENGER.parent,
      mechanisms: target.CHALLENGER.mechanisms,
      families: target.CHALLENGER.families,
      inputs: target.CHALLENGER.inputs.length
    },
    assignment: { id: null, version: null },
    dataset: { id: null, version: null },
    period: { start: REQUESTED.start, end: REQUESTED.end, sessions: REQUESTED.sessions },
    component: { ...COMPONENT },
    missing_rule_requirements: target.MISSING_RULE_REQUIREMENTS.slice()
  };
}

/**
 * Validate the complete selected identity before a single value is read.
 *
 * @param {object} options
 * @param {object} [options.status] `gatherer-status-v2.json`
 * @param {object} [options.assignment] `gatherer-assignment-v1.json`
 * @param {object} [options.dataset] the dataset document the loader returned
 * @param {object} [options.requested] the requested period being consumed for
 * @param {number|string} [options.datasetVersion] the version the caller selected
 * @returns {object} `{ ok, problems, expected, received, identity }`
 */
function verifyIdentity({ status = null, assignment = null, dataset = null, requested = REQUESTED, datasetVersion = null } = {}) {
  const expected = expectedIdentity();
  const problems = [];

  if (!status) {
    problems.push(problem("status", STATUS_PATH, null, "no gatherer status was supplied, so no identity can be read and nothing may be consumed"));
  }
  if (!assignment) {
    problems.push(problem("assignment", ASSIGNMENT_PATH, null, "no assignment record was supplied, so the assignment identity cannot be confirmed"));
  }

  const spec = (status && status.identity && status.identity.research_specification) || {};
  const executable = (status && status.identity && status.identity.executable_model) || {};
  const assigned = (status && status.identity && status.identity.gatherer_assignment) || {};
  const datasetIdentity = (status && status.identity && status.identity.dataset) || {};
  const record = (assignment && assignment.assignment) || {};
  const slice = (assignment && assignment.first_slice) || {};
  const document = (dataset && dataset.dataset) || {};

  if (status) {
    const binding = target.assessBinding({ candidate_id: spec.id, challenger_id: executable.id });
    for (const line of binding.problems) {
      problems.push(problem("binding", `${expected.candidate.id} via ${expected.executable_model.id}`, spec.id || null, line));
    }
    if (version(spec.version) !== expected.candidate.specification_version) {
      problems.push(
        problem("research_specification.version", expected.candidate.specification_version, version(spec.version), "the candidate specification version is fixed; another version is another specification")
      );
    }
    if (version(executable.version) !== expected.executable_model.id) {
      problems.push(
        problem("executable_model.version", expected.executable_model.id, version(executable.version), "the executable vehicle is the frozen challenger; another version would be another book")
      );
    }
  }

  if (status && assignment) {
    if (version(assigned.id) !== version(record.id) || version(assigned.version) !== version(record.version)) {
      problems.push(
        problem(
          "assignment",
          `${version(record.id)} ${version(record.version)}`,
          `${version(assigned.id)} ${version(assigned.version)}`,
          "the status and the assignment record must name the same assignment, or the collection record and the readiness claim describe two different jobs"
        )
      );
    }
    const sliceId = version(slice.id);
    if (sliceId !== null && version(datasetIdentity.id) !== null && sliceId !== version(datasetIdentity.id)) {
      problems.push(problem("dataset.id", sliceId, version(datasetIdentity.id), "the status names a dataset the assignment does not"));
    }
  }

  if (dataset) {
    if (version(document.dataset_version) !== version(datasetVersion)) {
      problems.push(problem("dataset.dataset_version", version(datasetVersion), version(document.dataset_version), "the loader returned a document labelled with another version"));
    }
    if (version(document.dataset_version) !== version(datasetIdentity.version)) {
      problems.push(
        problem("dataset.version", version(datasetIdentity.version), version(document.dataset_version), "the status and the dataset document disagree about which version holds these packages")
      );
    }
    const component = version(document.component_id);
    if (component !== null && component !== COMPONENT.component_id) {
      problems.push(
        problem("dataset.component_id", COMPONENT.component_id, component, "this consumer understands one component; another component's values are another input's")
      );
    }
    const seriesKey = version(document.series_key);
    if (seriesKey !== null && seriesKey !== COMPONENT.series_key) {
      problems.push(problem("dataset.series_key", COMPONENT.series_key, seriesKey, "the stored series is not the one this component is declared as"));
    }
  }

  if (status) {
    const period = status.period || {};
    if (version(period.start) !== requested.start || version(period.end) !== requested.end) {
      problems.push(
        problem("period", `${requested.start}..${requested.end}`, `${version(period.start)}..${version(period.end)}`, "a count drawn over another window is another window's count")
      );
    }
    if (Number(period.sessions) !== Number(requested.sessions)) {
      problems.push(problem("period.sessions", requested.sessions, period.sessions === undefined ? null : period.sessions, "the requested period is 521 session starts; a different count is a different period"));
    }
  }
  if (assignment && assignment.period) {
    const period = assignment.period;
    if (version(period.start) !== requested.start || version(period.end) !== requested.end || Number(period.session_starts) !== Number(requested.sessions)) {
      problems.push(
        problem(
          "assignment.period",
          `${requested.start}..${requested.end} (${requested.sessions} sessions)`,
          `${version(period.start)}..${version(period.end)} (${period.session_starts})`,
          "the assignment's recorded period is what was requested; this consumer will not draw counts against a period the assignment does not hold"
        )
      );
    }
  }

  const identity = {
    candidate: {
      id: version(spec.id),
      specification_version: version(spec.version),
      rule_defined: target.CANDIDATE.rule_defined,
      config_status: target.CANDIDATE.config_status
    },
    executable_model: {
      id: version(executable.id),
      frozen_on: version(executable.frozen_on),
      parent: target.CHALLENGER.parent,
      mechanisms: target.CHALLENGER.mechanisms,
      families: target.CHALLENGER.families,
      inputs: target.CHALLENGER.inputs.length
    },
    assignment: {
      id: version(assigned.id),
      version: version(assigned.version),
      requirements: record.requirements === undefined ? null : record.requirements,
      chains: record.chains === undefined ? null : record.chains,
      source: ASSIGNMENT_PATH
    },
    dataset: {
      id: version(datasetIdentity.id || slice.id),
      version: version(document.dataset_version === undefined ? datasetIdentity.version : document.dataset_version),
      component_id: version(document.component_id) || COMPONENT.component_id,
      series_key: version(document.series_key) || COMPONENT.series_key,
      packages: Array.isArray(document.packages) ? document.packages.length : null,
      set_sha256: (status && status.package_identity && status.package_identity.storage && status.package_identity.storage.set_sha256) || null,
      storage_read_at_utc: (document.read_at_utc || null) === null ? null : document.read_at_utc
    },
    period: {
      start: requested.start,
      end: requested.end,
      sessions: requested.sessions,
      requested_period_confirmed: Boolean(status && status.period && status.period.requested_period_confirmed)
    },
    evidence_at: {
      status_published_at: (status && status.published_at) || null,
      assignment_reported_at: (assignment && assignment.runtime_evidence && assignment.runtime_evidence.reported_at) || null,
      dataset_read_at_utc: (document.read_at_utc || null) === null ? null : document.read_at_utc
    }
  };

  return {
    ok: problems.length === 0,
    problems,
    expected,
    received: {
      spec,
      executable,
      assigned,
      dataset: datasetIdentity,
      record: { id: version(record.id), version: version(record.version), requirements: record.requirements === undefined ? null : record.requirements },
      document: { dataset_version: version(document.dataset_version), component_id: version(document.component_id), series_key: version(document.series_key) }
    },
    identity
  };
}

function identityDigest(identity) {
  return sha256(stableStringify(identity));
}

/**
 * A fixture proves plumbing. It is recognised from the document itself so a caller cannot pass one off as stored
 * data, and every record built from one is marked; nothing downstream may count it as collected coverage, verified
 * history or performance.
 */
function isFixture(document) {
  if (!document) return false;
  const data = document.dataset || {};
  return document.synthetic === true || data.synthetic === true || document.fixture === true || data.fixture === true;
}

/** The 05:00 Europe/London test for one stored package, using the same cutoff function the input path uses. */
function cutoffEvidence(record, date) {
  const cutoff = cutoffFor(date);
  const observed = Date.parse((record && record.observed_at_utc) || "");
  const published = Date.parse((record && record.published_at_utc) || "");
  const cutoffMs = Date.parse(cutoff.at_utc);
  return {
    cutoff_local: cutoff.local_time,
    cutoff_zone: cutoff.zone,
    cutoff_at_utc: cutoff.at_utc,
    offset_abbrev: cutoff.offset_abbrev,
    observed_at_utc: (record && record.observed_at_utc) || null,
    published_at_utc: (record && record.published_at_utc) || null,
    received_at_utc: (record && record.received_at_utc) || null,
    observed_before_published: Number.isFinite(observed) && Number.isFinite(published) ? observed <= published : null,
    published_before_cutoff: Number.isFinite(published) ? published <= cutoffMs : null,
    clock_verified: Boolean(record && record.clock_verified === true),
    clock_basis: (record && record.clock_basis) || null,
    note:
      "the stored package bounds the release clock rather than proving it: `clock_verified: false` means the intraday publication time is not source-verified, so this is evidence about the bound, not about the clock"
  };
}

function verificationOf(status) {
  const state = version(status && status.input_verification);
  if (state === "VERIFIED" || state === "COMPLETE_AND_VERIFIED") return "verified";
  if (state === null) return "not_reported";
  return "partial";
}

/**
 * One row per stored package.
 *
 * `value` is copied or left null. A component that could not compute its change says why in the package, and that
 * sentence is carried rather than paraphrased; nothing is filled from a neighbouring session.
 */
function rowFor({ record, packageEntry, controllerPackage, fixture }) {
  const status = (packageEntry && packageEntry.session_status) || (record && record.package && record.package.session_status) || {};
  const reasons = status.reasons || {};
  const value = record && typeof record.value === "number" && Number.isFinite(record.value) ? record.value : null;
  const identity = (record && record.package) || {};
  const consumed = Boolean(controllerPackage) && controllerPackage.content_sha256 === identity.content_sha256;
  const blockers = [];
  if (value === null) {
    blockers.push({
      code: "value_not_prepared",
      reason: (record && record.value_absent_reason) || "the package carries no value and no reason"
    });
  }
  if (!record || record.clock_verified !== true) {
    blockers.push({ code: "clock_not_verified", reason: (record && record.clock_basis) || "no clock basis is recorded" });
  }
  if (verificationOf(status) !== "verified") {
    blockers.push({ code: "verification_incomplete", reason: reasons.input_verification || "the package records no verification state" });
  }
  return {
    session_date: record.session_date,
    package_id: identity.package_id || (packageEntry && packageEntry.package_id) || null,
    content_sha256: identity.content_sha256 || null,
    sha256_reproduced: identity.sha256_reproduced === true,
    source_status: identity.source_status || (packageEntry && packageEntry.source_status) || null,
    collection: "collected",
    value,
    value_present: value !== null,
    value_absent_reason: (record && record.value_absent_reason) || null,
    component_status: {
      decision_status: status.decision_status || null,
      input_completeness: status.input_completeness || null,
      input_verification: status.input_verification || null,
      label_availability: status.label_availability || null,
      reasons
    },
    verification: verificationOf(status),
    cutoff: cutoffEvidence(record, record.session_date),
    consumption: consumed ? "consumed" : "not_consumed",
    consumed_by: controllerPackage
      ? { record: INPUT_PATH_PATH, loader: controllerPackage.loader || null, digest_matches: controllerPackage.content_sha256 === identity.content_sha256 }
      : null,
    fixture: Boolean(fixture),
    blockers
  };
}

/**
 * The four answers, kept apart.
 *
 * A collected package is not a verified one; a consumed package is not a model that can call; and neither is a
 * morning that is ready. Each block is computed from its own rows and carries the wording that stops it being read
 * as the next block's answer.
 */
function readinessOf({ rows = [], identity = null, fixture = false, requested = REQUESTED } = {}) {
  const collected = rows.length;
  const withValue = rows.filter((row) => row.value_present).length;
  const verified = rows.filter((row) => row.verification === "verified").length;
  const consumed = rows.filter((row) => row.consumption === "consumed").length;
  const declared = identity && identity.executable_model ? identity.executable_model.inputs : target.CHALLENGER.inputs.length;
  const stateOf = (count) => (fixture ? "FIXTURE_ONLY" : count === 0 ? "ABSENT" : count < requested.sessions ? "PARTIAL" : "COMPLETE");
  return {
    note: "a collected package is not a verified one, a verified one is not a consumed one, and none of them is a morning that is ready or a model that may call",
    collection: {
      label: STATUS_LABELS.collection,
      state: stateOf(collected),
      sessions_collected: collected,
      sessions_requested: requested.sessions,
      sessions_with_a_prepared_value: withValue,
      counts_as_collected: !fixture,
      wording: fixture
        ? `${collected} fixture session(s): a fixture proves plumbing and is never collected coverage`
        : `${collected} of ${requested.sessions} requested session starts carry a stored package; ${withValue} carry a prepared value`
    },
    verification: {
      label: STATUS_LABELS.verification,
      state: fixture ? "FIXTURE_ONLY" : collected === 0 ? "NOT_REPORTED" : verified === collected ? "VERIFIED" : "PARTIAL",
      sessions_verified: verified,
      sessions_collected: collected,
      counts_as_verified: !fixture,
      wording:
        "every stored package records `clock_verified: false`, so the release clock is bounded by the ALFRED first-vintage date rather than proven; verification here is of the value and the bound, not of the publication clock"
    },
    consumption: {
      label: STATUS_LABELS.consumption,
      state: fixture ? "FIXTURE_ONLY" : consumed === 0 ? "NOT_CONSUMED" : consumed === collected ? "CONSUMED" : "PARTIALLY_CONSUMED",
      packages_consumed: consumed,
      packages_collected: collected,
      controller_record_used: consumed > 0,
      wording: "a package is consumed only when a controller record names the same package id and the same content digest"
    },
    model: {
      label: STATUS_LABELS.model,
      state: "BLOCKED",
      rules_defined: target.CANDIDATE.rule_defined,
      config_status: target.CANDIDATE.config_status,
      blocked_requirements: target.MISSING_RULE_REQUIREMENTS.slice(),
      verdict: target.RULES_VERDICT.answer,
      wording: "no count in this record changes this: readiness is a rule, and the candidate has none"
    },
    morning: {
      state: fixture ? "FIXTURE_ONLY" : "NOT_READY",
      ready_sessions: 0,
      declared_model_inputs: declared,
      components_packaged: 1,
      wording: fixture
        ? "a fixture morning is not a ready morning"
        : `one component (${COMPONENT.component_id}) of ${declared} declared inputs is packaged, the label is unresolved through TGT-03, and the model has no rule; no morning is ready`
    }
  };
}

/**
 * What is missing, who it belongs to, and what it blocks.
 *
 * A gap is recorded rather than implemented: a transformation or field with no owner is exactly the thing this
 * consumer must not invent, so it is named with the artefact that has to change before it can be closed.
 */
function openGaps({ rows = [], fixture = false } = {}) {
  const unpriced = rows.filter((row) => !row.value_present).length;
  return [
    {
      id: "input_transform_us_2y_d5_bps",
      what: `the five-day change of the stored 2-year level that the challenger's ${COMPONENT.challenger_mechanism} mechanism reads`,
      state: "NO_OWNER_DECLARED",
      blocked: `${COMPONENT.challenger_input} cannot be prepared for this identity by this consumer`,
      owner: "model research lane (Astra brief), not this consumer",
      why:
        "no accepted artefact declares the challenger's per-input preparation contract (unit, lookback, freshness bound, source and instrument). contract-v1.json declares the nine H1 inputs, and USD-L1-25F-H1-v0.1.0 is a refused substitute for this target; model-candidate-v2-proposal.json is an unratified draft. Computing the change here would be a competing transformation",
      evidence: [
        "data/usd-layer1-inputs/contract-v1.json#models[usd_l1_25f_h1]",
        "data/usd-layer1-inputs/model-candidate-v2-proposal.json#inputs",
        "backtester/lib/usd_layer1_backtester/challenger_v1.js#MECHANISM_SPECS[us_2y]"
      ]
    },
    {
      id: "value_not_prepared",
      what: `${unpriced} stored package(s) carry a level but no prepared change`,
      state: unpriced ? "PRESERVED_WITH_REASON" : "NOT_PRESENT",
      blocked: "a value is missing for those sessions and none is filled",
      owner: "data gatherer, inside its existing first-slice plan",
      why:
        "the component computes the change only when the declared observation count is in hand; the package records how far behind the reading is, and that sentence is carried on the row rather than paraphrased",
      evidence: ["data/usd-layer1-backtester/gatherer/front.v3.json#records[].value_absent_reason"]
    },
    {
      id: "release_clock",
      what: "the intraday publication clock at 05:00 Europe/London",
      state: "BOUNDED_NOT_VERIFIED",
      blocked: "a morning cannot be called ready on this evidence",
      owner: "data gatherer, collection and verification evidence",
      why:
        "every stored package records `clock_verified: false` with an ALFRED first-vintage bound, which cannot contain look-ahead but does not prove the release time",
      evidence: ["data/usd-layer1-backtester/gatherer/front.v3.json#records[].clock_basis"]
    },
    {
      id: "dataset_identity_overlap",
      what: "one dataset version that names one set of packages",
      state: "OPEN",
      blocked: "dataset version 3 cannot be treated as an identity on its own",
      owner: "data gatherer, republish from storage",
      why:
        "the published run record and the storage read name disjoint package sets under version 3 (`overlap: 0`), so the version number alone identifies nothing",
      evidence: ["data/usd-layer1-inputs/gatherer-status-v2.json#package_identity", "data/usd-layer1-backtester/gatherer/front.v3.seal.json#run_record"]
    },
    {
      id: "remaining_sessions",
      what: `${Math.max(0, REQUESTED.sessions - rows.length)} requested session starts with no stored package`,
      state: fixture ? "FIXTURE_ONLY" : "OPEN",
      blocked: "the requested period is not covered and no count here is a period result",
      owner: "data gatherer, its current authorised collection plan",
      why:
        "this lane consumes what is prepared; it does not collect, and it does not restate the gatherer's plan as a task for itself",
      evidence: [
        "data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json",
        "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/08_FIRST_SLICE_PLAN.md"
      ]
    }
  ];
}

/**
 * The scoring refusal.
 *
 * It is returned for every record, collected or fixture, because the reason is not the data: `USD-L1-LONDON-PIT-
 * CONDITIONAL` has no executable rule, so any score would be a rule this research never wrote.
 */
function scoringVerdict({ rows = [], fixture = false } = {}) {
  const blockedBy = [
    {
      id: "model_rules_undefined",
      requirement: target.MISSING_RULE_REQUIREMENTS.slice(),
      reason: `${target.CANDIDATE.id} declares rule_defined: false and ${target.CANDIDATE.config_status}; a prediction would be an invented rule`
    },
    {
      id: "declared_inputs_incomplete",
      requirement: null,
      reason: `${rows.length} of ${REQUESTED.sessions} requested sessions carry one of ${target.CHALLENGER.inputs.length} declared inputs`
    },
    {
      id: "label_unresolved",
      requirement: ["TGT-03"],
      reason: "TGT-03 (EPS_LABEL) is unresolved, so a scored outcome has no defined threshold"
    }
  ];
  if (fixture) {
    blockedBy.push({ id: "fixture", requirement: null, reason: "the rows come from a labelled fixture, so no number from them is a result" });
  }
  return {
    allowed: false,
    reason: "no prediction or score is produced: the model has no rule and the data is incomplete",
    blocked_by: blockedBy,
    what_a_score_would_have_to_be:
      "a rule the candidate's own register does not contain: the challenger runs on challenger v0's inherited thresholds, and inheriting them into a headline is the substitution the 2026-12-05 correction refused"
  };
}

/**
 * Open a run: read the identity, select the dataset, and hold the identity digest.
 *
 * Holding the digest is the point. A job that starts under one selection and finishes under another must not write
 * its rows under the selection it happens to find at the end, so `sealRun` refuses a mismatch instead of accepting
 * whatever is current.
 */
function openRun({ root, statusPath = STATUS_PATH, datasetVersion = 3, requested = REQUESTED, datasetDir = gathererDataset.DATASET_DIR } = {}) {
  const statusRead = readJson(root, statusPath);
  const assignmentRead = readJson(root, ASSIGNMENT_PATH);
  const reading = {
    status: { path: statusPath, readable: !statusRead.error, error: statusRead.error },
    assignment: { path: ASSIGNMENT_PATH, readable: !assignmentRead.error, error: assignmentRead.error }
  };
  const first = verifyIdentity({ status: statusRead.value, assignment: assignmentRead.value, requested, datasetVersion });
  if (!statusRead.value || !assignmentRead.value || !first.ok) {
    return { ok: false, stage: "identity", problems: first.problems, identity: first.identity, identity_digest: null, reading };
  }
  // The directory is a parameter, not a constant, so a full-window export can live in a private location
  // (`.local/engine-input/gatherer/`, ignored by git) while this default stays the published one. The
  // refusal names the directory that was actually searched, so a wrong path is visible in the answer.
  const selection = gathererDataset.resolve({ root, key: COMPONENT.key, version: datasetVersion, dir: datasetDir });
  if (!selection.ok) {
    return {
      ok: false,
      stage: "dataset",
      problems: [problem("dataset", `${datasetDir}/${COMPONENT.key}.v${datasetVersion}.json`, selection.path || null, selection.reason)],
      identity: first.identity,
      identity_digest: null,
      reading: { ...reading, dataset: { selected: false, reason: selection.reason } }
    };
  }
  const withDataset = verifyIdentity({ status: statusRead.value, assignment: assignmentRead.value, dataset: selection.document, requested, datasetVersion });
  if (!withDataset.ok) {
    return {
      ok: false,
      stage: "identity",
      problems: withDataset.problems,
      identity: withDataset.identity,
      identity_digest: null,
      reading: { ...reading, dataset: { selected: true, path: selection.path } }
    };
  }
  return {
    ok: true,
    stage: null,
    problems: [],
    identity: withDataset.identity,
    identity_digest: identityDigest(withDataset.identity),
    selection,
    document: selection.document,
    reading: {
      ...reading,
      dataset: { selected: true, path: selection.path, status_agreement: selection.status_agreement, checked_against: selection.checked_against }
    }
  };
}

/** Seal a run: the identity it finishes under must be the identity it started under. */
function sealRun(run, { identity = null } = {}) {
  if (!run || run.ok !== true) {
    return {
      ok: false,
      sealed: false,
      problems: [problem("run", "an open run", null, "no run was opened, so there is no starting identity to hold the result to")]
    };
  }
  const digest = identity === null ? null : identityDigest(identity);
  if (digest !== run.identity_digest) {
    return {
      ok: false,
      sealed: false,
      started_under: run.identity_digest,
      finishing_under: digest,
      problems: [
        problem("identity", run.identity_digest, digest, "the selection changed while this run was open; its rows must not be written under the identity it finds now")
      ]
    };
  }
  return { ok: true, sealed: true, identity_digest: digest, problems: [] };
}

/** A run whose dataset is a labelled fixture supplied by a caller, rather than one the loader resolved. */
function fixtureRun({ root, statusPath, requested, datasetVersion, document }) {
  const statusRead = readJson(root, statusPath);
  const assignmentRead = readJson(root, ASSIGNMENT_PATH);
  const check = verifyIdentity({ status: statusRead.value, assignment: assignmentRead.value, dataset: document, requested, datasetVersion });
  return {
    ok: check.ok,
    stage: check.ok ? null : "identity",
    problems: check.problems,
    identity: check.identity,
    identity_digest: check.ok ? identityDigest(check.identity) : null,
    selection: { ok: true, path: null, checked_against: null, status_agreement: null },
    document,
    fixture: true,
    reading: {
      status: { path: statusPath, readable: !statusRead.error, error: statusRead.error },
      assignment: { path: ASSIGNMENT_PATH, readable: !assignmentRead.error, error: assignmentRead.error },
      dataset: { selected: true, path: null, supplied: "labelled fixture" }
    }
  };
}

/**
 * Consume the selected dataset for the selected identity.
 *
 * @param {object} options
 * @param {string} options.root repository root
 * @param {string} [options.statusPath] the gatherer status to read
 * @param {number} [options.datasetVersion] the dataset version to select
 * @param {string} [options.datasetDir] the directory the dataset file is read from, so a private export can be selected
 * @param {object} [options.requested] the requested period
 * @param {object} [options.document] a labelled fixture; stored packages are only ever read through the loader
 * @returns {object} consumption record
 */
function consume({ root, statusPath = STATUS_PATH, datasetVersion = 3, requested = REQUESTED, document = null, datasetDir = gathererDataset.DATASET_DIR } = {}) {
  let run;
  if (document) {
    if (!isFixture(document)) {
      throw new Error(
        "challenger consumer: a document may be supplied in place of the stored dataset only when it is labelled a fixture; stored packages are read through gatherer_dataset.resolve"
      );
    }
    run = fixtureRun({ root, statusPath, requested, datasetVersion, document });
  } else {
    run = openRun({ root, statusPath, datasetVersion, requested, datasetDir });
  }

  const base = {
    schema_version: SCHEMA_VERSION,
    label:
      "Challenger input consumption: what the engine read from the gatherer's prepared session packages, for USD-L1-LONDON-PIT-CONDITIONAL through usd-layer1-challenger-v1. No prediction, no score, no call",
    research_only: true,
    development_run: true,
    read_only: true,
    as_of: run.identity ? run.identity.evidence_at.status_published_at : null,
    ok: false,
    fixture: Boolean(run.fixture) || isFixture(run.document),
    refused: null,
    identity: run.identity,
    reading: run.reading,
    loader: null,
    validation: null,
    join: null,
    rows: [],
    readiness: null,
    gaps: [],
    scoring: null,
    what_this_proves: [],
    what_it_does_not_prove: [],
    next_action: null
  };

  if (!run.ok) {
    return {
      ...base,
      refused: { stage: run.stage || "identity", problems: run.problems },
      readiness: readinessOf({ rows: [], identity: run.identity, fixture: base.fixture, requested }),
      gaps: openGaps({ rows: [], fixture: base.fixture }),
      scoring: scoringVerdict({ rows: [], fixture: base.fixture }),
      next_action: "nothing was consumed: fix the named identity or dataset problem before reading a value"
    };
  }

  const controllerRead = readJson(root, INPUT_PATH_PATH);
  const controllerDocument = controllerRead.value || {};
  const controllerLoader = (controllerDocument.loader || {}).entry || null;
  const controllerPackages = new Map(
    ((controllerDocument.dataset || {}).packages || []).map((entry) => [entry.package_id, { ...entry, loader: controllerLoader }])
  );
  const datasetDocument = run.document;
  const fixture = isFixture(datasetDocument);
  const packageEntries = new Map(((datasetDocument.dataset || {}).packages || []).map((entry) => [entry.package_id, entry]));
  const rows = (datasetDocument.records || []).map((record) =>
    rowFor({
      record,
      packageEntry: packageEntries.get(record.package && record.package.package_id),
      controllerPackage: controllerPackages.get(record.package && record.package.package_id) || null,
      fixture
    })
  );
  const readiness = readinessOf({ rows, identity: run.identity, fixture, requested });
  const join = {
    record: controllerRead.value ? INPUT_PATH_PATH : null,
    readable: !controllerRead.error,
    error: controllerRead.error,
    packages_in_controller_record: controllerPackages.size,
    matched: rows.filter((row) => row.consumed_by && row.consumed_by.digest_matches).length,
    digest_mismatched: rows.filter((row) => row.consumed_by && !row.consumed_by.digest_matches).length,
    not_consumed: rows.filter((row) => !row.consumed_by).length,
    note:
      "the collection record and the controller's consumption record are joined on the exact package identity - session date, package id and content digest. A matching name is not a join"
  };
  const digest = fileDigest(root, run.selection.path || "");

  return {
    ...base,
    ok: true,
    consumed_at_identity: { digest: run.identity_digest, identity: run.identity },
    loader: {
      module: "lib/layer1_backtesting/gatherer_dataset.js",
      entry: "resolve",
      selection: { key: COMPONENT.key, version: datasetVersion },
      dataset_path: run.selection.path,
      file_sha256: digest.sha256,
      file_bytes: digest.bytes,
      checked_against: run.selection.checked_against,
      status_agreement: run.selection.status_agreement,
      note:
        "the packages were read through the loader the input path uses, and the values on the rows are the gatherer's prepared values. This module performed no transformation and filled no gap"
    },
    validation: {
      run: false,
      why:
        "the rung ladder needs a declared contract per input - source, instrument, transform, freshness bound and operand count. No accepted artefact declares one for the challenger's inputs, and the H1 and draft-book contracts are refused substitutes, so the ladder is not run on a borrowed contract"
    },
    join,
    rows,
    readiness,
    gaps: openGaps({ rows, fixture }),
    scoring: scoringVerdict({ rows, fixture }),
    what_this_proves: [
      "the engine can read the gatherer's prepared packages for this identity through the loader the rest of the tree uses",
      `all ${rows.length} stored package(s) are recorded with their package id and content digest, and ${join.matched} join a controller consumption record on that exact identity`,
      "missing values, unverified clocks and partial verification are reported with the package's own reasons rather than filled"
    ],
    what_it_does_not_prove: [
      "that a morning is ready: one component of nine declared inputs is packaged and the label is unresolved",
      "that the candidate can call: it declares no executable rule, and X-06, X-07, X-11 and TGT-03 remain unresolved",
      `that the requested period is covered: ${rows.length} of ${REQUESTED.sessions} session starts carry a package`,
      "that dataset version 3 is a stable identity: the published run record and the storage read name disjoint package sets under it"
    ],
    next_action:
      "close X-06 first so the candidate's coefficients and thresholds exist; leave the gatherer's collection and republished status on its own plan; declare the challenger's per-input preparation contract before any value is scored"
  };
}

function build({ root = path.resolve(__dirname, "..", ".."), statusPath = STATUS_PATH, datasetVersion = 3, datasetDir = gathererDataset.DATASET_DIR } = {}) {
  return consume({ root, statusPath, datasetVersion, datasetDir });
}

/** A fixture must never become the published record, so the writer refuses one by name. */
function write({ record, root = path.resolve(__dirname, "..", ".."), out = OUTPUT_PATH } = {}) {
  if (!record || record.ok !== true) throw new Error("challenger consumer: only a successful consumption record can be written");
  if (record.fixture) throw new Error(`challenger consumer: a fixture record must not be written to ${out}`);
  fs.writeFileSync(path.join(root, out), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return out;
}

module.exports = {
  SCHEMA_VERSION,
  STATUS_PATH,
  ASSIGNMENT_PATH,
  INPUT_PATH_PATH,
  OUTPUT_PATH,
  COMPONENT,
  REQUESTED,
  expectedIdentity,
  isFixture,
  verifyIdentity,
  identityDigest,
  cutoffEvidence,
  rowFor,
  readinessOf,
  openGaps,
  scoringVerdict,
  openRun,
  sealRun,
  fixtureRun,
  consume,
  build,
  write
};
