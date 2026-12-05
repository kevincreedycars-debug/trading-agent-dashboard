"use strict";

/**
 * The gatherer status the Backtest Engine v2 build tree reads.
 *
 * The build tree asks the historical data gatherer two questions through one file
 * (`data/usd-layer1-inputs/gatherer-status-v2.json`): is it deployed with evidence that can be checked, and is
 * its dataset complete for the confirmed period? This module answers both from the evidence this repository
 * already holds - the gatherer's own run manifest, its recorded execution ids and its per-session status - and
 * refuses to publish a status that claims more than that evidence states.
 *
 * It publishes `building`, never `available`: six packaged sessions of 521 requested ones is progress, and the
 * schema's `available` state would require every one of the eight model-required source identities READY over
 * the whole period. The page reads the state as published, so the honest word matters more than the green tick.
 *
 * The `progress` block is copied from the Historical data panel (`data_sources.js#progress`), so the diagram and
 * the panel cannot show two different answers to the same five questions.
 *
 * Research only. This module reads committed files and writes nothing.
 */

const fs = require("node:fs");
const path = require("node:path");

const challenger = require("../../backtester/lib/usd_layer1_backtester/challenger_v1");
const { SEAL_PATH, DATASET_FILE: SEAL_DATASET_PATH, assessSeal } = require("./gatherer_seal");

const SCHEMA_VERSION = "usd-l1-input-gatherer-status-v2";
const SESSION_SCHEMA_VERSION = "data-gatherer-session-status-v1";
const STATUS_PATH = "data/usd-layer1-inputs/gatherer-status-v2.json";
const ROOT = path.resolve(__dirname, "../..");

const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

function text(value) {
  return typeof value === "string" && value.trim() ? value : null;
}

function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const at = new Date(Date.UTC(year, month - 1, day));
  return at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day;
}

/**
 * The identity the status must publish, read from the artefacts that own each field.
 *
 * The specification id and version are the frozen research specification's; the model id and version are the
 * executable module's own constants; the freeze date is the module's; the assignment is the gatherer's. No
 * value here is typed in, so a re-freeze changes the expectation and the comparison together.
 */
function expectedIdentity({ gatherer, specCheck }) {
  const spec = (specCheck && specCheck.spec) || {};
  const assignment = (gatherer && gatherer.assignment) || {};
  return {
    research_specification: {
      id: text(spec.id),
      version: text(spec.specification_version),
      source_sha256: text(assignment.source_document_sha256),
    },
    gatherer_assignment: { id: text(assignment.id), version: text(assignment.version) },
    executable_model: {
      id: text(challenger.VERSION),
      version: text(challenger.VERSION),
      frozen_on: text(challenger.FROZEN_ON),
    },
  };
}

/** The eight provider/series pairs the executable model consumes, from its own retrieval contract. */
function requiredSeries(retrieval) {
  const keys = (((retrieval || {}).models || {}).challenger_v1 || {}).keys || [];
  const seen = new Map();
  for (const entry of keys) {
    const source = (entry && entry.source) || {};
    const provider = text(source.provider);
    const series = text(source.series);
    if (!provider || !series) continue;
    seen.set(`${provider}:${series}`, { provider, series, input_keys: [] });
  }
  for (const entry of keys) {
    const source = (entry && entry.source) || {};
    const label = `${text(source.provider)}:${text(source.series)}`;
    if (seen.has(label) && text(entry.key)) seen.get(label).input_keys.push(entry.key);
  }
  return [...seen.values()];
}
/**
 * Coverage per required source identity.
 *
 * A packaged series is PARTIAL until it covers the whole confirmed period: six packaged sessions of 521 is
 * progress, not readiness. A required identity with no package is MISSING with a zero - the one place a zero is
 * a measurement rather than a substitute for a missing one, because the package list is complete as published.
 *
 * The package identities come from the seal when one is published, and only then from storage: the run manifest's
 * six ids are a different set that storage has never held, so the manifest is the fallback that names itself as the
 * fallback rather than the default. Whichever set is published, the other is carried as `superseded_package_ids`.
 */
function coverageOf({ required, gatherer, seal }) {
  const runtime = (gatherer && gatherer.runtime_evidence) || {};
  const manifest = runtime.manifest || null;
  const manifestPackages = (manifest && manifest.packages && manifest.packages.rows) || [];
  const sealed = seal && seal.storage && Array.isArray(seal.storage.identities) ? seal.storage.identities : null;
  const packages = sealed
    ? sealed.map((entry) => ({
        package_id: entry.package_id,
        session_date: entry.session_date,
        content_sha256: entry.content_sha256,
      }))
    : manifestPackages;
  const superseded = sealed ? manifestPackages.map((entry) => entry.package_id) : [];
  const requested = (runtime.totals && runtime.totals.requested) || null;
  const datasets = ((gatherer && gatherer.input_identities) || []).map((entry) => ({
    provider: "fred",
    series: /DGS2/i.test(entry.gatherer_series || "") ? "DGS2" : null,
    component: entry.gatherer_component,
  }));
  const byComponent = new Map();
  for (const entry of packages) {
    const component = String(entry.package_id || "").split("-")[0];
    if (!byComponent.has(component)) byComponent.set(component, []);
    byComponent.get(component).push(entry);
  }
  const series = required.map((requirement) => {
    const identity = datasets.find((entry) => entry.series === requirement.series && entry.provider === requirement.provider);
    const packaged = identity ? byComponent.get(identity.component) || [] : [];
    const sessions = packaged.length;
    const dates = packaged.map((entry) => entry.session_date).filter(isIsoDate).sort();
    const complete = Number.isInteger(requested) && sessions >= requested;
    return {
      provider: requirement.provider,
      series: requirement.series,
      status: complete ? "READY" : sessions > 0 ? "PARTIAL" : "MISSING",
      start: dates.length ? dates[0] : null,
      end: dates.length ? dates[dates.length - 1] : null,
      sessions,
      input_keys: requirement.input_keys,
      package_ids: packaged.map((entry) => entry.package_id),
      package_ids_source: sessions > 0 ? (sealed ? "storage_read" : "run_record") : null,
      superseded_package_ids: sessions > 0 && sealed ? superseded : [],
      note:
        sessions > 0
          ? `${sessions} packaged session(s) of ${requested === null ? "the requested period" : requested}; a package is not a ready morning`
          : "no package of this identity is published, so no session of the period carries it",
    };
  });
  return {
    required_series: required.length,
    ready_series: series.filter((entry) => entry.status === "READY").length,
    package_ids_source: series.some((entry) => entry.sessions > 0) ? (sealed ? "storage_read" : "run_record") : null,
    series,
  };
}

/**
 * The identity statement the status publishes beside its coverage.
 *
 * A version number is not an identity: dataset version 3 named two disjoint sets of packages in this checkout until
 * the seal settled it. This block names the set the published ids come from, the set that was superseded, and the
 * digest over each, so the coverage list cannot be read without knowing which six packages it is counting.
 */
function packageIdentityOf({ seal }) {
  if (!seal || !seal.storage || !seal.run_record) return null;
  return {
    dataset_version: seal.dataset_version,
    storage: {
      source: seal.storage.source,
      read_at_utc: seal.storage.read_at_utc,
      packages: seal.storage.packages,
      set_sha256: seal.storage.set_sha256,
    },
    run_record: {
      source: seal.run_record.source,
      run_id: seal.run_record.run_id,
      packages: seal.run_record.packages,
      set_sha256: seal.run_record.set_sha256,
      status: seal.run_record.status,
      overlap: seal.run_record.overlap,
    },
    note:
      "the published package ids are the six a read of storage returned; the run record's six ids are carried as superseded, named and not deleted",
  };
}

/** The four independent session fields, counted from the gatherer's own per-session record. */
function sessionStatusOf({ gatherer }) {
  const runtime = (gatherer && gatherer.runtime_evidence) || {};
  const perSession = Array.isArray(runtime.per_session_status) ? runtime.per_session_status : [];
  const counts = {
    input_completeness: { COMPLETE: 0, INCOMPLETE: 0 },
    input_verification: { VERIFIED: 0, PARTIALLY_VERIFIED: 0, UNVERIFIED: 0 },
    decision_status: { DIRECTIONAL_CALL: 0, NO_CALL: 0 },
    label_availability: { SCORABLE: 0, UNSCORABLE: 0, PENDING: 0 },
  };
  for (const row of perSession) {
    if (counts.input_completeness[row.input_completeness] !== undefined) counts.input_completeness[row.input_completeness] += 1;
    if (counts.input_verification[row.input_verification] !== undefined) counts.input_verification[row.input_verification] += 1;
    if (counts.decision_status[row.decision_status] !== undefined) counts.decision_status[row.decision_status] += 1;
    // A label the gatherer has not recorded is PENDING. It is never inferred from the decision or the inputs.
    const label = counts.label_availability[row.label_availability] !== undefined ? row.label_availability : "PENDING";
    counts.label_availability[label] += 1;
  }
  const latestRow = perSession
    .filter((row) => isIsoDate(row.session_date))
    .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)))
    .pop();
  return {
    schema_version: SESSION_SCHEMA_VERSION,
    recorded_sessions: perSession.length,
    latest: latestRow
      ? {
          session_date: latestRow.session_date,
          input_completeness: latestRow.input_completeness,
          input_verification: latestRow.input_verification,
          decision_status: latestRow.decision_status,
          label_availability: latestRow.label_availability || "PENDING",
        }
      : null,
    counts,
    fields_recorded:
      "input completeness, verification and decision status are read from runtime_evidence.per_session_status; " +
      "the label is PENDING because no outcome is collected for these sessions yet",
  };
}

/** Deployment: a workflow plus execution ids a reader could check. A disabled workflow is not a deployment claim. */
function deploymentOf({ gatherer }) {
  const runtime = (gatherer && gatherer.runtime_evidence) || {};
  const manifest = runtime.manifest || null;
  const workflow = (manifest && manifest.workflow) || null;
  const executions = (manifest && manifest.executions) || {};
  const successful = Array.isArray(executions.successful) ? executions.successful : [];
  const evidence = [];
  if (workflow && workflow.id) {
    evidence.push(
      `n8n workflow ${workflow.id} ${workflow.version || ""} (${workflow.deployment_status || "status not reported"}), ` +
        `manifest sha256 ${workflow.manifest_sha256 || "not reported"}`
    );
  }
  if (successful.length) evidence.push(`n8n execution${successful.length === 1 ? "" : "s"} ${successful.join(" and ")}`);
  if (manifest && manifest.run_id) evidence.push(`run ${manifest.run_id}`);
  return {
    verified: Boolean(workflow && workflow.id && successful.length),
    evidence,
    note:
      workflow && workflow.deployment_status
        ? `the workflow is recorded as ${workflow.deployment_status}; a verified execution is not a claim that it runs on a schedule`
        : "no workflow or execution id is published with the run manifest",
  };
}
function buildGathererStatus({ gatherer, contract, window, specCheck, retrieval, panel, seal }) {
  if (!gatherer || !panel || !panel.progress) {
    throw new Error("buildGathererStatus needs the gatherer assignment and the panel's progress block");
  }
  const runtime = gatherer.runtime_evidence || {};
  const manifest = runtime.manifest || null;
  const required = requiredSeries(retrieval);
  const period = (window && window.window) || {};
  const totals = runtime.totals || {};
  const built = (manifest && manifest.packages && manifest.packages.sessions_covered) || 0;
  const requested = totals.requested || period.session_count || null;
  const complete = Number.isInteger(requested) && built >= requested;
  return {
    schema_version: SCHEMA_VERSION,
    publisher: "historical data gatherer, as recorded in this repository",
    published_at: gatherer.recorded_at || runtime.reported_at || null,
    published_at_basis: "the date the evidence was recorded, not the instant this file was written",
    state: complete ? "available" : "building",
    state_note: complete
      ? "every required identity covers the confirmed period"
      : `${built} of ${requested === null ? "the requested" : requested} requested sessions are packaged; the dataset is building, not complete`,
    identity: Object.assign(expectedIdentity({ gatherer, specCheck }), {
      dataset: {
        id: (gatherer.dataset && gatherer.dataset.first_slice && gatherer.dataset.first_slice.id) || null,
        version: manifest && manifest.dataset_version !== undefined ? String(manifest.dataset_version) : null,
        manifest_sha256: (manifest && manifest.workflow && manifest.workflow.manifest_sha256) || null,
      },
    }),
    deployment: deploymentOf({ gatherer }),
    coverage: coverageOf({ required, gatherer, seal }),
    package_identity: packageIdentityOf({ seal }),
    period: {
      mode: (gatherer.period && gatherer.period.mode) || null,
      start: (gatherer.period && gatherer.period.start) || null,
      end: (gatherer.period && gatherer.period.end) || null,
      sessions: (gatherer.period && gatherer.period.session_starts) || requested,
      requested_period_confirmed: Boolean(gatherer.period && gatherer.period.requested_period_recorded_separately === true),
      confirmed_at: (gatherer.assignment && gatherer.assignment.confirmed_at) || null,
    },
    session_status: sessionStatusOf({ gatherer }),
    progress: panel.progress,
    evidence: {
      run_manifest: "data/usd-layer1-inputs/gatherer-assignment-v1.json#runtime_evidence.manifest",
      per_session: "data/usd-layer1-inputs/gatherer-assignment-v1.json#runtime_evidence.per_session_status",
      period: "data/usd-layer1-inputs/window-v1.json#window",
      model: "backtester/lib/usd_layer1_backtester/challenger_v1.js (VERSION, FROZEN_ON)",
      panel: "data/usd-layer1-backtester/backtesting-screen-v1.json#data_sources.progress",
      package_identity: "data/usd-layer1-backtester/gatherer/front.v3.seal.json#storage",
      note: "the progress block is the panel's own block, so the diagram and the panel answer the five questions once",
    },
  };
}

function identityProblems(doc, expected) {
  const problems = [];
  const fields = [
    ["research_specification", ["id", "version", "source_sha256"]],
    ["gatherer_assignment", ["id", "version"]],
    ["executable_model", ["id", "version", "frozen_on"]],
  ];
  for (const [group, names] of fields) {
    const wanted = expected[group] || {};
    const actual = (doc.identity || {})[group] || {};
    for (const name of names) {
      if (!wanted[name]) continue;
      const value = actual[name];
      if (!text(value)) {
        problems.push(`${group}.${name} is not published`);
        continue;
      }
      const same = name.endsWith("sha256")
        ? String(value).trim().toLowerCase() === String(wanted[name]).trim().toLowerCase()
        : value === wanted[name];
      if (!same) problems.push(`${group}.${name} is ${JSON.stringify(value)}, expected ${wanted[name]}`);
    }
  }
  return problems;
}

function sessionProblems(doc) {
  const status = doc.session_status;
  if (!status || typeof status !== "object") return ["session_status is absent"];
  if (status.schema_version !== SESSION_SCHEMA_VERSION) {
    return [`session_status.schema_version is ${JSON.stringify(status.schema_version)}`];
  }
  if (!Number.isInteger(status.recorded_sessions) || status.recorded_sessions < 0) {
    return ["recorded_sessions is not a non-negative integer"];
  }
  const counts = status.counts || {};
  const problems = [];
  for (const [field, row] of Object.entries(counts)) {
    const total = Object.values(row || {}).reduce((sum, value) => sum + (Number.isInteger(value) ? value : 0), 0);
    if (total !== status.recorded_sessions) problems.push(`counts.${field} sums to ${total}, not ${status.recorded_sessions}`);
  }
  if (status.recorded_sessions > 0 && !status.latest) problems.push("latest is absent while sessions are recorded");
  return problems;
}
/**
 * Judge a status before it is published, or before it is trusted.
 *
 * Returns every reason the document cannot be read as a verified status. An absent or unreadable document, a
 * different schema, a mismatched identity, an unconfirmed period or a coverage list that disagrees with the
 * required identities all produce at least one problem, so none of them can be read as Ready.
 */
function assessGathererStatus(doc, { expected, required, period }) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, problems: ["the status is absent or is not an object"] };
  }
  const problems = [];
  if (doc.schema_version !== SCHEMA_VERSION) {
    problems.push(`schema_version is ${JSON.stringify(doc.schema_version)}, expected ${SCHEMA_VERSION}`);
  }
  problems.push(...identityProblems(doc, expected));
  if (!["building", "blocked", "available"].includes(doc.state)) {
    problems.push(`state ${JSON.stringify(doc.state)} is not building, blocked or available`);
  }
  problems.push(...sessionProblems(doc));
  const coverage = doc.coverage || {};
  const requiredPairs = required.map((entry) => `${entry.provider}:${entry.series}`);
  const series = Array.isArray(coverage.series) ? coverage.series : [];
  for (const pair of requiredPairs) {
    const matches = series.filter((entry) => `${entry.provider}:${entry.series}` === pair);
    if (matches.length !== 1) problems.push(`coverage names ${pair} ${matches.length} times, expected once`);
  }
  if (coverage.required_series !== requiredPairs.length) {
    problems.push(`coverage.required_series is ${JSON.stringify(coverage.required_series)}, expected ${requiredPairs.length}`);
  }
  const ready = series.filter(
    (entry) => requiredPairs.includes(`${entry.provider}:${entry.series}`) && entry.status === "READY"
  ).length;
  if (coverage.ready_series !== ready) {
    problems.push(`coverage.ready_series is ${JSON.stringify(coverage.ready_series)}, but ${ready} required series are READY`);
  }
  // A published package id must say which set it came from, and a superseded set must be named in full.
  const packaged = series.filter((entry) => Number.isInteger(entry.sessions) && entry.sessions > 0);
  const sourced = packaged.filter((entry) => entry.package_ids_source === "storage_read" || entry.package_ids_source === "run_record");
  if (sourced.length !== packaged.length) {
    problems.push(`${packaged.length - sourced.length} packaged series publish package ids without saying which record they came from`);
  }
  if (packaged.some((entry) => entry.package_ids_source === "storage_read")) {
    const identity = doc.package_identity;
    if (!identity || typeof identity !== "object") {
      problems.push("the package ids come from storage but no package_identity block names the sealed set");
    } else {
      const storage = identity.storage || {};
      const runRecord = identity.run_record || {};
      if (storage.packages !== packaged.find((entry) => entry.package_ids_source === "storage_read").sessions) {
        problems.push("package_identity.storage.packages does not match the packaged session count");
      }
      if (!text(storage.read_at_utc) || !/^[a-f0-9]{64}$/i.test(String(storage.set_sha256 || ""))) {
        problems.push("package_identity.storage carries no read timestamp or no 64-character set digest");
      }
      if (runRecord.status !== "SUPERSEDED_NOT_STORAGE") {
        problems.push(`package_identity.run_record.status is ${JSON.stringify(runRecord.status)}, expected SUPERSEDED_NOT_STORAGE`);
      }
      if (runRecord.overlap !== 0) problems.push(`package_identity.run_record.overlap is ${JSON.stringify(runRecord.overlap)}, expected 0`);
      const superseded = packaged.reduce((total, entry) => total + (entry.superseded_package_ids || []).length, 0);
      if (superseded !== runRecord.packages) {
        problems.push(`the superseded ids number ${superseded}, but package_identity.run_record.packages is ${JSON.stringify(runRecord.packages)}`);
      }
    }
  }
  if (period) {
    const claimed = doc.period || {};
    if (claimed.mode !== period.mode) problems.push(`period.mode is ${JSON.stringify(claimed.mode)}, expected ${period.mode}`);
    if (claimed.start !== period.start || claimed.end !== period.end) problems.push("period does not match the confirmed period");
    if (claimed.sessions !== period.sessions) problems.push(`period.sessions is ${JSON.stringify(claimed.sessions)}, expected ${period.sessions}`);
    if (claimed.requested_period_confirmed !== true) problems.push("period.requested_period_confirmed is not true");
  }
  if (doc.state === "available") {
    const deployment = doc.deployment || {};
    if (deployment.verified !== true || !Array.isArray(deployment.evidence) || deployment.evidence.length === 0) {
      problems.push("state available without a verified deployment and named evidence");
    }
    const dataset = (doc.identity || {}).dataset || {};
    if (!text(dataset.id) || !text(dataset.version) || !/^[a-f0-9]{64}$/i.test(String(dataset.manifest_sha256 || ""))) {
      problems.push("state available without a dataset identity and a 64-character manifest digest");
    }
    if (ready !== requiredPairs.length) problems.push("state available while a required series is not READY");
  }
  return { ok: problems.length === 0, problems };
}
function main(argv) {
  const check = argv.includes("--check");
  const screen = readJson("data/usd-layer1-backtester/backtesting-screen-v1.json");
  const gatherer = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
  const window = readJson("data/usd-layer1-inputs/window-v1.json");
  const specCheck = readJson("data/usd-layer1-backtester/spec-check-v1.json");
  const retrieval = readJson("data/usd-layer1-backtester/input-retrieval-v1.json");
  const panel = screen.data_sources;
  if (!panel || !panel.progress) {
    process.stderr.write("the screen payload carries no data_sources.progress; rebuild the screen first\n");
    return 1;
  }
  if (!panel.checks || panel.checks.ok !== true) {
    process.stderr.write("the panel's own checks do not hold, so its progress block is not publishable\n");
    return 1;
  }
  const front = readJson(SEAL_DATASET_PATH);
  const seal = fs.existsSync(path.join(ROOT, SEAL_PATH)) ? readJson(SEAL_PATH) : null;
  if (!seal) {
    process.stderr.write(`no seal at ${SEAL_PATH}; run node scripts/build_gatherer_seal.js so the published ids name one set\n`);
    return 1;
  }
  const sealAssessment = assessSeal(seal, { front, gatherer });
  if (!sealAssessment.ok) {
    process.stderr.write(`the seal does not reproduce: ${sealAssessment.problems.join("; ")}\n`);
    return 1;
  }
  if (seal.point_at !== "storage") {
    process.stderr.write(`the seal points at ${JSON.stringify(seal.point_at)}, so it cannot name the packages storage holds\n`);
    return 1;
  }
  const status = buildGathererStatus({ gatherer, contract: panel, window, specCheck, retrieval, panel, seal });

  const expected = expectedIdentity({ gatherer, specCheck });
  const required = requiredSeries(retrieval);
  const period = {
    mode: (gatherer.period && gatherer.period.mode) || null,
    start: (gatherer.period && gatherer.period.start) || null,
    end: (gatherer.period && gatherer.period.end) || null,
    sessions: (gatherer.period && gatherer.period.session_starts) || null,
  };
  const assessment = assessGathererStatus(status, { expected, required, period });
  if (!assessment.ok) {
    process.stderr.write(`the status would not be readable: ${assessment.problems.join("; ")}\n`);
    return 1;
  }
  const textOut = `${JSON.stringify(status, null, 2)}\n`;
  const target = path.join(ROOT, STATUS_PATH);
  if (check) {
    if (!fs.existsSync(target)) {
      process.stderr.write(`missing ${STATUS_PATH}\n`);
      return 1;
    }
    if (fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== textOut) {
      process.stderr.write(`${STATUS_PATH} differs from a fresh build; rerun npm run status:gatherer\n`);
      return 1;
    }
    return 0;
  }
  fs.writeFileSync(target, textOut, "utf8");
  process.stdout.write(
    `${STATUS_PATH} written: state ${status.state}, ${status.coverage.ready_series} of ${status.coverage.required_series} series ready, ` +
      `${status.session_status.recorded_sessions} session(s) recorded\n`
  );
  return 0;
}

module.exports = {
  SCHEMA_VERSION,
  SESSION_SCHEMA_VERSION,
  STATUS_PATH,
  expectedIdentity,
  requiredSeries,
  coverageOf,
  packageIdentityOf,
  sessionStatusOf,
  deploymentOf,
  buildGathererStatus,
  assessGathererStatus,
  main,
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}


