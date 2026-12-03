"use strict";

/**
 * What the gatherer currently holds, asked directly rather than quoted from a page.
 *
 * The Historical data sources panel keeps three things apart that are easy to blur: a workflow that exists, an
 * execution that finished, and a dataset version stored where the engine can read it. This script asks the live
 * system for the middle one — the n8n workflow and its recent executions — and for the stored session packages
 * and runs in Supabase, then writes one record with both sides side by side. The panel reads the record and
 * prints what it says, including "not reported" when a query fails, instead of implying a collection that the
 * evidence does not show.
 *
 * It reads and never writes: no workflow is started, nothing is inserted, no trigger is touched. Credentials
 * come from the local store through scripts/local-credentials/get-secret.ps1 and are never printed or written.
 *
 * Usage: node scripts/request_gatherer_manifest.js [--workflow <id>] [--executions <n>] [--out <file>]
 */

const fs = require("node:fs");
const path = require("node:path");
const childProcess = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const OUT_PATH = path.join(ROOT, "data/usd-layer1-inputs/gatherer-manifest-v1.json");
const ASSIGNMENT = "usd-l1-london-pit-conditional/v0.1.2";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};

const WORKFLOW_ID = arg("workflow", "Bt1TfA0XXUNqiysi");
const EXECUTION_LIMIT = Number(arg("executions", "25"));
const OUT = arg("out", OUT_PATH);

function secret(name) {
  const output = childProcess.execFileSync(
    "powershell",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(ROOT, "scripts/local-credentials/get-secret.ps1"),
      "-Name",
      name,
    ],
    { encoding: "utf8" }
  );
  return String(output).trim();
}

async function getJson(url, headers) {
  const response = await fetch(url, { headers });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 400) };
  }
  return { status: response.status, ok: response.ok, body };
}

async function main() {
  const base = secret("N8N_BASE_URL").replace(/\/$/, "");
  const apiKey = secret("N8N_API_KEY");
  const n8nHeaders = { "X-N8N-API-KEY": apiKey, Accept: "application/json" };
  const supabaseUrl = secret("SUPABASE_URL").replace(/\/$/, "");
  const serviceKey = secret("SUPABASE_SERVICE_ROLE_KEY");
  const supabaseHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

  const record = {
    id: "usd-l1-gatherer-manifest-v1",
    version: "1.0.0",
    assignment: ASSIGNMENT,
    observed_at: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    read_only: true,
    note: "Read live and written down. Nothing here starts, triggers or writes anything on the gatherer side.",
    workflow: null,
    executions: null,
    stored: null,
    verdict: null,
  };

  const workflow = await getJson(`${base}/api/v1/workflows/${WORKFLOW_ID}`, n8nHeaders);
  if (workflow.ok && workflow.body) {
    const body = workflow.body;
    record.workflow = {
      id: body.id,
      name: body.name,
      active: body.active,
      version_id: body.versionId || null,
      created_at: body.createdAt || null,
      updated_at: body.updatedAt || null,
      node_count: Array.isArray(body.nodes) ? body.nodes.length : null,
      nodes: Array.isArray(body.nodes) ? body.nodes.map((node) => node.name) : [],
      http_status: workflow.status,
    };
  } else {
    record.workflow = { id: WORKFLOW_ID, http_status: workflow.status, error: "the workflow could not be read" };
  }

  const executions = await getJson(
    `${base}/api/v1/executions?workflowId=${encodeURIComponent(WORKFLOW_ID)}&limit=${EXECUTION_LIMIT}&includeData=false`,
    n8nHeaders
  );
  if (executions.ok) {
    const rows = (executions.body && executions.body.data) || [];
    const counts = rows.reduce((tally, row) => {
      tally[row.status] = (tally[row.status] || 0) + 1;
      return tally;
    }, {});
    record.executions = {
      http_status: executions.status,
      returned: rows.length,
      status_counts: counts,
      succeeded: counts.success || 0,
      failed: counts.error || counts.crashed || 0,
      latest: rows[0]
        ? {
            id: rows[0].id,
            status: rows[0].status,
            mode: rows[0].mode,
            started_at: rows[0].startedAt,
            stopped_at: rows[0].stoppedAt,
            finished: rows[0].finished,
          }
        : null,
      rows: rows.map((row) => ({
        id: row.id,
        status: row.status,
        mode: row.mode,
        started_at: row.startedAt,
        stopped_at: row.stoppedAt,
      })),
    };
  } else {
    record.executions = { http_status: executions.status, error: "the executions could not be listed", rows: [] };
  }

  const packages = await getJson(
    `${supabaseUrl}/rest/v1/data_gatherer_current_session_packages?select=*&order=session_date.desc`,
    supabaseHeaders
  );
  const runs = await getJson(
    `${supabaseUrl}/rest/v1/data_gatherer_runs?select=*&order=session_date.desc`,
    supabaseHeaders
  );

  const packageRows = packages.ok && Array.isArray(packages.body) ? packages.body : [];
  const runRows = runs.ok && Array.isArray(runs.body) ? runs.body : [];
  // A component package version is not a dataset version. The table names one component, one session and a
  // package_version; only is_complete_dataset says the rows together are the dataset a model consumes.
  const packageVersions = [...new Set(packageRows.map((row) => row.package_version).filter((value) => value !== null && value !== undefined))].sort((a, b) => a - b);
  const datasetVersions = [...new Set(packageRows.map((row) => row.dataset_version).filter((value) => value !== null && value !== undefined))].sort();
  const components = [...new Set(packageRows.map((row) => row.component_id).filter(Boolean))].sort();
  const sessions = [...new Set(packageRows.map((row) => row.session_date).filter(Boolean))].sort();
  const complete = packageRows.filter((row) => row.is_complete_dataset === true);

  record.stored = {
    session_packages: {
      http_status: packages.status,
      rows: packages.ok ? packageRows.length : null,
      columns: packageRows[0] ? Object.keys(packageRows[0]) : [],
      package_versions: packages.ok ? packageVersions : null,
      dataset_versions: packages.ok ? datasetVersions : null,
      components: packages.ok ? components : null,
      sessions: packages.ok ? sessions : null,
      complete_datasets: packages.ok ? complete.length : null,
      latest: packageRows[0] || null,
      list: packageRows.map((row) => ({
        session_date: row.session_date,
        component_id: row.component_id,
        package_version: row.package_version,
        package_id: row.package_id,
        content_sha256: row.content_sha256,
        source_status: row.source_status,
        input_completeness: row.input_completeness,
        input_verification: row.input_verification,
        decision_status: row.decision_status,
        label_availability: row.label_availability,
        source_observation_date: row.source_observation_date,
        source_value: row.source_value,
        session_cutoff_at_utc: row.session_cutoff_at_utc,
        component_complete: row.component_complete,
        is_complete_dataset: row.is_complete_dataset,
      })),
      error: packages.ok ? null : "the session package table could not be read",
    },
    runs: {
      http_status: runs.status,
      rows: runs.ok ? runRows.length : null,
      columns: runRows[0] ? Object.keys(runRows[0]) : [],
      latest: runRows[0] || null,
      list: runRows.map((row) => ({
        session_date: row.session_date,
        component_id: row.component_id,
        status: row.status,
        attempt: row.attempt,
        package_id: row.package_id,
        last_error: row.last_error,
        updated_at: row.updated_at,
      })),
      error: runs.ok ? null : "the runs table could not be read",
    },
    assignment_versions: [...new Set(packageRows.map((row) => row.assignment_version).filter(Boolean))].sort(),
    assignment_ids: [...new Set(packageRows.map((row) => row.assignment_id).filter(Boolean))].sort(),
  };

  const executionRows = (record.executions && record.executions.rows) || [];
  const successes = executionRows.filter((row) => row.status === "success");
  record.verdict = {
    workflow_present: Boolean(record.workflow && record.workflow.id && !record.workflow.error),
    executions_finished: successes.length,
    executions_failed: executionRows.filter((row) => row.status !== "success").length,
    stored_packages: packages.ok ? packageRows.length : null,
    stored_package_versions: packages.ok ? packageVersions : null,
    stored_dataset_versions: packages.ok ? datasetVersions : null,
    // The distinction the panel must keep: an execution is evidence that the workflow ran. It becomes evidence
    // that data reached storage only when a stored package names a session and a version.
    execution_is_not_a_stored_package:
      successes.length > 0 && packageRows.length === 0
        ? "Executions finished and no session package is stored. The run is evidenced; the dataset is not."
        : null,
    package_version_is_not_a_dataset_version:
      packages.ok && datasetVersions.length === 0 && packageRows.length > 0
        ? `${packageRows.length} component package(s) at version ${packageVersions.join(", ")} across ${sessions.length} session(s), and none is marked a complete dataset. A package version exists; a dataset version does not.`
        : null,
    last_successful_execution: successes.length ? successes[0].started_at : null,
    last_stored_session: sessions.length ? sessions[sessions.length - 1] : null,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, OUT).split(path.sep).join("/")}`);
  console.log(
    `workflow ${record.workflow.id} active=${record.workflow.active} nodes=${record.workflow.node_count} ` +
      `executions=${executionRows.length} success=${successes.length} ` +
      `packages=${record.stored.session_packages.rows} runs=${record.stored.runs.rows}`
  );
  if (record.executions.latest)
    console.log(
      `latest execution ${record.executions.latest.id} ${record.executions.latest.status} at ${record.executions.latest.started_at}`
    );
  if (record.verdict.execution_is_not_a_stored_package) console.log(record.verdict.execution_is_not_a_stored_package);
}

main().catch((error) => {
  console.error(`the gatherer manifest could not be read: ${error.message}`);
  process.exitCode = 1;
});
